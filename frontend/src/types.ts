export type Card = string;

export interface RoomInfo {
  id: string;
  name: string;
  player_count: number;
  max_players: number;
  phase: string;
  small_blind: number;
  big_blind: number;
  creator_id: string;
  blind_escalation_mins?: number;
  starting_chips: number;
  has_password?: boolean;
}

export interface PlayerStatus {
  id: string;
  name: string;
  chips: number;
  hole?: Card[];
  bet: number;
  folded: boolean;
  all_in: boolean;
  acted: boolean;
  current_hand?: string;
  sitting_out: boolean;
  seat: number;
  reaction?: string;
  hands_played: number;
  hands_vpip: number;
  biggest_pot_won: number;
  is_small_blind?: boolean;
  is_big_blind?: boolean;
  exposed_cards?: boolean;
}

export interface WinnerStatus {
  player_id: string;
  player_name: string;
  hand_rank?: string;
  hand_cards?: Card[];
  amount: number;
}

export interface HandHistoryEntry {
  hand_num: number;
  board: Card[];
  winners: WinnerStatus[];
}

export interface ChatMessage {
  player_name: string;
  player_id?: string;
  text: string;
  time: number;
  system?: boolean;
}

export interface SubPot {
  amount: number;
  contributors: string[];
}

export interface GameStateResponse {
  players: PlayerStatus[];
  board: Card[];
  phase: string;
  pot: number;
  current_bet: number;
  active_idx: number;
  active_name?: string;
  active_player_id?: string;
  dealer_idx: number;
  small_blind: number;
  big_blind: number;
  last_raise_size?: number;
  min_raise?: number;
  last_winners?: WinnerStatus[];
  action_deadline: number;
  hand_count: number;
  chat_messages?: ChatMessage[];
  next_small_blind?: number;
  next_big_blind?: number;
  hands_until_raise?: number;
  observer_count: number;
  blinds_raise_deadline: number;
  hand_history?: HandHistoryEntry[];
  creator_id?: string;
  sub_pots?: SubPot[];
  observers?: string[];
  starting_chips: number;
  has_password?: boolean;
}

export interface DashboardUser {
  uuid: string;
  username: string;
  chips: number;
}

export interface DashboardFilters {
  mode: string;
  period: string;
}

export interface DashboardSummary {
  hands_played: number;
  hands_won: number;
  win_rate_pct: number;
  net_chips: number;
  net_bb: number;
  bb_per_100: number;
  total_won_chips: number;
  total_invested_chips: number;
  biggest_pot_won: number;
  avg_pot_won: number;
  vpip_pct: number;
  pfr_pct: number;
  saw_flop_pct: number;
  wtsd_pct: number;
  wsd_pct: number;
  wwsf_pct: number;
  aggression_factor: number;
  aggression_freq_pct: number;
}

export interface StreetActionStats {
  total_actions: number;
  folds: number;
  fold_pct: number;
  checks: number;
  check_pct: number;
  calls: number;
  call_pct: number;
  raises: number;
  raise_pct: number;
  all_ins: number;
  all_in_pct: number;
  facing_bet_count: number;
  fold_to_bet_pct: number;
  call_to_bet_pct: number;
  raise_to_bet_pct: number;
  aggression_factor: number;
  aggression_freq_pct: number;
}

export interface DashboardStreets {
  preflop: StreetActionStats;
  flop: StreetActionStats;
  turn: StreetActionStats;
  river: StreetActionStats;
}

export interface PositionStats {
  position: string;
  hands_played: number;
  hands_won: number;
  win_rate_pct: number;
  net_chips: number;
  net_bb: number;
  bb_per_100: number;
  vpip_pct: number;
  pfr_pct: number;
}

export interface ProfitCurvePoint {
  hand_id: number;
  hand_num: number;
  played_at: string;
  net_chips: number;
  cumulative_chips: number;
  net_bb: number;
  cumulative_bb: number;
}

export interface DashboardHandEntry {
  hand_id: number;
  room_id: string;
  hand_num: number;
  game_mode: string;
  small_blind: number;
  big_blind: number;
  position: string;
  board: Card[];
  reached_phase: string;
  folded_phase: string;
  invested_chips: number;
  won_chips: number;
  net_chips: number;
  net_bb: number;
  won_hand: boolean;
  went_to_showdown: boolean;
  hand_rank: string;
  played_at: string;
}

export interface DashboardResponse {
  user: DashboardUser;
  filters: DashboardFilters;
  summary: DashboardSummary;
  actions_overall: StreetActionStats;
  streets: DashboardStreets;
  positions: PositionStats[];
  profit_curve: ProfitCurvePoint[];
  recent_hands: DashboardHandEntry[];
}

export interface DashboardHandsResponse {
  hands: DashboardHandEntry[];
  total: number;
  limit: number;
  offset: number;
}
