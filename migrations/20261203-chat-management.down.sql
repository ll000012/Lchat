-- 回滚说明：SQLite 不支持 DROP COLUMN 的通用回滚，
-- conversations 上新增的 status / dissolved_at / dissolved_by 三列会保留（默认 active，不影响旧代码）。
DROP TABLE IF EXISTS chat_operation_logs;
DROP TABLE IF EXISTS message_user_states;
DROP TABLE IF EXISTS conversation_clear_states;
