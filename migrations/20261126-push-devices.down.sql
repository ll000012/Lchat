-- 2026-11-26 推送设备登记（回滚）
DROP INDEX IF EXISTS idx_push_devices_provider;
DROP INDEX IF EXISTS idx_push_devices_user_enabled;
DROP TABLE IF EXISTS push_devices;
