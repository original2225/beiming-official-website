-- V61：resource 下载入口支持 DRIVE_MOUNT（2026-12-26 加）
--
-- 背景：花蝉 2026-12-26 问「不能提供下载?在官网里面达到我的要求?」——
-- 盘位（drive-mount）里已经能浏览、预览、下载 OneDrive 文件，但资源库的下载入口
-- 只有 CLOUDREVE_SHARE 和 EXTERNAL_URL 两种，没法把盘位文件登记成资源条目。
-- 这次给 provider 白名单加 DRIVE_MOUNT，并给入口补两列：
--   drive_mount_id   —— 盘位 id（如 onedrive），与 drive-mount 的 mountId 一致
--   drive_mount_path —— 相对盘位根的 POSIX 路径（如 资源包/整合包 1.2.zip）
--
-- 为什么单独存两列而不是复用 share_url：
--   share_url 的语义是「外部 HTTP 地址」，下载票据直接把它当 downloadUrl 返回；
--   盘位文件要的是「盘位 id + 相对路径」，换票据时后端拼成同域直链
--   /api/v1/drive-mounts/{mountId}/content?path=…，两者不能混。

ALTER TABLE resource_download_entries DROP CONSTRAINT IF EXISTS resource_download_entries_provider_check;
ALTER TABLE resource_download_entries
    ADD CONSTRAINT resource_download_entries_provider_check
    CHECK (provider IN ('CLOUDREVE_SHARE', 'EXTERNAL_URL', 'DRIVE_MOUNT'));

ALTER TABLE resource_download_entries ADD COLUMN IF NOT EXISTS drive_mount_id text;
ALTER TABLE resource_download_entries ADD COLUMN IF NOT EXISTS drive_mount_path text;

COMMENT ON COLUMN resource_download_entries.drive_mount_id   IS 'DRIVE_MOUNT：盘位 id（drive-mount 的 mountId）；其它 provider 为 null';
COMMENT ON COLUMN resource_download_entries.drive_mount_path IS 'DRIVE_MOUNT：相对盘位根的 POSIX 路径；其它 provider 为 null';
