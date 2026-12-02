// ============================================================================
//  config.h  —  LChat Mini 全局配置
//
//  ⚠ 本文件里的引脚是「方案值」，必须先用 docs/01-硬件识别与接线.md 里的
//    核对步骤在实物上验证过再接线。凡未在实物上确认过的项，代码里都留了
//    运行时可改的开关（设置页 / NVS），不需要重新编译。
// ============================================================================
#pragma once

#include <stdint.h>

// ---------------------------------------------------------------- 固件标识
#define LC_FW_NAME          "LChat Mini"
#define LC_FW_VERSION       "1.2.0"
#define LC_HW_TARGET        "ESP32-S3-N16R8 (44 pin)"
#define LC_FW_CHANNEL       "dev"
// 「关于本机」里显示的开发者信息（用户指定，勿改）
#define LC_DEV_NAME         "飞远科技(FAY)"
#define LC_DEV_SITE         "http://luojf.dpdns.org"
// 出厂默认的「设备名称」（不是账号昵称，可在设置里改，改了不影响昵称）
#define LC_DEVICE_NAME_DEFAULT "Lphone"

// ---------------------------------------------------------------- 屏幕引脚
// 说明：全部落在 SPI2(FSPI) 默认脚位附近，且避开了 26~37（Flash/PSRAM 占用）、
//       0/3/45/46（strapping）、19/20（USB）、43/44（串口日志）。
//       这几个宏必须与 platformio.ini 里的 -D 定义保持一致。
#define PIN_TFT_SCLK        12
#define PIN_TFT_MOSI        11
#define PIN_TFT_MISO        13
#define PIN_TFT_CS          10
#define PIN_TFT_DC           9
#define PIN_TFT_RST          8
#define PIN_TFT_BL           7     // 背光，LEDC PWM 调光；-1 表示不控制

// ---------------------------------------------------------------- 按键引脚
// 五个独立按键，一端接 GPIO，一端接 GND，内部上拉，低电平有效。
#define PIN_BTN_UP           4
#define PIN_BTN_DOWN         5
#define PIN_BTN_LEFT         6
#define PIN_BTN_RIGHT       17
#define PIN_BTN_OK          18

// ---------------------------------------------------------------- 时间参数
#define BTN_DEBOUNCE_MS          20   // 消抖窗口
#define BTN_LONG_PRESS_MS       600   // 长按判定
#define BTN_REPEAT_DELAY_MS     450   // 按住多久开始连发
#define BTN_REPEAT_PERIOD_MS    110   // 连发间隔

// ---------------------------------------------------------------- 屏幕几何
#define SCR_W               128
#define SCR_H               160
#define FONT_CELL            16      // 字库点阵尺寸
#define FONT_ASCII_ADV        8      // 半角字符步进

// ---------------------------------------------------------------- 存储路径
#define FS_FONT_PATH        "/fonts/lcfont16.bin"
#define FS_EMOJI_PATH       "/fonts/emoji16.bin"
#define FS_DICT_PATH        "/pinyin/dict.bin"
#define FS_SYL_PATH         "/pinyin/syl.bin"
#define FS_USERDICT_PATH    "/pinyin/user.bin"

// ---------------------------------------------------------------- 容量上限
#define MAX_CANDIDATES       40      // 单次候选数量上限
#define MAX_CONVERSATIONS    16      // 会话缓存条数
#define MAX_MESSAGES         40      // 消息缓存条数
#define MSG_BODY_MAX        200     // 单条消息正文缓冲（UTF-8 字节）
#define MSG_SENDER_MAX       20
#define CONV_TITLE_MAX       24
#define CONV_PREVIEW_MAX     28
#define TEXT_BUFFER_MAX     512     // 输入区 UTF-8 字节上限
#define DIGIT_BUFFER_MAX     24      // 九键编码长度上限
#define HTTP_BUF_SIZE     16384     // HTTP 响应缓冲（静态 BSS）
#define JSON_DOC_SIZE      8192     // ArduinoJson 文档容量

// ---------------------------------------------------------------- 服务端
// 线上实际地址（源码 README 里写作 luojf.pages.dev，自定义域名是 luojf.cc.cd）。
// 自定义域名所在网络不可达时可切到 ?alt=1 的主机名，见 docs/02。
#define LC_DEFAULT_HOST   "luojf.cc.cd"
#define LC_FALLBACK_HOST  "luojf.pages.dev"
#define LC_DEFAULT_PORT   443
#define LC_WIFI_SSID_DEFAULT   ""     // 留空 -> 强制走设置页配网
#define LC_WIFI_PASS_DEFAULT   ""
#define LC_NTP_SERVER_1   "ntp.aliyun.com"
#define LC_NTP_SERVER_2   "pool.ntp.org"
#define LC_TZ_OFFSET_SEC  (8 * 3600)

// ---------------------------------------------------------------- 轮询节奏
// 后台/列表页 30s：设备轮询会打 D1，原来 3s 一次把每日 rows_read 直接顶到上限。
// 只有在聊天页停留时才用 8s，保证新消息及时，但不会一直 3s 高频打库。
#define LC_SYNC_PERIOD_MS       30000   // 空闲/列表页轮询间隔
#define LC_SYNC_PERIOD_CHAT_MS   8000   // 停留在聊天页时的轮询间隔
#define LC_HTTP_TIMEOUT_MS    12000
#define LC_RETRY_BACKOFF_MS  15000    // 连续失败后的退避（失败重试也别打太密）

// ---------------------------------------------------------------- 颜色
#define RGB565(r, g, b) ((uint16_t)((((r) & 0xF8) << 8) | (((g) & 0xFC) << 3) | ((b) >> 3)))
#define COL_BG          RGB565(16, 18, 24)
#define COL_PANEL       RGB565(28, 32, 42)
#define COL_PANEL_HI    RGB565(38, 44, 58)
#define COL_TEXT        RGB565(230, 237, 245)
#define COL_TEXT_DIM    RGB565(122, 134, 153)
#define COL_ACCENT      RGB565(18, 183, 245)   // 与站点默认头像色一致
#define COL_ACCENT_DK   RGB565(9, 92, 125)
#define COL_OK          RGB565(52, 199, 120)
#define COL_WARN        RGB565(240, 180, 60)
#define COL_ERR         RGB565(232, 84, 84)
#define COL_UNREAD      RGB565(232, 84, 84)
#define COL_BUBBLE_ME   RGB565(24, 96, 140)
#define COL_BUBBLE_OT   RGB565(38, 44, 58)
#define COL_WHITE       RGB565(255, 255, 255)

// ---------------------------------------------------------------- 编译期开关
// TLS：默认不校验证书（省 Flash、避免证书轮换导致设备变砖）。
// 若要证书固定：把 CA PEM 填到下面的宏并置 LC_TLS_INSECURE=0。
#define LC_TLS_INSECURE        1
// #define LC_TLS_CA_PEM  "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"

// 调试日志
#define LC_DEBUG               1
#if LC_DEBUG
  #define LOGF(...)  Serial.printf(__VA_ARGS__)
  #define LOGLN(x)   Serial.println(x)
#else
  #define LOGF(...)  do {} while (0)
  #define LOGLN(x)   do {} while (0)
#endif
