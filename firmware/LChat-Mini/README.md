# LChat Mini · ESP32-S3 独立聊天终端固件

| 项 | 值 |
| --- | --- |
| 硬件 | ESP32-S3 **N16R8**（16MB QIO Flash + 8MB OPI PSRAM，44 pin）+ 1.8" **ZJY180S0800TG01**（128×160，ST7735S，SPI 4-wire）+ 5 个独立按键 |
| 接入对象 | 现有站点 `https://luojf.cc.cd/`（Cloudflare Pages + D1），**后端零改动** |
| 输入法 | 手机传统九键拼音（真实词库计算，非硬编码）+ 中/英/数字/符号 + **96 个表情** |
| 编译状态 | ✅ **本机 PlatformIO 实测编译通过**（v1.2.0，2026-11-15）：RAM 93,300 / 327,680 B（28.5%），Flash 1,061,053 / 3,145,728 B（33.7%），`firmware.bin` ≈1.01 MB，`littlefs.bin` 9,371,648 B（含 emoji16.bin） |
| 实物状态 | ⚠️ **已实物烧录并跑通到「开机自检」层面**（COM4，2026-11-15）：LittleFS、6878 字形、96 表情、ST7735S 初始化、词库 11712 条、五键初始化全部 OK，20 s 无崩溃；**画面观感/按键手感/Wi-Fi 登录仍需你上手**，见 `docs/03` 第 8 节 |

> 一切「屏幕引脚顺序 / 供电电压 / 背光能不能 GPIO 直驱 / 颜色顺序」这类问题，
> 已用**厂商官方规格书 + 厂商官方例程源码**定案，不是猜的，依据写在 `docs/01-硬件识别与接线.md` 第 3 节。
> 唯一还需要你看板子确认的是：**44 pin 排针上到底引出了哪几个 IO**。

---

## 1. 目录结构

```
LChat-Mini/
├── platformio.ini            # 唯一编译入口（含全部 -D 屏幕配置）
├── partitions_lchat.csv      # 16MB flash 分区表（app 3MB×2 + littlefs 8.94MB）
├── include/                  # 19 个头文件
│   ├── config.h              # 引脚 / 颜色 / 容量 / 主机 / 时序常量（改接线只改这里）
│   ├── Log.h                 # 串口日志宏
│   ├── Storage.h             # LittleFS 挂载与资源自检
│   ├── FontRenderer.h        # 16×16 点阵中文渲染
│   ├── DisplayManager.h      # TFT 初始化、旋转、偏移校准、背光 PWM、图元
│   ├── ButtonManager.h       # 消抖 / 短按 / 长按 / 重复
│   ├── T9Pinyin.h            # 九键映射与编码
│   ├── PinyinDictionary.h    # 音节表 + 定长记录词库 + 用户词
│   ├── CandidateManager.h    # 音节边界切分 + 候选排序/分页
│   ├── TextEditor.h          # 输入状态机（中/英/数/符）
│   ├── HttpSession.h         # 手写 HTTP/1.1（长连接 + cookie）
│   ├── WiFiManager.h         # 非阻塞连接 + NVS 存账号 + NTP
│   ├── AuthManager.h         # 会话 cookie 持久化
│   ├── LChatClient.h         # LChat 接口（会话/好友/申请/建群/朋友圈）
│   ├── MenuManager.h         # 19 个页面 + 按键路由 + 渲染\n│   ├── DeviceSettings.h      # NVS：设备名/密码/飞行/亮度/网络列表\n│   ├── Browser.h             # 文本浏览器（HTTP + 重定向 + HTML→文本 + 链接）\n│   └── EmojiList.h           # 表情码点表（tools/gen_emoji.py 生成）
├── src/                      # 18 个 .cpp（新增 DeviceSettings/Browser/MenuExtra）
├── data/                     # 烧进 LittleFS 的三个资源（由 tools/ 生成）
│   ├── fonts/lcfont16.bin    # 255.3 KB，6878 字形（ASCII + GB2312 全字集）\n│   ├── fonts/emoji16.bin     # 3.8 KB，96 个表情（16×16 1bpp）
│   └── pinyin/dict.bin       # 777.8 KB，11712 条词/字记录
│   └── pinyin/syl.bin        # 8.1 KB，416 个音节
├── tools/                    # 数据生成脚本（可复现，不是手工塞进去的）
│   ├── t9_map.py             # 九键 2-9 映射与编码
│   ├── build_dict.py         # jieba 词典 + pypinyin → dict.bin / syl.bin
│   ├── gen_font.py           # SimHei 16px → lcfont16.bin\n│   └── gen_emoji.py          # seguiemj.ttf 16px → emoji16.bin + EmojiList.h
├── lib/                      # 离线随工程携带的两个库
│   ├── TFT_eSPI/             # 2.5.43（已剔除 examples/）
│   └── ArduinoJson/          # 7.2.0
└── docs/
    ├── 01-硬件识别与接线.md
    ├── 02-LChat接口集成方案.md
    ├── 03-测试清单.md
    ├── 04-输入法与字库词库.md\n    └── 05-新增功能说明.md      # 表情/设置/浏览器/网站功能/性能（含做不到的部分）
```

新增文件**全部在** `D:\Lchat\firmware\LChat-Mini` 内；`D:\Lchat` 的网站代码（`public/_worker.js`、
`schema.sql`、前端）**一个字节都没有改动**，符合「增量开发、不改后端」的约束。

`lib/` 里的两个库是本机从 `downloads.arduino.cc` 的库归档下载后随工程携带的（本机对 GitHub 不可达），
所以 **`pio run` 全程不联网**。想改回在线拉取：删掉 `lib/TFT_eSPI`、`lib/ArduinoJson`，
把 `platformio.ini` 里注释掉的两行 `lib_deps` 恢复即可。

---

## 2. 硬件结论（摘要，详版见 `docs/01`）

### 2.1 屏幕 J1 8 脚（规格书第 6 页 Schematic，已确证）

| 脚号 | 丝印 | 接到 ESP32-S3 |
| --- | --- | --- |
| 1 | GND | GND |
| 2 | VCC | **3V3（严禁 5V）** |
| 3 | SCL | IO12 |
| 4 | SDA | IO11 |
| 5 | RES | IO8 |
| 6 | DC | IO9 |
| 7 | CS | IO10 |
| 8 | BLK | IO7（LEDC ch0，5kHz/8bit，PWM 调光） |

- VCC 规格 3.0~3.3V（Max 也是 3.3V）→ 只能 3.3V。
- BLK 是 S8050 三极管基极（1K 基极电阻）的逻辑输入 → **GPIO 直驱安全，不需要串限流电阻**。
- 面板 RGB 顺序（厂商例程 MADCTL 写 0x00/0xC0/0x70/0xA0，均未置 BGR 位）→ `TFT_RGB`。

### 2.2 五键

| 键 | GPIO | 接法 |
| --- | --- | --- |
| 上 | IO4 | 一脚 GPIO，一脚 GND，`INPUT_PULLUP` 低有效 |
| 下 | IO5 | 同上 |
| 左 | IO6 | 同上 |
| 右 | IO17 | 同上 |
| 确认 | IO18 | 同上 |

11 个脚全部避开 Flash(26~32)、OPI PSRAM(33~37)、USB(19/20)、UART0(43/44)、strapping(0/3/45/46)。

---

## 3. 怎么编译

### 3.1 通用（任何一台能联网的机器）

```bash
pio run                  # 编译
pio run -t upload        # 编译 + 烧固件
pio run -t uploadfs      # 烧 LittleFS（字库/词库）
pio device monitor       # 串口日志 115200
```

### 3.2 本机（这台 Windows，网络对 GitHub 不可达）

这台机器上 PlatformIO 的包管理器走不通（`dl.registry.platformio.org` 会 302 到 GitHub），
所以工具链与框架是用**本机已装的 Arduino-ESP32 2.0.17** 手工拼进自建 core 目录的。
固定用下面这条（`pio` 不在 PATH，必须 `python -m platformio`）：

```powershell
$env:PLATFORMIO_CORE_DIR="D:\Lchat\firmware\.pio-core"
$env:PYTHONIOENCODING='utf-8'
cd D:\Lchat\firmware\LChat-Mini
python -u -m platformio run 2>&1 | Out-File pio_build.txt -Encoding utf8
```

`.pio-core\packages\` 现状（**这些是本地拼装的，不是 pio 下载的**）：

| 包 | 来源 | 形态 |
| --- | --- | --- |
| `framework-arduinoespressif32` | `%LOCALAPPDATA%\Arduino15\packages\esp32\hardware\esp32\2.0.17` | 目录联接（junction） |
| `toolchain-xtensa-esp32s3` / `-esp32` / `riscv32-esp` | 同上 `tools\*-gcc\esp-2021r2-patch5-8.4.0` | junction |
| `tool-mklittlefs` | 同上 `tools\mklittlefs\3.0.0-gnu12-dc7f933` | junction |
| `tool-scons` | `pip install scons==4.8.0 --target` | 真实目录 + 手写 `scons.py` 入口 |
| `tool-esptoolpy` | `pip install esptool==4.5.1 --target` | 真实目录 + 手写 `esptool.py` 入口 |

每个包目录下都必须同时有 `.piopm` 和 `package.json`（只有 `.piopm` 会报
`MissingPackageManifestError`）。`tool-scons` 还必须在包根有 `scons.py`
（pip 装的 scons 只提供 `SCons/` 包和 `bin/`，PlatformIO 直接调 `python scons.py`）。

> 换一台能正常联网的机器时，把 `PLATFORMIO_CORE_DIR` 去掉、让它自己下载即可，工程配置不需要改。

### 3.3 实测编译结果（2026-11-15）

> 实物烧录直接用工程自带脚本（不用装 PIO 也能烧）：
> pwsh -File tools\flash.ps1 -Port COM4  或双击 	ools\flash.bat（默认 COM4，参数可换端口）。
> 它会按分区表写 0x0 bootloader / 0x8000 partitions / 0x10000 app / 0x610000 littlefs；
> littlefs.bin 不存在时自动只烧 app（文件系统保留）。

```
RAM:   [===       ]  25.9% (used 85020 bytes from 327680 bytes)
Flash: [===       ]  31.7% (used 996881 bytes from 3145728 bytes)
Building .pio\build\lchat_mini\firmware.bin
========================= [SUCCESS] Took 27.92 seconds =========================
```

| 产物 | 大小 |
| --- | --- |
| `firmware.bin` | ≈1.01 MB（1,061,280 B） |
| `bootloader.bin` | 14.8 KB |
| `partitions.bin` | 3.0 KB |
| `littlefs.bin` | 9,371,648 B（= littlefs 分区大小；实际内容约 1.04 MB，含新增 emoji16.bin） |

完整日志留在 `pio_build.txt` / `pio_fs.txt`，可直接打开核对。

---

## 4. 烧录

### 4.1 推荐：PlatformIO 一条命令

```powershell
$env:PLATFORMIO_CORE_DIR="D:\Lchat\firmware\.pio-core"
cd D:\Lchat\firmware\LChat-Mini
python -u -m platformio run -t upload -t uploadfs
```

- 板子用 USB 线插电脑，串口一般是 `COM3`/`COM4`（`Get-CimInstance Win32_SerialPort` 可查）。
- 识别不到串口时：按住 BOOT 再按一下 RST 进入下载模式。
- `upload_speed = 921600`（在 `platformio.ini`）；线材差导致失败就改成 `460800`。

### 4.2 手动：esptool 直刷（不理解 PIO 时用这个）

```powershell
$b = "D:\Lchat\firmware\LChat-Mini\.pio\build\lchat_mini"
python -m esptool --chip esp32s3 -p COM3 -b 921600 write_flash -z `
  --flash_mode qio --flash_freq 80m --flash_size 16MB `
  0x0      "$b\bootloader.bin" `
  0x8000   "$b\partitions.bin" `
  0x10000  "$b\firmware.bin" `
  0x610000 "$b\littlefs.bin"
```

> 0x8000 / 0x10000 / 0x610000 三个地址来自 `partitions_lchat.csv`，改分区表后必须同步改这里。

---

## 5. 首次开机流程

1. 开机页：Logo + 自检（LittleFS → 字库/词库 → 屏幕 → Wi-Fi）。
2. 没存过 Wi-Fi → 进 `设置 → Wi-Fi`：九键英文输入 SSID（输完自动跳到密码），确认后存 NVS 并连接。
3. 连上后自动 NTP 对时（阿里 NTP / pool.ntp.org）。
4. 没有会话时**自动进入登录页**：输入账号 + 密码（用现有 LChat 账号，`POST /api/login` 拿 `lchat_session` cookie）。
   已登录状态下想看账号，去 `设置 → 账号信息`（弹 toast 显示 `L号`）。
5. 登录成功后回主界面，自动拉会话列表；每 3 秒轮询一次新消息。

**安全说明**：固件里**没有**任何管理员密码或硬编码口令；cookie 存 NVS；
在手机上改密码会让后端 `DELETE FROM sessions WHERE user_id=? AND id != ?`
（`_worker.js` 1197 行）**吊销本设备会话**，设备下次请求 401 会自动跳回登录页 —— 这就是最直接的「设备令牌撤销」。

---

## 6. 按键语义（已按「避免短按长按混淆」定稿）

| 场景 | 上 | 下 | 左 | 右 | 确认 |
| --- | --- | --- | --- | --- | --- |
| 列表/菜单 | 上一项 | 下一项 | — | — | 进入 |
| 聊天页 | 上翻历史 | 下翻历史 | — | — | 打开输入 |
| 输入：数字态 | 光标上移一格 | 光标下移一格 | 删一个数字（长按清空） | **进入候选态** | 输入当前格数字 |
| 输入：候选态 | 上一个候选 | 下一个候选 | 删一个数字并留在候选态 | 候选翻页 | 上屏当前候选 |
| 聊天页 | — | — | **表情面板** | — | 打开输入 |
| 表情面板 | 上一行 | 下一行 | 左移/到边翻上页 | 右移/到边翻下页 | 插入；长按=完成 |
| 网络设置 | 上一个网络 | 下一个网络 | — | 重新扫描 | 连接；长按=删除已保存 |
| 浏览器 | 链接上一条 | 链接下一条 | 正文上页/返回上一地址 | 正文下页/翻链接页 | 打开链接；长按=输网址 |
| 朋友圈 | 上一条 | 下一条 | 刷新最新 | 加载更早 | 点赞；长按=发动态 |
| 建群 | 上一个好友 | 下一个好友 | — | — | 勾选；长按=创建 |
| 关于本机 | 翻页 | 翻页 | 翻页 | 翻页 | 第1页改设备名/第2页改昵称 |
| 锁屏 | 光标上移 | 光标下移 | 光标左移 | 光标右移 | 输入数字/删除/确定 |
| 任意页面 | — | — | — | 长按 = **返回**（统一的返回键） | — |

按键参数（`config.h`）：消抖 20ms、长按 600ms（满 600ms 立即上报一次）、
重复触发延迟 450ms / 周期 110ms（只有上下键用重复）。

---

## 7. 九键输入法速查

| 键 | 字母 | | 键 | 字母 |
| --- | --- | --- | --- | --- |
| 2 | ABC | | 7 | PQRS |
| 3 | DEF | | 8 | TUV |
| 4 | GHI | | 9 | WXYZ |
| 5 | JKL | | 0 | 空格 |
| 6 | MNO | | 1 | 标点（0.9 秒内连按替换：，→ 。→ ？→ ！） |

- `64` → `ni` / `mi`（真实词库算出来的：`你 米 呢 泥 密`）
- `426` → `hao`（`好 个 告 号 干`）
- `64426` → `ni'hao`，整串命中优先 → **你好**排第一
- 算法是「DP 最短音节切分 → 只在音节边界做定长记录精确查找 → 整串命中优先 + 词频排序 → 40 条一页」，
  没有任何硬编码词条；词条全靠 `data/pinyin/dict.bin`（11,712 条，由 `tools/build_dict.py` 从 jieba 词典 + pypinyin 生成）。
- 九宫格第 10 格是「模式」键：中文 / 英文 / 数字 / 符号 循环。

---

## 8. 页面清单（10 页）

`HOME`（时间+Wi-Fi+未读数+四个入口）→ `CONVS`（私聊/群聊会话）→ `CHAT`（消息+输入）
`FRIENDS`（好友，确认键直开私聊）→ `SETTINGS`（Wi-Fi 配网 / 屏幕校准 / 账号信息 / 退出登录 / 清空用户词库 / 关于）
`LOGIN`（账号+密码）→ `CALIB`（偏移+旋转校准）→ `ABOUT` → `BOOT`（开机页）→ `COMPOSE`（输入态）

彩色使用原则：强调色只用于「当前选中 / 未读角标 / 在线状态 / 输入编码」，其余全部灰阶，
不为炫技堆颜色（`config.h` 里 14 个 `COL_*` 常量集中管理）。

---

## 9. 字库与词库

| 文件 | 大小 | 条目 | 生成脚本 |
| --- | --- | --- | --- |
| `fonts/lcfont16.bin` | 255.3 KB | 6878 字形（ASCII 0x20~0x7E + GB2312 全字集） | `tools/gen_font.py`（SimHei 16px，1bpp） |
| `pinyin/dict.bin` | 777.8 KB | 11712 条（6019 词 + 单字多读音） | `tools/build_dict.py`（jieba + pypinyin 0.55.0） |
| `pinyin/syl.bin` | 8.1 KB | 416 音节 | 同上 |
| `fonts/emoji16.bin` | 3.8 KB | 96 个表情（单码点，u32 目录 8B/条） | `tools/gen_emoji.py`（seguiemj.ttf 16px） |
| `pinyin/user.bin` | 运行期生成 | ≤200 条（词频学习） | 固件 `addUserWord/bumpUsage` |

重新生成（在工程根目录执行，需要 `pip install jieba pypinyin pillow`）：

```powershell
$env:PYTHONIOENCODING='utf-8'
python tools\build_dict.py
python tools\gen_font.py
python tools\gen_emoji.py
python -u -m platformio run -t buildfs
```

- 字库/词库**分离**，全部放 LittleFS，运行时按记录随机读 Flash：词库激活只用 512×20B≈10KB RAM，
  字形每次只读 32 字节。
- 扩充：词库直接换成更大的 jieba 导出（剩余 7.9MB 空间可放到 10 万条）；字库可换 24px（约 1.5MB）。
  两者都不需要动分区表和固件代码。

---

## 10. 内存与存储（实测）

| 项 | 实测 |
| --- | --- |
| 静态 RAM | 93,300 B / 327,680 B = **28.5%**（含框架 + 协议栈静态区） |
| Flash（app） | 1,061,053 B / 3,145,728 B = **33.7%** |
| app 分区 | 3 MB × 2（app0 0x10000 / app1 0x310000，支持 OTA 双槽） |
| LittleFS 分区 | 9,371,648 B（0x610000~0xF00000），已用 ≈1.04 MB |
| PSRAM | 8 MB；sprite 与字库码点索引目前走内部堆（40KB + 14KB），PSRAM 仍未用（留给后续图片/长历史） |
| 运行期堆（新增） | 双缓冲 sprite 40 KB + 码点索引 13.7 KB + 浏览器正文 20 KB ≈ 74 KB（`malloc`，失败各自有兜底） |

运行期堆的大头是 Wi-Fi 协议栈 + mbedTLS 握手缓冲（≈80~100 KB），
真正空闲量以开机串口日志 `free heap` 为准，测试清单第 6 阶段有对应检查项。

---

## 11. 阶段完成度（诚实版）

| 阶段 | 代码 | 编译 | 实物验证 |
| --- | --- | --- | --- |
| 一 · 硬件适配（屏初始化/颜色/按键读取） | ✅ | ✅ | ❌ 未接实物 |
| 二 · 基础 UI（开机页/主界面/页面切换/高亮） | ✅ | ✅ | ❌ 未接实物 |
| 三 · 九键输入法（九宫格/编码/候选/分页/词库/字库） | ✅ | ✅ | ❌ 未接实物（数据生成侧已跑通自检） |
| 四 · 文本编辑（连续输入/英文/数字/符号/删除/预览） | ✅ | ✅ | ❌ 未接实物 |
| 五 · 联网（Wi-Fi/登录/会话/收发/重连/补拉/去重） | ✅ | ✅ | ⚠️ 仅按源码核对接口语义；`GET https://luojf.pages.dev/api/health` 实测 200，未用真实账号登录 |
| 六 · 稳定性（长跑/压力/断网恢复/内存） | 代码就绪 | ✅ | ❌ 必须你上手跑 |

**「编译通过」是本机可以证明的；「硬件验证成功」本机无法证明，所以没有写。**

---

## 12. 已知限制

1. 没有语句级联想/纠错：一次上屏一个词条，靠 `coverage` 连续输入推进。
2. 生僻字受 GB2312（6763 汉字）限制，GBK 扩展区没有。
3. 实时性是 **3 秒轮询**（后端没有 WebSocket，本工程按「不改后端」约束不去动它），
   不是真实时推送；想更快可以把 `LC_SYNC_PERIOD_MS` 调到 1500，代价是请求量和耗电。
4. `luojf.cc.cd` 在本机网络 TLS 阶段会被 reset（`luojf.pages.dev` 正常），
   固件默认连 cc.cd、失败可切 `LC_FALLBACK_HOST`（`config.h`）。
5. `LC_TLS_INSECURE 1`（跳过证书校验）：为了免烧 CA、也为了绕过本机网络的问题；
   上生产建议换成内置根证书 + `LC_TLS_INSECURE 0`。

## 13. 还需要你确认

1. 44 pin 排针上 `IO4 / 5 / 6 / 7 / 8 / 9 / 10 / 11 / 12 / 17 / 18` 是否都在（缺哪个就改
   `config.h` 的 `PIN_*` **和** `platformio.ini` 的 `-DTFT_*`，两处必须一致）。
2. 实物跑起来后按 `docs/03-测试清单.md` 走一遍，把不通过项告诉我，我按现象改代码。

## 14. 相关文档

- `docs/01-硬件识别与接线.md` —— 引脚/供电/颜色顺序的出处与核对方法
- `docs/02-LChat接口集成方案.md` —— 10 个接口、认证、去重、补拉、兼容性对照
- `docs/03-测试清单.md` —— 6 个阶段逐条检查项 + 通过标准
- `docs/04-输入法与字库词库.md` —— 九键映射、状态机、二进制格式、扩充方法
- `docs/05-新增功能说明.md` —— 表情/设置/浏览器/网站功能对照表/性能优化，含明确的「做不到」清单
