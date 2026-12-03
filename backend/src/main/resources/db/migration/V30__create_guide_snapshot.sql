-- 指南模块持久化：整包 JSON 快照。
--
-- 背景：GuideStore 此前是纯内存 ConcurrentHashMap，容器一重启，
-- 后台改的每一篇指南、每一条用户修正建议、每一份版本记录全部消失，
-- 只留下 seed() 里写死的英文样例。线上表现是「改完当天好好的，第二天全回去了」。
--
-- 选型：指南数据量小（数十篇、每篇数千字），读多写少，整包快照一天几次写入，
-- 单行 jsonb 完全够用；拆成七八张表只会让回读逻辑多出七八处能出错的地方。
-- 单行主键固定为 'default'，写入时整包覆盖，读取时整包还原。
CREATE TABLE IF NOT EXISTS guide_snapshot (
    id         TEXT PRIMARY KEY,
    payload    JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
