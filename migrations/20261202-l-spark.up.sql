-- L火花：双向好友互动系统
-- 设计原则：每对好友一条火花记录；每日互动一条；双方开关独立；事件只记状态，不记聊天内容。

CREATE TABLE IF NOT EXISTS chat_sparks (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_low_id             INTEGER NOT NULL,
  user_high_id            INTEGER NOT NULL,
  conversation_id         INTEGER NOT NULL,
  status                  TEXT    NOT NULL DEFAULT 'off'
                          CHECK (status IN ('off','pending','active','buffer','rekindle_wait','rekindling','extinguished')),
  enabled_by_user_low     INTEGER NOT NULL DEFAULT 0,
  enabled_by_user_high    INTEGER NOT NULL DEFAULT 0,
  current_streak_days     INTEGER NOT NULL DEFAULT 0,
  max_streak_days         INTEGER NOT NULL DEFAULT 0,
  initial_progress        INTEGER NOT NULL DEFAULT 0,
  rekindle_progress       INTEGER NOT NULL DEFAULT 0,
  rekindle_started_at     INTEGER,
  rekindle_deadline       INTEGER,
  rekindle_deadline_date  TEXT,
  window_days             INTEGER NOT NULL DEFAULT 0,
  cooling_started_date    TEXT,
  buffer_date             TEXT,
  last_mutual_active_date TEXT,
  current_level           TEXT    NOT NULL DEFAULT 'none',
  first_lit_at            INTEGER,
  extinguished_at         INTEGER,
  created_at              INTEGER NOT NULL,
  updated_at              INTEGER NOT NULL,
  UNIQUE (user_low_id, user_high_id),
  UNIQUE (conversation_id)
);

CREATE TABLE IF NOT EXISTS chat_spark_daily_activity (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  spark_id                  INTEGER NOT NULL,
  activity_date             TEXT    NOT NULL,
  user_low_has_sent         INTEGER NOT NULL DEFAULT 0,
  user_high_has_sent        INTEGER NOT NULL DEFAULT 0,
  user_low_first_message_at INTEGER,
  user_high_first_message_at INTEGER,
  is_mutual_active          INTEGER NOT NULL DEFAULT 0,
  created_at                INTEGER NOT NULL,
  updated_at                INTEGER NOT NULL,
  UNIQUE (spark_id, activity_date)
);

CREATE TABLE IF NOT EXISTS chat_spark_settings (
  user_id         INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 0,
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (user_id, conversation_id)
);

CREATE TABLE IF NOT EXISTS chat_spark_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  spark_id    INTEGER NOT NULL,
  event_type  TEXT    NOT NULL,
  old_status  TEXT,
  new_status  TEXT,
  streak_days INTEGER NOT NULL DEFAULT 0,
  event_time  INTEGER NOT NULL,
  metadata    TEXT
);

CREATE INDEX IF NOT EXISTS idx_chat_sparks_status ON chat_sparks(status);
CREATE INDEX IF NOT EXISTS idx_chat_sparks_conversation ON chat_sparks(conversation_id);
CREATE INDEX IF NOT EXISTS idx_chat_spark_daily_spark ON chat_spark_daily_activity(spark_id, activity_date);
CREATE INDEX IF NOT EXISTS idx_chat_spark_events_spark ON chat_spark_events(spark_id, event_time);
CREATE INDEX IF NOT EXISTS idx_chat_spark_settings_user ON chat_spark_settings(user_id);
