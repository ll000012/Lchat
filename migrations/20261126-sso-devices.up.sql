-- 2026-11-26 账号单点登录 + 登录设备管理（正向迁移）
-- 执行：
--   npx wrangler d1 execute luojf-chat --remote --file=./migrations/20261126-sso-devices.up.sql
--
-- 设计说明：
-- 1) 复用现有 sessions 表作为 login_session，不另建重复表；
-- 2) users.current_session_id 是「用户 -> 当前有效会话」映射，0 表示旧版会话宽限期
--    （迁移时不会批量踢掉老会话，只有该账号下一次登录才会收紧为单会话）；
-- 3) 老会话的 login_at/last_active_at 用 created_at 回填，status 默认 active。

ALTER TABLE users ADD COLUMN current_session_id INTEGER NOT NULL DEFAULT 0;

ALTER TABLE sessions ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN device_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN ip TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN login_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN last_active_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE sessions ADD COLUMN revoked_at INTEGER;
ALTER TABLE sessions ADD COLUMN revoked_reason TEXT NOT NULL DEFAULT '';

-- 用创建时间回填老会话的时间字段，不改变它们的有效状态
UPDATE sessions
SET login_at = created_at, last_active_at = created_at
WHERE login_at = 0;

CREATE INDEX IF NOT EXISTS idx_sessions_user_status ON sessions(user_id, status, id DESC);

CREATE TABLE IF NOT EXISTS login_blocklist (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  block_type  TEXT    NOT NULL CHECK (block_type IN ('ip', 'device')),
  block_value TEXT    NOT NULL,
  reason      TEXT    NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  UNIQUE (user_id, block_type, block_value)
);
CREATE INDEX IF NOT EXISTS idx_login_blocklist_user ON login_blocklist(user_id, id DESC);

CREATE TABLE IF NOT EXISTS login_audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action     TEXT    NOT NULL,
  device_id  TEXT    NOT NULL DEFAULT '',
  ip         TEXT    NOT NULL DEFAULT '',
  detail     TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_audit_user ON login_audit(user_id, id DESC);
