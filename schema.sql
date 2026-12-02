-- QChat · Cloudflare D1 数据库结构
-- 在项目根目录执行：
--   npx wrangler d1 execute luojf-chat --remote --file=./schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  qq_id         TEXT    NOT NULL UNIQUE,
  nickname      TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  avatar_color  TEXT    NOT NULL DEFAULT '#12b7f5',
  bio           TEXT    NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  current_session_id INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_users_nickname ON users(nickname);
CREATE INDEX IF NOT EXISTS idx_users_qq_id ON users(qq_id);

CREATE TABLE IF NOT EXISTS sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  device_id       TEXT    NOT NULL DEFAULT '',
  device_name     TEXT    NOT NULL DEFAULT '',
  user_agent      TEXT    NOT NULL DEFAULT '',
  ip              TEXT    NOT NULL DEFAULT '',
  login_at        INTEGER NOT NULL DEFAULT 0,
  last_active_at  INTEGER NOT NULL DEFAULT 0,
  status          TEXT    NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'logged_out', 'revoked')),
  revoked_at      INTEGER,
  revoked_reason  TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user_status ON sessions(user_id, status, id DESC);

-- 用户自己维护的登录黑名单：按设备 ID 或 IP 禁止登录当前账号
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

-- 登录相关敏感操作审计（登录成功、下线设备、禁止/解除禁止）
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

CREATE TABLE IF NOT EXISTS friend_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message      TEXT    NOT NULL DEFAULT '',
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  UNIQUE (from_user_id, to_user_id)
);
CREATE INDEX IF NOT EXISTS idx_friend_requests_to ON friend_requests(to_user_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_from ON friend_requests(from_user_id, status);

CREATE TABLE IF NOT EXISTS friendships (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships(friend_id);

CREATE TABLE IF NOT EXISTS friend_remarks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remark     TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT    NOT NULL CHECK (type IN ('direct', 'group')),
  name       TEXT    NOT NULL DEFAULT '',
  owner_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  direct_key TEXT    UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_message_id INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id      INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at            INTEGER NOT NULL,
  last_read_message_id INTEGER NOT NULL DEFAULT 0,
  unread_count         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_members_user ON conversation_members(user_id);
CREATE INDEX IF NOT EXISTS idx_members_conversation ON conversation_members(conversation_id);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT    NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'system')),
  body            TEXT    NOT NULL DEFAULT '',
  client_id       TEXT,
  created_at      INTEGER NOT NULL,
  reply_to_message_id  INTEGER,
  reedit_of_message_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);
-- 未读数统计用 (conversation_id, id 范围, sender_id)：做成覆盖索引后只读索引、不回表
CREATE INDEX IF NOT EXISTS idx_messages_conv_sender ON messages(conversation_id, id, sender_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client
  ON messages(conversation_id, client_id) WHERE client_id IS NOT NULL;
-- 同一条撤回消息最多只能生成一条重新编辑消息
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_reedit_of
  ON messages(reedit_of_message_id) WHERE reedit_of_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS message_recalls (
  message_id    INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  recalled_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_body TEXT    NOT NULL,
  recalled_at   INTEGER NOT NULL,
  reedit_used   INTEGER NOT NULL DEFAULT 0,
  reedit_allowed INTEGER NOT NULL DEFAULT 1,
  reedit_message_id INTEGER,
  reedit_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_message_recalls_reedit
  ON message_recalls(reedit_used, recalled_at);

-- ---------------------------------------------------------------------------
-- 平台角色 / 封禁 / 密码状态
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS platform_roles (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT    NOT NULL CHECK (role IN ('admin', 'developer')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_platform_roles_role ON platform_roles(role);

CREATE TABLE IF NOT EXISTS password_flags (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  must_change INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

-- 用户可随时查看的 18 位恢复盐；8 位找回码编码在其中
-- 管理员重置违规用户资料的通知记录
CREATE TABLE IF NOT EXISTS profile_resets (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reset_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason       TEXT    NOT NULL,
  old_nickname TEXT,
  old_bio      TEXT,
  new_nickname TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  seen_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_profile_resets_user ON profile_resets(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_profile_resets_unseen ON profile_resets(user_id, seen_at);

CREATE TABLE IF NOT EXISTS user_recovery (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  salt       TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- 每次开发者解读找回码时递增，保证同一个盐每次解出的 8 位码不同
CREATE TABLE IF NOT EXISTS recovery_counters (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  counter    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_bans (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT    NOT NULL,
  banned_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ban_expirations (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ban_requests (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason         TEXT    NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at     INTEGER NOT NULL,
  reviewed_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ban_requests_status ON ban_requests(status, id);
CREATE INDEX IF NOT EXISTS idx_ban_requests_target ON ban_requests(target_user_id);

-- ---------------------------------------------------------------------------
-- 群管理员
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS group_admins (
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_group_admins_user ON group_admins(user_id);

-- 10 位数字群号，用于搜索群聊
CREATE TABLE IF NOT EXISTS group_codes (
  conversation_id INTEGER PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  group_no        TEXT    NOT NULL UNIQUE,
  created_at      INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_group_codes_no ON group_codes(group_no);

CREATE TABLE IF NOT EXISTS group_settings (
  conversation_id INTEGER PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  searchable      INTEGER NOT NULL DEFAULT 1,
  updated_at      INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- 文字朋友圈
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS moments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT    NOT NULL,
  visibility TEXT    NOT NULL CHECK (visibility IN ('public', 'friends', 'self')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moments_created ON moments(id DESC);
CREATE INDEX IF NOT EXISTS idx_moments_author ON moments(author_id, id);

CREATE TABLE IF NOT EXISTS moment_likes (
  moment_id  INTEGER NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (moment_id, user_id)
);

CREATE TABLE IF NOT EXISTS moment_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  moment_id  INTEGER NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moment_comments ON moment_comments(moment_id, id);

CREATE TABLE IF NOT EXISTS moment_bans (
  moment_id  INTEGER PRIMARY KEY REFERENCES moments(id) ON DELETE CASCADE,
  banned_by  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- 推送设备登记
-- 只保存推送 token，不保存聊天正文或每条消息的通知日志。
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 内置开发者账号（L 号 58898622）
-- 仅保存 PBKDF2 哈希，不保存明文密码；初始密码需在首次登录后立即修改。
-- ---------------------------------------------------------------------------

INSERT OR IGNORE INTO users (qq_id, nickname, password_hash, avatar_color, bio, created_at)
VALUES (
  '58898622',
  '平台维护',
  'pbkdf2-sha256$60000$HpKkfP+6zaOR8+zBx/ytlQ==$9wkQEQmFlFvDP2QYsCiHvsONAO0KMznvhykYnB34V/k=',
  '#7c6cf5',
  '',
  CAST(strftime('%s', 'now') AS INTEGER)
);

INSERT OR IGNORE INTO platform_roles (user_id, role, created_at)
SELECT id, 'developer', CAST(strftime('%s', 'now') AS INTEGER)
FROM users WHERE qq_id = '58898622';

INSERT OR IGNORE INTO password_flags (user_id, must_change, updated_at)
SELECT id, 1, CAST(strftime('%s', 'now') AS INTEGER)
FROM users WHERE qq_id = '58898622';

-- 所有已有账号都自动和开发者成为好友
INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at)
SELECT u.id, d.id, CAST(strftime('%s', 'now') AS INTEGER)
FROM users u, users d
WHERE d.qq_id = '58898622' AND u.id <> d.id;

INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at)
SELECT d.id, u.id, CAST(strftime('%s', 'now') AS INTEGER)
FROM users u, users d
WHERE d.qq_id = '58898622' AND u.id <> d.id;
