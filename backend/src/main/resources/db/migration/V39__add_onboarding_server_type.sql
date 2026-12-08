-- 2026-12-08：入服申请补 server_type（服型）列。
--
-- 背景：`ApplicationRecord.serverType` 一直活在 Java 对象里，表里没有这一列，
-- 于是「选了原版生电服」这件事从来没落过库。叠加 onboarding 整张表「只写不读」
-- + seed 每次启动 DELETE，重启后服型必然丢失、退化成按整合包处理 ——
-- 玩家选了生电，方向考核会拿错卷。
--
-- 允许 NULL：V34 之前的历史申请没有服型，NULL 按 MODPACK 兜底（与
-- OnboardingModule.direction() 里「缺省按 MODPACK」同口径）。
ALTER TABLE onboarding_applications
    ADD COLUMN IF NOT EXISTS server_type text;

ALTER TABLE onboarding_applications
    DROP CONSTRAINT IF EXISTS onboarding_applications_server_type_check;

ALTER TABLE onboarding_applications
    ADD CONSTRAINT onboarding_applications_server_type_check
        CHECK (server_type IS NULL OR server_type IN ('SURVIVAL', 'MODPACK'));
