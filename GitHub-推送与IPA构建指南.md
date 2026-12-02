# LChat → GitHub → 云端构建 IPA 指南

> 目标：把 `D:\LChat` 工程推送到你的 GitHub 仓库，触发云端 macOS 构建，产出 **LChat-unsigned.ipa**，然后用免费 Apple ID 自签安装到 iPhone。
> 全程不需要 Mac、不需要付费开发者账号、不需要任何证书配置。

---

## 第一步：准备推送工具（一次性）

你的电脑还没有 git，先装一个（任选其一）：

- **推荐：GitHub Desktop**（图形界面，最简单）
  1. 到 https://desktop.github.com 下载安装
  2. 打开后用你的 GitHub 账号登录

- 或者：**Git for Windows**（命令行）
  1. 到 https://git-scm.com/download/win 下载安装，一路默认
  2. 装完后桌面右键会有 "Git Bash Here"

---

## 第二步：在 GitHub 网页上新建仓库

1. 打开 https://github.com/new
2. **Repository name** 填：`lchat`
3. 选 **Private**（私有，防止源码公开）
4. 不要勾选 "Add a README" / ".gitignore" / "license"（保持空仓库）
5. 点 **Create repository**

---

## 第三步：把源码推进去

源码包已生成：`D:\LChat\dist\LChat-source-for-github.zip`

先解压到任意位置（比如 `D:\lchat-repo`），解压后里面应有 `.github`、`mobile`、`public`、`.gitignore`、`README.md` 等。

### 用 GitHub Desktop（图形界面）

1. 菜单 **File → Add local repository**
2. 选择你解压出来的文件夹（如 `D:\lchat-repo`）
3. 点 **Publish repository** → 选择刚才建的 `lchat` 仓库 → 发布
4. 发布完成即推送成功

### 或用命令行

```bash
cd /d/lchat-repo
git init
git add .
git commit -m "LChat source"
git branch -M main
git remote add origin https://github.com/<你的用户名>/lchat.git
git push -u origin main
```

> `<你的用户名>` 换成你的 GitHub 用户名。第一次推送会弹窗让你登录 GitHub 授权。

---

## 第四步：触发 IPA 云端构建

推送完成后，Actions 会自动开始构建（工作流已在 `.github/workflows/build-ipa.yml` 中）：

1. 打开仓库页面 → **Actions** 标签
2. 应能看到 "Build LChat IPA (unsigned, for self-signing)" 正在运行
   - 如果没自动跑：点 **Run workflow** 手动触发
3. 等约 8–15 分钟，运行结束后进入该次运行 → 页面底部 **Artifacts** → 下载 **LChat-unsigned-ipa**
4. 解压下载的 zip，得到 `LChat-unsigned.ipa`

> 每次推送到 main 分支都会自动重新构建一次。

---

## 第五步：用免费 Apple ID 自签并安装

详见 `iOS-自签指南.md`（已随源码一并推送），核心步骤：

1. Windows 装 **Sideloadly**（https://sideloadly.io）
2. iPhone 数据线连电脑，点"信任此电脑"
3. Sideloadly 选 `LChat-unsigned.ipa` + 填你的 Apple ID → **Start**
4. 装完后 iPhone **设置 → 通用 → VPN 与设备管理 → 信任**
5. 桌面点 **LChat** 打开，自动连接 https://luojf.pages.dev

> 免费 Apple ID 签名 **7 天有效**，到期后连电脑再点一次 Start 即可续签（数据不丢）。

---

## 常见问题

| 问题 | 解决 |
|---|---|
| 推送报错 "remote: Repository not found" | 仓库名或用户名拼错；确认仓库是空的且选了 Private |
| 构建失败 | 去 Actions 运行日志看是哪一步；常见是网络拉依赖慢，重跑一次即可 |
| 下载的 ipa 打不开/闪退 | 确认 iOS 版本 ≥ 14；重新用 Sideloadly 签一次 |
| 不想用 GitHub 了 | 告诉我，我帮你整理第三方云构建替代方案 |
