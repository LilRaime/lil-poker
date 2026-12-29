package api

import (
	"bytes"
	"encoding/csv"
	"fmt"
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

func parseDashboardFilters(r *http.Request) (mode, period, opponent, errMsg string) {
	mode = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("mode")))
	if mode == "" {
		mode = "all"
	}
	switch mode {
	case "all", "cash", "tournament":
	default:
		return "", "", "", "invalid mode filter (must be 'all', 'cash', or 'tournament')"
	}

	period = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("period")))
	if period == "" {
		period = "all"
	}
	switch period {
	case "all", "24h", "7d", "30d":
	default:
		return "", "", "", "invalid period filter (must be 'all', '24h', '7d', or '30d')"
	}

	opponent = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("opponent")))
	if opponent == "" {
		opponent = "all"
	}
	switch opponent {
	case "all", "humans", "bots":
	default:
		return "", "", "", "invalid opponent filter (must be 'all', 'humans', or 'bots')"
	}

	return mode, period, opponent, ""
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

		mode, period, opponent, filterErr := parseDashboardFilters(r)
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

		resp, err := store.GetDashboard(s.db, targetUser, mode, period, opponent, historyLimit)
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

		mode, period, opponent, filterErr := parseDashboardFilters(r)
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

		resp, err := store.GetDashboardHands(s.db, targetUser.UUID, mode, period, opponent, limit, offset)
		if err != nil {
			slog.Error("GetDashboardHands failed", "uuid", targetUser.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "failed to load hand history")
			return
		}

		writeJSON(w, http.StatusOK, resp)
	})(w, r)
}

func (s *Server) handleDashboardHandDetail(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		targetUser, errStatus, errMsg := s.resolveDashboardUser(r, user)
		if errStatus != 0 {
			writeError(w, errStatus, errMsg)
			return
		}

		handID, err := strconv.ParseInt(strings.TrimSpace(r.PathValue("id")), 10, 64)
		if err != nil || handID <= 0 {
			writeError(w, http.StatusBadRequest, "invalid hand id")
			return
		}

		replay, err := store.GetHandReplay(s.db, handID, targetUser.UUID)
		if err != nil {
			slog.Error("GetHandReplay failed", "hand_id", handID, "uuid", targetUser.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "failed to load hand replay")
			return
		}
		if replay == nil {
			writeError(w, http.StatusNotFound, "hand not found")
			return
		}

		writeJSON(w, http.StatusOK, replay)
	})(w, r)
}

func (s *Server) handleDashboardExport(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		targetUser, errStatus, errMsg := s.resolveDashboardUser(r, user)
		if errStatus != 0 {
			writeError(w, errStatus, errMsg)
			return
		}

		mode, period, opponent, filterErr := parseDashboardFilters(r)
		if filterErr != "" {
			writeError(w, http.StatusBadRequest, filterErr)
			return
		}

		format := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("format")))
		if format == "" {
			format = "csv"
		}
		if format != "csv" && format != "txt" {
			writeError(w, http.StatusBadRequest, "invalid export format (must be 'csv' or 'txt')")
			return
		}

		resp, err := store.GetDashboardHands(s.db, targetUser.UUID, mode, period, opponent, 1000, 0)
		if err != nil {
			slog.Error("GetDashboardHands export failed", "uuid", targetUser.UUID, "err", err)
			writeError(w, http.StatusInternalServerError, "failed to export hand history")
			return
		}

		if format == "csv" {
			var buf bytes.Buffer
			cw := csv.NewWriter(&buf)
			_ = cw.Write([]string{
				"hand_id", "played_at", "room_id", "hand_num", "mode", "blinds",
				"position", "hole_cards", "board", "reached_phase", "folded_phase",
				"hand_rank", "invested", "won", "net_chips", "net_bb",
			})
			for _, h := range resp.Hands {
				_ = cw.Write([]string{
					strconv.FormatInt(h.HandID, 10),
					h.PlayedAt,
					h.RoomID,
					strconv.Itoa(h.HandNum),
					h.GameMode,
					fmt.Sprintf("%d/%d", h.SmallBlind, h.BigBlind),
					h.Position,
					strings.Join(h.HoleCards, " "),
					strings.Join(h.Board, " "),
					h.ReachedPhase,
					h.FoldedPhase,
					h.HandRank,
					strconv.Itoa(h.InvestedChips),
					strconv.Itoa(h.WonChips),
					strconv.Itoa(h.NetChips),
					strconv.FormatFloat(h.NetBB, 'f', 2, 64),
				})
			}
			cw.Flush()
			w.Header().Set("Content-Type", "text/csv; charset=utf-8")
			w.Header().Set("Content-Disposition", `attachment; filename="lil-poker-hands.csv"`)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(buf.Bytes())
			return
		}

		var sb strings.Builder
		for _, h := range resp.Hands {
			fmt.Fprintf(&sb, "Lil-Poker Hand #%d (ID %d) — %s Hold'em %d/%d — %s\n",
				h.HandNum, h.HandID, strings.ToUpper(h.GameMode), h.SmallBlind, h.BigBlind, h.PlayedAt)
			fmt.Fprintf(&sb, "Table '%s' | Hero: %s [%s]\n",
				h.RoomID, targetUser.Username, h.Position)
			if len(h.HoleCards) > 0 {
				fmt.Fprintf(&sb, "Dealt to %s [%s]\n", targetUser.Username, strings.Join(h.HoleCards, " "))
			}
			if len(h.Board) > 0 {
				fmt.Fprintf(&sb, "Board [%s]\n", strings.Join(h.Board, " "))
			}
			outcome := fmt.Sprintf("reached %s", h.ReachedPhase)
			if h.HandRank != "" {
				outcome = h.HandRank
			} else if h.FoldedPhase != "" {
				outcome = "folded " + h.FoldedPhase
			}
			fmt.Fprintf(&sb, "Summary: %s | invested %d | won %d | net %+d (%+.2f BB)\n\n",
				outcome, h.InvestedChips, h.WonChips, h.NetChips, h.NetBB)
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="lil-poker-hands.txt"`)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sb.String()))
	})(w, r)
}

func (s *Server) handleLeaderboard(w http.ResponseWriter, r *http.Request) {
	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		if user == nil && !s.bypassAuth {
			writeError(w, http.StatusUnauthorized, "must be logged in")
			return
		}
		mode, period, opponent, filterErr := parseDashboardFilters(r)
		if filterErr != "" {
			writeError(w, http.StatusBadRequest, filterErr)
			return
		}
		sortBy := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("sort")))
		if sortBy == "" {
			sortBy = "bb_per_100"
		}
		switch sortBy {
		case "bb_per_100", "net_chips", "chips", "hands_played":
		default:
			writeError(w, http.StatusBadRequest, "invalid sort filter (must be 'bb_per_100', 'net_chips', 'chips', or 'hands_played')")
			return
		}
		limit := 50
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
		includeBots := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("include_bots")), "true")

		resp, err := store.GetLeaderboard(s.db, mode, period, opponent, sortBy, limit, includeBots)
		if err != nil {
			slog.Error("GetLeaderboard failed", "err", err)
			writeError(w, http.StatusInternalServerError, "failed to load leaderboard")
			return
		}

		writeJSON(w, http.StatusOK, resp)
	})(w, r)
}
