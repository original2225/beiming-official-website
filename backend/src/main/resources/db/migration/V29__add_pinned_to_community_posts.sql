-- 社区帖子置顶（2026-12-03）
--
-- 背景：前端 PostListPage 早就写好「置顶」分组，只认响应里的 pinned=true；
-- 后端此前根本没有这一列，分组因此永远不会触发。
-- pinned 用 NOT NULL DEFAULT FALSE，保证旧帖子读出来是确定的 false，而不是 null；
-- pinned_at 只在置顶时写入，取消置顶置空，用于「置顶内部按置顶时间倒序」。
ALTER TABLE community_posts ADD COLUMN pinned boolean NOT NULL DEFAULT false;
ALTER TABLE community_posts ADD COLUMN pinned_at timestamptz;

-- 列表固定按 pinned DESC, created_at DESC 取数，索引与之对齐，避免文件排序。
CREATE INDEX idx_community_posts_pinned_created_at ON community_posts (pinned DESC, created_at DESC);
