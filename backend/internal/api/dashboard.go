package api

import (
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"lil-poker/internal/game"
	"lil-poker/internal/room"
	"lil-poker/internal/store"
)

func (s *Server) persistCompletedHand(r *room.Room, h *game.CompletedHand) {
	if s.db == nil || h == nil {
		return
	}
	gameMode := "cash"
	if r != nil && r.StartingChips > 0 {
		gameMode = "tournament"
	}
	roomID := ""
	if r != nil {
		roomID = r.ID
	}
	if err := store.RecordCompletedHand(s.db, roomID, gameMode, h); err != nil {
		slog.Error("failed to persist completed hand stats", "room_id", roomID, "hand_num", h.HandNum, "err", err)
	}
}

func parseDashboardFilters(r *http.Request) (mode, period, errMsg string) {
	mode = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("mode")))
	if mode == "" {
		mode = "all"
	}
	switch mode {
	case "all", "cash", "tournament":
	default:
		return "", "", "invalid mode filter (must be 'all', 'cash', or 'tournament')"
	}

	period = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("period")))
	if period == "" {
		period = "all"
	}
	switch period {
	case "all", "24h", "7d", "30d":
	default:
		return "", "", "invalid period filter (must be 'all', '24h', '7d', or '30d')"
	}

	return mode, period, ""
}

func (s *Server) resolveDashboardUser(r *http.Request, user *store.User) (*store.User, int, string) {
	if user != nil {
		return user, 0, ""
	}
	if s.bypassAuth {
		uuidStr := strings.TrimSpace(r.URL.Query().Get("uuid"))
		if uuidStr == "" {
			return nil, http.StatusBadRequest, "uuid query parameter is required when auth is bypassed"
		}
		u, err := store.GetUserByUUID(s.db, uuidStr)
		if err != nil {
			slog.Error("GetUserByUUID failed in dashboard", "uuid", uuidStr, "err", err)
			return nil, http.StatusInternalServerError, "database error"
		}
		if u == nil {
			return nil, http.StatusNotFound, "user not found"
		}
		return u, 0, ""
	}
	return nil, http.StatusUnauthorized, "must be logged in"
}

func (s *Server) handleDashboard(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		targetUser, errStatus, errMsg := s.resolveDashboardUser(r, user)
		if errStatus != 0 {
			writeError(w, errStatus, errMsg)
			return
		}

		mode, period, filterErr := parseDashboardFilters(r)
		if filterErr != "" {
			writeError(w, http.StatusBadRequest, filterErr)
			return
		}

		historyLimit := 50
		if raw := strings.TrimSpace(r.URL.Query().Get("history_limit")); raw != "" {
			parsed, err := strconv.Atoi(raw)
			if err != nil || parsed <= 0 {
				writeError(w, http.StatusBadRequest, "invalid history_limit")
				return
			}
			if parsed > 200 {
				parsed = 200
			}
			historyLimit = parsed
		}

		resp, err := store.GetDashboard(s.db, targetUser, mode, period, historyLimit)
		if err != nil {
			slog.Error("GetDashboard failed", "uuid", targetUser.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "failed to load dashboard stats")
			return
		}

		writeJSON(w, http.StatusOK, resp)
	})(w, r)
}

func (s *Server) handleDashboardHands(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		targetUser, errStatus, errMsg := s.resolveDashboardUser(r, user)
		if errStatus != 0 {
			writeError(w, errStatus, errMsg)
			return
		}

		mode, period, filterErr := parseDashboardFilters(r)
		if filterErr != "" {
			writeError(w, http.StatusBadRequest, filterErr)
			return
		}

		limit := 20
		if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
			parsed, err := strconv.Atoi(raw)
			if err != nil || parsed <= 0 {
				writeError(w, http.StatusBadRequest, "invalid limit")
				return
			}
			if parsed > 100 {
				parsed = 100
			}
			limit = parsed
		}

		offset := 0
		if raw := strings.TrimSpace(r.URL.Query().Get("offset")); raw != "" {
			parsed, err := strconv.Atoi(raw)
			if err != nil || parsed < 0 {
				writeError(w, http.StatusBadRequest, "invalid offset")
				return
			}
			offset = parsed
		}

		resp, err := store.GetDashboardHands(s.db, targetUser.UUID, mode, period, limit, offset)
		if err != nil {
			slog.Error("GetDashboardHands failed", "uuid", targetUser.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "failed to load hand history")
			return
		}

		writeJSON(w, http.StatusOK, resp)
	})(w, r)
}
