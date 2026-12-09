-- 2026-12-09 花蝉要的投票功能：帖子内嵌 + 独立发起两种都要。
--
-- 两处改动：
-- 1. 新增 results_visibility：结果什么时候可见。AFTER_VOTE（默认，防从众）/
--    ALWAYS（一直可见）。跟 anonymous_result 不是一回事，后者管的是「不显示
--    谁投的」，这个管的是「票数什么时候放出来」。
-- 2. post_id 放开为可空 —— 独立投票不挂帖子。原来它是 NOT NULL + 外键指向
--    community_posts，独立投票建不出来。
--
-- 历史数据不受影响：已有投票都有 post_id，results_visibility 走默认值
-- AFTER_VOTE，但那批投票多半已经 CLOSED 或在用，按 closed 就全公开的规则
-- 行为跟改前一致。

ALTER TABLE community_polls
    ADD COLUMN IF NOT EXISTS results_visibility text NOT NULL DEFAULT 'AFTER_VOTE';

ALTER TABLE community_polls
    DROP CONSTRAINT IF EXISTS community_polls_results_visibility_check;

ALTER TABLE community_polls
    ADD CONSTRAINT community_polls_results_visibility_check
    CHECK (results_visibility IN ('AFTER_VOTE', 'ALWAYS'));

ALTER TABLE community_polls
    ALTER COLUMN post_id DROP NOT NULL;
