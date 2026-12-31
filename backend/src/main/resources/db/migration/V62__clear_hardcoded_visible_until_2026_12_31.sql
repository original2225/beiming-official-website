-- 回填历史数据里写死的 2026-12-31 过期时间（2026-12-31）
--
-- 背景：MaterialModule / ResourceModule 的种子与新建默认把 visibleUntil 写死为
-- 2026-12-31T00:00:00Z，GuideModule 早前版本新建默认也写死这个日期。到了 2026-12-31
-- 当天，isPublicVisible() 一律判成「已过期」，线上表现为：
--   · /api/v1/materials 公开列表 total=0（22 条素材全不可见）
--   · /api/v1/guides 公开列表 44 条掉到 6 条
--   · 当前服务器规则（SERVER_RULE）也过期 → /api/v1/guides/home 与 /rules/current
--     直接 43900 guide not found（currentRuleData 找不到可见规则就抛）
--
-- 代码侧已把默认值改为 null（无过期），本迁移把历史数据里那个写死的日期清掉，
-- 让「没有显式设置过期时间」的行恢复为「不过期」。
--
-- 口径（只清哨兵值，不动用户显式设置的其他日期）：
--   1. guide_snapshot.guides[] 的 visibleUntil / expiresAt 等于该值 → 置 null
--   2. material_snapshot.materials[] 的 visibleUntil 等于该值 → 置 null
--   3. resource_items.visible_until 等于该值 → 置 null
--      resource_download_entries.expires_at 等于该值 → 置 null

UPDATE guide_snapshot
SET payload = payload || jsonb_build_object('guides', (
        SELECT jsonb_agg(
            CASE
                WHEN g->>'visibleUntil' = '2026-12-31T00:00:00Z'
                    THEN jsonb_set(g, '{visibleUntil}', 'null'::jsonb)
                ELSE g
            END
        )
        FROM jsonb_array_elements(payload->'guides') g)
    ),
    updated_at = now()
WHERE id = 'default'
  AND payload ? 'guides'
  AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'guides') g
        WHERE g->>'visibleUntil' = '2026-12-31T00:00:00Z'
  );

UPDATE guide_snapshot
SET payload = payload || jsonb_build_object('guides', (
        SELECT jsonb_agg(
            CASE
                WHEN g->>'expiresAt' = '2026-12-31T00:00:00Z'
                    THEN jsonb_set(g, '{expiresAt}', 'null'::jsonb)
                ELSE g
            END
        )
        FROM jsonb_array_elements(payload->'guides') g)
    ),
    updated_at = now()
WHERE id = 'default'
  AND payload ? 'guides'
  AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'guides') g
        WHERE g->>'expiresAt' = '2026-12-31T00:00:00Z'
  );

UPDATE material_snapshot
SET payload = payload || jsonb_build_object('materials', (
        SELECT jsonb_agg(
            CASE
                WHEN m->>'visibleUntil' = '2026-12-31T00:00:00Z'
                    THEN jsonb_set(m, '{visibleUntil}', 'null'::jsonb)
                ELSE m
            END
        )
        FROM jsonb_array_elements(payload->'materials') m)
    ),
    updated_at = now()
WHERE id = 'default'
  AND payload ? 'materials'
  AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'materials') m
        WHERE m->>'visibleUntil' = '2026-12-31T00:00:00Z'
  );

UPDATE resource_items
SET visible_until = NULL
WHERE visible_until = '2026-12-31T00:00:00Z'::timestamptz;

UPDATE resource_download_entries
SET expires_at = NULL
WHERE expires_at = '2026-12-31T00:00:00Z'::timestamptz;