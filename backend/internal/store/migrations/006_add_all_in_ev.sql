ALTER TABLE player_hand_stats ADD COLUMN IF NOT EXISTS ev_net_chips DOUBLE PRECISION;
ALTER TABLE player_hand_stats ADD COLUMN IF NOT EXISTS ev_net_bb DOUBLE PRECISION;
UPDATE player_hand_stats SET ev_net_chips = net_chips, ev_net_bb = net_bb WHERE ev_net_chips IS NULL OR ev_net_bb IS NULL;
ALTER TABLE player_hand_stats ALTER COLUMN ev_net_chips SET NOT NULL, ALTER COLUMN ev_net_chips SET DEFAULT 0;
ALTER TABLE player_hand_stats ALTER COLUMN ev_net_bb SET NOT NULL, ALTER COLUMN ev_net_bb SET DEFAULT 0;
