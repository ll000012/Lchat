package com.lchat.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/** 统一创建 LChat 通知渠道和点击行为，HMS / UnifiedPush 共用。 */
public final class LChatNotification {
    private static final String CHANNEL_MESSAGES = "lchat_messages";
    private static final String GROUP = "lchat_messages_group";

    private LChatNotification() {}

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;

        NotificationChannel messages = new NotificationChannel(
            CHANNEL_MESSAGES, "聊天消息", NotificationManager.IMPORTANCE_HIGH
        );
        messages.setDescription("LChat 新消息提醒");
        messages.enableVibration(true);
        messages.setShowBadge(true);
        manager.createNotificationChannel(messages);
    }

    public static boolean canNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33) {
            boolean granted = ContextCompat.checkSelfPermission(
                context, "android.permission.POST_NOTIFICATIONS"
            ) == PackageManager.PERMISSION_GRANTED;
            if (!granted) return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    public static void showMessage(Context context, int conversationId, int messageId) {
        if (conversationId <= 0) return;
        if (!canNotify(context)) return;
        // 正在这个会话里看着页面时不再弹通知。
        if (MainActivity.isVisible
            && LChatPushStore.getActiveConversation(context) == conversationId) {
            return;
        }

        ensureChannels(context);
        int notifyId = messageId > 0 ? messageId : conversationId;
        String tag = "lchat-conversation-" + conversationId;

        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("com.lchat.app.PUSH_OPEN");
        intent.setData(Uri.parse("lchat://open?conversationId=" + conversationId));
        intent.putExtra("conversationId", String.valueOf(conversationId));
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            conversationId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("LChat")
            .setContentText("收到一条新消息")
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setGroup(GROUP)
            .setContentIntent(pendingIntent)
            .build();

        try {
            NotificationManagerCompat.from(context).notify(tag, notifyId, notification);
        } catch (SecurityException ignored) {
            // Android 13 未授权时静默失败，前端会显示“通知权限未开启”。
        }
    }
}
