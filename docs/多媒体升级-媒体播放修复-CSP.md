# 多媒体消息无法播放/查看 — 根因与修复（2026-12-02）

## 1. 现象

用户在手机端反馈：自己发出的语音无法播放，图片无法查看。服务端接口、鉴权、存储此前均已在生产实测通过，因此问题定位在前端渲染阶段。

## 2. 根因

`public/_headers` 的全局安全响应头把浏览器端的媒体渲染全部拦截：

| 指令 | 原值 | 后果 |
| --- | --- | --- |
| `Content-Security-Policy: img-src` | `'self'` | 前端用 `URL.createObjectURL()` 生成 `blob:` 地址渲染图片，被 CSP 判为非法来源，图片直接加载失败（消息气泡显示占位/空白） |
| `Content-Security-Policy` 无 `media-src` | 回退 `default-src 'self'` | 语音 `<audio src="blob:...">` 同样被拦截，表现为控件存在但无法播放 |
| `Permissions-Policy: microphone` | `()` | 禁止本站使用麦克风，录音会直接失败（部分 WebView 不强制该策略，因此仍能录到音，但播放仍被 CSP 拦截） |

接口层没有问题：`POST /api/media/:id/token`、`GET /api/media/:id/view` 在 curl 下均返回 200 且哈希一致。故障 100% 发生在页面内把二进制转成 `blob:` 之后的渲染环节。

## 3. 修复

`public/_headers` 改为：

```text
Permissions-Policy: camera=(), microphone=(self), geolocation=()
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

- `img-src` 增加 `blob:`、`data:`：图片消息、闪照、头像与审核缩略图均走 blob 渲染。
- 新增 `media-src 'self' blob:`：语音 `<audio>` 允许 blob 源。
- `microphone=()` 改为 `microphone=(self)`：允许本站录音，其他站点仍不可用。

其余安全边界未放宽：脚本仍只允许 `'self'`，未引入 `unsafe-eval`，未放开跨域连接。

## 4. 验证（真实 Chromium，生产域名）

部署后用同源测试页在生产环境跑真实浏览器校验，测试完成后已删除测试文件并重新部署。

| 校验项 | 结果 |
| --- | --- |
| 生产响应头含 `img-src ... blob: data:`、`media-src 'self' blob:`、`microphone=(self)` | 通过（`luojf.cc.cd` 与 `luojf.pages.dev` 一致） |
| 同源页面内 `canvas.toBlob` → `blob:` → `<img>` 解码 | `IMG_OK`（naturalWidth = 8） |
| 同源页面内 WAV `blob:` → `<audio>` 元数据 | `loadedmetadata`，`readyState=4`，`duration=0.1`，`error=0` |
| `securitypolicyviolation` 记录 | 仅 Cloudflare 自动注入的 insights 脚本被拦截（与业务无关），无媒体相关违规 |
| 测试文件残留 | `/__media_selftest.*` 已删除，请求回落为 SPA 的 `index.html`，不再提供脚本 |

## 5. 部署记录

- `2323468c`：修复 `_headers`，`index.html` 资源版本 `20261202-3`。
- `f43e7d7b`：删除临时自检页后的最终生产版本。

## 6. 用户侧操作

浏览器会缓存旧页面，需要强制刷新一次（手机端下拉刷新或关闭标签重开）才能拿到新的响应头；刷新后历史图片与语音消息也会恢复显示/播放，无需重发。
