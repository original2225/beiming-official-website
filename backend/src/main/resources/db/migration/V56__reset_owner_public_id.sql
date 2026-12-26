-- 服主账号回到 丙午-0001，计数器归位（2026-12-26 花蝉定）
--
-- 花蝉原话：「我的id不应该是0001吗，x_mie注册成0002，以此内推」。
--
-- 现状：开发库清过一轮，huachan 重新注册时计数器从 8 起算，于是拿了 丙午-0008。
-- 按 2026-12-04 定下的口径「0001 起是真人号段」，服主应当占 0001，之后正常注册
-- 从 0002 递增（x_mie → 0002，下一个 → 0003）。
--
-- 为什么做成迁移而不是手工 UPDATE：只改本地库的话，换台机器/部署到服务器又是旧号。
-- 迁移只跑一次，两个环境都会收敛到同一分配。
--
-- 防御：只在 0001 **没被别的账号占用**时才动。生产库若已有人占了 0001，
-- 这一整段自动跳过，绝不为了给服主腾号去挤掉别人的号。
--
-- 换号必须两段式：uq_auth_users_public_id 是普通唯一索引（不是 DEFERRABLE），
-- PostgreSQL 逐行校验，一条 UPDATE 里互换会在中途撞号。

DO $$
DECLARE
    taken_by_other boolean;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM auth_users
        WHERE public_id = '丙午-0001'
          AND username <> 'huachan'
    ) INTO taken_by_other;

    IF taken_by_other THEN
        RAISE NOTICE '丙午-0001 已被其他账号占用，跳过服主编号重置';
        RETURN;
    END IF;

    -- 1) 先把服主挪到不冲突的临时号，再落到 0001
    UPDATE auth_users
       SET public_id = 'TMP-' || public_id
     WHERE username = 'huachan'
       AND public_id <> '丙午-0001';

    UPDATE auth_users
       SET public_id = '丙午-0001'
     WHERE username = 'huachan';

    RAISE NOTICE '服主编号已归位为 丙午-0001';
END $$;

-- 2) 计数器按库里「真人号段实际用过的最大号」重算，而不是硬写 1。
--
--    硬写 1 在开发库能得偿所愿（huachan 0001 → 下一个 0002），但生产库若已发出
--    0002~0005，归 1 就会把 0002 重发一次、撞唯一索引。重算则两边都对：
--    开发库 max=1 → 计数器归 1 → 下一个 0002；
--    生产库 max=5 → 计数器归 5 → 下一个 0006，不重号也不倒退。
--    只统计 <9000 的真人号段（9001+ 是验收测试段，见 2026-12-04 口径）。
INSERT INTO auth_public_id_counters (prefix, last_seq, updated_at)
SELECT split_part(public_id, '-', 1) || '-',
       MAX(split_part(public_id, '-', 2)::int),
       now()
FROM auth_users
WHERE public_id ~ '^[^-]+-[0-9]{4}$'
  AND split_part(public_id, '-', 2)::int < 9000
GROUP BY 1
ON CONFLICT (prefix) DO UPDATE
    SET last_seq   = EXCLUDED.last_seq,
        updated_at = now();
