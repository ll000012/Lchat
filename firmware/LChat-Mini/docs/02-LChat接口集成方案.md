# 02 · 与现有 LChat 服务的集成方案

> 结论先说：**现有后端不需要改造就能接入设备**。
> 站点用的是 `HttpOnly 会话 Cookie + 轮询`，不是 WebSocket。设备端按同样的
> Cookie 会话 + 3 秒轮询接入，复用同一套账号、好友、私聊、群聊、消息表，
> 没有新建账号体系、没有新建消息库、没有另写协议。
> 唯一「设备特有」的东西是**令牌存放位置**（存 NVS 而不是浏览器），这属于客户端行为，
> 不涉及后端结构。

---

## 1. 现有工程是什么（读代码得到的事实）

| 项目 | 事实 | 位置 |
| --- | --- | --- |
| 前端 | 原生 HTML/CSS/JS，无构建 | `public/index.html`、`public/app.js` |
| 后端 | Cloudflare Pages **高级模式**单文件 Worker | `public/_worker.js`（3160 行） |
| 数据库 | Cloudflare D1（SQLite），绑定变量 `DB` | `wrangler.toml` |
| 表 | 14 张：users / sessions / friend_requests / friendships / friend_remarks / conversations / conversation_members / messages / message_recalls / platform_roles / password_flags / profile_resets / user_recovery / recovery_counters / user_bans / ban_expirations / ban_requests / group_admins / group_codes / group_settings / moments … | `schema.sql` |
| 认证 | `POST /api/login` 校验 PBKDF2-SHA256，成功后下发 `Set-Cookie: lchat_session=<32B随机>; HttpOnly; SameSite=Lax; Max-Age=30天`，DB 里 **只存 token 的 SHA-256** | `_worker.js:198-263, 1029-1060` |
| 实时性 | **没有 WebSocket**，网页端 2.7 秒轮询 `/api/sync` | `README.md`「消息不是秒到」 |
| 消息去重 | 客户端传 `clientId`，`(conversation_id, client_id)` 有唯一索引，重复提交返回 `duplicate:true` | `_worker.js:1958-2006`、`schema.sql:89` |
| 未读 | `conversation_members.last_read_message_id`，会话列表实时算 `unread` | `_worker.js:557-640` |
| 消息上限 | 正文 1~4000 字符；只有 `text` / `system` 两种 kind | `_worker.js:1962`、`schema.sql:83` |

**同源校验**：`assertSameOrigin()` 只在请求带 `Origin` 头且与站点不同源时才拒绝（`_worker.js:869-881`）。
设备端不发 `Origin`，所以天然通过，不需要任何 CORS 配置。

---

## 2. 设备端实际调用的接口（全部是已存在的，没有新增）

| # | 用途 | 方法 & 路径 | 请求 | 响应关键字段 |
| --- | --- | --- | --- | --- |
| 1 | 登录配对 | `POST /api/login` | `{"qqId":"L号","password":"密码"}` | `Set-Cookie`、`user{id,qqId,nickname,role,mustChangePassword}` |
| 2 | 校验令牌 | `GET /api/me` | Cookie | `user{...}` |
| 3 | 会话列表 | `GET /api/conversations` | Cookie | `conversations[]{id,type,title,unread,lastAt,memberCount,lastMessage{id,body}}` |
| 4 | 好友列表 | `GET /api/friends` | Cookie | `friends[]{id,qqId,nickname,remark}` |
| 5 | 打开会话（历史） | `GET /api/conversations/{id}/messages?limit=25` | Cookie | `messages[]{id,conversationId,kind,body,createdAt,recalled,sender{id,nickname}}` |
| 6 | 轮询增量 | `GET /api/sync?conversationId={id}&after={lastId}` | Cookie | `conversations[]`（同 3）+ `messages[]`（同 5）+ `latestId` |
| 7 | 发消息 | `POST /api/conversations/{id}/messages` | `{"body":"文本","clientId":"lcmini-xxxxxxxx"}` | `message{...}`、失败时 `error` |
| 8 | 上报已读 | `POST /api/conversations/{id}/read` | `{"messageId":123}` | `ok` |
| 9 | 用好友开私聊 | `POST /api/conversations/direct` | `{"userId":456}` | `conversationId` |
| 10 | 撤销令牌 | `POST /api/logout` | Cookie | `ok` + 清 Cookie |

代码位置：`src/LChatClient.cpp`，每条请求上方都标了对应行号注释。

### 轮询策略（与网页端对齐）

```
未打开会话：GET /api/sync                          （只拿会话列表 + 未读）
打开会话时：GET /api/sync?conversationId=X&after=N   （同时拿列表 + 增量消息）
间隔：3.0 秒（网页端是 2.7 秒，同一量级）
失败：退避 8 秒，然后继续
```

一次请求同时刷新「会话列表」和「当前会话增量」，所以 3 秒内到达的消息也能收到，
**没有为设备新增任何推送通道**。

### 断线补拉 & 去重（三处保证）

1. **服务端**：`after=N` 只返回 `id > N` 的消息，天然是「从断点继续」。
2. **设备端**：`_lastMsgId` 只增不减；`appendMessage()` 里 `if (m.id <= _lastMsgId) return;`
   二次过滤，重启后从最近 25 条历史里重新算基线。
3. **发送幂等**：`clientId = "lcmini-" + 8 位十六进制种子`，重发同一条时服务端唯一索引
   直接返回 `duplicate:true`，不会产生两条消息。

---

## 3. 设备配对与令牌撤销

### 现在就能用的方案（零后端改动）

```
① 设备首次配网（设置 → Wi-Fi 配网，九键输入 SSID / 密码）
② 设置 → 登录：输入 L 号 + 密码
③ POST /api/login → 服务端生成会话 → Set-Cookie: lchat_session=xxxx
④ 设备把 Cookie 存进 NVS("lchat" 命名空间的 cookie 键)，密码立即从内存清掉（doSLogin 里 memset）
⑤ 之后所有请求带 Cookie，不再需要密码
```

**满足你的三条要求：**

| 要求 | 做法 |
| --- | --- |
| 用现有账号体系 | 直接走 `/api/login`，就是网页端同一个入口 |
| 不能把管理员密码写进固件 | 密码只在第 ③ 步的 RAM 里存在几秒，`memset` 后不落 NVS、不进源码 |
| 令牌可撤销 | ① 设备「设置 → 退出登录」→ `POST /api/logout` 删除服务端 session；② 网页端改密码 → `_worker.js:1197` 会 `DELETE FROM sessions WHERE user_id=? AND id != ?`，**设备令牌立即失效**；③ 账号被封禁 → `getAuth()` 直接删 session（`_worker.js:241-248`） |

**令牌有效期 30 天**（`SESSION_TTL = 60*60*24*30`）。到期或失效时，设备下次请求收到 401，
`main.cpp` 里会清本地令牌并自动跳到登录页，不会白屏卡死。

### 可选增强（需要你点头才做，因为动到了后端）

如果你希望「不输密码就能配对、并且能在网页里看到/踢掉设备」，需要**追加**（不是重构）：

- `POST /api/devices/pair-code`（登录态）：生成 6 位一次性配对码，10 分钟有效
- `POST /api/devices/redeem`（设备）：用配对码换设备令牌
- `devices` 表：`device_id / user_id / token_hash / name / last_seen / revoked`
- `GET /api/devices` + `DELETE /api/devices/{id}`：网页端管理

这是**纯增量**（新表 + 新路由），不动 `users/messages/conversations` 任何现有结构，
也不影响网页端。**本版没做**，因为你的约束里写了「不允许擅自更改原有网站后端结构」，
而且现有登录流程已经能满足「不把密码写进固件 + 可撤销」。
要做的话告诉我，我按上面的最小增量方案加。

---

## 4. 兼容性检查（逐条对照你的要求）

| 要求 | 现状 | 结论 |
| --- | --- | --- |
| 现有账号体系 | `POST /api/login` | ✅ 直接用 |
| 现有好友体系 | `GET /api/friends`、`POST /api/conversations/direct` | ✅ 直接用 |
| 现有私聊 / 群聊 | `conversations.type = direct/group`，同一张表 | ✅ 同表读取，不区分存储 |
| 现有消息存储 | `messages` 表，`id` 自增 | ✅ 只读 + 写入，不建新表 |
| 接收消息 | `/api/sync?after=` | ✅ 3 秒轮询 |
| 发送消息 | `POST /api/conversations/{id}/messages` | ✅ 带 clientId 幂等 |
| 断线重连 | 设备端 `WiFiManager` + 轮询退避 | ✅ |
| 未读提醒 | `conversations[].unread` + 状态栏红点 | ✅ |
| 去重 / 补拉 | `after` + `clientId` + 本地 `_lastMsgId` | ✅ 三重保证 |
| 需要 WebSocket？ | 站点没有，也不需要 | ✅ 用轮询即可，不改后端 |

**不支持 / 需要说明的部分（不隐瞒）：**

1. 只做**纯文字**消息。站点本来就去掉了图片/视频/文件上传（README 明确），所以设备也不做。
2. 单条上限 4000 字符；设备发送缓冲 `MSG_BODY_MAX=200` UTF-8 字节（约 60~70 个汉字），
   超长会被截断（`TextEditor::appendByteSafe` 直接拒绝，不会发半条）。
3. 撤回（2 分钟内）能**显示**「撤回了一条消息」，但设备端不做撤回操作（按钮不够，先不排）。
4. `kind=system` 的群系统消息按系统行显示。
5. 朋友圈、管理员功能、加好友申请——设备不实现（本阶段不在目标里）。

---

## 5. 线上探测结果（本轮真实执行）

```
GET https://luojf.pages.dev/api/health  →  200
{"ok":true,"database":true,"schema":true,"tables":14,"time":"2026-11-15T06:14:20.522Z"}

GET https://luojf.cc.cd/api/health      →  连接被重置（本机网络下不可达）
```

- `pages.dev` 那条说明**数据库绑定正常、14 张表齐全**，接口形状与源码一致。
- `cc.cd`（你给的自定义域名）我这台机器连不上（TLS 握手阶段被重置），
  可能是本地网络/运营商对那个域名的解析或握手有问题。
  **设备默认连 `luojf.cc.cd`**（`config.h: LC_DEFAULT_HOST`）；如果设备也连不上，
  把 `LC_DEFAULT_HOST` 改成 `"luojf.pages.dev"` 重新编译即可，接口完全一样。
- 我没有用任何真实账号做过登录/发消息测试（那会在你的生产库里留下数据）。
  所以「接口语义」是按源码逐行核对的，「真实账号通话」需要在你的设备上完成，
  测试步骤见 `03-测试清单.md` 第 5 阶段。
