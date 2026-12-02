#include <Arduino.h>

#include "AuthManager.h"
#include "Browser.h"
#include "ButtonManager.h"
#include "DeviceSettings.h"
#include "DisplayManager.h"
#include "LChatClient.h"
#include "MenuManager.h"
#include "PinyinDictionary.h"
#include "Storage.h"
#include "TextEditor.h"
#include "WiFiManager.h"
#include "config.h"

// 开机诊断探针（软件 SPI），定义在 src/TftBitbangProbe.cpp
// 现在不调用，仅在需要重新排查「接线/面板」时把调用放开
void tftBitbangProbe();

// ---------------------------------------------------------------------------
// 全局对象（全部静态分配，避免运行期堆碎片）
// ---------------------------------------------------------------------------
static DisplayManager g_disp;
static ButtonManager g_btn;
static WiFiManager g_wifi;
static AuthManager g_auth;
static HttpSession g_http;
static LChatClient g_client;
static PinyinDictionary g_dict;
static CandidateManager g_cand;
static TextEditor g_editor;
static MenuManager g_menu;
static Browser g_browser;

static uint32_t g_lastPoll = 0;
static uint32_t g_lastRetry = 0;
static bool g_needLoginPrompt = false;

// 等待 Wi-Fi 连上（带进度显示），返回是否连上
static bool waitWifi(uint32_t timeoutMs) {
  uint32_t start = millis();
  int pct = 0;
  while (millis() - start < timeoutMs) {
    g_wifi.loop();
    g_menu.tick();      // 让开机动画在等 Wi-Fi 时继续走帧
    if (g_wifi.connected()) {
      g_menu.bootLine("Wi-Fi 已连接", 78);
      return true;
    }
    int p = (int)((millis() - start) * 20 / timeoutMs);
    if (p != pct) {
      pct = p;
      g_menu.bootProgress(55 + p);
    }
    delay(20);
  }
  return g_wifi.connected();
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println("========================================");
  Serial.println(" LChat Mini booting ...");
  Serial.printf(" chip=%s  flash=%uMB  psram=%uKB\n", ESP.getChipModel(),
                (unsigned)(ESP.getFlashChipSize() / (1024 * 1024)),
                (unsigned)(ESP.getPsramSize() / 1024));
  Serial.println("========================================");

  // 1) 文件系统（必须先挂载：屏幕初始化和字库/词库都从这里读文件）
  bool fsOk = LCStorage::begin();
  String missing;
  bool assetsOk = fsOk && LCStorage::checkAssets(missing);

  // 2) 屏幕
  // 诊断期临时开启：纯 GPIO 软件 SPI 探针，先确认「接线+面板」本身是否正常，
  // 与 TFT_eSPI 的寄存器路径无关。确认问题后可删掉这一行（定义见 TftBitbangProbe.cpp）。
  // tftBitbangProbe();   // 已确认接线/面板正常（四色可刷），探针关闭

  g_settings.begin();  // 设备名/密码/亮度/已存网络
  bool dispOk = g_disp.begin();
  g_menu.begin(&g_disp, &g_wifi, &g_client, &g_auth, &g_editor, &g_btn);
  g_menu.attachBrowser(&g_browser);
  g_browser.begin();

  g_menu.bootLine("挂载 LittleFS", 8);
  g_menu.bootProgress(fsOk ? 14 : 8);
  g_menu.bootLine(fsOk ? "初始化屏幕" : "文件系统挂载失败", 16);
  g_disp.setBacklight(60);
  // 颜色自检已完成（实物确认真实红/绿/蓝/白/黑）。需要再查线时把下面一行放开即可。
  // if (dispOk) g_disp.colorTest();
  g_menu.bootProgress(dispOk ? 20 : 12);
  g_menu.bootLine(dispOk ? "屏幕就绪 ST7735S 128x160" : "屏幕初始化失败", 20);
  if (!assetsOk) {
    g_menu.bootLine("缺少字库/词库，请 pio run -t uploadfs", 26);
  }
  delay(300);
  g_disp.setBacklight(g_settings.brightness());
  g_menu.bootProgress(30);

  // 3) 词库 + 输入法
  g_menu.bootLine("载入拼音词库", 44);
  bool dictOk = g_dict.begin();
  g_editor.begin(&g_dict, &g_cand);
  g_cand.setPageSize(20);   // 候选页 4×5 格，40 条候选两页翻完
  g_menu.bootProgress(52);
  g_menu.bootLine(dictOk ? "词库就绪" : "词库载入失败", 52);

  // 输入法自检（真实词库 + 真实候选逻辑，每次开机打一行，便于串口核对）
  if (dictOk) {
    for (const char* probe : {"948", "586", "64"}) {
      g_cand.build(probe, (int)strlen(probe));
      const char* hit = "-";
      for (int i = 0; i < g_cand.count(); ++i) {
        const DictHit* h = g_cand.at(i);
        if (h && (!strcmp(h->text, "猪") || !strcmp(h->text, "俊"))) hit = h->text;
      }
      LOGF("[SELFTEST] 键%s 读音=%s 读音组=%d 候选=%d 首字=%s 命中=%s\n", probe,
           g_cand.segmentedPinyin(), g_cand.readingCount(), g_cand.count(),
           g_cand.at(0) ? g_cand.at(0)->text : "-", hit);
    }
    g_cand.clear();

    // 多击首字符自检：空文本连按 2 三下必须是 a→b→c（原来第一下锁死成 a）
    g_editor.setMode(TextEditor::MODE_EN);
    g_editor.reset();
    g_editor.pressDigit('2');
    g_editor.pressDigit('2');
    g_editor.pressDigit('2');
    LOGF("[SELFTEST] 多击 222=%s upper=%d（应为 c，a→b→c 循环替换）\n", g_editor.text(),
         g_editor.upper() ? 1 : 0);
    g_editor.reset();
    g_editor.setMode(TextEditor::MODE_CN);
  }

  // 4) 按键
  g_btn.begin();

  // 5) Wi-Fi
  g_menu.bootLine("连接 Wi-Fi", 58);
  g_menu.bootProgress(58);
  g_wifi.begin();
  bool wifiOk = waitWifi(20000);
  if (!wifiOk) g_menu.bootLine("Wi-Fi 未连接，进入配网", 60);
  g_menu.bootProgress(80);

  // 6) 认证 / HTTP
  g_auth.begin();
  g_http.begin(LC_DEFAULT_HOST, LC_DEFAULT_PORT, LC_TLS_INSECURE);
  if (g_auth.hasSession()) g_http.setCookie(g_auth.cookie());
  g_client.begin(&g_http, &g_auth);

  // 开机动画：两阶段按时间轴 30% / 70% 播完，图必须完整显示后才进主界面
  g_menu.bootDrain();

  g_menu.bootLine("检查登录状态", 88);
  // 开机免登录：只要本地还留着会话令牌，就直接进主界面。
  // 只有服务端明确回 401（令牌真的失效）才清会话、回登录页；
  // 断网 / DNS / 超时这类失败一律按「离线可用」处理，后台轮询会自动补数据。
  if (!g_auth.hasSession()) {
    g_needLoginPrompt = true;
    g_menu.enterLogin(nullptr);
  } else {
    bool online = false;
    bool tried = g_wifi.connected();
    if (tried) {
      for (int attempt = 0; attempt < 3 && !online; ++attempt) {
        if (attempt) {
          delay(200);
          g_wifi.loop();
        }
        online = g_client.fetchMe();
        if (!online && g_client.error() == LChatClient::ERR_AUTH) break;  // 401 不用重试
      }
    }
    if (online) {
      g_menu.bootLine("同步会话列表", 94);
      g_client.fetchConversations();
      g_client.fetchFriends();
      g_menu.bootProgress(100);
      g_menu.bootLine("就绪", 100);
      delay(300);
      g_menu.enterHome();
    } else if (tried && g_client.error() == LChatClient::ERR_AUTH) {
      g_auth.clearLocal();
      g_http.clearCookie();
      g_menu.enterLogin("登录状态已失效，请重新登录");
    } else {
      // 令牌还在，只是这次没连上服务器：照常进主页，用本地缓存的账号信息
      Serial.println("[AUTH] 本次未连上服务器，保留令牌，按离线模式进主页");
      g_menu.enterHome();
    }
  }
  g_menu.bootProgress(100);
  // 设过设备密码就先锁屏，解锁后才进主页
  if (g_settings.pinEnabled()) g_menu.enterLock();

  // 空闲堆
  Serial.printf("[MEM] free heap=%u, min=%u, psram=%u\n", (unsigned)ESP.getFreeHeap(),
                (unsigned)ESP.getMinFreeHeap(), (unsigned)ESP.getFreePsram());
  g_lastPoll = millis();
}

void loop() {
  g_btn.update();
  g_wifi.loop();
  g_menu.tick();

  // ---- 网络轮询 ----
  if (!g_wifi.connected() || !g_auth.hasSession()) return;
  // 正在输入/浏览/扫描时先不抢网络，避免按键有明显延迟
  if (g_menu.busyUi()) return;
  uint32_t period = LC_SYNC_PERIOD_MS;
  if (g_menu.screen() == MenuManager::SCR_CHAT) period = LC_SYNC_PERIOD_CHAT_MS;
  if (millis() - g_lastPoll < period) return;
  if (millis() - g_lastRetry < 0) return;
  g_lastPoll = millis();

  int msgBefore = g_client.messageCount();
  int convBefore = g_client.conversationCount();
  int unreadBefore = g_client.totalUnread();

  if (!g_client.poll()) {
    if (g_client.error() == LChatClient::ERR_AUTH) {
      g_auth.clearLocal();
      g_http.clearCookie();
      g_menu.enterLogin("登录已过期，请重新登录");
      g_lastRetry = millis() + LC_RETRY_BACKOFF_MS;
    } else if (g_client.error() == LChatClient::ERR_BANNED) {
      g_menu.enterLogin(g_client.errorText());
      g_lastRetry = millis() + LC_RETRY_BACKOFF_MS;
    } else {
      g_lastRetry = millis() + LC_RETRY_BACKOFF_MS;
    }
    return;
  }

  // 新消息 / 未读数变化时重绘
  bool changed = (g_client.messageCount() != msgBefore) ||
                 (g_client.conversationCount() != convBefore) ||
                 (g_client.totalUnread() != unreadBefore);
  if (changed) {
    if (g_menu.screen() == MenuManager::SCR_CHAT) {
      g_client.markRead();
    }
    g_menu.invalidate();
  }
}
