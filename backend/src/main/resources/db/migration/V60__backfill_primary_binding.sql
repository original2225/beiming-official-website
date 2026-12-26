-- 回填主绑定（2026-12-26）
--
-- V59 给 auth_minecraft_bindings 加了 primary_binding，但只补了 binding_id，
-- 没把老行标成主绑定 —— 结果库里每个历史用户的主绑定都是 false。
--
-- 读取侧有兜底（primary 都 false 时取最早那条），所以功能不受影响；
-- 但库里状态不佳会盖住真问题：以后若有人依赖 primary_binding 做查询
-- （比如「取用户的主游戏号」），老用户会查不到。
--
-- 口径：每个用户 verified_at 最早的那条设为主绑定。

UPDATE auth_minecraft_bindings b
SET primary_binding = true
WHERE b.binding_id IN (
    SELECT DISTINCT ON (user_id) binding_id
    FROM auth_minecraft_bindings
    WHERE binding_id IS NOT NULL
    ORDER BY user_id, verified_at ASC, id ASC
)
  AND NOT EXISTS (
    SELECT 1 FROM auth_minecraft_bindings p
    WHERE p.user_id = b.user_id AND p.primary_binding
);
