-- 2026-11-26 推送设备登记（正向迁移）
-- 执行：
--   npx wrangler d1 execute luojf-chat --remote --file=./migrations/20261126-push-devices.up.sql
--
-- 设计说明：
-- 1) 一台设备同一时间只对应一个账号，device_id 全局唯一；
--    同设备切换账号时，由服务端把记录更新到新账号，不保留旧账号的推送目标。
-- 2) 只保存推送所需的最小信息，不保存聊天正文、不保存每条消息的通知日志。
-- 3) token 失效时置 invalid_at，不删除历史记录；重新注册时清空。

CREATE TABLE IF NOT EXISTS push_devices (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id        TEXT    NOT NULL,
  provider         TEXT    NOT NULL CHECK (provider IN ('huawei', 'unifiedpush')),
  token            TEXT    NOT NULL,
  enabled          INTEGER NOT NULL DEFAULT 1,
  created_at       INTEGER NOT NULL,
  token_updated_at INTEGER NOT NULL,
  last_seen_at     INTEGER NOT NULL,
  invalid_at       INTEGER,
  UNIQUE (device_id)
);

CREATE INDEX IF NOT EXISTS idx_push_devices_user_enabled
  ON push_devices(user_id, enabled, invalid_at);
CREATE INDEX IF NOT EXISTS idx_push_devices_provider
  ON push_devices(provider, enabled, invalid_at);
