-- 素材库持久化：整包 JSON 快照。
--
-- 背景：MaterialStore 此前是纯内存 ConcurrentHashMap（materials / categories /
-- assets / upload sessions / idempotency / audits），容器一重启，管理员审核过的
-- 素材、建过的分类、上传会话、审计流水全部消失，只留下 seed() 里的演示数据。
--
-- 选型与 guide_snapshot 一致：素材量级是「几百条元数据 + 审计流水」，读多写少，
-- 整包快照一天几十次写入完全够用；拆成六张表只会让回读多出六处能出错的地方。
-- 单行主键固定 'default'，写时整包覆盖，读时整包还原。
CREATE TABLE IF NOT EXISTS material_snapshot (
    id         TEXT PRIMARY KEY,
    payload    JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
