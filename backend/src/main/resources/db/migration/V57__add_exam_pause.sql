-- 考试暂停计时 + 特殊场次不暂停连考（2026-12-26 花蝉定）
--
-- 花蝉原话：「暂时退出答题台应该给予暂停考试时间，对于特殊安排的考试才需要不暂停连考」。
--
-- paused_at            进入暂停的时刻，null = 未暂停
-- paused_total_seconds 累计暂停秒数（前端说明「这一场用过多久暂停」）
-- allow_pause          本场是否允许暂停；出卷时从模板快照，false = 特殊安排的不暂停连考
--
-- 模板表同样加 allow_pause，默认 true —— 默认行为必须是不改变现有考试规则。

ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS paused_at timestamp with time zone;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS paused_total_seconds integer NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS allow_pause boolean NOT NULL DEFAULT true;

ALTER TABLE exam_paper_templates ADD COLUMN IF NOT EXISTS allow_pause boolean NOT NULL DEFAULT true;
