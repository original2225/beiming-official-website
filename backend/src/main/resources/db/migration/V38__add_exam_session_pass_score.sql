-- 考试场次落自己的判分阈值。
--
-- 2026-12-08 真机发现：通用卷只拿 10 分就判 PASSED。链路是
--   session.passScore = template.passScore（创建时正确）
--   → upsertSession 没有 pass_score 这一列，阈值只活在内存对象里
--   → 后端一重启，loadSessions 读回时只能从 score_summary 兜，
--     而 score_summary 要到交卷判分后才写
--   → 于是「重启后、还没交的卷」passScore 全是 0，判分 objective >= 0 恒真。
--
-- 阈值必须自己落库：它属于「这一场按什么标准判」，不是判分结果的副产品。
-- 存量行给 0 —— 与读回时的兜底一致；存量场次要么已交卷（score_summary 里有真值，
-- 读回优先取列、列为 0 时回落 score_summary），要么已终结，回填没有意义。
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS pass_score integer NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS objective_pass_score integer NOT NULL DEFAULT 0;