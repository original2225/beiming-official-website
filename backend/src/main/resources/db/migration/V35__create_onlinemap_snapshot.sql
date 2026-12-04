-- 在线地图模块持久化：整包 JSON 快照（照 V30 guide / V32 material 的路子）。
--
-- 背景：OnlineMapStore 一直是纯内存 LinkedHashMap，容器一重启，后台配的 provider、
-- 世界、图层、标记、区域全部回到 seed 的两条演示数据。线上表现是「配完当天好好的，
-- 第二天全没了」。
--
-- 选型：地图元数据量级很小（几个 provider、每服几层/几十个标记），读多写少，
-- 整包快照单行 jsonb 足够；拆表只会让回读代码多出七八处能错的地方。
-- 单行主键固定 'default'，写入整包覆盖，读取整包还原。
CREATE TABLE IF NOT EXISTS online_map_snapshot (
    id         TEXT PRIMARY KEY,
    payload    JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
