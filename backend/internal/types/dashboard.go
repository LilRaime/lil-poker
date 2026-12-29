package types

type DashboardUser struct {
	UUID     string `json:"uuid"`
	Username string `json:"username"`
	Chips    int    `json:"chips"`
}

type DashboardFilters struct {
	Mode     string `json:"mode"`
	Period   string `json:"period"`
	Opponent string `json:"opponent"`
}

type DashboardSummary struct {
	HandsPlayed        int     `json:"hands_played"`
	HandsWon           int     `json:"hands_won"`
	WinRatePct         float64 `json:"win_rate_pct"`
	NetChips           int     `json:"net_chips"`
	NetBB              float64 `json:"net_bb"`
	BBPer100           float64 `json:"bb_per_100"`
	EVNetChips         float64 `json:"ev_net_chips"`
	EVNetBB            float64 `json:"ev_net_bb"`
	EVBBPer100         float64 `json:"ev_bb_per_100"`
	TotalWonChips      int     `json:"total_won_chips"`
	TotalInvestedChips int     `json:"total_invested_chips"`
	BiggestPotWon      int     `json:"biggest_pot_won"`
	AvgPotWon          float64 `json:"avg_pot_won"`
	VPIPPct            float64 `json:"vpip_pct"`
	PFRPct             float64 `json:"pfr_pct"`
	SawFlopPct         float64 `json:"saw_flop_pct"`
	WTSDPct            float64 `json:"wtsd_pct"`
	WSDPct             float64 `json:"wsd_pct"`
	WWSFPct            float64 `json:"wwsf_pct"`
	AggressionFactor   float64 `json:"aggression_factor"`
	AggressionFreqPct  float64 `json:"aggression_freq_pct"`
}

type StreetActionStats struct {
	TotalActions      int     `json:"total_actions"`
	Folds             int     `json:"folds"`
	FoldPct           float64 `json:"fold_pct"`
	Checks            int     `json:"checks"`
	CheckPct          float64 `json:"check_pct"`
	Calls             int     `json:"calls"`
	CallPct           float64 `json:"call_pct"`
	Raises            int     `json:"raises"`
	RaisePct          float64 `json:"raise_pct"`
	AllIns            int     `json:"all_ins"`
	AllInPct          float64 `json:"all_in_pct"`
	FacingBetCount    int     `json:"facing_bet_count"`
	FoldToBetPct      float64 `json:"fold_to_bet_pct"`
	CallToBetPct      float64 `json:"call_to_bet_pct"`
	RaiseToBetPct     float64 `json:"raise_to_bet_pct"`
	AggressionFactor  float64 `json:"aggression_factor"`
	AggressionFreqPct float64 `json:"aggression_freq_pct"`
}

type DashboardStreets struct {
	PreFlop StreetActionStats `json:"preflop"`
	Flop    StreetActionStats `json:"flop"`
	Turn    StreetActionStats `json:"turn"`
	River   StreetActionStats `json:"river"`
}

type PositionStats struct {
	Position    string  `json:"position"`
	HandsPlayed int     `json:"hands_played"`
	HandsWon    int     `json:"hands_won"`
	WinRatePct  float64 `json:"win_rate_pct"`
	NetChips    int     `json:"net_chips"`
	NetBB       float64 `json:"net_bb"`
	BBPer100    float64 `json:"bb_per_100"`
	VPIPPct     float64 `json:"vpip_pct"`
	PFRPct      float64 `json:"pfr_pct"`
}

type ProfitCurvePoint struct {
	HandID            int64   `json:"hand_id"`
	HandNum           int     `json:"hand_num"`
	PlayedAt          string  `json:"played_at"`
	NetChips          int     `json:"net_chips"`
	CumulativeChips   int     `json:"cumulative_chips"`
	NetBB             float64 `json:"net_bb"`
	CumulativeBB      float64 `json:"cumulative_bb"`
	EVNetChips        float64 `json:"ev_net_chips"`
	CumulativeEVChips float64 `json:"cumulative_ev_chips"`
	EVNetBB           float64 `json:"ev_net_bb"`
	CumulativeEVBB    float64 `json:"cumulative_ev_bb"`
}

type DashboardHandEntry struct {
	HandID         int64    `json:"hand_id"`
	RoomID         string   `json:"room_id"`
	HandNum        int      `json:"hand_num"`
	GameMode       string   `json:"game_mode"`
	SmallBlind     int      `json:"small_blind"`
	BigBlind       int      `json:"big_blind"`
	Position       string   `json:"position"`
	Board          []string `json:"board"`
	ReachedPhase   string   `json:"reached_phase"`
	FoldedPhase    string   `json:"folded_phase"`
	InvestedChips  int      `json:"invested_chips"`
	WonChips       int      `json:"won_chips"`
	NetChips       int      `json:"net_chips"`
	NetBB          float64  `json:"net_bb"`
	WonHand        bool     `json:"won_hand"`
	WentToShowdown bool     `json:"went_to_showdown"`
	HandRank       string   `json:"hand_rank"`
	HoleCards      []string `json:"hole_cards,omitempty"`
	PlayedAt       string   `json:"played_at"`
}

type StartingHandStats struct {
	Hand        string  `json:"hand"`
	HandsPlayed int     `json:"hands_played"`
	HandsWon    int     `json:"hands_won"`
	WinRatePct  float64 `json:"win_rate_pct"`
	VPIPPct     float64 `json:"vpip_pct"`
	NetChips    int     `json:"net_chips"`
	NetBB       float64 `json:"net_bb"`
	BBPer100    float64 `json:"bb_per_100"`
}

type DashboardResponse struct {
	User           DashboardUser        `json:"user"`
	Filters        DashboardFilters     `json:"filters"`
	Summary        DashboardSummary     `json:"summary"`
	ActionsOverall StreetActionStats    `json:"actions_overall"`
	Streets        DashboardStreets     `json:"streets"`
	Positions      []PositionStats      `json:"positions"`
	StartingHands  []StartingHandStats  `json:"starting_hands"`
	ProfitCurve    []ProfitCurvePoint   `json:"profit_curve"`
	RecentHands    []DashboardHandEntry `json:"recent_hands"`
}

type DashboardHandsResponse struct {
	Hands  []DashboardHandEntry `json:"hands"`
	Total  int                  `json:"total"`
	Limit  int                  `json:"limit"`
	Offset int                  `json:"offset"`
}

type HandReplayPlayer struct {
	UserID         string   `json:"user_id"`
	Username       string   `json:"username"`
	Position       string   `json:"position"`
	HoleCards      []string `json:"hole_cards,omitempty"`
	InvestedChips  int      `json:"invested_chips"`
	WonChips       int      `json:"won_chips"`
	NetChips       int      `json:"net_chips"`
	NetBB          float64  `json:"net_bb"`
	WonHand        bool     `json:"won_hand"`
	WentToShowdown bool     `json:"went_to_showdown"`
	FoldedPhase    string   `json:"folded_phase"`
	HandRank       string   `json:"hand_rank"`
}

type HandReplayAction struct {
	Seq          int    `json:"seq"`
	UserID       string `json:"user_id"`
	Username     string `json:"username"`
	Phase        string `json:"phase"`
	Action       string `json:"action"`
	Amount       int    `json:"amount"`
	ToCall       int    `json:"to_call"`
	FacingBet    bool   `json:"facing_bet"`
	IsAggressive bool   `json:"is_aggressive"`
	PotBefore    int    `json:"pot_before"`
}

type HandEquityEntry struct {
	EquityPct float64 `json:"equity_pct"`
	Outs      int     `json:"outs"`
}

type HandReplayResponse struct {
	HandID       int64                                 `json:"hand_id"`
	RoomID       string                                `json:"room_id"`
	HandNum      int                                   `json:"hand_num"`
	GameMode     string                                `json:"game_mode"`
	SmallBlind   int                                   `json:"small_blind"`
	BigBlind     int                                   `json:"big_blind"`
	PotTotal     int                                   `json:"pot_total"`
	Board        []string                              `json:"board"`
	ReachedPhase string                                `json:"reached_phase"`
	PlayedAt     string                                `json:"played_at"`
	Players      []HandReplayPlayer                    `json:"players"`
	Actions      []HandReplayAction                    `json:"actions"`
	Equities     map[string]map[string]HandEquityEntry `json:"equities,omitempty"`
}

type LeaderboardEntry struct {
	Rank        int     `json:"rank"`
	UUID        string  `json:"uuid"`
	Username    string  `json:"username"`
	IsGuest     bool    `json:"is_guest"`
	Chips       int     `json:"chips"`
	HandsPlayed int     `json:"hands_played"`
	HandsWon    int     `json:"hands_won"`
	WinRatePct  float64 `json:"win_rate_pct"`
	NetChips    int     `json:"net_chips"`
	NetBB       float64 `json:"net_bb"`
	BBPer100    float64 `json:"bb_per_100"`
}

type LeaderboardResponse struct {
	Sort     string             `json:"sort"`
	Mode     string             `json:"mode"`
	Period   string             `json:"period"`
	Opponent string             `json:"opponent"`
	Entries  []LeaderboardEntry `json:"entries"`
}
