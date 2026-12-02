// ============================================================================
//  MenuManager.h  —  页面/菜单/按键路由（UI 层）
//
//  页面：
//    BOOT → HOME → (会话列表 | 好友列表) → CHAT → COMPOSE → EMOJI
//                 → MORE → (加好友 | 好友申请 | 建群 | 朋友圈 | 浏览器)
//                 → SETTINGS → (网络 | 密码 | 关于 | 校准)
//                 → LOGIN
//
//  全局按键约定（避免短按/长按打架）：
//    非输入页：上/下 移动选中（可连发）、确认 进入、长按右键 返回
//    输入页  ：九宫格光标 + 确认键输入数字；长按确认 = 发送/完成；
//              长按左键 = 清空当前编码；长按右键 = 返回
//    表情面板：CHAT 页左键进入；九宫格 6×6，确认插入，左右翻页
// ============================================================================
#pragma once

#include <Arduino.h>

#include <Browser.h>

#include "AuthManager.h"
#include "ButtonManager.h"
#include "DeviceSettings.h"
#include "DisplayManager.h"
#include "LChatClient.h"
#include "TextEditor.h"
#include "WiFiManager.h"

class MenuManager {
 public:
  enum Screen : uint8_t {
    SCR_BOOT = 0,
    SCR_HOME,
    SCR_CONVS,
    SCR_FRIENDS,
    SCR_CHAT,
    SCR_COMPOSE,
    SCR_SETTINGS,
    SCR_LOGIN,
    SCR_CALIB,
    SCR_ABOUT,
    // 本轮新增
    SCR_MORE,
    SCR_NET,
    SCR_REQUESTS,
    SCR_USERHITS,
    SCR_GROUP,
    SCR_MOMENTS,
    SCR_BROWSER,
    SCR_EMOJI,
    SCR_LOCK,
  };

  enum ComposeTarget : uint8_t {
    CT_CHAT = 0,
    CT_LOGIN_ID,
    CT_LOGIN_PW,
    CT_WIFI_SSID,
    CT_WIFI_PASS,
    // 本轮新增
    CT_FRIEND_KEY,     // 加好友：输入对方 L 号
    CT_WIFI_PASS2,     // 扫描列表里选中网络后输密码
    CT_DEV_NAME,       // 关于本机：修改设备名称
    CT_GROUP_NAME,     // 建群：群名称
    CT_MOMENT_TEXT,    // 发朋友圈
    CT_NICKNAME,       // 改昵称（网页端同接口 PATCH /api/me）
    CT_URL,            // 浏览器地址栏
  };

  void begin(DisplayManager* disp, WiFiManager* wifi, LChatClient* client, AuthManager* auth,
             TextEditor* editor, ButtonManager* btns);
  void attachBrowser(Browser* b) { _browser = b; }

  // 开机页
  void bootLine(const char* text, int percent);
  void bootProgress(int percent);
  void bootDrain();     // 保证开机动画至少播完 BOOT_MIN_TOTAL_MS（两阶段都完整显示）
  void enterHome();
  void enterLogin(const char* reason = nullptr);
  void enterChat(int32_t convId);
  void enterCompose(ComposeTarget target);
  void enterLock();   // 锁屏页（开机、超时都用它）

  void tick();       // 每轮 loop：处理按键 + 必要时重绘
  void invalidate() { _needFull = true; }

  Screen screen() const { return _scr; }
  bool loginVisible() const { return _scr == SCR_LOGIN; }
  bool composeVisible() const { return _scr == SCR_COMPOSE || _scr == SCR_EMOJI; }
  bool busyUi() const;   // 当前页面怕网络轮询抢占（输入/浏览器/扫描中）

  // 屏幕参数（校准页写入 NVS）
  void loadDisplayPrefs();
  void saveDisplayPrefs();

 private:
  void go(Screen s);
  void handleGlobal(const ButtonEvent& ev);
  void handleBoot(const ButtonEvent& ev);
  void handleHome(const ButtonEvent& ev);
  void handleList(const ButtonEvent& ev);
  void handleChat(const ButtonEvent& ev);
  void handleCompose(const ButtonEvent& ev);
  void handleSettings(const ButtonEvent& ev);
  void handleLogin(const ButtonEvent& ev);
  void handleCalib(const ButtonEvent& ev);
  // 新增页
  void handleMore(const ButtonEvent& ev);
  void handleNet(const ButtonEvent& ev);
  void handleAbout(const ButtonEvent& ev);
  void handleLock(const ButtonEvent& ev);
  void handleRequests(const ButtonEvent& ev);
  void handleUserHits(const ButtonEvent& ev);
  void handleGroup(const ButtonEvent& ev);
  void handleMoments(const ButtonEvent& ev);
  void handleBrowser(const ButtonEvent& ev);
  void handleEmoji(const ButtonEvent& ev);

  void render();
  void renderStatusBar();
  void renderBoot();
  void renderHome();
  void renderConvs();
  void renderFriends();
  void renderChat();
  void renderCompose();
  void renderSettings();
  void renderLogin();
  void renderCalib();
  void renderAbout();
  void renderMore();
  void renderNet();
  void renderLock();
  void renderRequests();
  void renderUserHits();
  void renderGroup();
  void renderMoments();
  void renderBrowser();
  void renderEmoji();
  void renderToast();

  void toast(const char* text, uint16_t color);
  void drawListRow(int y, int w, const char* title, const char* right, bool selected,
                   uint16_t badgeColor, const char* badge);
  void drawMenuRows(const char* const* items, int count, int sel, int top);
  // 一行文字：放得下就直接画；放不下时 selected=true 就走跑马灯（横向滚动），
  // selected=false 就按老的“截断+…”画。渲染时顺便把溢出状态记到 _marq* 供 tick() 推进。
  void drawRowText(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
                   bool selected, bool ellipsis = true);
  void resetMarquee();
  int convCountFiltered() const;
  const ConversationInfo* convFiltered(int idx) const;
  void doLogin();
  void doSend();
  void exitCompose();
  void enterEmoji();

  DisplayManager* _disp = nullptr;
  WiFiManager* _wifi = nullptr;
  LChatClient* _client = nullptr;
  AuthManager* _auth = nullptr;
  TextEditor* _editor = nullptr;
  ButtonManager* _btn = nullptr;
  Browser* _browser = nullptr;

  Screen _scr = SCR_BOOT;
  Screen _prev = SCR_HOME;
  ComposeTarget _target = CT_CHAT;
  int _listFilter = 0;   // 0=私聊 1=群聊
  int _sel = 0;
  int _selSaved = 0;
  int _loginField = 0;
  int _settingsSel = 0;
  bool _needFull = true;
  bool _needStatus = true;

  char _bootLine[40] = {0};
  int _bootPct = 0;

  char _fieldId[12] = {0};
  char _fieldPw[32] = {0};
  char _wifiSsid[33] = {0};
  char _wifiPass[65] = {0};
  char _pwMask[32] = {0};

  char _toast[40] = {0};
  uint16_t _toastColor = COL_WARN;
  uint32_t _toastUntil = 0;

  uint32_t _lastStatusTick = 0;
  uint8_t _brightness = 80;
  uint8_t _rot = 0;
  int16_t _offX = 0, _offY = 0;

  // ---------------- 新增页面的状态 ----------------
  int _moreSel = 0;
  int _netSel = 0;                 // 0..(已保存数+扫描数-1)
  bool _netModeSaved = true;       // true=先列已保存，false=列扫描结果
  char _pendingSsid[33] = {0};     // 扫描选中但还缺密码
  char _deviceNameEdit[DEV_NAME_MAX + 1] = {0};

  int _pinSel = 0;                 // 0..9=数字 10=删除 11=确定
  char _pinBuf[6] = {0};
  int _pinLen = 0;
  bool _pinForSet = false;         // true=设置新密码，false=解锁
  // 设备密码用途：0=开机解锁 1=设新密码 2=验旧密码后改 3=验旧密码后删
  uint8_t _pinPurpose = 0;

  int _reqSel = 0;
  int _hitSel = 0;
  int _groupSel = 0;
  bool _groupPick[16] = {false};   // 好友勾选状态
  int _groupCount = 0;
  char _groupName[32] = {0};       // 建群用的群名（compose 里填好带过来）

  int _momentSel = 0;
  int _momentBefore = 0;           // 下拉更多
  bool _momentOnlyMine = false;

  // 聊天页消息光标（可滚到任意一条，选中那条长文本走跑马灯）
  int _chatSel = -1;

  // 跑马灯状态：选中行放不下时横向滚动
  int _marqIdx = 0;
  uint32_t _marqAt = 0;
  bool _marqOverflow = false;
  int _marqChars = 0;

  // 输入页「长按上键=直接发送」：一次按住只发一条
  bool _upHoldSent = false;

  // 开机动画：0=飞远科技(前 30%) 1=FAY(后 70%)
  uint8_t _bootStage = 0xFF;
  uint32_t _bootAnimAt = 0;
  uint32_t _bootT0 = 0;
  int bootPctView() const;   // 百分比按时间轴推进，保证 30/70 的分割稳定

  int _aboutPage = 0;              // 0=设备信息 1=技术信息
  int _emojiSel = 0;
  int _emojiPage = 0;

  uint32_t _lastKeyAt = 0;
};
