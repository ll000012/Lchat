-- 2026-11-26 账号单点登录 + 登录设备管理（回滚）
-- 仅用于回退本次改造；会丢失登录设备历史、黑名单和审计记录。
-- 注意：如果 D1 版本不支持 DROP COLUMN，可只执行前面的 DROP TABLE / DROP INDEX，
-- 保留的列不会影响旧版代码（旧版只读写原有列）。

DROP INDEX IF EXISTS idx_login_audit_user;
DROP INDEX IF EXISTS idx_login_blocklist_user;
DROP TABLE IF EXISTS login_audit;
DROP TABLE IF EXISTS login_blocklist;

DROP INDEX IF EXISTS idx_sessions_user_status;

ALTER TABLE sessions DROP COLUMN revoked_reason;
ALTER TABLE sessions DROP COLUMN revoked_at;
ALTER TABLE sessions DROP COLUMN status;
ALTER TABLE sessions DROP COLUMN last_active_at;
ALTER TABLE sessions DROP COLUMN login_at;
ALTER TABLE sessions DROP COLUMN ip;
ALTER TABLE sessions DROP COLUMN user_agent;
ALTER TABLE sessions DROP COLUMN device_name;
ALTER TABLE sessions DROP COLUMN device_id;

ALTER TABLE users DROP COLUMN current_session_id;
