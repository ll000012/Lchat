# LChat「L火花」双向好友互动系统 — 实施与验收

- 版本：1.0
- 实施日期：2026-12-03
- 生产部署：Pages `f5e808bc`（资源版本 `20261203-2`）
- 维护 Worker：`lchat-media-maintenance` 版本 `026446f8-66e7-43aa-bbd0-97bbc6b14c4c`，Cron `5 16 * * *` UTC
- 数据库：D1 `luojf-chat`（`86b7ec5b-0da2-423e-8da3-c3bac1560e13`）

## 1. 功能说明

L火花是**互为好友的两个用户之间的私聊互动记录**，不是群活跃度，也不是单方面关注。

实现后的规则：

1. 只有 `conversations.type = 'direct'` 的私聊参与计算，且双方的 `friendships` 双向记录都存在。
2. 双方必须各自在聊天火花设置中开启；只有一方开启时不计算、不点亮，也不强制对方开启。
3. 每个自然日，双方各发送至少 1 条成功落库的私聊消息，才算完成 1 个“双向互动日”。
4. 连续 3 个自然日完成后初次点亮，第 3 天双方完成时立即变为正常点亮，显示 3 天。
5. 点亮后每完成一个双向互动日 +1 天；同一天无论发多少条，最多 +1。
6. 已点亮后某天暂未完成双向互动时进入“当日缓冲”：变灰但不立即清零；当天 24:00 前恢复完成，立即恢复并 +1，不进入重燃。
7. 跨天后仍未恢复，才按原连续天数进入重燃窗口或直接熄灭。
8. 重燃窗口按原天数分档：3–5 天无窗口，次日直接熄灭；6–20 天 1 天；21–50 天 2 天；51–99 天 4 天；100 天及以上 6 天。
9. 窗口内完成 1 个新的双向互动日即启动 3 天重燃任务；启动后不再受剩余窗口限制，但重燃中断一天进度清零，窗口仍有效可重开。
10. 重燃成功恢复原连续天数并 +3（例如 20 → 23），不是从 3 天重来。
11. 熄灭后连续天数、等级、重燃进度清零，历史最高保留；重新互聊从初次 3 天流程重新开始。
12. 关闭开关后暂停计算，不补算关闭期间消息；重燃中关闭会清空重燃进度；重新开启重新判断，不删除历史与历史最高。
13. 自然日统一按业务时区 `Asia/Shanghai`（UTC+8）计算，全部使用服务端时间；浏览器时间只用于显示。
14. 同一好友对由两个 user id 排序后的 `low/high` 唯一标识，同一对无论谁打开、从哪台设备发消息，都是同一条火花记录。

状态共 7 种：

| status | 含义 |
| --- | --- |
| `off` | 未开启 / 已关闭 |
| `pending` | 等待初次点亮（1/3、2/3） |
| `active` | 正常点亮 |
| `buffer` | 当日缓冲 |
| `rekindle_wait` | 重燃等待（窗口内，尚未启动） |
| `rekindling` | 重燃进行中（1/3、2/3） |
| `extinguished` | 已熄灭 |

等级：

| 连续天数 | 等级 | key |
| --- | --- | --- |
| 3–29 | 基础火花 | `basic` |
| 30–49 | 聊得火热 | `hot` |
| 50–99 | 进阶火花 | `advanced` |
| 100–364 | 高等级火花 | `century` |
| 365+ | 周年火花 | `anniversary` |

## 2. 数据库变更

迁移文件：`migrations/20261202-l-spark.up.sql` / `.down.sql`。

新增 4 张表：

### `chat_sparks`

一对好友一条主记录。

关键字段：

- `user_low_id`、`user_high_id`、`conversation_id`
- `status`：7 状态 CHECK
- `enabled_by_user_low`、`enabled_by_user_high`
- `current_streak_days`、`max_streak_days`
- `initial_progress`、`rekindle_progress`
- `rekindle_started_at`、`rekindle_deadline`、`rekindle_deadline_date`
- `window_days`、`cooling_started_date`、`buffer_date`
- `last_mutual_active_date`
- `current_level`、`first_lit_at`、`extinguished_at`
- `created_at`、`updated_at`

约束/索引：

- `UNIQUE(user_low_id, user_high_id)`
- `UNIQUE(conversation_id)`
- `CHECK(user_low_id < user_high_id)`
- 状态、等级 CHECK
- 按 `conversation_id`、`user_low_id`、`user_high_id`、`status` 建索引

### `chat_spark_daily_activity`

每对好友每天一条，用于幂等计数。

- `spark_id`、`activity_date`
- `user_low_has_sent`、`user_high_has_sent`
- `user_low_first_message_at`、`user_high_first_message_at`
- `is_mutual_active`
- `UNIQUE(spark_id, activity_date)`

### `chat_spark_settings`

每人每个会话独立开关。

- 主键 `(user_id, conversation_id)`
- `enabled`、`updated_at`

### `chat_spark_events`

状态审计事件，只记状态与日期，不记消息正文。

- `spark_id`、`event_type`、`from_status`、`to_status`
- `event_date`、`event_time`、`detail`

迁移后生产表数量：38 → 42。

## 3. Migration 与执行记录

本地：

```powershell
npx wrangler d1 execute luojf-chat --local --persist-to .wrangler\media-dev --file migrations\20261202-l-spark.up.sql
```

生产：

```powershell
npx wrangler d1 export luojf-chat --remote --output backup-20261203-0037-pre-spark.sql
npx wrangler d1 execute luojf-chat --remote --file migrations\20261202-l-spark.up.sql
```

执行结果：

- 生产备份：`backup-20261203-0037-pre-spark.sql`（185,658 bytes）
- 迁移成功，`num_tables = 42`
- 四张表存在性校验 `COUNT(*) = 4`
- 生产 D1 size_after：598,016 bytes

## 4. RLS / 权限说明

本项目使用 Cloudflare D1，**D1 没有 PostgreSQL 式 RLS**，所有数据库访问都只能经 Pages Worker 服务端绑定完成，因此权限全部在 Worker 层校验：

- 读取火花：`requireAuth` + `getDirectPair` 校验当前用户是该私聊成员。
- 开关：必须是私聊成员，且双方好友关系存在；非好友返回 403。
- 消息计数：发送接口先完成会话成员、群状态、禁言、封禁、媒体归属等既有校验，成功 `insertMessage` 后才记录火花。
- 好友对：`low/high` 只由服务端根据会话成员计算，客户端不能提交用户 id 组合。
- 未登录访问 `/api/sparks/:id` 返回 401；非会话成员返回 403/404。
- 前端不直接访问 D1；Supabase 私有桶仍由 Worker 使用 service key 访问并签发短时凭证，前端不持有密钥。

因此本项目没有额外的 RLS 策略可配；等价边界是“Worker 鉴权 + 会话成员校验 + 双向好友校验”。

## 5. 有效消息判定

计入火花必须同时满足：

1. 请求通过登录鉴权。
2. 会话存在且 `type = 'direct'`。
3. 当前用户是会话成员。
4. 双方 `friendships(user_id, friend_id)` 双向记录都存在。
5. 双方 `chat_spark_settings.enabled = 1`。
6. 消息成功通过既有校验并完成 `insertMessage`（服务端生成 `id` 与时间）。

不计入：

- 群聊消息
- 系统消息
- 撤回提示
- 发送失败的消息
- 前端本地临时消息 / 未提交消息
- 好友关系已解除后的消息
- 任一方关闭开关期间的消息

说明：图片、语音、闪照、视频仍以 `kind='text'` + `media_files` 表达，只要成功发送私聊消息，同样视为一次有效发送；撤回原消息不回滚已经完成的当日计数。

## 6. 状态机

纯状态机：`public/spark-core.js`，不依赖 D1、环境变量或浏览器。

服务层：`public/spark-service.js`，负责：

- 好友对计算与双向好友校验
- 设置读取/写入
- 每日互动 `INSERT ... ON CONFLICT DO UPDATE`
- `UPDATE ... WHERE is_mutual_active = 0` 判断“当天第一次完成双向”
- 状态推进、事件写入、批量 reconciler

状态转换：

```text
off --双方开启--> pending
pending --连续 3 天--> active
active --当天未完成--> buffer
buffer --当天完成--> active (+1)
buffer --跨天--> rekindle_wait / extinguished
rekindle_wait --窗口内完成 1 天--> rekindling
rekindling --连续 3 天--> active (原天数 +3)
rekindling --断 1 天--> rekindle_wait (进度清零)
rekindle_wait --窗口结束--> extinguished
extinguished --重新连续 3 天--> active (从 3 天重新开始)
```

## 7. 初次点亮

- 第 1 个双向互动日：`pending`，`initial_progress = 1`
- 第 2 个：`pending`，`initial_progress = 2`
- 第 3 个：立即 `active`，`current_streak_days = 3`，写入 `first_lit_at`
- 中间断 1 天：`initial_progress` 清零，重新从 1/3 开始
- 只有一方开启或只有一方发消息：始终不计数

## 8. 连续天数

- 每个自然日最多 +1
- 使用 `chat_spark_daily_activity` 唯一约束 `(spark_id, activity_date)` 防重复
- 同一天双方各发多条，`is_mutual_active` 只从 0 变 1 一次
- 重复 `clientId` 会命中既有 UNIQUE 并返回 `duplicate: true`，不会重复计数
- 每对好友独立记录，互不影响

## 9. 重燃窗口

按“原连续天数”分档：

| 原连续天数 | 窗口天数 |
| --- | --- |
| 3–5 | 0（次日直接熄灭） |
| 6–20 | 1 |
| 21–50 | 2 |
| 51–99 | 4 |
| 100+ | 6 |

窗口 deadline 是业务时区当天 00:00 的 Unix 秒：

- 断聊次日 00:00 进入窗口
- 窗口最后一天 23:59:59 前仍可启动
- 窗口结束后的下一次推进直接熄灭

## 10. 重燃

- 窗口内完成 1 个双向互动日 → `rekindling`，`rekindle_progress = 1`
- 连续 3 天完成 → `active`，`current_streak_days = 原天数 + 3`
- 重燃中断 1 天 → 进度清零，回到 `rekindle_wait`，窗口仍有效可重开
- 已启动重燃后，剩余窗口不再限制完成时间
- 窗口结束且未启动/未完成 → `extinguished`，天数、等级、进度清零，`max_streak_days` 保留

## 11. 定时任务

Pages 本身不支持 Cron，使用独立 Worker：`maintenance/worker.js`。

- Cron：`5 16 * * *` UTC，即北京时间每天 00:05
- 顺序：先 `reconcileAllSparks`，再媒体清理/闪照会话过期/Supabase 保活
- 即使媒体存储未配置，也先执行火花推进
- 只处理仍是双向好友的记录
- 手动入口：`GET /run`，请求头 `x-maintenance-token` 必须等于 `MAINTENANCE_TOKEN`
- 日志写入 `system_maintenance_logs.detail`，包含 `spark` 统计与 `sparkError`

即使 Cron 延迟，用户打开会话或发送消息时 `GET /api/sparks/:id` 与消息响应都会先 `reconcile` 到“今天开始时”，不会看到过期状态。

## 12. 前端交互

入口：

1. 私聊头部标题下新增火花 chip：显示状态、连续天数、等级。
2. 聊天菜单新增“聊天火花”入口。
3. 点击 chip 或菜单打开详情弹窗。

详情弹窗包含：

- 当前状态与解释
- 连续互动、历史最高、当前等级、初次点亮日期
- 最近有效双向互动日期
- 重燃窗口期、重燃进度
- 我的开关 / 对方开关
- 双方开启开关（仅好友关系存在时可用）

动效：

- 点亮 chip 火焰闪烁
- 缓冲态灰化
- 重燃等待/进行中呼吸光
- 初次点亮、重燃成功、缓冲恢复、等级升级全屏庆祝动画
- 移动端底部弹窗自适应

前端文件：

- `public/index.html`：chip DOM、资源版本 `20261203-2`
- `public/style.css`：7 状态样式、开关、详情、庆祝动画、暗色主题、移动端
- `public/app.js`：`renderSparkChip`、`openSparkDetail`、`renderSparkDetail`、`applySparkUpdate`、`refreshSpark`、`showSparkCelebration`

## 13. 实时同步

- 发送消息成功后，响应新增 `spark` 字段，发送方立即更新 chip。
- 打开会话时主动 `GET /api/sparks/:id` 刷新，避免列表快照延迟。
- 会话列表 `listConversations` 返回 `spark` 快照，供轮询/刷新使用。
- 对方不需要额外 WebSocket：现有消息轮询/刷新会带回会话列表与火花快照；对方打开会话时再次以服务端为准。

## 14. 测试报告

### 14.1 纯状态机

命令：

```powershell
node tests\spark-core.test.mjs
```

结果：**19 passed**，覆盖：

- 初次 1/3、2/3、第 3 天点亮
- 初次断天清零
- 同日幂等
- buffer 当天恢复 +1
- 3–5 天直接熄灭
- 6 天窗口、窗口结束熄灭
- 窗口边界 20/21/50/51/99/100
- 20 天重燃 → 23 天
- 重燃中断清零
- 重燃启动后窗口结束仍可完成
- 重燃中断且窗口结束熄灭
- 熄灭后从 1/3 重启
- 30/50/100/365 等级
- 业务时区 23:59 / 00:01、闰年

### 14.2 本地真实 HTTP + D1

本地启动：

```powershell
node node_modules\wrangler\wrangler-dist\cli.js pages dev public --port 8788 `
  --persist-to .wrangler\media-dev `
  --d1=DB=86b7ec5b-0da2-423e-8da3-c3bac1560e13 --r2=MEDIA_BUCKET
```

使用 `x-spark-test-now`（仅 `SPARK_TEST_MODE=1` 生效）模拟服务端时间。

| 用例 | 结果 |
| --- | --- |
| 单向 10 条 + 对方未开启 | 不计数 |
| 双方开启后 3 天 | 1/3 → 2/3 → active 3 天 |
| 当天变灰后恢复 | buffer → active，+1 |
| 同一天多发 | 不重复 +1 |
| 20 天断聊窗口 | 1 天，deadline 正确 |
| 窗口次日 | extinguished |
| 20 天重燃 | 1/3 → 2/3 → 3/3，恢复 23 天 |
| 5 / 6 / 20 / 21 / 100 天窗口边界 | 熄灭 / 1 / 1 / 2 / 6 天 |
| 群聊消息 | 5 天不变 |
| 并发双请求（同一用户） | 只 +1，5 → 6 |
| 重复 clientId | 返回 `duplicate:true`，消息 id 相同，不增加 |
| 29 → 30 天 | active，等级“聊得火热” |
| 关闭开关后发消息 | 状态 off，不计数；重开后不补算 |
| 单边好友（删除 3→2） | `bothFriends:false`，10 天不变 |
| 维护 Worker `/run` | `scanned:1, changed:1, extinguished:1`，DB `extinguished, 0 天` |

### 14.3 浏览器 UI

使用 Edge headless + Playwright Core：

- 桌面 1440×900：chip 显示“20 天 · 基础火花”，详情正常，开关可关闭/开启
- 关闭后 chip“L火花未开启”，详情“未开启”；重新开启恢复“20 天 · 基础火花”
- 2/3 状态发送完成消息：全屏“L火花点亮”动画，随后 chip“3 天 · 基础火花”
- 移动端 390×844：chip、详情底部弹窗无横向溢出
- 页面无 console error / pageerror

截图：

- `docs/assets/l-spark-detail.png`
- `docs/assets/l-spark-lit.png`
- `docs/assets/l-spark-mobile.png`

### 14.4 生产验收

- 生产部署 `f5e808bc`，资源版本 `20261203-2`
- `/` 包含 `chat-spark` DOM 与资源版本
- `/spark-core.js` 200
- 未登录 `/api/sparks/1` 401
- 临时双账号注册 → 互加好友 → 双方开启 → A 发 1 条（进度 0）→ B 发 1 条（进度 1）→ B 再发（仍 1）→ A 再发（仍 1）
- 临时账号、会话、消息、火花、好友关系、会话已全部清理
- 维护 Worker 已部署，Cron 已生效

## 15. 部署

```powershell
npx wrangler pages deploy public --project-name luojf --branch main --commit-dirty=true
npx wrangler deploy -c maintenance\wrangler.toml
```

生产地址：

- `https://luojf.cc.cd`
- `https://luojf.pages.dev`

## 16. 回滚

代码回滚：

- 在 Cloudflare Pages 控制台回退到上一个部署 `09652e5d`。
- 维护 Worker 回退到上一版本。

数据库回滚：

```powershell
npx wrangler d1 execute luojf-chat --remote --file migrations\20261202-l-spark.down.sql
```

注意：`down.sql` 会 DROP 四张火花表，已有火花数据不可恢复；如只是代码回滚且保留数据，不要执行 down migration。回滚前建议再导出一次 D1。

## 17. 未完成项与限制

- 生产环境真实 3 天连续点亮需要自然时间，生产只验证了第 1 个双向互动日；完整跨天/重燃由本地 `x-spark-test-now` 验证。
- Cron 已部署并生效，下一次真实触发需等到 UTC 16:05（北京时间 00:05）；本次通过维护 Worker `/run` 验证了同一 `runMaintenance` 路径。
- iOS/Android 真机未逐台人工点验，浏览器桌面/移动视口已验收。
- 项目使用 D1，无 RLS；权限边界为 Worker 鉴权，未额外引入数据库行级策略。
