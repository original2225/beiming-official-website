-- 3 周观察期（花蝉 2026-12-08 定的业务规则）：审核通过后有 3 周观察期，到期后由
-- 协助者人工判定「转正 / 淘汰」，系统不自动转正。
--
-- 为什么只存「开始时间 + 人工结果」、不存阶段列：
--   观察期的「阶段」（未开始 / 观察中 / 已到期待判定 / 已转正）是【时间算出来的】，
--   不是存出来的。存一份就会和时间戳打架 —— 进程停机几天没人扫，状态列还停在
--   ON_PROBATION。所以这里只存两个事实：从哪天开始、人工判了什么结果；
--   阶段由读取时用 now() 与 probation_started_at 比较派生（见 WhitelistModule.probationView）。
ALTER TABLE whitelist_applications
    ADD COLUMN IF NOT EXISTS probation_started_at timestamptz,
    ADD COLUMN IF NOT EXISTS probation_result text,
    ADD COLUMN IF NOT EXISTS probation_decided_at timestamptz,
    ADD COLUMN IF NOT EXISTS probation_decided_by text,
    ADD COLUMN IF NOT EXISTS probation_comment text;

-- 结果只认两种（NULL = 还没判）。与 status/result 同风格用 CHECK，不另建字典表。
ALTER TABLE whitelist_applications
    DROP CONSTRAINT IF EXISTS whitelist_applications_probation_result_check;
ALTER TABLE whitelist_applications
    ADD CONSTRAINT whitelist_applications_probation_result_check
    CHECK (probation_result IS NULL OR probation_result IN ('PASSED', 'FAILED'));
