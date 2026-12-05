-- 考试场次加 origin：IMMEDIATE（玩家申请后自动发卷）/ UNIFIED（管理员统一发卷）。
--
-- 和 V36 的 stage 是同一个毛病：ExamSessionRecord.origin 只活在内存对象里，
-- 表里没有这一列，读回一律回落成 IMMEDIATE。后果是重启之后，
-- 管理台「统一考试」那一栏的场次全部被算进「即时考核」——不会报错，只是归档错。
--
-- 存量行给 IMMEDIATE：V37 之前只有 POST /me/sessions 一条发卷入口（玩家申请触发），
-- 统一发卷的上游入口至今没有，所以存量场次本来就都是即时考核。
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'IMMEDIATE';

-- 加新来源时记得同步这里的白名单，也同步 ExamModule 里 origin 的取值。
ALTER TABLE exam_sessions DROP CONSTRAINT IF EXISTS exam_sessions_origin_check;
ALTER TABLE exam_sessions ADD CONSTRAINT exam_sessions_origin_check
    CHECK (origin IN ('IMMEDIATE', 'UNIFIED'));

CREATE INDEX IF NOT EXISTS idx_exam_sessions_origin ON exam_sessions(origin);
