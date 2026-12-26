-- 多游戏账号绑定（2026-12-26 花蝉定）
--
-- 花蝉原话：「游戏账号可以绑定多个,比如多个正版账号或者几个外置皮肤站账号,
-- 每多一个绑定则需要向管理员申请(可以使用邀请码绑定)」。
--
-- 原本 auth_minecraft_bindings.user_id 有 UNIQUE（一账号一游戏号）。改成
-- 「一账号多游戏号、一游戏号只属一个账号」：删掉 user_id 唯一约束，
-- minecraft_id / minecraft_uuid 两条唯一保留（同一个游戏号不能被两个账号绑）。
--
-- 另加 binding_id（对外引用用的稳定 id，解绑按它删）、primary_binding 标记
-- （GET /me 的 minecraftBinding 单对象返回主绑定，老调用方不受影响）。
--
-- 授权额度用 auth_users.binding_allowance 计数：管理员 PATCH 加 N，用户在
-- PUT /me/minecraft-binding 时消耗 1；也可用 type=BINDING 的邀请码授权。

ALTER TABLE auth_minecraft_bindings DROP CONSTRAINT IF EXISTS auth_minecraft_bindings_user_id_key;

ALTER TABLE auth_minecraft_bindings ADD COLUMN IF NOT EXISTS binding_id text;
ALTER TABLE auth_minecraft_bindings ADD COLUMN IF NOT EXISTS primary_binding boolean NOT NULL DEFAULT false;

-- 老行补 binding_id（历史数据一行都没有时也不报错）
UPDATE auth_minecraft_bindings SET binding_id = 'mb_' || id::text WHERE binding_id IS NULL;

-- ON CONFLICT (binding_id) 需要唯一约束（写入路径按它幂等 upsert）
CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_minecraft_bindings_binding_id
    ON auth_minecraft_bindings (binding_id);

-- 同一用户最多一个主绑定
CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_minecraft_bindings_primary
    ON auth_minecraft_bindings (user_id) WHERE primary_binding;

-- 管理员直接放行的绑定额度（可为负？不，>= 0）
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS binding_allowance integer NOT NULL DEFAULT 0;

-- 邀请码新增 BINDING 类型：maxUses 即这张码能授权几次绑定
ALTER TABLE auth_invitations DROP CONSTRAINT IF EXISTS auth_invitations_type_check;
ALTER TABLE auth_invitations
    ADD CONSTRAINT auth_invitations_type_check CHECK (type IN ('PLAYER', 'ADMIN', 'OWNER', 'BINDING'));
