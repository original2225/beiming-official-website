-- 考试场次加 stage：GENERAL（通用卷）/ DIRECTION（方向卷）。
--
-- 为什么必须落库：两轮制上线后 ExamSessionRecord 里有 stage，但只活在内存对象里，
-- 表里没有这一列，读回一律回落成 DIRECTION。后果是后台把通用卷和方向卷分开展示时，
-- 一重启所有场次都变回「方向卷」—— 界面看着正常，分类全错。
--
-- 存量行给 DIRECTION：V36 之前产生的场次都是方向卷（通用卷是随两轮制一起上的新东西），
-- 默认值正好是它们本来的身份，不用回填。
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'DIRECTION';

-- 与 exam_paper_templates 的取值口径保持一致；加新阶段时记得同步这里的白名单。
ALTER TABLE exam_sessions DROP CONSTRAINT IF EXISTS exam_sessions_stage_check;
ALTER TABLE exam_sessions ADD CONSTRAINT exam_sessions_stage_check
    CHECK (stage IN ('GENERAL', 'DIRECTION'));

CREATE INDEX IF NOT EXISTS idx_exam_sessions_stage ON exam_sessions(stage);
