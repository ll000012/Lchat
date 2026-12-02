package com.lchat.app;

import android.content.Context;

import org.json.JSONObject;
import org.unifiedpush.android.connector.FailedReason;
import org.unifiedpush.android.connector.MessagingReceiver;
import org.unifiedpush.android.connector.data.PushEndpoint;
import org.unifiedpush.android.connector.data.PushMessage;

import java.nio.charset.StandardCharsets;

/** UnifiedPush 分发器（ntfy 等）唤醒 LChat 后的接收端。 */
public class LChatPushReceiver extends MessagingReceiver {
    @Override
    public void onMessage(Context context, PushMessage message, String instance) {
        if (message == null || message.getContent() == null) return;
        int conversationId = 0;
        int messageId = 0;
        try {
            JSONObject payload = new JSONObject(
                new String(message.getContent(), StandardCharsets.UTF_8)
            );
            if ("lchat_message".equals(payload.optString("type"))) {
                conversationId = payload.optInt("conversationId", 0);
                messageId = payload.optInt("messageId", 0);
            }
        } catch (Exception ignored) {
            // 非 LChat JSON 的 UnifiedPush 消息不展示，避免把分发器里的其他消息带进来。
            return;
        }
        if (conversationId > 0) {
            LChatNotification.showMessage(context, conversationId, messageId);
        }
    }

    @Override
    public void onNewEndpoint(Context context, PushEndpoint endpoint, String instance) {
        if (endpoint != null && endpoint.getUrl() != null && !endpoint.getUrl().isEmpty()) {
            LChatPushStore.saveUnifiedPush(context, endpoint.getUrl());
        }
    }

    @Override
    public void onRegistrationFailed(Context context, FailedReason reason, String instance) {
        LChatPushStore.setLastError(context, "UnifiedPush 注册失败：" + reason);
    }

    @Override
    public void onUnregistered(Context context, String instance) {
        LChatPushStore.clearTokenIfProvider(context, "unifiedpush");
    }
}
