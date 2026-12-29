ALTER TABLE player_hand_stats ADD COLUMN IF NOT EXISTS starting_hand VARCHAR(4) NOT NULL DEFAULT '';
ALTER TABLE player_hand_stats ADD COLUMN IF NOT EXISTS vs_bot BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE player_action_stats ADD COLUMN IF NOT EXISTS vs_bot BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE player_hand_stats phs
SET vs_bot = EXISTS (
    SELECT 1
    FROM player_hand_stats opp
    JOIN users ou ON ou.uuid = opp.user_id
    WHERE opp.hand_id = phs.hand_id
      AND opp.user_id <> phs.user_id
      AND (ou.username LIKE 'CFR_Bot_%' OR ou.username LIKE 'PPO_Bot_%')
);

UPDATE player_action_stats pas
SET vs_bot = phs.vs_bot
FROM player_hand_stats phs
WHERE phs.hand_id = pas.hand_id
  AND phs.user_id = pas.user_id;

WITH parsed AS (
    SELECT
        id,
        UPPER(LEFT(TRIM(SPLIT_PART(hole_cards, ',', 1)), GREATEST(LENGTH(TRIM(SPLIT_PART(hole_cards, ',', 1))) - 1, 0))) AS r1_raw,
        LOWER(RIGHT(TRIM(SPLIT_PART(hole_cards, ',', 1)), 1)) AS s1_raw,
        UPPER(LEFT(TRIM(SPLIT_PART(hole_cards, ',', 2)), GREATEST(LENGTH(TRIM(SPLIT_PART(hole_cards, ',', 2))) - 1, 0))) AS r2_raw,
        LOWER(RIGHT(TRIM(SPLIT_PART(hole_cards, ',', 2)), 1)) AS s2_raw
    FROM player_hand_stats
    WHERE starting_hand = ''
      AND hole_cards LIKE '%,%'
),
mapped AS (
    SELECT
        id,
        CASE r1_raw
            WHEN '2' THEN 2 WHEN '3' THEN 3 WHEN '4' THEN 4 WHEN '5' THEN 5
            WHEN '6' THEN 6 WHEN '7' THEN 7 WHEN '8' THEN 8 WHEN '9' THEN 9
            WHEN '10' THEN 10 WHEN 'T' THEN 10 WHEN 'J' THEN 11
            WHEN 'Q' THEN 12 WHEN 'K' THEN 13 WHEN 'A' THEN 14
            ELSE 0
        END AS v1,
        CASE WHEN r1_raw = '10' THEN 'T' ELSE r1_raw END AS c1,
        CASE s1_raw
            WHEN '♠' THEN 's' WHEN 's' THEN 's'
            WHEN '♥' THEN 'h' WHEN 'h' THEN 'h'
            WHEN '♦' THEN 'd' WHEN 'd' THEN 'd'
            WHEN '♣' THEN 'c' WHEN 'c' THEN 'c'
            ELSE ''
        END AS s1,
        CASE r2_raw
            WHEN '2' THEN 2 WHEN '3' THEN 3 WHEN '4' THEN 4 WHEN '5' THEN 5
            WHEN '6' THEN 6 WHEN '7' THEN 7 WHEN '8' THEN 8 WHEN '9' THEN 9
            WHEN '10' THEN 10 WHEN 'T' THEN 10 WHEN 'J' THEN 11
            WHEN 'Q' THEN 12 WHEN 'K' THEN 13 WHEN 'A' THEN 14
            ELSE 0
        END AS v2,
        CASE WHEN r2_raw = '10' THEN 'T' ELSE r2_raw END AS c2,
        CASE s2_raw
            WHEN '♠' THEN 's' WHEN 's' THEN 's'
            WHEN '♥' THEN 'h' WHEN 'h' THEN 'h'
            WHEN '♦' THEN 'd' WHEN 'd' THEN 'd'
            WHEN '♣' THEN 'c' WHEN 'c' THEN 'c'
            ELSE ''
        END AS s2
    FROM parsed
)
UPDATE player_hand_stats phs
SET starting_hand = CASE
    WHEN m.v1 = m.v2 THEN m.c1 || m.c2
    WHEN m.v1 > m.v2 THEN m.c1 || m.c2 || (CASE WHEN m.s1 = m.s2 THEN 's' ELSE 'o' END)
    ELSE m.c2 || m.c1 || (CASE WHEN m.s1 = m.s2 THEN 's' ELSE 'o' END)
END
FROM mapped m
WHERE phs.id = m.id
  AND m.v1 > 0
  AND m.v2 > 0
  AND m.s1 <> ''
  AND m.s2 <> '';

CREATE INDEX IF NOT EXISTS idx_player_hand_stats_user_bot_time ON player_hand_stats (user_id, vs_bot, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_action_stats_user_bot_phase ON player_action_stats (user_id, vs_bot, phase, played_at DESC);
