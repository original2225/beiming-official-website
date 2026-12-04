-- 新增见习方向 TRAINEE：放行所有 review_direction 的 CHECK 约束。
-- 只改约束，不动数据；旧值全部仍在允许集合里。
ALTER TABLE onboarding_applications DROP CONSTRAINT IF EXISTS onboarding_applications_review_direction_check;
ALTER TABLE onboarding_applications ADD CONSTRAINT onboarding_applications_review_direction_check
    CHECK (review_direction IS NULL OR review_direction IN ('REDSTONE', 'LATE_GAME', 'BUILDING', 'GENERAL', 'TRAINEE'));

ALTER TABLE exam_sessions DROP CONSTRAINT IF EXISTS exam_sessions_review_direction_check;
ALTER TABLE exam_sessions ADD CONSTRAINT exam_sessions_review_direction_check
    CHECK (review_direction IN ('REDSTONE', 'LATE_GAME', 'BUILDING', 'GENERAL', 'TRAINEE'));

ALTER TABLE exam_questions DROP CONSTRAINT IF EXISTS exam_questions_review_direction_check;
ALTER TABLE exam_questions ADD CONSTRAINT exam_questions_review_direction_check
    CHECK (review_direction IN ('REDSTONE', 'LATE_GAME', 'BUILDING', 'GENERAL', 'TRAINEE'));

ALTER TABLE exam_paper_templates DROP CONSTRAINT IF EXISTS exam_paper_templates_review_direction_check;
ALTER TABLE exam_paper_templates ADD CONSTRAINT exam_paper_templates_review_direction_check
    CHECK (review_direction IN ('REDSTONE', 'LATE_GAME', 'BUILDING', 'GENERAL', 'TRAINEE'));

ALTER TABLE whitelist_applications DROP CONSTRAINT IF EXISTS whitelist_applications_review_direction_check;
ALTER TABLE whitelist_applications ADD CONSTRAINT whitelist_applications_review_direction_check
    CHECK (review_direction IN ('REDSTONE', 'LATE_GAME', 'BUILDING', 'GENERAL', 'TRAINEE'));
