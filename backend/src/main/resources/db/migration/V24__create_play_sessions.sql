-- 游玩记录：把「考勤积分」换成玩家真实的上线/下线记录（2026-12-01）
--
-- 数据源头在游戏服，不在官网：Bukkit/Paper 插件在 PlayerJoinEvent / PlayerQuitEvent
-- 上报到这里。所以这张表只负责存，不负责算。
--
-- left_at 与 duration_seconds 必须可空：玩家还在线时没有下线时间，
-- 若写成 NOT NULL 就只能拿「当前时间」填，在线时长会永远算成 0。

CREATE TABLE IF NOT EXISTS play_sessions (
    session_id       uuid PRIMARY KEY,
    -- auth_users.user_id 是 text（usr_ 前缀），不是 uuid
    user_id          text NOT NULL REFERENCES auth_users (user_id) ON DELETE CASCADE,
    server_name      text NOT NULL,
    -- 游戏服的玩家名，用于上报时对齐账号（同一账号可能改名）
    player_name      text,
    joined_at        timestamptz NOT NULL,
    left_at          timestamptz,
    duration_seconds integer,
    -- MANUAL：后台补录；PLUGIN：游戏服插件上报
    source           text NOT NULL DEFAULT 'PLUGIN',
    created_at       timestamptz NOT NULL DEFAULT now()
);

-- 个人页按「最近一次上线」倒序翻页
CREATE INDEX IF NOT EXISTS idx_play_sessions_user_joined
    ON play_sessions (user_id, joined_at DESC);

-- 一个玩家在同一台服上只能有一条未结束的记录：
-- 插件重复上报 join（重连、热重载）不该在页面上多出一条「在线中」。
CREATE UNIQUE INDEX IF NOT EXISTS ux_play_sessions_open
    ON play_sessions (user_id, server_name)
    WHERE left_at IS NULL;
