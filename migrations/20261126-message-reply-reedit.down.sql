-- 2026-11-26 消息引用回复 + 撤回后一次性重新编辑（回滚）
DROP INDEX IF EXISTS idx_message_recalls_reedit;
DROP INDEX IF EXISTS idx_messages_reedit_of;

ALTER TABLE message_recalls DROP COLUMN reedit_at;
ALTER TABLE message_recalls DROP COLUMN reedit_message_id;
ALTER TABLE message_recalls DROP COLUMN reedit_allowed;
ALTER TABLE message_recalls DROP COLUMN reedit_used;

ALTER TABLE messages DROP COLUMN reedit_of_message_id;
ALTER TABLE messages DROP COLUMN reply_to_message_id;
