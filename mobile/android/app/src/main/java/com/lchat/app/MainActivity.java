package com.lchat.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static volatile boolean isVisible = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LChatPushPlugin.class);
        super.onCreate(savedInstanceState);
        LChatNotification.ensureChannels(this);
        handlePushIntent(getIntent(), 0);
    }

    @Override
    public void onResume() {
        super.onResume();
        isVisible = true;
    }

    @Override
    public void onPause() {
        isVisible = false;
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handlePushIntent(intent, 0);
    }

    private void handlePushIntent(Intent intent, int attempt) {
        if (intent == null) return;
        String conversationId = null;
        Uri data = intent.getData();
        if (data != null && "lchat".equals(data.getScheme())) {
            conversationId = data.getQueryParameter("conversationId");
        }
        if (conversationId == null && intent.getExtras() != null) {
            Object value = intent.getExtras().get("conversationId");
            if (value != null) conversationId = String.valueOf(value);
        }
        if (conversationId == null || conversationId.isEmpty()) return;
        final String target = conversationId;
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(
                "https://luojf.pages.dev/?conversation=" + Uri.encode(target)
            ));
        } else if (attempt < 4) {
            getWindow().getDecorView().postDelayed(
                () -> handlePushIntent(intent, attempt + 1), 500
            );
        }
    }
}
