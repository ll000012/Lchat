package com.lchat.app;

import android.Manifest;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.huawei.hms.aaid.HmsInstanceId;
import com.huawei.hms.api.HuaweiMobileServicesUtil;
import com.huawei.hms.push.HmsMessaging;

import org.json.JSONObject;
import org.unifiedpush.android.connector.UnifiedPush;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

@CapacitorPlugin(
    name = "LChatPush",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class LChatPushPlugin extends Plugin {
    private static final String UP_INSTANCE = "lchat";
    private static final String NTFY_PACKAGE = "io.heckel.ntfy";
    private static final String NTFY_ASSET = "ntfy/ntfy-1.25.2-fdroid-release.apk";
    private static final long NTFY_APK_SIZE = 9249866L;

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatus());
    }

    @PluginMethod
    public void register(PluginCall call) {
        Context context = getContext();
        String provider = LChatPushStore.getProvider(context);
        if (LChatPushStore.isRegistered(context)) {
            // 1.2 的应用内长连接会留下 ntfy_topic；这里主动停掉旧服务并清掉旧 token，
            // 重新走用户要求的 UnifiedPush + ntfy 分发器方案。
            if ("unifiedpush".equals(provider) && LChatPushStore.hasNtfyTopic(context)) {
                LChatPushStore.clearAll(context);
            } else {
                call.resolve(buildStatus());
                return;
            }
        }

        String appId = readAgcAppId(context);
        if (hmsAvailable(context) && appId != null && !appId.isEmpty()) {
            requestHmsToken(call, appId);
            return;
        }
        registerUnifiedPush(call, null);
    }

    @PluginMethod
    public void unregister(PluginCall call) {
        Context context = getContext();
        String provider = LChatPushStore.getProvider(context);
        try {
            if ("unifiedpush".equals(provider)) {
                UnifiedPush.unregisterApp(context, UP_INSTANCE);
            } else if ("huawei".equals(provider)) {
                String appId = readAgcAppId(context);
                if (appId != null && !appId.isEmpty()) {
                    HmsMessaging.getInstance(context).setAutoInitEnabled(false);
                    HmsInstanceId.getInstance(context).deleteToken(appId, "HCM");
                }
            }
        } catch (Exception ignored) {
            // 本地清理仍然继续，服务端注销由 JS 调 /api/push/devices/unregister 完成。
        }
        LChatPushStore.clearAll(context);
        call.resolve(buildStatus());
    }

    /**
     * 一键安装 UnifiedPush 分发器：内置官方 ntfy F-Droid APK，调起系统安装器。
     * 普通应用无法静默安装第三方 APK，所以系统安装确认页必须由用户点一次；
     * 安装完成后回到 LChat，页面恢复时会自动重新检测并注册。
     */
    @PluginMethod
    public void installDistributor(PluginCall call) {
        Context context = getContext();
        try {
            if (!UnifiedPush.getDistributors(context).isEmpty()) {
                JSObject status = buildStatus();
                status.put("alreadyInstalled", true);
                call.resolve(status);
                return;
            }
            if (isPackageInstalled(context, NTFY_PACKAGE)) {
                // 已安装但还没被系统认为是分发器，通常是首次安装后还没打开过。
                openDistributor(call);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !context.getPackageManager().canRequestPackageInstalls()) {
                Intent permission = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                startActivityForResult(call, permission, "installPermissionCallback");
                return;
            }
            launchNtfyInstaller(call);
        } catch (Exception error) {
            String message = "安装通知组件失败：" + error.getMessage();
            LChatPushStore.setLastError(context, message);
            call.reject(message, "DISTRIBUTOR_INSTALL_FAILED");
        }
    }

    @ActivityCallback
    private void installPermissionCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Context context = getContext();
        if (!context.getPackageManager().canRequestPackageInstalls()) {
            call.reject("请允许 LChat 安装应用后再试", "INSTALL_PERMISSION_DENIED");
            return;
        }
        launchNtfyInstaller(call);
    }

    @PluginMethod
    public void openDistributor(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent = context.getPackageManager().getLaunchIntentForPackage(NTFY_PACKAGE);
            if (intent == null) {
                call.reject("ntfy 还没有安装", "DISTRIBUTOR_NOT_INSTALLED");
                return;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve(buildStatus());
        } catch (Exception error) {
            call.reject("打开 ntfy 失败：" + error.getMessage(), "DISTRIBUTOR_OPEN_FAILED");
        }
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT < 33) {
            if (!LChatNotification.canNotify(context)) openNotificationSettings(context);
            call.resolve(buildStatus());
            return;
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            if (!LChatNotification.canNotify(context)) openNotificationSettings(context);
            call.resolve(buildStatus());
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        Context context = getContext();
        if (getPermissionState("notifications") != PermissionState.GRANTED
            && !LChatNotification.canNotify(context)) {
            openNotificationSettings(context);
        }
        call.resolve(buildStatus());
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        openNotificationSettings(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setActiveConversation(PluginCall call) {
        int conversationId = call.getInt("conversationId", 0);
        LChatPushStore.setActiveConversation(getContext(), conversationId);
        call.resolve();
    }

    private void requestHmsToken(PluginCall call, String appId) {
        // HmsInstanceId.getToken 是同步阻塞调用，不能放在主线程。
        new Thread(() -> {
            try {
                String token = HmsInstanceId.getInstance(getContext()).getToken(appId, "HCM");
                if (token != null && !token.isEmpty()) {
                    LChatPushStore.save(getContext(), "huawei", token);
                    resolveOnUi(call, buildStatus());
                } else {
                    registerUnifiedPush(call, "HMS_TOKEN_EMPTY");
                }
            } catch (Exception error) {
                registerUnifiedPush(call, error.getMessage());
            }
        }, "lchat-hms-token").start();
    }

    private void registerUnifiedPush(PluginCall call, String hmsError) {
        Context context = getContext();
        try {
            List<String> distributors = UnifiedPush.getDistributors(context);
            if (distributors == null || distributors.isEmpty()) {
                String message = hmsError == null
                    ? "没有可用的 UnifiedPush 分发器，请先安装 ntfy"
                    : "华为推送不可用，且没有安装 ntfy 分发器";
                LChatPushStore.setLastError(context, message);
                call.reject(message, "NO_DISTRIBUTOR");
                return;
            }
            String saved = UnifiedPush.getSavedDistributor(context);
            if (saved == null || saved.isEmpty()) {
                // 只有一个分发器时直接用它；多个时优先用 LChat 内置安装的 ntfy。
                saved = distributors.contains(NTFY_PACKAGE) ? NTFY_PACKAGE : distributors.get(0);
                UnifiedPush.saveDistributor(context, saved);
            }
            UnifiedPush.register(context, UP_INSTANCE, null, null);
            LChatPushStore.setLastError(context, hmsError == null ? "" : hmsError);
            // endpoint 是异步回调的，先返回当前状态，JS 会短暂轮询 getStatus。
            call.resolve(buildStatus());
        } catch (Exception error) {
            String message = "UnifiedPush 注册失败：" + error.getMessage();
            LChatPushStore.setLastError(context, message);
            call.reject(message, "UP_REGISTER_FAILED");
        }
    }

    private JSObject buildStatus() {
        Context context = getContext();
        String provider = LChatPushStore.getProvider(context);
        boolean legacyInApp = "unifiedpush".equals(provider)
            && LChatPushStore.hasNtfyTopic(context);
        JSObject status = new JSObject();
        status.put("provider", provider);
        status.put("token", LChatPushStore.getToken(context));
        // 1.2 的应用内 token 不算已注册，让前端重新走 UnifiedPush。
        status.put("registered", LChatPushStore.isRegistered(context) && !legacyInApp);
        status.put("notificationsEnabled", LChatNotification.canNotify(context));
        status.put("hmsAvailable", hmsAvailable(context));
        status.put("hmsConfigured", readAgcAppId(context) != null);
        status.put("lastError", LChatPushStore.getLastError(context));
        status.put("activeConversation", LChatPushStore.getActiveConversation(context));
        try {
            List<String> distributors = UnifiedPush.getDistributors(context);
            status.put("distributorCount", distributors == null ? 0 : distributors.size());
            status.put("distributor", UnifiedPush.getSavedDistributor(context));
        } catch (Exception ignored) {
            status.put("distributorCount", 0);
            status.put("distributor", "");
        }
        status.put("ntfyInstalled", isPackageInstalled(context, NTFY_PACKAGE));
        status.put("installSupported", true);
        return status;
    }

    private void launchNtfyInstaller(PluginCall call) {
        final Context context = getContext();
        final PluginCall pendingCall = call;
        new Thread(() -> {
            try {
                File dir = new File(context.getCacheDir(), "notify");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IOException("无法创建安装缓存目录");
                }
                File apk = new File(dir, "ntfy.apk");
                if (!apk.exists() || apk.length() != NTFY_APK_SIZE) {
                    copyAsset(NTFY_ASSET, apk);
                }
                Uri uri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    apk
                );
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.setClipData(ClipData.newRawUri("", uri));
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(install);
                LChatPushStore.setLastError(context, "");

                JSObject status = buildStatus();
                status.put("installerLaunched", true);
                resolveOnUi(pendingCall, status);
            } catch (Exception error) {
                String message = "安装通知组件失败：" + error.getMessage();
                LChatPushStore.setLastError(context, message);
                if (getActivity() != null) {
                    getActivity().runOnUiThread(() ->
                        pendingCall.reject(message, "DISTRIBUTOR_INSTALL_FAILED")
                    );
                } else {
                    pendingCall.reject(message, "DISTRIBUTOR_INSTALL_FAILED");
                }
            }
        }, "lchat-ntfy-install").start();
    }

    private void copyAsset(String assetName, File target) throws IOException {
        try (InputStream input = getContext().getAssets().open(assetName);
             FileOutputStream output = new FileOutputStream(target)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
            output.flush();
        }
    }

    private boolean isPackageInstalled(Context context, String packageName) {
        try {
            context.getPackageManager().getPackageInfo(packageName, 0);
            return true;
        } catch (PackageManager.NameNotFoundException ignored) {
            return false;
        }
    }

    private void resolveOnUi(PluginCall call, JSObject result) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> call.resolve(result));
        } else {
            call.resolve(result);
        }
    }

    private boolean hmsAvailable(Context context) {
        try {
            return HuaweiMobileServicesUtil.isHuaweiMobileServicesAvailable(context) == 0;
        } catch (Exception ignored) {
            return false;
        }
    }

    private String readAgcAppId(Context context) {
        try (InputStream input = context.getAssets().open("agconnect-services.json")) {
            java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
            String json = output.toString(StandardCharsets.UTF_8.name());
            JSONObject root = new JSONObject(json);
            JSONObject client = root.optJSONObject("client");
            if (client == null) return null;
            String appId = client.optString("app_id", "");
            return appId.isEmpty() ? null : appId;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void openNotificationSettings(Context context) {
        try {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Exception ignored) {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (Exception ignoredAgain) {
                // 系统设置不可用时静默失败。
            }
        }
    }
}


