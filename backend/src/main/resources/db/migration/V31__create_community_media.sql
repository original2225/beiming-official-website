-- 社区图片与视频附件。
--
-- 为什么单开一张表而不是往 community_posts 加列：一条帖子可以挂多张图，
-- 而且图片同时能出现在评论里；挂在帖子行上就变成「一篇只能一张」。
--
-- 磁盘上按 file_name 存放，本表只记元数据。配额（视频 200MB/人/天）
-- 靠 (uploader_user_id, kind, created_at) 聚合算，所以索引按这个顺序建。

CREATE TABLE community_media (
    media_id         TEXT PRIMARY KEY,
    uploader_user_id TEXT        NOT NULL,
    kind             TEXT        NOT NULL CHECK (kind IN ('IMAGE', 'VIDEO')),
    file_name        TEXT        NOT NULL UNIQUE,
    mime_type        TEXT        NOT NULL,
    bytes            BIGINT      NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 日配额查询：WHERE uploader_user_id = ? AND kind = 'VIDEO' AND created_at >= 今日零点
CREATE INDEX idx_community_media_daily
    ON community_media (uploader_user_id, kind, created_at);

COMMENT ON TABLE community_media IS '社区帖文与评论的图片/视频附件；文件本体在 beiming-backend-data 卷的 community-media 目录';
COMMENT ON COLUMN community_media.bytes IS '文件字节数，日配额按它累加';
