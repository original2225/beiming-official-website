-- 2026-12-02 B 轮：展示 ID 序号改由数据库原子分配。
--
-- 为什么不用内存 max+1：多实例同时注册时各自算出的「下一个号」会相同，
-- 靠 uq_auth_users_public_id 只能拦住重号（写库失败），拦不住失败本身。
-- 计数器表让每次取号是一条原子自增，并发下序号天然不重复。
--
CREATE TABLE IF NOT EXISTS auth_public_id_counters (
    prefix     text PRIMARY KEY,
    last_seq   int  NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 用现有 public_id（形如「丙午-0014」）初始化计数器，取每个前缀的最大序号。
INSERT INTO auth_public_id_counters (prefix, last_seq)
SELECT split_part(public_id, '-', 1), MAX(split_part(public_id, '-', 2)::int)
FROM auth_users
WHERE public_id ~ '^[^-]+-[0-9]{4}$'
GROUP BY 1
ON CONFLICT (prefix) DO UPDATE
    SET last_seq = GREATEST(auth_public_id_counters.last_seq, EXCLUDED.last_seq),
        updated_at = now();
