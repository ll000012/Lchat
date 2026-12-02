-- 2026-11-26 消息引用回复 + 撤回后一次性重新编辑（正向迁移）
--
-- 1) messages.reply_to_message_id：引用关系只存原消息 ID，不重复存原文；
-- 2) messages.reedit_of_message_id：这条消息是由哪条撤回消息重新编辑而来；
--    唯一索引保证同一条撤回消息最多生成一条重编辑消息；
-- 3) message_recalls.reedit_used / reedit_message_id / reedit_at：
--    记录 5 分钟一次性资格是否已被消耗、消耗后生成的新消息。

ALTER TABLE messages ADD COLUMN reply_to_message_id INTEGER;
ALTER TABLE messages ADD COLUMN reedit_of_message_id INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_reedit_of
  ON messages(reedit_of_message_id) WHERE reedit_of_message_id IS NOT NULL;

ALTER TABLE message_recalls ADD COLUMN reedit_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE message_recalls ADD COLUMN reedit_allowed INTEGER NOT NULL DEFAULT 1;
ALTER TABLE message_recalls ADD COLUMN reedit_message_id INTEGER;
ALTER TABLE message_recalls ADD COLUMN reedit_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_message_recalls_reedit
  ON message_recalls(reedit_used, recalled_at);
