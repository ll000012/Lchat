package com.lchat.app;

import android.os.Bundle;

import com.huawei.hms.push.HmsMessageService;
import com.huawei.hms.push.RemoteMessage;

import java.util.Map;

/** 华为 HMS Push 的 Token 刷新和可选透传消息处理。 */
public class LChatHmsMessageService extends HmsMessageService {
    @Override
    public void onNewToken(String token) {
        if (token != null && !token.isEmpty()) {
            LChatPushStore.saveHuawei(this, token);
        }
    }

    @Override
    public void onNewToken(String token, Bundle bundle) {
        onNewToken(token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (message == null) return;
        Map<String, String> data = message.getDataOfMap();
        if (data == null) return;
        int conversationId = parseInt(data.get("conversationId"));
        int messageId = parseInt(data.get("messageId"));
        if (conversationId > 0) {
            LChatNotification.showMessage(this, conversationId, messageId);
        }
    }

    private int parseInt(String value) {
        try {
            return Integer.parseInt(value == null ? "" : value);
        } catch (Exception ignored) {
            return 0;
        }
    }
}
