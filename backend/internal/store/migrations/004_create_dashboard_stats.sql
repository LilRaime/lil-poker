CREATE TABLE IF NOT EXISTS hand_records (
    id BIGSERIAL PRIMARY KEY,
    room_id VARCHAR(16) NOT NULL,
    hand_num INT NOT NULL,
    game_mode VARCHAR(16) NOT NULL,
    small_blind INT NOT NULL,
    big_blind INT NOT NULL,
    pot_total INT NOT NULL,
    board TEXT NOT NULL DEFAULT '',
    reached_phase VARCHAR(16) NOT NULL,
    played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_hand_records_played_at ON hand_records (played_at DESC);

CREATE TABLE IF NOT EXISTS player_hand_stats (
    id BIGSERIAL PRIMARY KEY,
    hand_id BIGINT NOT NULL REFERENCES hand_records(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
    game_mode VARCHAR(16) NOT NULL DEFAULT 'cash',
    position VARCHAR(16) NOT NULL DEFAULT '',
    invested_chips INT NOT NULL DEFAULT 0,
    won_chips INT NOT NULL DEFAULT 0,
    net_chips INT NOT NULL DEFAULT 0,
    net_bb DOUBLE PRECISION NOT NULL DEFAULT 0,
    won_hand BOOLEAN NOT NULL DEFAULT FALSE,
    vpip BOOLEAN NOT NULL DEFAULT FALSE,
    pfr BOOLEAN NOT NULL DEFAULT FALSE,
    saw_flop BOOLEAN NOT NULL DEFAULT FALSE,
    saw_turn BOOLEAN NOT NULL DEFAULT FALSE,
    saw_river BOOLEAN NOT NULL DEFAULT FALSE,
    went_to_showdown BOOLEAN NOT NULL DEFAULT FALSE,
    won_at_showdown BOOLEAN NOT NULL DEFAULT FALSE,
    folded_phase VARCHAR(16) NOT NULL DEFAULT '',
    hand_rank VARCHAR(128) NOT NULL DEFAULT '',
    played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (hand_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_player_hand_stats_user_time ON player_hand_stats (user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_hand_stats_user_mode_time ON player_hand_stats (user_id, game_mode, played_at DESC);

CREATE TABLE IF NOT EXISTS player_action_stats (
    id BIGSERIAL PRIMARY KEY,
    hand_id BIGINT NOT NULL REFERENCES hand_records(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(uuid) ON DELETE CASCADE,
    game_mode VARCHAR(16) NOT NULL DEFAULT 'cash',
    seq INT NOT NULL,
    phase VARCHAR(16) NOT NULL,
    action VARCHAR(16) NOT NULL,
    amount INT NOT NULL DEFAULT 0,
    to_call INT NOT NULL DEFAULT 0,
    facing_bet BOOLEAN NOT NULL DEFAULT FALSE,
    is_aggressive BOOLEAN NOT NULL DEFAULT FALSE,
    pot_before INT NOT NULL DEFAULT 0,
    played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_player_action_stats_user_phase ON player_action_stats (user_id, phase, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_action_stats_user_mode_phase ON player_action_stats (user_id, game_mode, phase, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_action_stats_hand ON player_action_stats (hand_id);
