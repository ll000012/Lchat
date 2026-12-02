-- 20261203 聊天记录管理与群聊生命周期
-- 增量迁移：不删除、不改写任何既有消息与会话数据。

-- 1. 群聊生命周期（active / dissolved），解散不物理删除会话
ALTER TABLE conversations ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE conversations ADD COLUMN dissolved_at INTEGER;
ALTER TABLE conversations ADD COLUMN dissolved_by INTEGER;

-- 2. 单个用户对某个会话的清空边界（只影响自己这一侧）
CREATE TABLE IF NOT EXISTS conversation_clear_states (
  conversation_id            INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id                    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cleared_through_message_id INTEGER NOT NULL DEFAULT 0,
  cleared_at                 INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_clear_states_user
  ON conversation_clear_states (user_id, conversation_id);

-- 3. 单条消息对单个用户的个人侧删除状态
CREATE TABLE IF NOT EXISTS message_user_states (
  message_id      INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  deleted_at      INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_message_user_states_user
  ON message_user_states (user_id, conversation_id);

-- 4. 操作审计（只记行为与数量，不记聊天正文/图片/语音内容）
CREATE TABLE IF NOT EXISTS chat_operation_logs (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  operator_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_type   TEXT    NOT NULL,
  conversation_id  INTEGER,
  affected_count   INTEGER NOT NULL DEFAULT 0,
  operation_status TEXT    NOT NULL DEFAULT 'success',
  error_code       TEXT,
  created_at       INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_op_logs_user
  ON chat_operation_logs (operator_user_id, created_at);
