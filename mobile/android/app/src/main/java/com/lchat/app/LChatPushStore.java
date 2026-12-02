package com.lchat.app;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * 只保存推送 provider / token / 活跃会话，不保存聊天正文。
 * token 在 Android 本地 SharedPreferences 中；服务端只保存同一份 token 用于下发。
 */
public final class LChatPushStore {
    private static final String PREFS = "lchat_push";
    private static final String KEY_PROVIDER = "provider";
    private static final String KEY_TOKEN = "token";
    private static final String KEY_LAST_ERROR = "last_error";
    private static final String KEY_ACTIVE_CONVERSATION = "active_conversation";
    private static final String KEY_NTFY_TOPIC = "ntfy_topic";
    private static final String KEY_NTFY_CONNECTED = "ntfy_connected";

    private LChatPushStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext()
            .getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void save(Context context, String provider, String token) {
        prefs(context).edit()
            .putString(KEY_PROVIDER, provider == null ? "" : provider)
            .putString(KEY_TOKEN, token == null ? "" : token)
            .remove(KEY_LAST_ERROR)
            .apply();
    }

    /** HMS 回调只在当前没有 provider 或本来就是华为时写入。 */
    public static void saveHuawei(Context context, String token) {
        String provider = getProvider(context);
        if (provider.isEmpty() || "huawei".equals(provider)) {
            save(context, "huawei", token);
        }
    }

    /** UnifiedPush 回调只在当前没有 provider 或本来就是 UnifiedPush 时写入。 */
    public static void saveUnifiedPush(Context context, String token) {
        String provider = getProvider(context);
        if (provider.isEmpty() || "unifiedpush".equals(provider)) {
            save(context, "unifiedpush", token);
        }
    }

    /**
     * 应用内 ntfy 长连接：provider 仍沿用 unifiedpush，服务端按 HTTPS endpoint 下发，
     * 这样不需要改 D1 的 provider 约束；topic 存在本地，endpoint 交给服务端。
     */
    public static void saveNtfy(Context context, String topic, String endpoint) {
        prefs(context).edit()
            .putString(KEY_PROVIDER, "unifiedpush")
            .putString(KEY_TOKEN, endpoint == null ? "" : endpoint)
            .putString(KEY_NTFY_TOPIC, topic == null ? "" : topic)
            .putBoolean(KEY_NTFY_CONNECTED, false)
            .remove(KEY_LAST_ERROR)
            .apply();
    }

    public static String getNtfyTopic(Context context) {
        return prefs(context).getString(KEY_NTFY_TOPIC, "");
    }

    public static boolean hasNtfyTopic(Context context) {
        return !getNtfyTopic(context).isEmpty();
    }

    public static void setNtfyConnected(Context context, boolean connected) {
        prefs(context).edit().putBoolean(KEY_NTFY_CONNECTED, connected).apply();
    }

    public static boolean isNtfyConnected(Context context) {
        return prefs(context).getBoolean(KEY_NTFY_CONNECTED, false);
    }

    /** 只有当前 provider 匹配时才清空，避免 HMS 回调把 UnifiedPush token 覆盖掉。 */
    public static void clearTokenIfProvider(Context context, String provider) {
        SharedPreferences p = prefs(context);
        if (provider == null || provider.equals(p.getString(KEY_PROVIDER, ""))) {
            p.edit().remove(KEY_PROVIDER).remove(KEY_TOKEN).apply();
        }
    }

    public static void clearAll(Context context) {
        prefs(context).edit().clear().apply();
    }

    public static String getProvider(Context context) {
        return prefs(context).getString(KEY_PROVIDER, "");
    }

    public static String getToken(Context context) {
        return prefs(context).getString(KEY_TOKEN, "");
    }

    public static boolean isRegistered(Context context) {
        return !getToken(context).isEmpty();
    }

    public static void setLastError(Context context, String error) {
        prefs(context).edit().putString(KEY_LAST_ERROR, error == null ? "" : error).apply();
    }

    public static String getLastError(Context context) {
        return prefs(context).getString(KEY_LAST_ERROR, "");
    }

    public static void setActiveConversation(Context context, int conversationId) {
        prefs(context).edit().putInt(KEY_ACTIVE_CONVERSATION, conversationId).apply();
    }

    public static int getActiveConversation(Context context) {
        return prefs(context).getInt(KEY_ACTIVE_CONVERSATION, 0);
    }
}
