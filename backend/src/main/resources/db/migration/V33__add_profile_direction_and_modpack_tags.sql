-- 成员档案增加「准入方向」与「整合包服标签」。
-- review_direction：生电玩家填 REDSTONE / BUILDING / LATE_GAME / GENERAL / TRAINEE；
-- modpack_tags：整合包玩家填自己玩的服（愚者服、终焉决斗、方可梦…），最多 3 个。
ALTER TABLE profile_members ADD COLUMN IF NOT EXISTS review_direction text;
ALTER TABLE profile_members ADD COLUMN IF NOT EXISTS modpack_tags jsonb NOT NULL DEFAULT '[]'::jsonb;
