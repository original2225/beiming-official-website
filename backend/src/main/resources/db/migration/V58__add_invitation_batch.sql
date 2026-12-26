-- 邀请码批次（2026-12-26 花蝉定）
--
-- 花蝉原话：「每次生成的邀请码同一批的前缀要保持一致，并且有迹可循，比如几几年多少月
-- 多少号的英文数字结合的前缀，比如今天是 26DEC26- 前缀，每次复制都从这一批的 N 个
-- 邀请码中随机挑选一个复制，并且保证使用过的邀请码不得再次被使用」。
--
-- batch_id：一批共享一个 id；老码为 NULL（不假造批次，否则「随机取一张」会把历史散码
-- 混进新批）。code_prefix 的语义随之升级为批次前缀（如 26DEC26），不再是 BM-XXXXX
-- 那种从随机码截断出来的假前缀。

ALTER TABLE auth_invitations ADD COLUMN IF NOT EXISTS batch_id text;

CREATE INDEX IF NOT EXISTS idx_auth_invitations_batch_id ON auth_invitations (batch_id);
