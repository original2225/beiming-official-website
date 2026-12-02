-- 对外展示 ID（2026-12-02 花蝉定）：干支年 + 4 位序号，如 丙午-0001。
--
-- 为什么要单开一列而不是改主键：user_id（usr_<uuid>）是内部外键，会话、审计、
-- 绑定的记录全挂在它上面；改成展示编号会让这些引用全部错位。展示层读 public_id，
-- 内部流程继续用 user_id。
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS public_id TEXT;

-- 存量回填：按 created_at 排序、按注册公历年分组，每年从 0001 起。
--
-- 干支用甲子表公式推（天干 = (年-4) mod 10，地支 = (年-4) mod 12），
-- **不要在这里写死「2026=丙午」**——与 AuthStore.ganzhiYear / nextPublicId 必须是
-- 同一套算法，否则老号回填和新号生成会撞号或被唯一索引拒绝。
WITH ranked AS (
    SELECT user_id,
           EXTRACT(YEAR FROM created_at)::int AS reg_year,
           ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM created_at) ORDER BY created_at, user_id) AS seq
      FROM auth_users
     WHERE public_id IS NULL
)
UPDATE auth_users u
   SET public_id = substr('甲乙丙丁戊己庚辛壬癸', ((r.reg_year - 4) % 10) + 1, 1)
                 || substr('子丑寅卯辰巳午未申酉戌亥', ((r.reg_year - 4) % 12) + 1, 1)
                 || '-' || lpad(r.seq::text, 4, '0')
  FROM ranked r
 WHERE u.user_id = r.user_id;

-- 重号必须在写库这一层被挡住，不能只靠内存里的 max+1（并发注册会撞）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_users_public_id ON auth_users (public_id);
