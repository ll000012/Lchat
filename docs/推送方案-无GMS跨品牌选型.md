# 无 Google Play 条件下的跨品牌通知选型

日期：2026-11-26

## 1. 结论先说

你的条件是：

- 手机是华为 P20，没有 Google Play；
- 不希望只适配华为一个品牌；
- 只有一台 Android 真机。

在这种条件下，**不存在“不申请任何账号、不装额外组件、又能在所有品牌被系统回收后即时通知”的免费方案**。必须选一个折中：

| 方案 | 跨品牌 | 无 Google | 需要账号/上架 | 进程被回收后 | 额外组件 |
| --- | --- | --- | --- | --- | --- |
| 华为 HMS + 其他厂商推送 | 是（每个品牌单独接） | 是 | 华为个人可；小米/vivo/OPPO 通常要企业账号和上架 | 系统级，较可靠 | 无 |
| 极光/个推聚合厂商通道 | 是 | 是 | 需要聚合账号 + 各厂商参数；部分厂商要企业/上架 | 系统级，较可靠 | 无 |
| UnifiedPush（ntfy 分发器） | 是 | 是 | 不需要厂商账号 | 取决于分发器保活，通常可后台接收 | 需安装 ntfy |
| 前台服务 + WorkManager | 是 | 是 | 不需要 | 不保证；强制停止/回收后可能失效 | 无 |
| FCM | 是 | 否 | Firebase | 系统级 | 无 |

**推荐：一个 APK 做双通道**

- 华为/荣耀设备走 HMS Push（P20 系统级通知）；
- 其他品牌走 UnifiedPush（ntfy 分发器）；
- 如果某台设备既没有 HMS 也没有 ntfy，再降级到应用内前台服务/WorkManager，并明确提示“可能延迟”。

这样不是“只适配华为”，而是“华为用系统通道，其他品牌用跨品牌通道”。代价是：非华为设备需要安装一次 ntfy；其他品牌无法用你这台 P20 真机验证。

## 2. 为什么不直接接所有厂商系统推送

华为 P20 可以走 HMS，不需要 Google Play，个人开发者即可申请。但小米、OPPO、vivo 的厂商推送通常要求企业开发者账号，部分还要求应用上架对应应用市场：

- 小米：需要企业开发者账号；
- vivo：需要企业开发者账号，未上架时正式消息权限受限；
- OPPO：需要企业开发者账号，正式通知栏推送通常要求上架后申请；
- 华为：个人开发者可申请，门槛最低。

对一个个人项目来说，直接接四家厂商通道的现实成本很高，而且你只有一台华为手机，其他品牌无法真机验收。因此不建议第一版做“四厂商系统通道”，而是先做华为 HMS + 跨品牌 UnifiedPush。

## 3. 推荐架构

### 3.1 客户端

一个 APK，包含：

1. Capacitor 现有 WebView（继续加载 `https://luojf.pages.dev`，不改变聊天业务）。
2. HMS Push SDK：只在华为/荣耀设备启用，获取 HMS Token。
3. UnifiedPush Connector：非华为设备使用；用户安装 ntfy 后，App 获取 endpoint。
4. Android 通知渠道：
   - 私聊：`lchat_direct`；
   - 群聊：`lchat_group`；
   - 服务/系统：`lchat_service`。
5. Android 13+ 请求 `POST_NOTIFICATIONS`；P20 是旧系统，仍需兼容。
6. 点击通知带 `conversationId` 打开 LChat；进入后重新校验登录和会话权限；未登录先登录，再跳转。
7. 通知内容默认只显示通用提醒；用户在设置里开启“消息预览”后才显示发送者/摘要。

### 3.2 服务端

新增最小表：

```sql
CREATE TABLE push_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  provider TEXT NOT NULL,          -- huawei / unifiedpush
  token TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  token_updated_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  invalid_at INTEGER
);
CREATE UNIQUE INDEX idx_push_devices_user_device
  ON push_devices(user_id, device_id);
CREATE INDEX idx_push_devices_user_enabled
  ON push_devices(user_id, enabled);
```

写入规则：

- 首次登录/首次获取 Token 时写入；
- Token 变化时更新；
- 同一设备同一账号不重复写；
- 退出登录删除对应记录；
- 切换账号时先解除旧账号关联；
- 失效 Token 标记 `invalid_at`，不反复发送；
- 不建“每条消息每个设备”的通知记录表。

发送流程：

```text
消息写入 D1 成功
  → 读取该会话接收者（复用现有成员查询结果）
  → 读取接收者的 push_devices（只查 enabled 且未失效）
  → 过滤发送者自己 / 会话免打扰 / 通知关闭
  → ctx.waitUntil(调用 HMS 或 ntfy endpoint)
  → 失败只记录错误，不影响消息发送
```

D1 成本控制：

- 不做任何“全体用户定时扫描未读”的查询；
- 不在每次消息发送时重查用户资料/全部成员；
- Token 只在变化时写；
- 推送去重使用通知 `tag = conversationId-messageId` 或 ntfy 消息 ID，不额外写通知日志；
- 消息正文不进入推送服务；默认通知只发通用提示，点击后 App 自己拉取消息。
- 通知失败不写大量日志；只记录有限错误。

### 3.3 点击与免打扰

- 通知携带 `conversationId`，点击打开对应会话；
- 打开后调用 `requireConversation` 再校验权限；
- 用户已退出登录：先登录，登录成功后再进入会话；
- 私聊/群聊开关、消息预览、免打扰存储在用户设置或会话成员设置中；
- 群聊被踢/退出后不再查该用户 Token，或服务端过滤成员关系。

## 4. 需要你做的选择

请二选一：

### A. 推荐：华为 HMS + UnifiedPush 双通道

你需要：

1. 注册华为开发者账号（个人即可），创建 `com.lchat.app` 应用，开通 Push Kit；
2. 提供 `agconnect-services.json` 和 App ID/Client Secret（Client Secret 只放服务端）；
3. 在非华为测试设备上安装 ntfy（如果以后要验证其他品牌）；
4. 接受“非华为设备需要安装 ntfy”的产品体验。

我能做：

- 后端 `push_devices`、Token 注册/注销、发送适配层；
- 华为 HMS 发送；
- UnifiedPush endpoint 发送；
- Android 通知渠道、权限、点击跳转；
- 新版 APK；
- P20 真机验证 + 其他品牌标注“未验证”。

### B. 只做 UnifiedPush（不接华为 HMS）

优点：完全不需要华为账号，所有品牌统一用 ntfy；
缺点：P20 也依赖 ntfy 保活，系统级通知体验不如 HMS；需要用户安装 ntfy。

### C. 只做前台服务 + WorkManager

不需要账号/额外 App，但无法保证被系统回收或强制停止后的即时通知；不建议作为主方案。

## 5. 当前状态

- 已完成并验证：网站部署、两个域名健康、缓存版本修复。
- 已识别：APK 为 Capacitor 7；无 FCM/HMS/Token；后端无推送代码。
- 尚未完成：推送选型确认后的代码、APK、真机验证。
- 需要人工授权：华为 AGC 配置（如果选 A）；其他品牌账号（如果选系统厂商通道）。
- 测试限制：只有一台 P20，无法完成“两台不同品牌真机”的完整验收；只能用 P20 接收 + 网页/API 账号发送，其他品牌标注未验证。

## 6. 参考资料

- 极光厂商通道参数与上架要求：https://docs.jiguang.cn/jpush/client/Android/android_3rd_param
- 极光厂商通道集成：https://docs.jiguang.cn/jpush/client/Android/android_3rd_guide
- UnifiedPush 官方：https://unifiedpush.org/
- UnifiedPush 分发器列表：https://unifiedpush.org/users/distributors/
