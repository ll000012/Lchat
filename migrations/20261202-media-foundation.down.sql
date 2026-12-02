-- 回滚：20261202-media-foundation
-- 顺序与 up 相反；media_files 依赖 messages / conversations，先删引用方。

DROP INDEX IF EXISTS idx_media_restrictions_media;
DROP INDEX IF EXISTS idx_media_restrictions_user;
DROP TABLE IF EXISTS media_restrictions;

DROP INDEX IF EXISTS idx_maintenance_type;
DROP TABLE IF EXISTS system_maintenance_logs;

DROP INDEX IF EXISTS idx_avatar_moderation_user;
DROP INDEX IF EXISTS idx_avatar_moderation_status;
DROP TABLE IF EXISTS avatar_moderation;

DROP INDEX IF EXISTS idx_media_view_media;
DROP TABLE IF EXISTS media_view_sessions;

DROP INDEX IF EXISTS idx_media_moderation_status;
DROP INDEX IF EXISTS idx_media_moderation_media;
DROP TABLE IF EXISTS media_moderation;

DROP INDEX IF EXISTS idx_media_files_sender;
DROP INDEX IF EXISTS idx_media_files_moderation;
DROP INDEX IF EXISTS idx_media_files_expiry;
DROP INDEX IF EXISTS idx_media_files_message;
DROP TABLE IF EXISTS media_files;

DROP TABLE IF EXISTS media_review_permissions;

ALTER TABLE users DROP COLUMN avatar_media_id;
