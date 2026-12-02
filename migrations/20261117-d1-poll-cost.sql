-- 2026-11-17 D1 轮询降本迁移（生产库已于 2026-11-17 执行过一次，ALTER 部分不要重复跑）
-- 背景：设备 3s 一次 /api/sync，listConversations 每次都 GROUP BY 全表扫 messages，
--       线上统计 avgRowsRead=295、单条查询累计 6,985,421 行，把免费 500 万行/日额度打满。

-- 1) 未读数写入时维护：发消息 +1（不给自己加）、读完清零；轮询直接读列，不再 COUNT 消息
ALTER TABLE conversation_members ADD COLUMN unread_count INTEGER NOT NULL DEFAULT 0;

UPDATE conversation_members
SET unread_count = (
  SELECT COUNT(*) FROM messages m
  WHERE m.conversation_id = conversation_members.conversation_id
    AND m.id > conversation_members.last_read_message_id
    AND m.sender_id != conversation_members.user_id
);

-- 2) 会话最后一条消息 id 写入时维护：轮询时直接 JOIN 主键，不再每轮 MAX(id) 探索引
ALTER TABLE conversations ADD COLUMN last_message_id INTEGER NOT NULL DEFAULT 0;

UPDATE conversations
SET last_message_id = COALESCE(
  (SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = conversations.id), 0
);

-- 3) 未读统计曾经的路径：给 (conversation_id, id, sender_id) 建覆盖索引
CREATE INDEX IF NOT EXISTS idx_messages_conv_sender ON messages(conversation_id, id, sender_id);
