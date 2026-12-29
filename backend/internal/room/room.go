package room

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"math/big"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

type RedisRoom struct {
	Info     RoomInfo `json:"info"`
	ServerID string   `json:"server_id"`
}

const roomCodeChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
const roomCodeLen = 6
const RoomTTL = 2 * time.Hour

type RoomInfo struct {
	ID                  string `json:"id"`
	Name                string `json:"name"`
	PlayerCount         int    `json:"player_count"`
	MaxPlayers          int    `json:"max_players"`
	Phase               string `json:"phase"`
	SmallBlind          int    `json:"small_blind"`
	BigBlind            int    `json:"big_blind"`
	CreatorID           string `json:"creator_id"`
	BlindEscalationMins int    `json:"blind_escalation_mins"`
	StartingChips       int    `json:"starting_chips"`
	MaxRebuys           int    `json:"max_rebuys"`
	TurnTimeoutSecs     int    `json:"turn_timeout_secs"`
	HasPassword         bool   `json:"has_password"`
	Ante                int    `json:"ante"`
	AnteMode            string `json:"ante_mode"`
	RunItTwice          bool   `json:"run_it_twice"`
}

type Room struct {
	ID                  string
	Name                string
	CreatorID           string
	MaxPlayers          int
	Sg                  *SafeGame
	Wsm                 *WSManager
	TimerCancel         chan struct{}
	AutoDealCancel      chan struct{}
	TimerMu             sync.Mutex
	LastActive          time.Time
	Mu                  sync.Mutex
	BlindEscalationMins int
	StartingChips       int
	MaxRebuys           int
	TurnTimeoutSecs     int
	InitialSmallBlind   int
	InitialBigBlind     int
	InitialAnte         int
	AnteMode            string
	RunItTwiceEnabled   bool
	access              roomAccess
}

func newRoom(id, name, creatorID string, maxPlayers, sb, bb, escalationMins, startingChips, maxRebuys, turnTimeoutSecs int, passwordHash string, rdb *redis.Client) *Room {
	sg := NewSafeGame(sb, bb)
	sg.CreatorID = creatorID
	if maxPlayers < 2 || maxPlayers > 8 {
		maxPlayers = 8
	}
	sg.MaxPlayers = maxPlayers
	sg.SetHasPassword(passwordHash != "")
	r := &Room{
		ID:                  id,
		Name:                name,
		CreatorID:           creatorID,
		MaxPlayers:          maxPlayers,
		Sg:                  sg,
		Wsm:                 NewWSManager(sg, startingChips),
		LastActive:          time.Now(),
		BlindEscalationMins: escalationMins,
		StartingChips:       startingChips,
		MaxRebuys:           maxRebuys,
		TurnTimeoutSecs:     turnTimeoutSecs,
		InitialSmallBlind:   sb,
		InitialBigBlind:     bb,
	}
	r.access.init(id, passwordHash, creatorID, rdb)
	sg.game.BlindEscalationMins = escalationMins
	sg.game.MaxRebuys = maxRebuys
	sg.game.MaxPlayers = maxPlayers
	return r
}

func (room *Room) ConfigureExtras(ante int, anteMode string, runItTwice bool) {
	if anteMode != "classic" && anteMode != "bba" {
		anteMode = "none"
		ante = 0
	}
	room.Mu.Lock()
	room.InitialAnte = ante
	room.AnteMode = anteMode
	room.RunItTwiceEnabled = runItTwice
	room.Mu.Unlock()

	room.Sg.Lock()
	g := room.Sg.GetGame()
	g.Ante = ante
	g.AnteMode = anteMode
	g.RunItTwiceEnabled = runItTwice
	room.Sg.Unlock()
}

func (room *Room) GetCreatorID() string {
	room.Mu.Lock()
	id := room.CreatorID
	room.Mu.Unlock()
	return id
}

func (room *Room) SetCreator(creatorID string) {
	room.Mu.Lock()
	room.CreatorID = creatorID
	room.Mu.Unlock()
	room.Sg.SetCreatorID(creatorID)
	room.GrantAccess(creatorID)
}

func (room *Room) Touch() {
	room.Mu.Lock()
	room.LastActive = time.Now()
	room.Mu.Unlock()
}

func (room *Room) Close() {
	room.TimerMu.Lock()
	if room.TimerCancel != nil {
		close(room.TimerCancel)
		room.TimerCancel = nil
	}
	if room.AutoDealCancel != nil {
		close(room.AutoDealCancel)
		room.AutoDealCancel = nil
	}
	room.TimerMu.Unlock()
	room.Wsm.Close()
}

func (room *Room) Info() RoomInfo {
	snap := room.Sg.getSnapshot()
	room.Mu.Lock()
	ante := room.InitialAnte
	anteMode := room.AnteMode
	rit := room.RunItTwiceEnabled
	room.Mu.Unlock()
	if snap.Ante > 0 {
		ante = snap.Ante
	}
	if anteMode == "" {
		anteMode = "none"
	}
	return RoomInfo{
		ID:                  room.ID,
		Name:                room.Name,
		PlayerCount:         len(snap.Players),
		MaxPlayers:          room.MaxPlayers,
		Phase:               snap.Phase,
		SmallBlind:          snap.SmallBlind,
		BigBlind:            snap.BigBlind,
		CreatorID:           room.GetCreatorID(),
		BlindEscalationMins: room.BlindEscalationMins,
		StartingChips:       room.StartingChips,
		MaxRebuys:           room.MaxRebuys,
		TurnTimeoutSecs:     room.TurnTimeoutSecs,
		HasPassword:         room.HasPassword(),
		Ante:                ante,
		AnteMode:            anteMode,
		RunItTwice:          rit,
	}
}

type RoomManager struct {
	mu          sync.RWMutex
	rooms       map[string]*Room
	done        chan struct{}
	serverID    string
	rdb         *redis.Client
	onRoomClose func(roomID string)
}

func (rm *RoomManager) SetOnRoomClose(fn func(roomID string)) {
	rm.mu.Lock()
	rm.onRoomClose = fn
	rm.mu.Unlock()
}

func NewRoomManager(serverID string, rdb *redis.Client) *RoomManager {
	rm := &RoomManager{
		rooms:    make(map[string]*Room),
		done:     make(chan struct{}),
		serverID: serverID,
		rdb:      rdb,
	}
	go rm.janitor()
	return rm
}

func (rm *RoomManager) Close() {
	close(rm.done)
}

func (rm *RoomManager) generateID() string {
	for {
		b := make([]byte, roomCodeLen)
		for i := range b {
			n, err := rand.Int(rand.Reader, big.NewInt(int64(len(roomCodeChars))))
			if err != nil {
				n = big.NewInt(0)
			}
			b[i] = roomCodeChars[n.Int64()]
		}
		id := string(b)
		if _, exists := rm.rooms[id]; !exists {
			return id
		}
	}
}

func (rm *RoomManager) CreateRoom(id, name, creatorID string, maxPlayers, sb, bb, escalationMins, startingChips, maxRebuys, turnTimeoutSecs int, passwordHash string) *Room {
	rm.mu.Lock()
	defer rm.mu.Unlock()
	if id == "" {
		id = rm.generateID()
	} else {
		if _, exists := rm.rooms[id]; exists {
			id = rm.generateID()
		}
	}
	r := newRoom(id, name, creatorID, maxPlayers, sb, bb, escalationMins, startingChips, maxRebuys, turnTimeoutSecs, passwordHash, rm.rdb)
	rm.rooms[id] = r

	if rm.rdb != nil {
		rr := RedisRoom{
			Info:     r.Info(),
			ServerID: rm.serverID,
		}
		data, err := json.Marshal(rr)
		if err == nil {
			_ = rm.rdb.HSet(context.Background(), "poker:rooms", id, data).Err()
		} else {
			slog.Error("failed to marshal room on create", "room_id", id, "err", err)
		}
	}

	return r
}

func (rm *RoomManager) GetRoom(id string) (*Room, bool) {
	rm.mu.RLock()
	defer rm.mu.RUnlock()
	r, ok := rm.rooms[id]
	return r, ok
}

func (rm *RoomManager) FindPlayerRoom(playerID string) (*RoomInfo, bool) {
	if playerID == "" {
		return nil, false
	}
	rm.mu.RLock()
	defer rm.mu.RUnlock()
	for _, r := range rm.rooms {
		if r.Sg.HasPlayer(playerID) {
			info := r.Info()
			return &info, true
		}
	}
	return nil, false
}

func (rm *RoomManager) DeleteRoom(id string) {
	rm.mu.Lock()
	r, ok := rm.rooms[id]
	cb := rm.onRoomClose
	if ok {
		delete(rm.rooms, id)
		if rm.rdb != nil {
			_ = rm.rdb.HDel(context.Background(), "poker:rooms", id).Err()
		}
	}
	rm.mu.Unlock()

	if ok {
		r.ClearAccessRedis()
		r.Close()
		if cb != nil {
			cb(id)
		}
	}
}

func (rm *RoomManager) ListRooms() []RoomInfo {
	ctx := context.Background()
	if rm.rdb == nil {
		rm.mu.RLock()
		defer rm.mu.RUnlock()
		list := make([]RoomInfo, 0, len(rm.rooms))
		for _, r := range rm.rooms {
			list = append(list, r.Info())
		}
		return list
	}

	data, err := rm.rdb.HGetAll(ctx, "poker:rooms").Result()
	if err != nil {
		slog.Error("failed to HGetAll rooms from redis", "err", err)
		return []RoomInfo{}
	}

	var activeRooms []RoomInfo
	var serverIDs []string
	var redisRooms []RedisRoom

	for roomID, jsonStr := range data {
		var rr RedisRoom
		if err := json.Unmarshal([]byte(jsonStr), &rr); err != nil {
			slog.Error("failed to unmarshal redis room", "room_id", roomID, "err", err)
			continue
		}
		redisRooms = append(redisRooms, rr)
	}

	uniqueServers := make(map[string]bool)
	for _, rr := range redisRooms {
		if rr.ServerID != "" {
			uniqueServers[rr.ServerID] = true
		}
	}
	for sID := range uniqueServers {
		serverIDs = append(serverIDs, sID)
	}

	aliveServers := make(map[string]bool)
	if len(serverIDs) > 0 {
		keys := make([]string, len(serverIDs))
		for i, sID := range serverIDs {
			keys[i] = "poker:servers:" + sID + ":heartbeat"
		}
		vals, err := rm.rdb.MGet(ctx, keys...).Result()
		if err != nil {
			slog.Error("failed to MGet server heartbeats", "err", err)
			for _, sID := range serverIDs {
				aliveServers[sID] = true
			}
		} else {
			for i, val := range vals {
				sID := serverIDs[i]
				aliveServers[sID] = val != nil
			}
		}
	}

	var deadRoomIDs []string
	for _, rr := range redisRooms {
		if rr.ServerID == "" || aliveServers[rr.ServerID] {
			activeRooms = append(activeRooms, rr.Info)
		} else {
			deadRoomIDs = append(deadRoomIDs, rr.Info.ID)
		}
	}

	if len(deadRoomIDs) > 0 {
		go func() {
			slog.Info("cleaning up zombie rooms from redis", "room_ids", deadRoomIDs)
			_ = rm.rdb.HDel(context.Background(), "poker:rooms", deadRoomIDs...).Err()
		}()
	}

	return activeRooms
}

func (rm *RoomManager) UpdateRoomInRedis(r *Room) {
	if rm.rdb == nil {
		return
	}
	rr := RedisRoom{
		Info:     r.Info(),
		ServerID: rm.serverID,
	}
	data, err := json.Marshal(rr)
	if err != nil {
		slog.Error("failed to marshal room for redis update", "room_id", r.ID, "err", err)
		return
	}
	_ = rm.rdb.HSet(context.Background(), "poker:rooms", r.ID, data).Err()
}

func (rm *RoomManager) janitor() {
	ticker := time.NewTicker(10 * time.Minute)
	defer ticker.Stop()
	for {
		select {
		case <-rm.done:
			return
		case <-ticker.C:
			now := time.Now()
			var toDelete []string
			var toClose []*Room

			rm.mu.RLock()
			for id, r := range rm.rooms {
				r.Mu.Lock()
				idle := now.Sub(r.LastActive)
				r.Mu.Unlock()

				snap := r.Sg.getSnapshot()
				if len(snap.Players) == 0 && idle > RoomTTL {
					toDelete = append(toDelete, id)
					toClose = append(toClose, r)
				}
			}
			rm.mu.RUnlock()

			if len(toDelete) > 0 {
				rm.mu.Lock()
				cb := rm.onRoomClose
				for _, id := range toDelete {
					delete(rm.rooms, id)
					if rm.rdb != nil {
						_ = rm.rdb.HDel(context.Background(), "poker:rooms", id).Err()
					}
				}
				rm.mu.Unlock()

				for _, r := range toClose {
					r.ClearAccessRedis()
					go r.Close()
					if cb != nil {
						go cb(r.ID)
					}
				}
			}
		}
	}
}
