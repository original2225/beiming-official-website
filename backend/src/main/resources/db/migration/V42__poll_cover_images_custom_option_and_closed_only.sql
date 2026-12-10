-- 2026-12-10 花蝉要的三件事：投票选项配图、整张投票多张封面图、票数可设「结束后才可见」。
--
-- 三处改动：
-- 1. cover_images jsonb —— 投票级封面图，多张。选项级配图不在这里：
--    options_payload 本身就是 jsonb，每个 option 对象多一个 imageUrl 键就够，不用加列。
-- 2. allow_other —— 允许投票人自己填一个「其他」选项。不填时行为跟改前完全一样。
-- 3. results_visibility 的 CHECK 加一档 CLOSED_ONLY —— 连投过的人也看不到中间票数，
--    只有投票结束后才公开。原来的 AFTER_VOTE 是「投过就能看」，两者是不同场景：
--    AFTER_VOTE 防的是「没投的人跟风」，CLOSED_ONLY 防的是「所有人中途被带节奏」。
--    历史数据全是 AFTER_VOTE / ALWAYS，加档不影响。

ALTER TABLE community_polls
    ADD COLUMN IF NOT EXISTS cover_images jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE community_polls
    ADD COLUMN IF NOT EXISTS allow_other boolean NOT NULL DEFAULT false;

ALTER TABLE community_polls
    DROP CONSTRAINT IF EXISTS community_polls_results_visibility_check;

ALTER TABLE community_polls
    ADD CONSTRAINT community_polls_results_visibility_check
    CHECK (results_visibility IN ('AFTER_VOTE', 'CLOSED_ONLY', 'ALWAYS'));
