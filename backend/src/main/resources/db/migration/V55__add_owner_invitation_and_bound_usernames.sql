-- 服主专属邀请码（2026-12-24 花蝉定，方案一）：
-- 1. 邀请码类型新增 OWNER 档，只允许 OWNER 创建、只能授予 OWNER 角色。
-- 2. bound_usernames 记录这张码「只允许哪些用户名注册」；非空时注册端校验用户名白名单，
--    不在白名单返回 403/42104。空数组 = 原有行为（不限制用户名）。
ALTER TABLE auth_invitations DROP CONSTRAINT IF EXISTS auth_invitations_type_check;
ALTER TABLE auth_invitations
    ADD CONSTRAINT auth_invitations_type_check CHECK (type IN ('PLAYER', 'ADMIN', 'OWNER'));

ALTER TABLE auth_invitations
    ADD COLUMN IF NOT EXISTS bound_usernames jsonb NOT NULL DEFAULT '[]'::jsonb;
