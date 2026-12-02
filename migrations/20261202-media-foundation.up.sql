-- 多媒体基础表（阶段 2）
-- 目标：在不改动 messages 表结构的前提下，为图片 / 闪照 / 语音 / 头像提供元数据、
-- 审核、一次性查看、限制和运维日志的落点。全部新增，无破坏性变更。

-- 1. 文件元数据
CREATE TABLE IF NOT EXISTS media_files (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id   INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
  message_id        INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  media_type        TEXT    NOT NULL CHECK (media_type IN ('image', 'flash', 'voice', 'avatar')),
  storage_provider  TEXT    NOT NULL DEFAULT 'r2' CHECK (storage_provider IN ('r2', 'supabase')),
  storage_bucket    TEXT    NOT NULL,
  storage_path      TEXT    NOT NULL,
  file_size         INTEGER NOT NULL,
  mime_type         TEXT    NOT NULL,
  -- 服务端嗅探出的真实类型，不信任客户端 Content-Type
  sniffed_type      TEXT    NOT NULL DEFAULT '',
  content_hash      TEXT    NOT NULL DEFAULT '',
  width             INTEGER NOT NULL DEFAULT 0,
  height            INTEGER NOT NULL DEFAULT 0,
  duration_ms       INTEGER NOT NULL DEFAULT 0,
  media_status      TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (media_status IN ('pending','active','opening','viewed','destroyed','expired','deleted','failed')),
  moderation_status TEXT    NOT NULL DEFAULT 'pending_scan'
                    CHECK (moderation_status IN ('pending_scan','normal','restricted','pending_review','approved','rejected','expired','deleted')),
  created_at        INTEGER NOT NULL,
  expires_at        INTEGER NOT NULL,
  deleted_at        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_media_files_message ON media_files(message_id);
CREATE INDEX IF NOT EXISTS idx_media_files_expiry ON media_files(expires_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_files_moderation ON media_files(moderation_status, created_at);
CREATE INDEX IF NOT EXISTS idx_media_files_sender ON media_files(sender_id, created_at);

-- 2. 自动检测与人工审核记录
CREATE TABLE IF NOT EXISTS media_moderation (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  media_id            INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
  scan_result         TEXT    NOT NULL DEFAULT '',
  detected_categories TEXT    NOT NULL DEFAULT '',
  confidence          REAL    NOT NULL DEFAULT 0,
  moderation_status   TEXT    NOT NULL DEFAULT 'pending_review',
  reviewer_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_reason       TEXT    NOT NULL DEFAULT '',
  reviewed_at         INTEGER,
  created_at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_moderation_media ON media_moderation(media_id, created_at);
CREATE INDEX IF NOT EXISTS idx_media_moderation_status ON media_moderation(moderation_status, created_at);

-- 3. 闪照一次性查看会话（只存 token 哈希，不存明文）
CREATE TABLE IF NOT EXISTS media_view_sessions (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  media_id           INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
  viewer_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_token_hash TEXT    NOT NULL UNIQUE,
  opened_at          INTEGER NOT NULL,
  expires_at         INTEGER NOT NULL,
  destroyed_at       INTEGER,
  session_status     TEXT    NOT NULL DEFAULT 'open'
                     CHECK (session_status IN ('open','consumed','destroyed','expired','failed')),
  -- 加载失败的安全恢复次数；只有“未成功渲染”才允许消耗，且上限 2 次
  recover_attempts   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_media_view_media ON media_view_sessions(media_id, opened_at);

-- 4. 头像审核队列
CREATE TABLE IF NOT EXISTS avatar_moderation (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_id             INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
  avatar_path          TEXT    NOT NULL DEFAULT '',
  previous_avatar_path TEXT    NOT NULL DEFAULT '',
  moderation_status    TEXT    NOT NULL DEFAULT 'pending'
                       CHECK (moderation_status IN ('pending','approved','rejected','cancelled')),
  reviewer_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_reason        TEXT    NOT NULL DEFAULT '',
  created_at           INTEGER NOT NULL,
  reviewed_at          INTEGER
);
CREATE INDEX IF NOT EXISTS idx_avatar_moderation_status ON avatar_moderation(moderation_status, created_at);
CREATE INDEX IF NOT EXISTS idx_avatar_moderation_user ON avatar_moderation(user_id, created_at);

-- 5. 保活 / 清理任务日志
CREATE TABLE IF NOT EXISTS system_maintenance_logs (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  task_type        TEXT    NOT NULL,
  execution_status TEXT    NOT NULL CHECK (execution_status IN ('running','success','failed','retrying')),
  execution_time   INTEGER NOT NULL,
  completed_at     INTEGER,
  duration_ms      INTEGER NOT NULL DEFAULT 0,
  detail           TEXT    NOT NULL DEFAULT '',
  error_message    TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_maintenance_type ON system_maintenance_logs(task_type, execution_time);

-- 6. 用户 / 文件级限制
CREATE TABLE IF NOT EXISTS media_restrictions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER REFERENCES users(id) ON DELETE CASCADE,
  media_id         INTEGER REFERENCES media_files(id) ON DELETE CASCADE,
  restriction_type TEXT    NOT NULL
                   CHECK (restriction_type IN ('send_image','send_voice','send_all','view_media','account')),
  reason           TEXT    NOT NULL DEFAULT '',
  created_at       INTEGER NOT NULL,
  expires_at       INTEGER,
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_media_restrictions_user ON media_restrictions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_media_restrictions_media ON media_restrictions(media_id);

-- 7. 审核权限分级（不动 platform_roles 的 CHECK，避免重建老表）
CREATE TABLE IF NOT EXISTS media_review_permissions (
  user_id            INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  can_view_isolated  INTEGER NOT NULL DEFAULT 1,
  can_delete_files   INTEGER NOT NULL DEFAULT 1,
  can_restrict_user  INTEGER NOT NULL DEFAULT 0,
  granted_by         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  granted_at         INTEGER NOT NULL
);

-- 8. 用户自定义头像（有图用图，无图继续用颜色 + 首字，老用户不受影响）
ALTER TABLE users ADD COLUMN avatar_media_id INTEGER;
