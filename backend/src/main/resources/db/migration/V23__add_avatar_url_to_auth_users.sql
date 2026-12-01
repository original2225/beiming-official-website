-- 账号级头像：与成员档案解耦（2026-11-30）
--
-- 成员档案（profile_members）只在白名单考核通过后建立，而注册用户此时是
-- PENDING_PROFILE、没有成员档案。个人档案页的头像属于「账号」而不是「成员身份」：
-- 一个还没通过考核的人也应该能设置自己的头像。
--
-- 因此头像地址落到 auth_users；profile_members.avatar_url 继续保留为成员档案头像。
-- 读取时成员档案没有头像就回落到账号头像，两边都为空才显示占位。

ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS avatar_url text;
