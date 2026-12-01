-- 用户信息：QQ 号与 QQ 邮箱绑定（auth 模块，2026-11-30）
--
-- 联系方式属于账号而不是成员档案：成员档案可能尚未创建（PENDING_PROFILE）
-- 或已归档（ARCHIVED），而联系方式与成员生命周期无关。
--
-- 两个 *_verified 列恒为 false，保留列是为了将来接入验证通道时有地方落状态，
-- 当前阶段任何路径都不得把它写成 true（没有验证就不能宣称已验证）。

ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS qq_number text;
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS qq_verified boolean NOT NULL DEFAULT false;
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;

-- 非空时全局唯一：一个邮箱/一个 QQ 号只能挂在一个账号上。
-- 用部分索引而不是普通唯一约束，因为可空列允许多行为 null。
CREATE UNIQUE INDEX IF NOT EXISTS ux_auth_users_qq_number
    ON auth_users (qq_number) WHERE qq_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_auth_users_email
    ON auth_users (email) WHERE email IS NOT NULL;