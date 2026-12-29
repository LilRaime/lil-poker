package api

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"lil-poker/internal/game"
	"lil-poker/internal/room"
	"lil-poker/internal/store"
	"lil-poker/internal/types"
)

func (s *Server) handleListRooms(w http.ResponseWriter, r *http.Request) {
	rooms := s.rm.ListRooms()
	if rooms == nil {
		rooms = []room.RoomInfo{}
	}
	writeJSON(w, http.StatusOK, rooms)
}

func (s *Server) handleActiveRoom(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		playerID := ""
		if user != nil {
			playerID = user.UUID
		} else if s.bypassAuth {
			playerID = strings.TrimSpace(r.URL.Query().Get("uuid"))
		}
		var activeRoom *room.RoomInfo
		if info, ok := s.rm.FindPlayerRoom(playerID); ok {
			activeRoom = info
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"active_room": activeRoom,
		})
	})(w, r)
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	rooms := s.rm.ListRooms()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "ok",
		"rooms":  len(rooms),
	})
}

func (s *Server) handleCreateRoom(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		defaultName := "New Table"
		var creatorID string
		if user != nil {
			defaultName = user.Username + "'s Table"
			creatorID = user.UUID
		}

		var req CreateRoomRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil && r.ContentLength > 0 {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.Name == "" {
			req.Name = defaultName
		}
		if req.SmallBlind <= 0 {
			req.SmallBlind = 50
		}
		if req.BigBlind <= 0 {
			req.BigBlind = 100
		}
		if req.BigBlind < req.SmallBlind {
			writeError(w, http.StatusBadRequest, "big blind must be greater than or equal to small blind")
			return
		}
		if req.MaxPlayers < 2 || req.MaxPlayers > 8 {
			req.MaxPlayers = 8
		}
		escalationMins := 5
		if req.BlindEscalationMins != nil {
			escalationMins = *req.BlindEscalationMins
			if escalationMins < 0 {
				escalationMins = 0
			}
		}

		startingChips := 10000
		if req.StartingChips != nil {
			startingChips = *req.StartingChips
			if startingChips < 0 {
				startingChips = 0
			}
		}
		maxRebuys := req.MaxRebuys
		if maxRebuys <= 0 {
			maxRebuys = 3
		}
		turnTimeout := req.TurnTimeoutSecs
		if turnTimeout < 5 || turnTimeout > 300 {
			turnTimeout = 20
		}

		anteMode := strings.ToLower(strings.TrimSpace(req.AnteMode))
		if anteMode == "" {
			anteMode = "none"
		}
		if anteMode != "none" && anteMode != "classic" && anteMode != "bba" {
			writeError(w, http.StatusBadRequest, "invalid ante_mode (must be 'none', 'classic', or 'bba')")
			return
		}
		ante := req.Ante
		if anteMode == "none" {
			ante = 0
		} else if ante <= 0 {
			if anteMode == "bba" {
				ante = req.BigBlind
			} else {
				ante = req.BigBlind / 10
				if ante < 1 {
					ante = 1
				}
			}
		}

		roomID := r.URL.Query().Get("room")
		passwordHash := ""
		if req.Password != "" {
			if len(req.Password) < room.MinRoomPasswordLen || len(req.Password) > room.MaxRoomPasswordLen {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("room password must be %d-%d characters", room.MinRoomPasswordLen, room.MaxRoomPasswordLen))
				return
			}
			h, err := room.HashRoomPassword(req.Password)
			if err != nil {
				slog.Error("failed to hash room password", "err", err)
				writeError(w, http.StatusInternalServerError, "failed to set room password")
				return
			}
			passwordHash = h
		}
		r2 := s.rm.CreateRoom(roomID, req.Name, creatorID, req.MaxPlayers, req.SmallBlind, req.BigBlind, escalationMins, startingChips, maxRebuys, turnTimeout, passwordHash)
		r2.ConfigureExtras(ante, anteMode, req.RunItTwice)
		s.rm.UpdateRoomInRedis(r2)
		writeJSON(w, http.StatusCreated, r2.Info())
	})(w, r)
}

func (s *Server) denyRoomAccess(w http.ResponseWriter, r2 *room.Room, user *store.User) bool {
	if !r2.HasPassword() {
		return false
	}
	if user == nil {
		if s.bypassAuth {
			return false
		}
		writeError(w, http.StatusUnauthorized, "must be logged in")
		return true
	}
	if r2.CanAccess(user.UUID, user.Username) {
		return false
	}
	writeError(w, http.StatusForbidden, "room password required")
	return true
}

func (s *Server) handleRoomAccess(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}
	hasPassword := r2.HasPassword()
	unlocked := !hasPassword
	if hasPassword && user != nil {
		unlocked = r2.CanAccess(user.UUID, user.Username)
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"name":         r2.Name,
		"has_password": hasPassword,
		"unlocked":     unlocked,
	})
}

func (s *Server) handleUnlockRoom(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		var req UnlockRoomRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if user == nil {
			writeError(w, http.StatusUnauthorized, "must be logged in")
			return
		}
		if !r2.CheckPassword(req.Password) {
			writeError(w, http.StatusForbidden, "incorrect room password")
			return
		}
		r2.GrantAccess(user.UUID)
		r2.Touch()
		writeJSON(w, http.StatusOK, map[string]string{"message": "room unlocked"})
	})(w, r)
}

func (s *Server) handleCreate(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can reset the game")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req CreateGameRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil && r.ContentLength > 0 {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.SmallBlind <= 0 {
			req.SmallBlind = 50
		}
		if req.BigBlind <= 0 {
			req.BigBlind = 100
		}
		if req.BigBlind < req.SmallBlind {
			writeError(w, http.StatusBadRequest, "big blind must be greater than or equal to small blind")
			return
		}
		s.cancelAutoDeal(r2)
		r2.Sg.Lock()
		r2.Sg.GetGame().Reset(req.SmallBlind, req.BigBlind)
		r2.Sg.SetActionDeadline(0)
		r2.Sg.Unlock()
		r2.Touch()

		writeJSON(w, http.StatusOK, map[string]string{"message": "game created successfully"})
		s.broadcast(r2)
	})(w, r)
}

func (s *Server) handleAddPlayer(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	req := AddPlayerRequest{}
	_ = json.NewDecoder(r.Body).Decode(&req)

	seatVal := -1
	if req.Seat != nil {
		seatVal = *req.Seat
	}

	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		slog.Error("getAuthenticatedUser failed", "handler", "handleAddPlayer", "err", err)
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}

	if user == nil && req.UUID != "" && s.bypassAuth {
		user, err = store.GetUserByUUID(s.db, req.UUID)
		if err != nil {
			slog.Error("GetUserByUUID failed", "handler", "handleAddPlayer", "uuid", req.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "database error")
			return
		}
	}

	if user == nil {
		writeError(w, http.StatusUnauthorized, "invalid session user")
		return
	}
	if s.denyRoomAccess(w, r2, user) {
		return
	}

	r2.Sg.Lock()
	if len(r2.Sg.GetGame().Players) >= r2.MaxPlayers {
		r2.Sg.Unlock()
		writeError(w, http.StatusBadRequest, fmt.Sprintf("room is full (max %d players)", r2.MaxPlayers))
		return
	}
	playerChips := user.Chips
	if r2.StartingChips > 0 {
		playerChips = r2.StartingChips
	}
	err = r2.Sg.GetGame().AddPlayer(user.UUID, user.Username, playerChips, seatVal)
	r2.Sg.Unlock()

	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if r2.StartingChips == 0 {
		maxRebuys := r2.MaxRebuys
		if maxRebuys <= 0 {
			maxRebuys = 3
		}
		if errDb := store.ResetUserRebuys(s.db, user.UUID, maxRebuys); errDb != nil {
			slog.Error("failed to reset player rebuys on table join", "uuid", user.UUID, "err", errDb)
		}
	}
	r2.Touch()

	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"id":    user.UUID,
		"name":  user.Username,
		"chips": playerChips,
	})
	s.broadcast(r2)
}

func (s *Server) startHand(r2 *room.Room) (types.GameStateResponse, error) {
	s.cancelAutoDeal(r2)

	var startMsg string
	var chipUpdates map[string]int
	var completedHand *game.CompletedHand
	r2.Sg.Lock()
	g := r2.Sg.GetGame()
	err := g.Start()
	if err == nil {
		r2.Sg.UpdateHandEvaluations()
		startMsg = fmt.Sprintf("Hand #%d started. Blinds are %d/%d.", g.HandCount, g.SmallBlind, g.BigBlind)
		if g.Phase == game.PhaseWaiting {
			r2.Sg.CheckRecordHandHistoryLocked()
			completedHand = g.ConsumeCompletedHand()
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
		}
	}
	r2.Sg.Unlock()

	if err != nil {
		return types.GameStateResponse{}, err
	}

	s.persistCompletedHand(r2, completedHand)

	if r2.StartingChips == 0 {
		s.flushChipsAsync(chipUpdates)
	}

	if startMsg != "" {
		r2.Sg.AddSystemMessage(startMsg)
	}
	r2.Touch()

	s.autoVoteBotsForRIT(r2)
	status := r2.Sg.GetStatus("", r2.Wsm.GetObserverCount(), r2.StartingChips)

	s.broadcast(r2)
	s.resetTimer(r2)
	return status, nil
}

func (s *Server) handleStart(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can start the game")
			return
		}

		status, err := s.startHand(r2)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, status)
	})(w, r)
}

func (s *Server) handleSetAutoDeal(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can change auto-deal")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req AutoDealRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		r2.Sg.SetAutoDeal(req.Enabled)
		r2.Touch()
		if req.Enabled {
			s.scheduleAutoDeal(r2)
		} else {
			s.cancelAutoDeal(r2)
		}
		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]bool{"auto_deal": req.Enabled})
	})(w, r)
}

func (s *Server) handleUpdateRoomPassword(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can change the room password")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req UpdateRoomPasswordRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		hash := ""
		if req.Password != "" {
			if len(req.Password) < room.MinRoomPasswordLen || len(req.Password) > room.MaxRoomPasswordLen {
				writeError(w, http.StatusBadRequest, fmt.Sprintf("room password must be %d-%d characters", room.MinRoomPasswordLen, room.MaxRoomPasswordLen))
				return
			}
			h, err := room.HashRoomPassword(req.Password)
			if err != nil {
				slog.Error("failed to hash room password", "err", err)
				writeError(w, http.StatusInternalServerError, "failed to update room password")
				return
			}
			hash = h
		}

		r2.Sg.RLock()
		seatedIDs := make([]string, 0, len(r2.Sg.GetGame().Players))
		for _, p := range r2.Sg.GetGame().Players {
			seatedIDs = append(seatedIDs, p.ID)
		}
		r2.Sg.RUnlock()

		r2.SetPasswordHash(hash, seatedIDs)
		s.rm.UpdateRoomInRedis(r2)
		if hash != "" {
			r2.Sg.AddSystemMessage("Room password updated.")
		} else {
			r2.Sg.AddSystemMessage("Room password removed.")
		}
		r2.Touch()
		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]bool{"has_password": r2.HasPassword()})
	})(w, r)
}

func (s *Server) handleCloseRoom(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can close the room")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		s.rm.DeleteRoom(r2.ID)
		writeJSON(w, http.StatusOK, map[string]string{"message": "room closed"})
	})(w, r)
}

func (s *Server) handleRabbitHunt(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		r2.Sg.Lock()
		g := r2.Sg.GetGame()
		if user != nil {
			seated := false
			for _, p := range g.Players {
				if p.ID == user.UUID {
					seated = true
					break
				}
			}
			if !seated {
				r2.Sg.Unlock()
				writeError(w, http.StatusForbidden, "must be seated to rabbit hunt")
				return
			}
		}
		cards, err := g.RabbitHunt()
		r2.Sg.Unlock()
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		name := "Someone"
		if user != nil {
			name = user.Username
		}
		r2.Sg.AddSystemMessage(fmt.Sprintf("%s hunted the rabbit.", name))
		r2.Touch()
		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]interface{}{"rabbit_board": cards})
	})(w, r)
}

func (s *Server) handleRematch(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can start a rematch")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		if r2.StartingChips <= 0 {
			writeError(w, http.StatusBadRequest, "rematch is only available in tournament mode")
			return
		}
		s.cancelAutoDeal(r2)
		r2.Sg.Lock()
		g := r2.Sg.GetGame()
		if g.Phase != game.PhaseWaiting {
			r2.Sg.Unlock()
			writeError(w, http.StatusBadRequest, "cannot rematch while a hand is active")
			return
		}
		sb := r2.InitialSmallBlind
		bb := r2.InitialBigBlind
		if sb <= 0 {
			sb = 50
		}
		if bb <= 0 {
			bb = 100
		}
		maxRebuys := r2.MaxRebuys
		if maxRebuys <= 0 {
			maxRebuys = 3
		}
		g.Rematch(sb, bb, r2.StartingChips, maxRebuys)
		r2.Mu.Lock()
		initialAnte := r2.InitialAnte
		anteMode := r2.AnteMode
		r2.Mu.Unlock()
		if anteMode == "bba" && initialAnte <= 0 {
			initialAnte = bb
		}
		g.Ante = initialAnte
		r2.Sg.SetActionDeadline(0)
		r2.Sg.Unlock()

		r2.Sg.AddSystemMessage("Tournament rematch — all stacks reset.")
		r2.Touch()
		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]string{"message": "rematch ready"})
	})(w, r)
}

func (s *Server) handleTransferHost(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can transfer host")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req TransferHostRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		targetID := strings.TrimSpace(req.TargetUUID)
		if targetID == "" {
			writeError(w, http.StatusBadRequest, "target_uuid is required")
			return
		}
		if user != nil && targetID == user.UUID {
			writeError(w, http.StatusBadRequest, "you are already the host")
			return
		}

		var target *room.ConnectedClient
		for _, c := range r2.Wsm.ConnectedClients() {
			if c.PlayerID == targetID {
				cc := c
				target = &cc
				break
			}
		}
		if target == nil {
			writeError(w, http.StatusBadRequest, "target player is not connected")
			return
		}
		if s.isBotClient(r2, target.PlayerID, target.Username) {
			writeError(w, http.StatusBadRequest, "cannot transfer host to a bot")
			return
		}

		r2.SetCreator(target.PlayerID)
		s.rm.UpdateRoomInRedis(r2)
		r2.Sg.AddSystemMessage(fmt.Sprintf("Host transferred to %s.", target.Username))
		r2.Touch()
		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]string{
			"creator_id":   target.PlayerID,
			"creator_name": target.Username,
		})
	})(w, r)
}

func (s *Server) collectWinnersLocked(g *game.Game) []types.WinnerStatus {
	if len(g.LastWinners) == 0 {
		return nil
	}
	out := make([]types.WinnerStatus, len(g.LastWinners))
	for i, w := range g.LastWinners {
		ws := types.WinnerStatus{
			PlayerName: w.Player.Name,
			Amount:     w.Amount,
			Board:      w.Board,
		}
		if len(w.Hand.Cards) > 0 {
			ws.HandRank = w.Hand.Description()
		}
		out[i] = ws
	}
	return out
}

func (s *Server) autoVoteBotsForRIT(r2 *room.Room) {
	var (
		resolved        bool
		completedHand   *game.CompletedHand
		chipUpdates     map[string]int
		showdownWinners []types.WinnerStatus
		twice           bool
	)
	r2.Sg.Lock()
	g := r2.Sg.GetGame()
	if g.RunItTwicePending {
		eligibleCopy := append([]string(nil), g.RunItTwiceEligible...)
		for _, id := range eligibleCopy {
			var name string
			for _, p := range g.Players {
				if p.ID == id {
					name = p.Name
					break
				}
			}
			if s.isBotClient(r2, id, name) {
				done, err := g.VoteRunItTwice(id, false)
				if err == nil && done {
					resolved = true
					twice = g.RunItTwiceActive
					r2.Sg.UpdateHandEvaluations()
					r2.Sg.CheckRecordHandHistoryLocked()
					completedHand = g.ConsumeCompletedHand()
					chipUpdates = make(map[string]int, len(g.Players))
					for _, p := range g.Players {
						chipUpdates[p.ID] = p.Chips
					}
					showdownWinners = s.collectWinnersLocked(g)
					break
				}
			}
		}
	}
	r2.Sg.Unlock()

	if !resolved {
		return
	}
	s.persistCompletedHand(r2, completedHand)
	if r2.StartingChips == 0 {
		s.flushChipsAsync(chipUpdates)
	}
	if twice {
		r2.Sg.AddSystemMessage("Running it twice!")
	} else {
		r2.Sg.AddSystemMessage("Running it once.")
	}
	for _, w := range showdownWinners {
		boardTag := ""
		if w.Board > 0 {
			boardTag = fmt.Sprintf(" [Board %d]", w.Board)
		}
		desc := ""
		if w.HandRank != "" {
			desc = fmt.Sprintf(" with %s", w.HandRank)
		}
		r2.Sg.AddSystemMessage(fmt.Sprintf("%s won %d chips%s%s.", w.PlayerName, w.Amount, desc, boardTag))
	}
}

func (s *Server) handleRunItTwiceVote(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req RunItTwiceVoteRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		playerID := ""
		if user != nil {
			playerID = user.UUID
		}
		if playerID == "" {
			writeError(w, http.StatusUnauthorized, "must be logged in")
			return
		}

		var (
			resolved        bool
			twice           bool
			completedHand   *game.CompletedHand
			chipUpdates     map[string]int
			showdownWinners []types.WinnerStatus
		)
		r2.Sg.Lock()
		g := r2.Sg.GetGame()
		done, err := g.VoteRunItTwice(playerID, req.Agree)
		if err == nil && done {
			resolved = true
			twice = g.RunItTwiceActive
			r2.Sg.UpdateHandEvaluations()
			r2.Sg.CheckRecordHandHistoryLocked()
			completedHand = g.ConsumeCompletedHand()
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
			showdownWinners = s.collectWinnersLocked(g)
		}
		r2.Sg.Unlock()

		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}

		if resolved {
			s.persistCompletedHand(r2, completedHand)
			if r2.StartingChips == 0 {
				s.flushChipsAsync(chipUpdates)
			}
			if twice {
				r2.Sg.AddSystemMessage("Running it twice!")
			} else {
				r2.Sg.AddSystemMessage("Running it once.")
			}
			for _, sw := range showdownWinners {
				boardTag := ""
				if sw.Board > 0 {
					boardTag = fmt.Sprintf(" [Board %d]", sw.Board)
				}
				desc := ""
				if sw.HandRank != "" {
					desc = fmt.Sprintf(" with %s", sw.HandRank)
				}
				r2.Sg.AddSystemMessage(fmt.Sprintf("%s won %d chips%s%s.", sw.PlayerName, sw.Amount, desc, boardTag))
			}
		}

		r2.Touch()
		status := r2.Sg.GetStatus(playerID, r2.Wsm.GetObserverCount(), r2.StartingChips)
		writeJSON(w, http.StatusOK, status)
		s.broadcast(r2)
		s.resetTimer(r2)
	})(w, r)
}

func (s *Server) handleAct(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	var req ActRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		slog.Error("getAuthenticatedUser failed", "handler", "handleAct", "err", err)
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}

	var playerID string
	if user != nil {
		playerID = user.UUID
	} else if s.bypassAuth {
		playerID = req.PlayerID
	}

	if playerID == "" {
		writeError(w, http.StatusUnauthorized, "must be logged in")
		return
	}

	action, err := parseAction(req.Action)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var actMsg string
	var showdownWinners []types.WinnerStatus
	var chipUpdates map[string]int
	var completedHand *game.CompletedHand
	r2.Sg.Lock()
	var playerName string
	var toCall int
	g := r2.Sg.GetGame()
	for _, p := range g.Players {
		if p.ID == playerID {
			playerName = p.Name
			toCall = g.CurrentBet - p.Bet
			break
		}
	}

	err = g.Act(playerID, action, req.Amount)
	if err == nil {
		r2.Sg.UpdateHandEvaluations()
		r2.Sg.CheckRecordHandHistoryLocked()
		completedHand = g.ConsumeCompletedHand()

		switch action {
		case game.ActionFold:
			actMsg = fmt.Sprintf("%s folded.", playerName)
		case game.ActionCheck:
			actMsg = fmt.Sprintf("%s checked.", playerName)
		case game.ActionCall:
			actMsg = fmt.Sprintf("%s called %d.", playerName, toCall)
		case game.ActionRaise:
			actMsg = fmt.Sprintf("%s raised to %d.", playerName, req.Amount)
		case game.ActionAllIn:
			actMsg = fmt.Sprintf("%s went All-In.", playerName)
		}

		if g.Phase == game.PhaseWaiting {
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
			if len(g.LastWinners) > 0 {
				showdownWinners = make([]types.WinnerStatus, len(g.LastWinners))
				for i, w := range g.LastWinners {
					ws := types.WinnerStatus{
						PlayerName: w.Player.Name,
						Amount:     w.Amount,
					}
					if len(w.Hand.Cards) > 0 {
						ws.HandRank = w.Hand.Description()
					}
					showdownWinners[i] = ws
				}
			}
		}
	}
	r2.Sg.Unlock()

	s.persistCompletedHand(r2, completedHand)

	var status types.GameStateResponse
	if err == nil {
		status = r2.Sg.GetStatus(playerID, r2.Wsm.GetObserverCount(), r2.StartingChips)
	}

	if r2.StartingChips == 0 {
		s.flushChipsAsync(chipUpdates)
	}

	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if actMsg != "" {
		r2.Sg.AddSystemMessage(actMsg)
	}
	s.autoVoteBotsForRIT(r2)
	if err == nil {
		status = r2.Sg.GetStatus(playerID, r2.Wsm.GetObserverCount(), r2.StartingChips)
	}
	r2.Touch()
	for _, w := range showdownWinners {
		desc := ""
		if w.HandRank != "" {
			desc = fmt.Sprintf(" with %s", w.HandRank)
		}
		r2.Sg.AddSystemMessage(fmt.Sprintf("%s won %d chips%s.", w.PlayerName, w.Amount, desc))
	}

	writeJSON(w, http.StatusOK, status)
	s.broadcast(r2)
	s.resetTimer(r2)
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	user, _ := s.getAuthenticatedUser(r)
	if s.denyRoomAccess(w, r2, user) {
		return
	}
	playerID := ""
	if user != nil {
		playerID = user.UUID
	}

	writeJSON(w, http.StatusOK, r2.Sg.GetStatus(playerID, r2.Wsm.GetObserverCount(), r2.StartingChips))
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}
	if user == nil && !s.bypassAuth {
		writeError(w, http.StatusUnauthorized, "session invalid")
		return
	}
	if s.denyRoomAccess(w, r2, user) {
		return
	}

	playerID := ""
	username := "observer"
	if user != nil {
		playerID = user.UUID
		username = user.Username
	}

	r2.Wsm.DisconnectPlayer(playerID)

	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(512)
	_ = conn.SetReadDeadline(time.Now().Add(pongWait))
	conn.SetPongHandler(func(string) error {
		_ = conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	client := room.NewWsClient(conn, playerID, username)
	initialState := r2.Sg.GetStatus(playerID, r2.Wsm.GetObserverCount(), r2.StartingChips)
	initialState.Observers = r2.Wsm.GetObserverNames()
	client.TrySend(initialState)
	s.registerClient(r2, client)
	r2.Touch()

	go s.writePump(r2, client)
	go s.readPump(r2, client)
}

func (s *Server) handleSit(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	var req SitRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		slog.Error("getAuthenticatedUser failed", "handler", "handleSit", "err", err)
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	if s.denyRoomAccess(w, r2, user) {
		return
	}

	r2.Sg.Lock()
	var sitErr error
	var completedHand *game.CompletedHand
	g := r2.Sg.GetGame()
	switch req.Action {
	case "in":
		sitErr = g.SitIn(user.UUID)
	case "out":
		sitErr = g.SitOut(user.UUID)
	default:
		r2.Sg.Unlock()
		writeError(w, http.StatusBadRequest, "invalid sit action (must be 'in' or 'out')")
		return
	}

	if sitErr != nil {
		r2.Sg.Unlock()
		writeError(w, http.StatusBadRequest, sitErr.Error())
		return
	}

	r2.Sg.UpdateHandEvaluations()
	r2.Sg.CheckRecordHandHistoryLocked()
	completedHand = g.ConsumeCompletedHand()
	r2.Sg.Unlock()

	s.persistCompletedHand(r2, completedHand)

	var msg string
	if req.Action == "in" {
		msg = fmt.Sprintf("%s sat back in.", user.Username)
	} else {
		msg = fmt.Sprintf("%s is sitting out.", user.Username)
	}
	r2.Sg.AddSystemMessage(msg)
	r2.Touch()

	writeJSON(w, http.StatusOK, map[string]string{"message": fmt.Sprintf("successfully sat %s", req.Action)})
	s.broadcast(r2)
	s.resetTimer(r2)
}

func (s *Server) handleStand(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	user, err := s.getAuthenticatedUser(r)
	if err != nil {
		slog.Error("getAuthenticatedUser failed", "handler", "handleStand", "err", err)
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}
	if user == nil {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}

	var req struct {
		UUID string `json:"uuid"`
	}
	if r.ContentLength > 0 {
		_ = json.NewDecoder(r.Body).Decode(&req)
	}

	targetUUID := user.UUID
	isKick := false
	if req.UUID != "" {
		creatorID := r2.GetCreatorID()
		if creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can kick players")
			return
		}
		targetUUID = req.UUID
		isKick = true
	}

	var finalChips int
	var chipUpdates map[string]int
	r2.Sg.Lock()
	g := r2.Sg.GetGame()
	wasActiveHand := g.Phase != game.PhaseWaiting

	var targetPlayer *game.Player
	var targetName string
	for _, p := range g.Players {
		if p.ID == targetUUID {
			targetPlayer = p
			targetName = p.Name
			break
		}
	}

	if targetPlayer == nil {
		r2.Sg.Unlock()
		writeError(w, http.StatusBadRequest, "player is not seated at this table")
		return
	}

	standErr := g.RemovePlayer(targetUUID)
	if standErr == nil {
		finalChips = targetPlayer.Chips
		if wasActiveHand && g.Phase == game.PhaseWaiting {
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
		}
	}
	r2.Sg.UpdateHandEvaluations()
	r2.Sg.CheckRecordHandHistoryLocked()
	completedHand := g.ConsumeCompletedHand()
	r2.Sg.Unlock()

	if standErr != nil {
		writeError(w, http.StatusBadRequest, standErr.Error())
		return
	}

	s.persistCompletedHand(r2, completedHand)

	r2.Wsm.DisconnectPlayer(targetUUID)
	s.stopBotByNameAsync(r2.ID, targetName)

	if r2.StartingChips == 0 {
		if errDb := s.updateUserChips(targetUUID, finalChips); errDb != nil {
			slog.Error("failed to update user chips on stand up/kick", "uuid", targetUUID, "err", errDb)
		}
		s.flushChipsAsync(chipUpdates)
	}

	if isKick {
		r2.Sg.AddSystemMessage(fmt.Sprintf("%s was kicked from the table.", targetName))
	} else {
		r2.Sg.AddSystemMessage(fmt.Sprintf("%s stood up and left the table.", targetName))
	}
	r2.Touch()

	writeJSON(w, http.StatusOK, map[string]string{"message": "successfully stood up"})
	s.broadcast(r2)
	s.resetTimer(r2)
}

func (s *Server) handleUpdateBlinds(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can update blinds")
			return
		}
		if s.denyRoomAccess(w, r2, user) {
			return
		}
		var req UpdateBlindsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}
		if req.SmallBlind <= 0 || req.BigBlind <= 0 {
			writeError(w, http.StatusBadRequest, "blinds must be greater than zero")
			return
		}
		if req.BigBlind < req.SmallBlind {
			writeError(w, http.StatusBadRequest, "big blind must be greater than or equal to small blind")
			return
		}

		r2.Sg.Lock()
		g := r2.Sg.GetGame()
		g.SmallBlind = req.SmallBlind
		g.BigBlind = req.BigBlind
		r2.Sg.Unlock()
		r2.Touch()

		writeJSON(w, http.StatusOK, map[string]string{"message": "blinds updated successfully"})
		s.broadcast(r2)
	})(w, r)
}

func (s *Server) handleShowCards(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		var req struct {
			Show bool `json:"show"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid request body")
			return
		}

		r2.Sg.Lock()
		g := r2.Sg.GetGame()
		err := g.ExposeCards(user.UUID, req.Show)
		if err != nil {
			r2.Sg.Unlock()
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		r2.Sg.Unlock()
		r2.Touch()

		s.broadcast(r2)
		writeJSON(w, http.StatusOK, map[string]string{"message": "card exposure updated successfully"})
	})(w, r)
}
