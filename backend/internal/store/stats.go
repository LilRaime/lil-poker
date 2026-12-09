package store

import (
	"database/sql"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"

	"lil-poker/internal/game"
	"lil-poker/internal/types"
)

type rawStreetCounts struct {
	total           int
	folds           int
	checks          int
	calls           int
	raises          int
	allIns          int
	aggressive      int
	facingBet       int
	foldsFacingBet  int
	callsFacingBet  int
	raisesFacingBet int
}

func (c *rawStreetCounts) add(o rawStreetCounts) {
	c.total += o.total
	c.folds += o.folds
	c.checks += o.checks
	c.calls += o.calls
	c.raises += o.raises
	c.allIns += o.allIns
	c.aggressive += o.aggressive
	c.facingBet += o.facingBet
	c.foldsFacingBet += o.foldsFacingBet
	c.callsFacingBet += o.callsFacingBet
	c.raisesFacingBet += o.raisesFacingBet
}

func round2(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*100) / 100
}

func pct(num, denom int) float64 {
	if denom <= 0 {
		return 0
	}
	return round2(float64(num) * 100.0 / float64(denom))
}

func aggressionFactor(aggressive, calls int) float64 {
	if calls > 0 {
		return round2(float64(aggressive) / float64(calls))
	}
	return float64(aggressive)
}

func buildStreetActionStats(c rawStreetCounts) types.StreetActionStats {
	return types.StreetActionStats{
		TotalActions:      c.total,
		Folds:             c.folds,
		FoldPct:           pct(c.folds, c.total),
		Checks:            c.checks,
		CheckPct:          pct(c.checks, c.total),
		Calls:             c.calls,
		CallPct:           pct(c.calls, c.total),
		Raises:            c.raises,
		RaisePct:          pct(c.raises, c.total),
		AllIns:            c.allIns,
		AllInPct:          pct(c.allIns, c.total),
		FacingBetCount:    c.facingBet,
		FoldToBetPct:      pct(c.foldsFacingBet, c.facingBet),
		CallToBetPct:      pct(c.callsFacingBet, c.facingBet),
		RaiseToBetPct:     pct(c.raisesFacingBet, c.facingBet),
		AggressionFactor:  aggressionFactor(c.aggressive, c.calls),
		AggressionFreqPct: pct(c.aggressive, c.total),
	}
}

func periodCutoff(period string, now time.Time) (*time.Time, error) {
	switch period {
	case "", "all":
		return nil, nil
	case "24h":
		t := now.Add(-24 * time.Hour)
		return &t, nil
	case "7d":
		t := now.Add(-7 * 24 * time.Hour)
		return &t, nil
	case "30d":
		t := now.Add(-30 * 24 * time.Hour)
		return &t, nil
	default:
		return nil, fmt.Errorf("invalid period filter: %s", period)
	}
}

func buildStatsWhere(alias, userID, mode string, since *time.Time) (string, []interface{}) {
	clauses := []string{fmt.Sprintf("%suser_id = $1", alias)}
	args := []interface{}{userID}

	if mode == "cash" || mode == "tournament" {
		args = append(args, mode)
		clauses = append(clauses, fmt.Sprintf("%sgame_mode = $%d", alias, len(args)))
	}
	if since != nil {
		args = append(args, *since)
		clauses = append(clauses, fmt.Sprintf("%splayed_at >= $%d", alias, len(args)))
	}

	return "WHERE " + strings.Join(clauses, " AND "), args
}

func splitBoard(boardStr string) []string {
	if boardStr == "" {
		return make([]string, 0)
	}
	parts := strings.Split(boardStr, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func positionOrderIndex(pos string) int {
	switch pos {
	case "BTN":
		return 0
	case "SB":
		return 1
	case "BB":
		return 2
	case "UTG":
		return 3
	case "UTG+1":
		return 4
	case "MP":
		return 5
	case "HJ":
		return 6
	case "CO":
		return 7
	default:
		return 100
	}
}

func RecordCompletedHand(db *sql.DB, roomID, gameMode string, h *game.CompletedHand) error {
	if db == nil || h == nil || len(h.Players) == 0 {
		return nil
	}

	if gameMode != "tournament" {
		gameMode = "cash"
	}

	seen := make(map[string]bool, len(h.Players))
	validUUIDs := make([]string, 0, len(h.Players))
	for _, p := range h.Players {
		if seen[p.PlayerID] {
			continue
		}
		if _, err := uuid.Parse(p.PlayerID); err != nil {
			continue
		}
		seen[p.PlayerID] = true
		validUUIDs = append(validUUIDs, p.PlayerID)
	}

	if len(validUUIDs) == 0 {
		return nil
	}

	tx, err := db.Begin()
	if err != nil {
		return fmt.Errorf("begin completed hand tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	rows, err := tx.Query(`SELECT uuid::text FROM users WHERE uuid = ANY($1)`, pq.Array(validUUIDs))
	if err != nil {
		return fmt.Errorf("lookup existing users: %w", err)
	}
	existing := make(map[string]bool, len(validUUIDs))
	for rows.Next() {
		var id string
		if scanErr := rows.Scan(&id); scanErr != nil {
			_ = rows.Close()
			return fmt.Errorf("scan existing user: %w", scanErr)
		}
		existing[id] = true
	}
	if rowsErr := rows.Err(); rowsErr != nil {
		_ = rows.Close()
		return fmt.Errorf("iterate existing users: %w", rowsErr)
	}
	_ = rows.Close()

	if len(existing) == 0 {
		return nil
	}

	playedAt := h.PlayedAt
	if playedAt.IsZero() {
		playedAt = time.Now().UTC()
	}

	var handID int64
	err = tx.QueryRow(
		`INSERT INTO hand_records (room_id, hand_num, game_mode, small_blind, big_blind, pot_total, board, reached_phase, played_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		 RETURNING id`,
		roomID,
		h.HandNum,
		gameMode,
		h.SmallBlind,
		h.BigBlind,
		h.PotTotal,
		strings.Join(h.Board, ","),
		h.ReachedPhase,
		playedAt,
	).Scan(&handID)
	if err != nil {
		return fmt.Errorf("insert hand_records: %w", err)
	}

	handStmt, err := tx.Prepare(`
		INSERT INTO player_hand_stats (
			hand_id, user_id, game_mode, position, invested_chips, won_chips, net_chips, net_bb,
			won_hand, vpip, pfr, saw_flop, saw_turn, saw_river, went_to_showdown, won_at_showdown,
			folded_phase, hand_rank, played_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
	`)
	if err != nil {
		return fmt.Errorf("prepare player_hand_stats insert: %w", err)
	}
	defer func() { _ = handStmt.Close() }()

	for _, p := range h.Players {
		if !existing[p.PlayerID] {
			continue
		}
		if _, err := handStmt.Exec(
			handID,
			p.PlayerID,
			gameMode,
			p.Position,
			p.InvestedChips,
			p.WonChips,
			p.NetChips,
			p.NetBB,
			p.WonHand,
			p.VPIP,
			p.PFR,
			p.SawFlop,
			p.SawTurn,
			p.SawRiver,
			p.WentToShowdown,
			p.WonAtShowdown,
			p.FoldedPhase,
			p.HandRank,
			playedAt,
		); err != nil {
			return fmt.Errorf("insert player_hand_stats for user %s: %w", p.PlayerID, err)
		}
	}

	actStmt, err := tx.Prepare(`
		INSERT INTO player_action_stats (
			hand_id, user_id, game_mode, seq, phase, action, amount, to_call,
			facing_bet, is_aggressive, pot_before, played_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
	`)
	if err != nil {
		return fmt.Errorf("prepare player_action_stats insert: %w", err)
	}
	defer func() { _ = actStmt.Close() }()

	for _, a := range h.Actions {
		if !existing[a.PlayerID] {
			continue
		}
		if _, err := actStmt.Exec(
			handID,
			a.PlayerID,
			gameMode,
			a.Seq,
			a.Phase,
			a.Action,
			a.Amount,
			a.ToCall,
			a.FacingBet,
			a.IsAggressive,
			a.PotBefore,
			playedAt,
		); err != nil {
			return fmt.Errorf("insert player_action_stats for user %s: %w", a.PlayerID, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit completed hand tx: %w", err)
	}
	return nil
}

func GetDashboard(db *sql.DB, user *User, mode, period string, historyLimit int) (*types.DashboardResponse, error) {
	if mode == "" {
		mode = "all"
	}
	if period == "" {
		period = "all"
	}
	if historyLimit <= 0 {
		historyLimit = 50
	}
	if historyLimit > 200 {
		historyLimit = 200
	}

	since, err := periodCutoff(period, time.Now().UTC())
	if err != nil {
		return nil, err
	}

	wherePlain, argsPlain := buildStatsWhere("", user.UUID, mode, since)
	whereAlias, argsAlias := buildStatsWhere("phs.", user.UUID, mode, since)

	var (
		handsPlayed       int
		handsWon          int
		netChips          int
		netBB             float64
		totalWonChips     int
		totalWinningPots  int
		totalInvested     int
		biggestPotWon     int
		vpipCount         int
		pfrCount          int
		sawFlopCount      int
		wtsdCount         int
		wsdCount          int
		wwsfCount         int
	)

	summaryQuery := fmt.Sprintf(`
		SELECT
			COUNT(*),
			COALESCE(SUM(CASE WHEN won_hand THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(net_chips), 0),
			COALESCE(SUM(net_bb), 0),
			COALESCE(SUM(won_chips), 0),
			COALESCE(SUM(CASE WHEN won_hand THEN won_chips ELSE 0 END), 0),
			COALESCE(SUM(invested_chips), 0),
			COALESCE(MAX(CASE WHEN won_hand THEN won_chips ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN vpip THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN pfr THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN saw_flop THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN went_to_showdown THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN won_at_showdown THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN saw_flop AND won_hand THEN 1 ELSE 0 END), 0)
		FROM player_hand_stats
		%s
	`, wherePlain)

	if err := db.QueryRow(summaryQuery, argsPlain...).Scan(
		&handsPlayed,
		&handsWon,
		&netChips,
		&netBB,
		&totalWonChips,
		&totalWinningPots,
		&totalInvested,
		&biggestPotWon,
		&vpipCount,
		&pfrCount,
		&sawFlopCount,
		&wtsdCount,
		&wsdCount,
		&wwsfCount,
	); err != nil {
		return nil, fmt.Errorf("query dashboard summary: %w", err)
	}

	bbPer100 := 0.0
	if handsPlayed > 0 {
		bbPer100 = round2(netBB * 100.0 / float64(handsPlayed))
	}
	avgPotWon := 0.0
	if handsWon > 0 {
		avgPotWon = round2(float64(totalWinningPots) / float64(handsWon))
	}

	summary := types.DashboardSummary{
		HandsPlayed:        handsPlayed,
		HandsWon:           handsWon,
		WinRatePct:         pct(handsWon, handsPlayed),
		NetChips:           netChips,
		NetBB:              round2(netBB),
		BBPer100:           bbPer100,
		TotalWonChips:      totalWonChips,
		TotalInvestedChips: totalInvested,
		BiggestPotWon:      biggestPotWon,
		AvgPotWon:          avgPotWon,
		VPIPPct:            pct(vpipCount, handsPlayed),
		PFRPct:             pct(pfrCount, handsPlayed),
		SawFlopPct:         pct(sawFlopCount, handsPlayed),
		WTSDPct:            pct(wtsdCount, sawFlopCount),
		WSDPct:             pct(wsdCount, wtsdCount),
		WWSFPct:            pct(wwsfCount, sawFlopCount),
	}

	streetCounts := map[string]rawStreetCounts{
		"preflop": {},
		"flop":    {},
		"turn":    {},
		"river":   {},
	}
	var overallCounts rawStreetCounts

	actionsQuery := fmt.Sprintf(`
		SELECT
			phase,
			COUNT(*),
			COALESCE(SUM(CASE WHEN action = 'fold' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN action = 'check' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN action = 'call' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN action = 'raise' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN action = 'all_in' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN is_aggressive THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN facing_bet THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN facing_bet AND action = 'fold' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN facing_bet AND (action = 'call' OR (action = 'all_in' AND NOT is_aggressive)) THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN facing_bet AND is_aggressive THEN 1 ELSE 0 END), 0)
		FROM player_action_stats
		%s
		GROUP BY phase
	`, wherePlain)

	actionRows, err := db.Query(actionsQuery, argsPlain...)
	if err != nil {
		return nil, fmt.Errorf("query dashboard actions: %w", err)
	}
	defer func() { _ = actionRows.Close() }()

	for actionRows.Next() {
		var phase string
		var c rawStreetCounts
		if err := actionRows.Scan(
			&phase,
			&c.total,
			&c.folds,
			&c.checks,
			&c.calls,
			&c.raises,
			&c.allIns,
			&c.aggressive,
			&c.facingBet,
			&c.foldsFacingBet,
			&c.callsFacingBet,
			&c.raisesFacingBet,
		); err != nil {
			return nil, fmt.Errorf("scan dashboard action row: %w", err)
		}
		if cur, ok := streetCounts[phase]; ok {
			cur.add(c)
			streetCounts[phase] = cur
		}
		overallCounts.add(c)
	}
	if err := actionRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate dashboard action rows: %w", err)
	}

	actionsOverall := buildStreetActionStats(overallCounts)
	summary.AggressionFactor = actionsOverall.AggressionFactor
	summary.AggressionFreqPct = actionsOverall.AggressionFreqPct

	streets := types.DashboardStreets{
		PreFlop: buildStreetActionStats(streetCounts["preflop"]),
		Flop:    buildStreetActionStats(streetCounts["flop"]),
		Turn:    buildStreetActionStats(streetCounts["turn"]),
		River:   buildStreetActionStats(streetCounts["river"]),
	}

	positions := make([]types.PositionStats, 0)
	posQuery := fmt.Sprintf(`
		SELECT
			position,
			COUNT(*),
			COALESCE(SUM(CASE WHEN won_hand THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(net_chips), 0),
			COALESCE(SUM(net_bb), 0),
			COALESCE(SUM(CASE WHEN vpip THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN pfr THEN 1 ELSE 0 END), 0)
		FROM player_hand_stats
		%s AND position <> ''
		GROUP BY position
	`, wherePlain)

	posRows, err := db.Query(posQuery, argsPlain...)
	if err != nil {
		return nil, fmt.Errorf("query dashboard positions: %w", err)
	}
	defer func() { _ = posRows.Close() }()

	for posRows.Next() {
		var (
			pos      string
			played   int
			won      int
			pNet     int
			pNetBB   float64
			pVPIP    int
			pPFR     int
		)
		if err := posRows.Scan(&pos, &played, &won, &pNet, &pNetBB, &pVPIP, &pPFR); err != nil {
			return nil, fmt.Errorf("scan dashboard position row: %w", err)
		}
		pBB100 := 0.0
		if played > 0 {
			pBB100 = round2(pNetBB * 100.0 / float64(played))
		}
		positions = append(positions, types.PositionStats{
			Position:    pos,
			HandsPlayed: played,
			HandsWon:    won,
			WinRatePct:  pct(won, played),
			NetChips:    pNet,
			NetBB:       round2(pNetBB),
			BBPer100:    pBB100,
			VPIPPct:     pct(pVPIP, played),
			PFRPct:      pct(pPFR, played),
		})
	}
	if err := posRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate dashboard position rows: %w", err)
	}

	sort.Slice(positions, func(i, j int) bool {
		oi := positionOrderIndex(positions[i].Position)
		oj := positionOrderIndex(positions[j].Position)
		if oi != oj {
			return oi < oj
		}
		return positions[i].Position < positions[j].Position
	})

	curveArgs := append([]interface{}{}, argsAlias...)
	curveArgs = append(curveArgs, historyLimit)
	curveQuery := fmt.Sprintf(`
		SELECT hand_id, hand_num, played_at, net_chips, cumulative_chips, net_bb, cumulative_bb
		FROM (
			SELECT
				phs.hand_id,
				hr.hand_num,
				phs.played_at,
				phs.id,
				phs.net_chips,
				SUM(phs.net_chips) OVER (ORDER BY phs.played_at ASC, phs.id ASC) AS cumulative_chips,
				phs.net_bb,
				SUM(phs.net_bb) OVER (ORDER BY phs.played_at ASC, phs.id ASC) AS cumulative_bb
			FROM player_hand_stats phs
			JOIN hand_records hr ON hr.id = phs.hand_id
			%s
		) sub
		ORDER BY played_at DESC, id DESC
		LIMIT $%d
	`, whereAlias, len(curveArgs))

	curveRows, err := db.Query(curveQuery, curveArgs...)
	if err != nil {
		return nil, fmt.Errorf("query profit curve: %w", err)
	}
	defer func() { _ = curveRows.Close() }()

	profitCurve := make([]types.ProfitCurvePoint, 0)
	for curveRows.Next() {
		var (
			handID   int64
			handNum  int
			playedAt time.Time
			pNet     int
			cumChips int
			pNetBB   float64
			cumBB    float64
		)
		if err := curveRows.Scan(&handID, &handNum, &playedAt, &pNet, &cumChips, &pNetBB, &cumBB); err != nil {
			return nil, fmt.Errorf("scan profit curve row: %w", err)
		}
		profitCurve = append(profitCurve, types.ProfitCurvePoint{
			HandID:          handID,
			HandNum:         handNum,
			PlayedAt:        playedAt.UTC().Format(time.RFC3339),
			NetChips:        pNet,
			CumulativeChips: cumChips,
			NetBB:           round2(pNetBB),
			CumulativeBB:    round2(cumBB),
		})
	}
	if err := curveRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate profit curve rows: %w", err)
	}

	for i, j := 0, len(profitCurve)-1; i < j; i, j = i+1, j-1 {
		profitCurve[i], profitCurve[j] = profitCurve[j], profitCurve[i]
	}

	recentHands, err := queryHandEntries(db, whereAlias, argsAlias, historyLimit, 0)
	if err != nil {
		return nil, err
	}

	return &types.DashboardResponse{
		User: types.DashboardUser{
			UUID:     user.UUID,
			Username: user.Username,
			Chips:    user.Chips,
		},
		Filters: types.DashboardFilters{
			Mode:   mode,
			Period: period,
		},
		Summary:        summary,
		ActionsOverall: actionsOverall,
		Streets:        streets,
		Positions:      positions,
		ProfitCurve:    profitCurve,
		RecentHands:    recentHands,
	}, nil
}

func queryHandEntries(db *sql.DB, whereAlias string, argsAlias []interface{}, limit, offset int) ([]types.DashboardHandEntry, error) {
	args := append([]interface{}{}, argsAlias...)
	args = append(args, limit, offset)
	limitIdx := len(args) - 1
	offsetIdx := len(args)

	query := fmt.Sprintf(`
		SELECT
			phs.hand_id,
			hr.room_id,
			hr.hand_num,
			hr.game_mode,
			hr.small_blind,
			hr.big_blind,
			phs.position,
			hr.board,
			hr.reached_phase,
			phs.folded_phase,
			phs.invested_chips,
			phs.won_chips,
			phs.net_chips,
			phs.net_bb,
			phs.won_hand,
			phs.went_to_showdown,
			phs.hand_rank,
			phs.played_at
		FROM player_hand_stats phs
		JOIN hand_records hr ON hr.id = phs.hand_id
		%s
		ORDER BY phs.played_at DESC, phs.id DESC
		LIMIT $%d OFFSET $%d
	`, whereAlias, limitIdx, offsetIdx)

	rows, err := db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("query hand entries: %w", err)
	}
	defer func() { _ = rows.Close() }()

	entries := make([]types.DashboardHandEntry, 0)
	for rows.Next() {
		var (
			entry    types.DashboardHandEntry
			boardStr string
			playedAt time.Time
		)
		if err := rows.Scan(
			&entry.HandID,
			&entry.RoomID,
			&entry.HandNum,
			&entry.GameMode,
			&entry.SmallBlind,
			&entry.BigBlind,
			&entry.Position,
			&boardStr,
			&entry.ReachedPhase,
			&entry.FoldedPhase,
			&entry.InvestedChips,
			&entry.WonChips,
			&entry.NetChips,
			&entry.NetBB,
			&entry.WonHand,
			&entry.WentToShowdown,
			&entry.HandRank,
			&playedAt,
		); err != nil {
			return nil, fmt.Errorf("scan hand entry row: %w", err)
		}
		entry.Board = splitBoard(boardStr)
		entry.NetBB = round2(entry.NetBB)
		entry.PlayedAt = playedAt.UTC().Format(time.RFC3339)
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate hand entries: %w", err)
	}

	return entries, nil
}

func GetDashboardHands(db *sql.DB, userUUID, mode, period string, limit, offset int) (*types.DashboardHandsResponse, error) {
	if mode == "" {
		mode = "all"
	}
	if period == "" {
		period = "all"
	}
	if limit <= 0 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}

	since, err := periodCutoff(period, time.Now().UTC())
	if err != nil {
		return nil, err
	}

	wherePlain, argsPlain := buildStatsWhere("", userUUID, mode, since)
	whereAlias, argsAlias := buildStatsWhere("phs.", userUUID, mode, since)

	var total int
	countQuery := fmt.Sprintf(`SELECT COUNT(*) FROM player_hand_stats %s`, wherePlain)
	if err := db.QueryRow(countQuery, argsPlain...).Scan(&total); err != nil {
		return nil, fmt.Errorf("count dashboard hands: %w", err)
	}

	hands, err := queryHandEntries(db, whereAlias, argsAlias, limit, offset)
	if err != nil {
		return nil, err
	}

	return &types.DashboardHandsResponse{
		Hands:  hands,
		Total:  total,
		Limit:  limit,
		Offset: offset,
	}, nil
}
