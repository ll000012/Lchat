# LChat iOS 自签安装指南（免费 Apple ID）

本指南说明如何把 **LChat-unsigned.ipa**（无签名包，由 GitHub Actions 云端构建）用你自己的 Apple 账户签名，并安装到 iPhone 上。

> 适用范围：免费 Apple ID（不花钱）即可。免费账号签名的应用 **7 天有效**，到期后需连接电脑重新签名一次（见文末"7 天续签"）。

---

## 一、获取 IPA 文件

1. 把 `D:\LChat` 项目推送到你的 GitHub 仓库（新建私有仓库 → `git push`）。
2. 打开仓库页面 → **Actions** 标签 → 选择 **"Build LChat IPA (unsigned, for self-signing)"** 工作流 → **Run workflow**（手动触发）或等待 push 自动触发。
3. 构建完成后（约 8–15 分钟），进入该次运行页面底部 **Artifacts**，下载 **LChat-unsigned-ipa**，解压得到 `LChat-unsigned.ipa`。

> 工作流文件已放在 `D:\LChat\.github\workflows\build-ipa.yml`，无需再配置任何证书/开发者账号。

## 二、在 Windows 上签名（Sideloadly）

1. 到 https://sideloadly.io 下载并安装 **Sideloadly**（Windows 版）。
2. 用数据线连接 iPhone 到电脑，在 iPhone 上点"信任此电脑"。
3. 打开 Sideloadly：
   - **IPA** 处选择 `LChat-unsigned.ipa`；
   - **Apple ID** 处填写你的 Apple 账户（免费账号即可）；
   - 点击 **Start**。
4. 首次会提示输入 Apple ID 密码（只用于向 Apple 申请签名，Sideloadly 不保存）；也可能要求安装 Apple 驱动（按提示装一次）。
5. 等待进度条完成（出现 `Installation Complete` 即成功）。

> 小提示：若 Apple ID 开启了双重认证，在 Sideloadly 的 Apple ID 栏可填写"App 专用密码"（Apple ID 网页 → 登录与安全 → App 专用密码）代替登录密码。

## 三、在 iPhone 上信任并打开

1. 打开 iPhone **设置 → 通用 → VPN 与设备管理**。
2. 找到你的 Apple ID 邮箱下的 **LChat**，点进后点击 **"信任"**。
3. 回到桌面，点击 **LChat** 图标即可打开。

应用启动后会自动连接服务器 `https://luojf.pages.dev`（内置直连，无需额外配置）。

## 四、常见问题

| 问题 | 解决 |
|---|---|
| 提示"未受信任的开发者" | 按第三步信任证书 |
| 打开闪退 | 确认 iOS 版本 ≥ 14（项目部署目标为 iOS 14.0）；再次连接电脑重新签名 |
| 签名失败 / Apple ID 验证失败 | 换用 App 专用密码；确认 Apple ID 可正常登录网页版 |
| 7 天后打不开 | 免费签名有效期 7 天，重新连电脑用 Sideloadly 再点一次 Start 即可（数据不丢失） |
| 免费账号签名名额 | 同一 Apple ID 最多同时保留 3 个自签应用，超出需先删除旧应用再装 |

## 五、7 天续签（免费方案）

- 到期前重新用 Sideloadly 点 **Start** 即可续签，应用数据保留。
- 若嫌麻烦，可改用 **AltStore**（装一次后在 WiFi 下自动续签，需电脑运行 AltServer）。

## 六、备选：付费开发者账号

如果你有 Apple Developer 付费账号（¥688/年），可将 IPA 提交 App Store / TestFlight，无需自签、无 7 天限制——本指南不再展开。
