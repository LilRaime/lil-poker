package room

import (
	"context"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
)

const (
	MinRoomPasswordLen = 4
	MaxRoomPasswordLen = 72
	accessRedisTimeout = 500 * time.Millisecond
)

type roomAccess struct {
	mu            sync.RWMutex
	roomID        string
	rdb           *redis.Client
	passwordHash  string
	allowed       map[string]struct{}
	botNames      map[string]struct{}
	knownBotNames map[string]struct{}
	botUserIDs    map[string]struct{}
}

func accessRedisKey(roomID string) string {
	return "poker:room:" + roomID + ":access"
}

func HashRoomPassword(password string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(h), nil
}

func (a *roomAccess) init(roomID, passwordHash, creatorID string, rdb *redis.Client) {
	a.roomID = roomID
	a.rdb = rdb
	a.passwordHash = passwordHash
	a.allowed = make(map[string]struct{})
	a.botNames = make(map[string]struct{})
	a.knownBotNames = make(map[string]struct{})
	a.botUserIDs = make(map[string]struct{})
	if creatorID != "" {
		a.allowed[creatorID] = struct{}{}
	}
	if rdb != nil && passwordHash != "" && creatorID != "" {
		ctx, cancel := context.WithTimeout(context.Background(), accessRedisTimeout)
		defer cancel()
		key := accessRedisKey(roomID)
		_ = rdb.SAdd(ctx, key, creatorID).Err()
		_ = rdb.Expire(ctx, key, RoomTTL).Err()
	}
}

func (room *Room) HasPassword() bool {
	room.access.mu.RLock()
	defer room.access.mu.RUnlock()
	return room.access.passwordHash != ""
}

func (room *Room) CheckPassword(password string) bool {
	room.access.mu.RLock()
	hash := room.access.passwordHash
	room.access.mu.RUnlock()
	if hash == "" {
		return true
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

func (room *Room) GrantAccess(userID string) {
	if userID == "" {
		return
	}
	room.access.mu.Lock()
	room.access.allowed[userID] = struct{}{}
	rdb := room.access.rdb
	roomID := room.access.roomID
	hasPassword := room.access.passwordHash != ""
	room.access.mu.Unlock()

	if rdb != nil && hasPassword {
		ctx, cancel := context.WithTimeout(context.Background(), accessRedisTimeout)
		defer cancel()
		key := accessRedisKey(roomID)
		_ = rdb.SAdd(ctx, key, userID).Err()
		_ = rdb.Expire(ctx, key, RoomTTL).Err()
	}
}

func (room *Room) AllowBotName(name string) {
	if name == "" {
		return
	}
	room.access.mu.Lock()
	room.access.botNames[name] = struct{}{}
	room.access.knownBotNames[strings.ToLower(strings.TrimSpace(name))] = struct{}{}
	room.access.mu.Unlock()
}

func isBotPrefix(lowerName string) bool {
	return strings.HasPrefix(lowerName, "cfr_bot_") || strings.HasPrefix(lowerName, "ppo_bot_")
}

func (room *Room) IsBotPlayer(userID, username string) bool {
	room.access.mu.Lock()
	defer room.access.mu.Unlock()
	if userID != "" {
		if _, ok := room.access.botUserIDs[userID]; ok {
			return true
		}
	}
	lower := strings.ToLower(strings.TrimSpace(username))
	if lower == "" {
		return false
	}
	if isBotPrefix(lower) {
		if userID != "" {
			room.access.botUserIDs[userID] = struct{}{}
		}
		return true
	}
	for b := range room.access.knownBotNames {
		if lower == b || strings.HasPrefix(lower, b+"_") {
			if userID != "" {
				room.access.botUserIDs[userID] = struct{}{}
			}
			return true
		}
	}
	return false
}

func (room *Room) CanAccess(userID, username string) bool {
	room.access.mu.Lock()
	if room.access.passwordHash == "" {
		room.access.mu.Unlock()
		return true
	}
	if _, ok := room.access.allowed[userID]; ok {
		room.access.mu.Unlock()
		return true
	}
	if _, ok := room.access.botNames[username]; ok {
		delete(room.access.botNames, username)
		room.access.allowed[userID] = struct{}{}
		if userID != "" {
			room.access.botUserIDs[userID] = struct{}{}
		}
		room.access.mu.Unlock()
		return true
	}
	rdb := room.access.rdb
	roomID := room.access.roomID
	room.access.mu.Unlock()

	if rdb != nil && userID != "" {
		ctx, cancel := context.WithTimeout(context.Background(), accessRedisTimeout)
		ok, err := rdb.SIsMember(ctx, accessRedisKey(roomID), userID).Result()
		cancel()
		if err == nil && ok {
			room.access.mu.Lock()
			room.access.allowed[userID] = struct{}{}
			room.access.mu.Unlock()
			return true
		}
	}
	return false
}

func (room *Room) SetPasswordHash(hash string, keepUserIDs []string) {
	creatorID := room.GetCreatorID()

	room.access.mu.Lock()
	room.access.passwordHash = hash
	allowed := make(map[string]struct{}, len(keepUserIDs)+1)
	if creatorID != "" {
		allowed[creatorID] = struct{}{}
	}
	for _, id := range keepUserIDs {
		if id != "" {
			allowed[id] = struct{}{}
		}
	}
	room.access.allowed = allowed
	rdb := room.access.rdb
	roomID := room.access.roomID
	members := make([]interface{}, 0, len(allowed))
	for id := range allowed {
		members = append(members, id)
	}
	room.access.mu.Unlock()

	room.Sg.SetHasPassword(hash != "")

	if rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), accessRedisTimeout)
		defer cancel()
		key := accessRedisKey(roomID)
		_ = rdb.Del(ctx, key).Err()
		if hash != "" && len(members) > 0 {
			_ = rdb.SAdd(ctx, key, members...).Err()
			_ = rdb.Expire(ctx, key, RoomTTL).Err()
		}
	}
}

func (room *Room) ClearAccessRedis() {
	room.access.mu.RLock()
	rdb := room.access.rdb
	roomID := room.access.roomID
	room.access.mu.RUnlock()

	if rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), accessRedisTimeout)
		defer cancel()
		_ = rdb.Del(ctx, accessRedisKey(roomID)).Err()
	}
}
