#include "MenuManager.h"

#include <Preferences.h>
#include <string.h>

#include "BootLogos.h"
#include "Storage.h"
#include "T9Pinyin.h"

// 开机自检的时间轴：百分比按时间推进，保证「第一阶段 30% / 第二阶段 70%」分割稳定
#define BOOT_MIN_TOTAL_MS 3000UL
#define BOOT_STAGE1_PCT 30
#define BOOT_ANIM_MS 260

namespace {
constexpr int ROW_H = 22;
constexpr int LIST_TOP = 36;
constexpr int LIST_ROWS = 5;

const char* modeName(int m) {
  switch (m) {
    case 0: return "拼音";
    case 1: return "英文";
    case 2: return "数字";
    default: return "符号";
  }
}

int cellIndexToRow(int idx) { return idx / 3; }
int cellIndexToCol(int idx) { return idx % 3; }

const char* cellLabel(int idx) {
  static char buf[6];
  switch (idx) {
    case 0: return "1";
    case 1: return "2";
    case 2: return "3";
    case 3: return "4";
    case 4: return "5";
    case 5: return "6";
    case 6: return "7";
    case 7: return "8";
    case 8: return "9";
    case 9: return "模式";
    case 10: return "0";
    case 11: return "删除";
    default: snprintf(buf, sizeof(buf), "%d", idx);
  }
  return buf;
}

char cellDigit(int idx) {
  if (idx >= 0 && idx <= 8) return (char)('1' + idx);
  if (idx == 10) return '0';
  return 0;
}

// ---- UTF-8 小工具（跑马灯/首字缩写要用）--------------------------------------
inline int cpBytes(unsigned char c) {
  if (c < 0x80) return 1;
  if ((c & 0xE0) == 0xC0) return 2;
  if ((c & 0xF0) == 0xE0) return 3;
  if ((c & 0xF8) == 0xF0) return 4;
  return 1;
}

// 数一共有几个字符（不是字节）
int cpCount(const char* s) {
  if (!s) return 0;
  int n = 0;
  while (*s) {
    s += cpBytes((unsigned char)*s);
    ++n;
  }
  return n;
}

// 取第 k 个字符的起始指针；越界返回 nullptr
const char* cpSeek(const char* s, int k) {
  while (s && *s && k > 0) {
    s += cpBytes((unsigned char)*s);
    --k;
  }
  return (s && *s) ? s : nullptr;
}

// 把 s 旋转成 "第 start 个字符..末尾 + 空格 + 开头..第 start-1 个字符"
void cpRotate(const char* s, int start, char* out, size_t outSize) {
  if (!out || outSize < 2) return;
  out[0] = 0;
  if (!s || !s[0]) return;
  int n = cpCount(s);
  if (n <= 0) return;
  start %= n;
  if (start < 0) start = 0;
  const char* a = cpSeek(s, start);          // 起点（第 start 个字符）
  if (!a) {                                  // start==n，等价于从头开始
    a = s;
    start = 0;
  }
  const char* end = s + strlen(s);
  size_t used = 0;
  // 1) start..末尾
  int tail = (int)(end - a);
  if ((size_t)tail >= outSize) tail = (int)outSize - 1;
  memcpy(out, a, (size_t)tail);
  used = (size_t)tail;
  out[used] = 0;
  // 2) 中间两个空格，让人看得出循环边界
  if (used + 2 < outSize - 1) {
    out[used++] = ' ';
    out[used++] = ' ';
    out[used] = 0;
  }
  // 3) 开头..start-1
  for (const char* p = s; p < a && used < outSize - 1; ) {
    int nb = cpBytes((unsigned char)*p);
    if (used + (size_t)nb >= outSize - 1) break;
    memcpy(out + used, p, (size_t)nb);
    used += (size_t)nb;
    p += nb;
  }
  out[used] = 0;
}

// 昵称取第一个字符（UTF-8），放进 out（至少 5 字节）
void cpFirst(const char* s, char* out, size_t outSize) {
  if (!out || outSize < 2) return;
  out[0] = 0;
  if (!s || !*s) return;
  int nb = cpBytes((unsigned char)*s);
  if ((size_t)nb >= outSize) nb = (int)outSize - 1;
  memcpy(out, s, nb);
  out[nb] = 0;
}

// 按像素宽度折行（16px 汉字 / 8px 半角），最多 maxLines 行，每行最多 lineBytes 字节
int wrapLines(const char* s, int maxW, char out[][96], int maxLines, int lineBytes) {
  if (!s || !out || maxLines <= 0) return 0;
  int row = 0, k = 0, px = 0;
  const char* p = s;
  while (*p && row < maxLines) {
    if (*p == '\n') {
      out[row][k] = 0;
      ++row;
      k = 0;
      px = 0;
      ++p;
      continue;
    }
    uint32_t cp = 0;
    int adv = FontRenderer::decode(p, &cp);
    if (adv <= 0) break;
    int cw = (cp < 0x80) ? 8 : 16;
    if (px + cw > maxW && k > 0) {
      out[row][k] = 0;
      ++row;
      k = 0;
      px = 0;
      if (row >= maxLines) break;
    }
    if (k + adv >= lineBytes - 1) continue;  // 该行放不下这个字符的字节数就跳过
    for (int i = 0; i < adv; ++i) out[row][k++] = p[i];
    px += cw;
    p += adv;
  }
  if (row < maxLines) {
    out[row][k] = 0;
    if (k > 0) ++row;
  }
  return row;
}
}  // namespace

void MenuManager::begin(DisplayManager* disp, WiFiManager* wifi, LChatClient* client,
                        AuthManager* auth, TextEditor* editor, ButtonManager* btns) {
  _disp = disp;
  _wifi = wifi;
  _client = client;
  _auth = auth;
  _editor = editor;
  _btn = btns;
  _bootT0 = millis();          // 开机动画计时起点
  loadDisplayPrefs();
  _disp->setRotation(_rot);
  _disp->setOffset(_offX, _offY);
  _disp->setBacklight(_brightness);
}

void MenuManager::loadDisplayPrefs() {
  Preferences p;
  p.begin("lchat", false);
  _brightness = (uint8_t)p.getUChar("bl", 80);
  _rot = (uint8_t)p.getUChar("rot", 0);
  _offX = (int16_t)p.getShort("offx", 0);
  _offY = (int16_t)p.getShort("offy", 0);
  p.end();
  if (_brightness > 100) _brightness = 100;
  if (_rot > 3) _rot = 0;
}

void MenuManager::saveDisplayPrefs() {
  Preferences p;
  p.begin("lchat", false);
  p.putUChar("bl", _brightness);
  p.putUChar("rot", _rot);
  p.putShort("offx", _offX);
  p.putShort("offy", _offY);
  p.end();
}

void MenuManager::go(Screen s) {
  _prev = _scr;
  _scr = s;
  _sel = 0;
  _needFull = true;
}

void MenuManager::bootLine(const char* text, int percent) {
  strncpy(_bootLine, text, sizeof(_bootLine) - 1);
  _bootPct = percent;
  if (_scr == SCR_BOOT) _needFull = true;
}

void MenuManager::bootProgress(int percent) {
  _bootPct = percent;
  if (_scr == SCR_BOOT) {
    _needFull = true;
    render();                       // 立刻出一帧：开机页不等 loop 的 tick
  }
  _disp->setBacklight(_brightness);
}

void MenuManager::enterHome() {
  _scr = SCR_HOME;
  _sel = 0;
  _needFull = true;
}

void MenuManager::enterLogin(const char* reason) {
  _scr = SCR_LOGIN;
  _loginField = 0;
  _needFull = true;
  if (reason) toast(reason, COL_WARN);
}

void MenuManager::enterChat(int32_t convId) {
  if (_client->openConversation(convId)) {
    _scr = SCR_CHAT;
    _chatSel = _client->messageCount() - 1;  // 光标默认停在最新一条
    resetMarquee();
    _needFull = true;
  } else {
    toast(_client->errorText(), COL_ERR);
  }
}

void MenuManager::enterCompose(ComposeTarget target) {
  _target = target;
  _editor->reset();
  switch (target) {
    case CT_LOGIN_ID:
    case CT_FRIEND_KEY:
      _editor->setMode(TextEditor::MODE_NUM);
      break;
    case CT_LOGIN_PW:
    case CT_WIFI_SSID:
    case CT_WIFI_PASS:
    case CT_WIFI_PASS2:
      _editor->setMode(TextEditor::MODE_EN);
      break;
    default:
      _editor->setMode(TextEditor::MODE_CN);
      break;
  }
  _scr = SCR_COMPOSE;
  _needFull = true;
}

void MenuManager::enterEmoji() {
  _emojiSel = 0;
  _emojiPage = 0;
  _scr = SCR_EMOJI;
  _needFull = true;
}

void MenuManager::toast(const char* text, uint16_t color) {
  strncpy(_toast, text ? text : "", sizeof(_toast) - 1);
  _toast[sizeof(_toast) - 1] = 0;
  _toastColor = color;
  _toastUntil = millis() + 2200;
  _needFull = true;
}

/* ========================================================================== */
/*  按键路由                                                                  */
/* ========================================================================== */

void MenuManager::tick() {
  // 开机页：擦入动画需要连续出帧，否则停在第一行上
  if (_scr == SCR_BOOT) {
    static uint32_t bootFrame = 0;
    uint32_t nowMs = millis();
    int view0 = bootPctView();
    bool animating = (nowMs - _bootAnimAt < BOOT_ANIM_MS) ||
                     (view0 < 100 && nowMs - _bootT0 < BOOT_MIN_TOTAL_MS);
    if (animating && nowMs - bootFrame >= 30) {
      bootFrame = nowMs;
      _needFull = true;
    }
  }

  // 选中行文字过长 → 跑马灯：每 420ms 推进一个字符并重绘
  if (_marqOverflow) {
    uint32_t now = millis();
    if (now - _marqAt >= 420) {
      _marqAt = now;
      ++_marqIdx;
      if (_marqChars <= 0 || _marqIdx >= _marqChars) _marqIdx = 0;
      _needFull = true;
    }
  }

  // 输入页快捷键：长按上键 800ms = 直接把这条消息发出去（文本为空则完全无效）
  if (_btn->isHeld(BTN_UP)) {
    if (_scr == SCR_COMPOSE) {
      if (!_upHoldSent && _btn->heldMs(BTN_UP) >= 800 && _target == CT_CHAT &&
          _editor->canSend()) {
        _upHoldSent = true;
        doSend();
      }
    }
  } else {
    _upHoldSent = false;
  }
  // 扫描是异步的：扫完必须主动重绘一次，否则网络页会一直停在“正在扫描…”
  if (_wifi->takeScanDone()) _needFull = true;
  // 网络页每秒刷一次（扫描中/连接中/信号强度都会变）
  if (_scr == SCR_NET) {
    static uint32_t lastNetRefresh = 0;
    if (millis() - lastNetRefresh >= 1000) {
      lastNetRefresh = millis();
      _needFull = true;
    }
  }

  ButtonEvent ev;
  while (_btn->poll(ev)) {
    if (ev.type == EV_RELEASE) continue;
    LOGF("[KEY] id=%u type=%u scr=%u\n", (unsigned)ev.id, (unsigned)ev.type, (unsigned)_scr);
    _lastKeyAt = millis();
    resetMarquee();  // 换了选中项/页面，跑马灯从头开始
    // 全局：长按右键返回（输入页自己处理长按右键）
    if (ev.type == EV_LONG && ev.id == BTN_RIGHT && _scr != SCR_COMPOSE) {
      switch (_scr) {
        case SCR_CHAT:
          _client->closeConversation();
          go(SCR_CONVS);
          break;
        case SCR_CONVS:
        case SCR_FRIENDS:
          go(SCR_HOME);
          break;
        case SCR_SETTINGS:
        case SCR_MORE:
          go(SCR_HOME);
          break;
        case SCR_CALIB:
        case SCR_ABOUT:
        case SCR_NET:
          go(SCR_SETTINGS);
          break;
        case SCR_REQUESTS:
        case SCR_USERHITS:
        case SCR_GROUP:
          if (_scr == SCR_USERHITS) go(SCR_MORE);
          else go(SCR_MORE);
          break;
        case SCR_MOMENTS:
        case SCR_BROWSER:
          go(SCR_MORE);
          break;
        case SCR_EMOJI:
          _scr = SCR_CHAT;
          _needFull = true;
          break;
        case SCR_LOCK:
          // 锁屏不允许长按返回
          break;
        case SCR_LOGIN:
          // 已登录：回主页；未登录（多半是还没有 Wi-Fi）：长按右进设置去配网
          if (_auth->hasSession()) {
            go(SCR_HOME);
          } else {
            go(SCR_SETTINGS);
          }
          break;
        default: break;
      }
      continue;
    }
    switch (_scr) {
      case SCR_BOOT: handleBoot(ev); break;
      case SCR_HOME: handleHome(ev); break;
      case SCR_CONVS:
      case SCR_FRIENDS: handleList(ev); break;
      case SCR_CHAT: handleChat(ev); break;
      case SCR_COMPOSE: handleCompose(ev); break;
      case SCR_SETTINGS: handleSettings(ev); break;
      case SCR_LOGIN: handleLogin(ev); break;
      case SCR_CALIB: handleCalib(ev); break;
      case SCR_MORE: handleMore(ev); break;
      case SCR_NET: handleNet(ev); break;
      case SCR_ABOUT: handleAbout(ev); break;
      case SCR_LOCK: handleLock(ev); break;
      case SCR_REQUESTS: handleRequests(ev); break;
      case SCR_USERHITS: handleUserHits(ev); break;
      case SCR_GROUP: handleGroup(ev); break;
      case SCR_MOMENTS: handleMoments(ev); break;
      case SCR_BROWSER: handleBrowser(ev); break;
      case SCR_EMOJI: handleEmoji(ev); break;
      default: break;
    }
  }

  if (millis() - _lastStatusTick > 1000) {
    _lastStatusTick = millis();
    _needStatus = true;
  }
  if (_toast[0] && millis() > _toastUntil) {
    _toast[0] = 0;
    _needFull = true;
  }
  if (_needFull) {
    render();
    _disp->present();       // 双缓冲：一帧一次推屏，不闪
    _needFull = false;
    _needStatus = false;
  } else if (_needStatus) {
    renderStatusBar();
    _disp->present();
    _needStatus = false;
  }
}

bool MenuManager::busyUi() const {
  switch (_scr) {
    case SCR_COMPOSE:
    case SCR_EMOJI:
    case SCR_BROWSER:
    case SCR_NET:
      return true;
    default:
      return (millis() - _lastKeyAt) < 1500;  // 刚按过键，先不抢网络
  }
}


void MenuManager::handleBoot(const ButtonEvent&) {}

void MenuManager::handleHome(const ButtonEvent& ev) {
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _sel = (_sel + 4) % 5;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _sel = (_sel + 1) % 5;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    switch (_sel) {
      case 0:
        if (_client->fetchFriends()) {
          _listFilter = 2;
          go(SCR_FRIENDS);
        } else {
          toast(_client->errorText(), COL_ERR);
        }
        break;
      case 1:
        _listFilter = 0;
        go(SCR_CONVS);
        break;
      case 2:
        _listFilter = 1;
        go(SCR_CONVS);
        break;
      case 3:
        go(SCR_MORE);
        break;
      default: go(SCR_SETTINGS); break;
    }
  } else if (ev.type == EV_LONG && ev.id == BTN_OK && !_auth->hasSession()) {
    // 未登录时从主页长按确认回到登录页（配好 Wi-Fi 之后就走这条路回去登录）
    enterLogin("请用 L 号登录");
  }
}

int MenuManager::convCountFiltered() const {
  int n = 0;
  for (int i = 0; i < _client->conversationCount(); ++i) {
    const ConversationInfo* c = _client->conversation(i);
    if (!c) continue;
    if (_listFilter == 0 && c->type != 0) continue;
    if (_listFilter == 1 && c->type != 1) continue;
    ++n;
  }
  return n;
}

const ConversationInfo* MenuManager::convFiltered(int idx) const {
  int k = 0;
  for (int i = 0; i < _client->conversationCount(); ++i) {
    const ConversationInfo* c = _client->conversation(i);
    if (!c) continue;
    if (_listFilter == 0 && c->type != 0) continue;
    if (_listFilter == 1 && c->type != 1) continue;
    if (k == idx) return c;
    ++k;
  }
  return nullptr;
}

void MenuManager::handleList(const ButtonEvent& ev) {
  int total = (_scr == SCR_FRIENDS) ? _client->friendCount() : convCountFiltered();
  if (total <= 0) {
    if (ev.type == EV_CLICK && ev.id == BTN_OK) go(SCR_HOME);
    return;
  }
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _sel = (_sel + total - 1) % total;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _sel = (_sel + 1) % total;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    if (_scr == SCR_FRIENDS) {
      const FriendInfo* f = _client->friend_(_sel);
      if (f) {
        if (_client->openDirectWithFriend(f->id)) {
          _scr = SCR_CHAT;
          _needFull = true;
        } else {
          toast(_client->errorText(), COL_ERR);
        }
      }
    } else {
      const ConversationInfo* c = convFiltered(_sel);
      if (c) enterChat(c->id);
    }
  }
}

void MenuManager::handleChat(const ButtonEvent& ev) {
  int n = _client->messageCount();
  if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    enterCompose(CT_CHAT);
  } else if (ev.type == EV_LONG && ev.id == BTN_OK) {
    if (_editor->canSend()) doSend();
  } else if (ev.type == EV_CLICK && ev.id == BTN_LEFT) {
    // 左键 = 表情面板（不用进九宫格也能发一个表情）
    _target = CT_CHAT;
    enterEmoji();
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_UP) {
    // 消息光标：上 = 往更早的一条
    if (n > 0) {
      if (_chatSel < 0) _chatSel = n - 1;
      if (_chatSel > 0) --_chatSel;
      _needFull = true;
    }
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    if (n > 0) {
      if (_chatSel < 0) _chatSel = n - 1;
      if (_chatSel < n - 1) ++_chatSel;
      _needFull = true;
    }
  }
}

void MenuManager::exitCompose() {
  // 字段编辑：把内容回填到对应字段
  switch (_target) {
    case CT_LOGIN_ID:
      strncpy(_fieldId, _editor->text(), sizeof(_fieldId) - 1);
      break;
    case CT_LOGIN_PW:
      strncpy(_fieldPw, _editor->text(), sizeof(_fieldPw) - 1);
      break;
    case CT_WIFI_SSID:
      strncpy(_wifiSsid, _editor->text(), sizeof(_wifiSsid) - 1);
      // SSID 输完接着输密码
      enterCompose(CT_WIFI_PASS);
      toast("输入 Wi-Fi 密码", COL_ACCENT);
      return;
    case CT_WIFI_PASS:
      strncpy(_wifiPass, _editor->text(), sizeof(_wifiPass) - 1);
      if (_wifi->connectTo(_wifiSsid, _wifiPass)) {
        toast("正在连接 Wi-Fi", COL_ACCENT);
      } else {
        toast("SSID 为空", COL_ERR);
      }
      break;
    case CT_WIFI_PASS2:  // 扫描列表里选中网络后输密码
      strncpy(_wifiPass, _editor->text(), sizeof(_wifiPass) - 1);
      if (_wifi->connectTo(_pendingSsid, _wifiPass)) {
        toast("正在连接", COL_ACCENT);
      } else {
        toast("SSID 为空", COL_ERR);
      }
      _scr = SCR_NET;
      _netModeSaved = true;
      _netSel = 0;
      _needFull = true;
      return;
    case CT_FRIEND_KEY: {  // 加好友：拿 L 号去 /api/users/search
      char key[24];
      strncpy(key, _editor->text(), sizeof(key) - 1);
      key[sizeof(key) - 1] = 0;
      if (!key[0]) {
        toast("L 号为空", COL_WARN);
        break;
      }
      if (_client->searchUsers(key)) {
        _hitSel = 0;
        _scr = SCR_USERHITS;
        _needFull = true;
      } else {
        toast(_client->errorText(), COL_ERR);
      }
      return;
    }
    case CT_DEV_NAME: {
      char nm[DEV_NAME_MAX + 1];
      strncpy(nm, _editor->text(), sizeof(nm) - 1);
      nm[sizeof(nm) - 1] = 0;
      if (nm[0] && g_settings.setDeviceName(nm)) {
        toast("设备名称已保存", COL_OK);
      } else {
        toast("名称需 1~24 字节", COL_WARN);
      }
      _scr = SCR_ABOUT;
      _needFull = true;
      return;
    }
    case CT_GROUP_NAME: {
      char nm[32];
      strncpy(nm, _editor->text(), sizeof(nm) - 1);
      nm[31] = 0;
      if (!nm[0]) {
        toast("群名为空", COL_WARN);
        break;
      }
      strncpy(_groupName, nm, sizeof(_groupName) - 1);
      _groupSel = 0;
      _groupCount = 0;
      memset(_groupPick, 0, sizeof(_groupPick));
      if (_client->fetchFriends()) {
        _scr = SCR_GROUP;
        _needFull = true;
        toast("勾选成员，长按确认建群", COL_ACCENT);
      } else {
        toast(_client->errorText(), COL_ERR);
      }
      return;
    }
    case CT_MOMENT_TEXT: {
      char txt[MSG_BODY_MAX + 1];
      strncpy(txt, _editor->text(), sizeof(txt) - 1);
      txt[sizeof(txt) - 1] = 0;
      if (!txt[0]) {
        toast("内容为空", COL_WARN);
        break;
      }
      if (_client->postMoment(txt)) {
        toast("已发布朋友圈", COL_OK);
        _client->fetchMoments(0);
        _momentSel = 0;
      } else {
        toast(_client->errorText(), COL_ERR);
      }
      _scr = SCR_MOMENTS;
      _needFull = true;
      return;
    }
    case CT_NICKNAME: {
      char nm[24];
      strncpy(nm, _editor->text(), sizeof(nm) - 1);
      nm[23] = 0;
      if (_client->updateNickname(nm)) {
        toast("昵称已更新", COL_OK);
      } else {
        toast(_client->errorText(), COL_ERR);
      }
      _scr = SCR_ABOUT;
      _needFull = true;
      return;
    }
    case CT_URL: {
      char url[BROWSER_URL_MAX];
      strncpy(url, _editor->text(), sizeof(url) - 1);
      url[sizeof(url) - 1] = 0;
      _scr = SCR_BROWSER;
      _needFull = true;
      if (!url[0]) {
        toast("地址为空", COL_WARN);
        return;
      }
      if (!_wifi->connected()) {
        toast("先连网络", COL_ERR);
        return;
      }
      if (!_browser) {
        toast("浏览器未就绪", COL_ERR);
        return;
      }
      if (_browser->open(url)) {
        toast("已加载", COL_OK);
      } else {
        toast(_browser->errorText(), COL_ERR);
      }
      return;
    }
    default: break;
  }
  _scr = (_target == CT_CHAT) ? SCR_CHAT : (_target == CT_WIFI_PASS ? SCR_SETTINGS : SCR_LOGIN);
  if (_target == CT_WIFI_SSID) _scr = SCR_SETTINGS;
  _needFull = true;
}

void MenuManager::handleCompose(const ButtonEvent& ev) {

  if (ev.type == EV_LONG && ev.id == BTN_RIGHT) {
    exitCompose();
    return;
  }
  // 长按上键 = 英文大小写切换（Wi-Fi 密码 / 账号密码常含大写）
  if (ev.type == EV_LONG && ev.id == BTN_UP && _editor->mode() == TextEditor::MODE_EN) {
    _editor->toggleUpper();
    toast(_editor->upper() ? "大写字母" : "小写字母", COL_ACCENT);
    return;
  }
  if (ev.type == EV_LONG && ev.id == BTN_LEFT) {
    if (_editor->hasDigits()) {
      _editor->clearComposing();
      toast("已清空编码", COL_TEXT_DIM);
    } else if (_editor->hasText()) {
      _editor->clearText();
      toast("已清空文本", COL_TEXT_DIM);
    } else {
      enterEmoji();  // 空输入时长按左 = 表情面板
      return;
    }
    _needFull = true;
    return;
  }
  if (ev.type == EV_LONG && ev.id == BTN_OK) {
    if (_editor->phase() == TextEditor::PHASE_CAND) {
      // 长按确认 = 换读音（九键同键多音节：948=zhu/xiu，586=jun/lun/luo/kuo/kun）。
      // 该键只有一个读音时保持原来的「长按直接上屏」。
      CandidateManager& c = _editor->candidates();
      if (c.readingCount() > 1 && c.cycleReading()) {
        toast(c.segmentedPinyin(), COL_ACCENT);
        _needFull = true;
        return;
      }
      if (_editor->commitSelected()) {
        if (_editor->hasDigits()) {
          _editor->enterCandidate();
        }
        _needFull = true;
      }
      return;
    }
    if (_editor->mode() == TextEditor::MODE_CN && _editor->hasDigits()) {
      _editor->enterCandidate();
      _needFull = true;
      return;
    }
    // 非拼音模式或没有编码：直接完成
    if (_target == CT_CHAT) {
      doSend();
    } else {
      exitCompose();
    }
    return;
  }

  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  // 上键的长按留给「直接发送」，这里不跟随连发移动光标
  if (ev.type == EV_REPEAT && ev.id == BTN_UP) return;
  if (_editor->phase() == TextEditor::PHASE_CAND) {
    // 候选栏是 4 列 × 5 行 的格子：上下左右像九宫格一样移光标，确认上屏。
    // 一页 20 个，40 条候选两页；「猪」在 zhu 组里第 15、「俊」在 jun 组里第 6，第一页就能看到。
    CandidateManager& c = _editor->candidates();
    int ps = c.pageSize();
    int base = c.page() * ps;
    int abs = c.selectedIndex();
    if (ev.id == BTN_LEFT) {
      if (abs > base) c.selectIndex(abs - 1);
    } else if (ev.id == BTN_RIGHT) {
      if ((abs - base) % 4 != 3 && abs + 1 < c.count()) c.selectIndex(abs + 1);
    } else if (ev.id == BTN_DOWN) {
      if (abs + 1 < c.count()) {
        if (abs - base + 4 < ps) {
          if (abs + 4 < c.count()) c.selectIndex(abs + 4);
        } else if (c.page() + 1 < c.pageCount()) {
          c.selectIndex(base + ps);   // 翻到下一页第一格
        }
      }
    } else if (ev.id == BTN_UP) {
      if (abs - base >= 4) {
        c.selectIndex(abs - 4);
      } else if (c.page() > 0) {
        c.selectIndex(base - 1);     // 回到上一页最后一格
      } else {
        _editor->exitCandidate();    // 第一页第一行再按上 = 收回九宫格继续打字
      }
    } else if (ev.id == BTN_OK) {
      if (_editor->commitSelected()) {
        if (_editor->hasDigits()) _editor->enterCandidate();
      }
    }
    _needFull = true;
    return;
  }

  // PHASE_NUM：九宫格光标
  int row = _editor->gridRow();
  int col = _editor->gridCol();
  if (ev.id == BTN_UP) {
    // 已经在第 1 行再按上 = 把光标移到候选栏（九键输入法的标准动作）
    if (row == 0 && _editor->mode() == TextEditor::MODE_CN && _editor->hasDigits() &&
        _editor->candidates().count() > 0) {
      _editor->enterCandidate();
      if (_editor->candidates().readingCount() > 1) {
        toast("长按确认 换读音", COL_TEXT_DIM);
      }
    } else {
      row = (row + 3) % 4;
    }
  } else if (ev.id == BTN_DOWN) {
    row = (row + 1) % 4;
  } else if (ev.id == BTN_LEFT) {
    if (_editor->mode() != TextEditor::MODE_CN) {
      _editor->backspace();
      _needFull = true;
      return;
    }
    col = (col + 2) % 3;
  } else if (ev.id == BTN_RIGHT) {
    col = (col + 1) % 3;
  } else if (ev.id == BTN_OK) {
    int idx = row * 3 + col;
    if (idx == 9) {
      _editor->cycleMode();
      toast(modeName(_editor->mode()), COL_ACCENT);
    } else if (idx == 11) {
      _editor->backspace();
      _needFull = true;
    } else {
      char d = cellDigit(idx);
      if (d) _editor->pressDigit(d);
      _needFull = true;
    }
    return;
  }
  _editor->setGridPos(row, col);
  _needFull = true;
}

void MenuManager::handleSettings(const ButtonEvent& ev) {
  const int ITEMS = 11;
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _settingsSel = (_settingsSel + ITEMS - 1) % ITEMS;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _settingsSel = (_settingsSel + 1) % ITEMS;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    switch (_settingsSel) {
      case 0:  // 网络设置（扫描/选择/连接/更换/删除）
        go(SCR_NET);
        _netModeSaved = true;
        _netSel = 0;
        _wifi->scanStart();  // 顺手开始扫，进页面就能看到结果
        break;
      case 1: {  // 飞行模式
        bool on = !_wifi->airplane();
        _wifi->setAirplane(on);
        _disp->setBacklight(on ? 80 : _brightness);
        toast(on ? "飞行模式已开启" : "飞行模式已关闭", on ? COL_WARN : COL_OK);
        break;
      }
      case 2:  // 设备密码：未设 = 设置；已设 = 先验旧密码再改
        _pinLen = 0;
        _pinBuf[0] = 0;
        if (g_settings.pinEnabled()) {
          _pinForSet = false;
          _pinPurpose = 2;
          _scr = SCR_LOCK;
          _needFull = true;
          toast("先输入旧密码", COL_ACCENT);
        } else {
          _pinForSet = true;
          _pinPurpose = 1;
          _scr = SCR_LOCK;
          _needFull = true;
          toast("设置 4 位设备密码", COL_ACCENT);
        }
        break;
      case 3:  // 删除设备密码
        if (g_settings.pinEnabled()) {
          _pinLen = 0;
          _pinBuf[0] = 0;
          _pinForSet = false;
          _pinPurpose = 3;
          _scr = SCR_LOCK;
          _needFull = true;
          toast("输入旧密码以删除", COL_WARN);
        } else {
          toast("尚未设置设备密码", COL_WARN);
        }
        break;
      case 4:  // 设备名称（只改本机名，不动账号昵称）
        enterCompose(CT_DEV_NAME);
        toast("输入新的设备名称", COL_ACCENT);
        break;
      case 5: go(SCR_CALIB); break;
      case 6: {  // 消息显示方式：跑马灯 <-> 自动换行
        uint8_t m = (g_settings.msgView() == 0) ? 1 : 0;
        g_settings.setMsgView(m);
        resetMarquee();
        toast(m == 0 ? "消息显示：跑马灯" : "消息显示：自动换行", COL_OK);
        break;
      }
      case 7:
        if (_auth->hasSession()) {
          char buf[40];
          snprintf(buf, sizeof(buf), "L号 %s", _auth->qqId());
          toast(buf, COL_TEXT);
        } else {
          toast("未登录", COL_WARN);
        }
        break;
      case 8:
        if (_auth->hasSession()) {
          _client->logout();
          _auth->clearLocal();
          enterLogin("已退出登录");
        }
        break;
      case 9:
        if (_editor->dict() && _editor->dict()->resetUserDict()) {
          toast("用户词库已清空", COL_OK);
        }
        break;
      default: go(SCR_ABOUT); break;
    }
  }
}

void MenuManager::handleLogin(const ButtonEvent& ev) {
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _loginField = (_loginField + 2) % 3;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _loginField = (_loginField + 1) % 3;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    if (_loginField == 0) {
      enterCompose(CT_LOGIN_ID);
    } else if (_loginField == 1) {
      enterCompose(CT_LOGIN_PW);
    } else {
      doLogin();
    }
  }
}

void MenuManager::handleCalib(const ButtonEvent& ev) {
  if (ev.type != EV_CLICK && ev.type != EV_REPEAT) return;
  switch (ev.id) {
    case BTN_UP: _offY -= 1; break;
    case BTN_DOWN: _offY += 1; break;
    case BTN_LEFT: _offX -= 1; break;
    case BTN_RIGHT: _offX += 1; break;
    case BTN_OK:
      _rot = (uint8_t)((_rot + 1) & 3);
      _disp->setRotation(_rot);
      break;
  }
  if (_offX < -8) _offX = -8;
  if (_offX > 8) _offX = 8;
  if (_offY < -8) _offY = -8;
  if (_offY > 8) _offY = 8;
  _disp->setOffset(_offX, _offY);
  saveDisplayPrefs();
  _needFull = true;
}

/* ========================================================================== */
/*  动作                                                                      */
/* ========================================================================== */

void MenuManager::doLogin() {
  if (!_wifi->connected()) {
    toast("Wi-Fi 未连接，长按右键去设置", COL_ERR);
    return;
  }
  if (!_fieldId[0] || !_fieldPw[0]) {
    toast("请填写 L 号和密码", COL_WARN);
    return;
  }
  toast("正在登录...", COL_ACCENT);
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(8, 70, "正在登录", COL_TEXT, COL_BG);
  _disp->present();
  if (_client->login(_fieldId, _fieldPw)) {
    _client->fetchConversations();
    _client->fetchFriends();
    memset(_fieldPw, 0, sizeof(_fieldPw));  // 密码用完即弃，不留在内存/闪存
    _toast[0] = 0;
    enterHome();
    toast("登录成功", COL_OK);
  } else {
    toast(_client->errorText(), COL_ERR);
    _scr = SCR_LOGIN;
    _needFull = true;
  }
}

void MenuManager::doSend() {
  int32_t conv = _client->openConvId();
  if (conv <= 0) {
    toast("未打开会话", COL_ERR);
    return;
  }
  if (!_editor->canSend()) {
    toast("内容为空", COL_WARN);
    return;
  }
  const char* text = _editor->preview();
  if (_client->sendText(text)) {
    _editor->clearText();
    _client->markRead();
    toast("已发送", COL_OK);
  } else {
    toast(_client->errorText(), COL_ERR);
  }
  _scr = SCR_CHAT;
  _needFull = true;
}

/* ========================================================================== */
/*  绘制                                                                      */
/* ========================================================================== */

void MenuManager::render() {
  switch (_scr) {
    case SCR_BOOT: renderBoot(); break;
    case SCR_HOME: renderHome(); break;
    case SCR_CONVS:
    case SCR_FRIENDS: renderConvs(); break;
    case SCR_CHAT: renderChat(); break;
    case SCR_COMPOSE: renderCompose(); break;
    case SCR_SETTINGS: renderSettings(); break;
    case SCR_LOGIN: renderLogin(); break;
    case SCR_CALIB: renderCalib(); break;
    case SCR_ABOUT: renderAbout(); break;
    case SCR_MORE: renderMore(); break;
    case SCR_NET: renderNet(); break;
    case SCR_LOCK: renderLock(); break;
    case SCR_REQUESTS: renderRequests(); break;
    case SCR_USERHITS: renderUserHits(); break;
    case SCR_GROUP: renderGroup(); break;
    case SCR_MOMENTS: renderMoments(); break;
    case SCR_BROWSER: renderBrowser(); break;
    case SCR_EMOJI: renderEmoji(); break;
    default: break;
  }
  renderToast();
}

void MenuManager::renderStatusBar() {
  if (!_disp) return;
  char clock[8];
  _wifi->clockText(clock, sizeof(clock));
  _disp->fillRect(0, 0, SCR_W, 16, COL_PANEL);
  _disp->text(2, 0, clock, COL_TEXT, COL_PANEL);
  // Wi-Fi
  uint16_t dotColor = _wifi->connected() ? COL_OK : COL_ERR;
  if (_wifi->state() == WiFiManager::ST_CONNECTING) dotColor = COL_WARN;
  _disp->fillRect(SCR_W - 62, 5, 6, 6, dotColor);
  _disp->text(SCR_W - 54, 0, _wifi->connected() ? "在线" : "离线",
              _wifi->connected() ? COL_TEXT : COL_TEXT_DIM, COL_PANEL);
  // 会话/未读
  int unread = _auth->hasSession() ? _client->totalUnread() : 0;
  if (unread > 0) {
    _disp->fillRect(SCR_W - 16, 1, 15, 14, COL_UNREAD);
    char b[6];
    snprintf(b, sizeof(b), "%d", unread > 99 ? 99 : unread);
    _disp->textRight(SCR_W - 2, 0, b, COL_WHITE, COL_UNREAD);
  }
}

int MenuManager::bootPctView() const {
  // 只看时间轴：这样「第一阶段 30% / 第二阶段 70%」不会被各段初始化快慢打乱
  uint32_t el = millis() - _bootT0;
  int byTime = (int)(el * 100 / BOOT_MIN_TOTAL_MS);
  if (byTime > 100) byTime = 100;
  return byTime;
}

void MenuManager::bootDrain() {
  while (_scr == SCR_BOOT && millis() - _bootT0 < BOOT_MIN_TOTAL_MS) {
    _needFull = true;
    tick();
    delay(20);
  }
  _needFull = true;
}

void MenuManager::renderBoot() {
  int view = bootPctView();
  uint8_t stage = (view >= BOOT_STAGE1_PCT) ? 1 : 0;
  if (stage != _bootStage) {           // 换阶段：从顶部重新擦入，动画从头播
    _bootStage = stage;
    _bootAnimAt = millis();
  }

  _disp->fill(0x0000);
  int ox = (SCR_W - BOOT_LOGO_W) / 2;
  int rows = BOOT_LOGO_H;
  uint32_t el = millis() - _bootAnimAt;
  if (el < BOOT_ANIM_MS) rows = (int)((uint32_t)BOOT_LOGO_H * el / BOOT_ANIM_MS);
  if (rows < 1) rows = 1;

  // 第一阶段 = 飞远科技，第二阶段 = FAY；按行擦入，最后一定是完整图
  const uint8_t* bits = (stage == 0) ? kBootLogoCompany : kBootLogoFay;
  _disp->drawMono(ox, 0, BOOT_LOGO_W, rows, bits, COL_WHITE, 0x0000);
}

void MenuManager::renderHome() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "主页", COL_TEXT, COL_BG);
  _disp->textRight(SCR_W - 4, 18, _auth->nickname(), COL_TEXT_DIM, COL_BG);

  static const char* names[5] = {"联系人", "私聊", "群聊", "更多功能", "设置"};
  static const char* icons[5] = {"1", "2", "3", "4", "5"};
  for (int i = 0; i < 5; ++i) {
    int y = 36 + i * 21;
    bool sel = (i == _sel);
    uint16_t bg = sel ? COL_ACCENT : COL_PANEL;
    _disp->fillRect(4, y, SCR_W - 8, 19, bg);
    _disp->text(10, y + 2, icons[i], sel ? COL_BG : COL_ACCENT, bg);
    _disp->text(26, y + 2, names[i], sel ? COL_BG : COL_TEXT, bg);
    char right[8] = {0};
    if (i == 1 || i == 2) {
      int unread = 0;
      for (int k = 0; k < _client->conversationCount(); ++k) {
        const ConversationInfo* c = _client->conversation(k);
        if (!c) continue;
        if ((i == 1 && c->type == 0) || (i == 2 && c->type == 1)) unread += c->unread;
      }
      if (unread > 0) snprintf(right, sizeof(right), "%d", unread);
    }
    if (right[0]) {
      _disp->fillRect(SCR_W - 40, y + 3, 30, 13, sel ? COL_ACCENT_DK : COL_UNREAD);
      _disp->textRight(SCR_W - 12, y + 2, right, COL_WHITE,
                       sel ? COL_ACCENT_DK : COL_UNREAD);
    }
    _disp->text(SCR_W - 18, y + 2, ">", sel ? COL_BG : COL_TEXT_DIM, bg);
  }
  if (!_auth->hasSession()) {
  }
}

void MenuManager::drawListRow(int y, int w, const char* title, const char* right, bool selected,
                              uint16_t badgeColor, const char* badge) {
  uint16_t bg = selected ? COL_ACCENT : COL_PANEL;
  _disp->fillRect(2, y, w, 20, bg);
  drawRowText(6, y + 2, w - 24, title, selected ? COL_BG : COL_TEXT, bg, selected);
  if (badge && badge[0]) {
    _disp->fillRect(w - 2 - 18, y + 3, 18, 14, badgeColor);
    _disp->textRight(w - 4, y + 2, badge, COL_WHITE, badgeColor);
  } else if (right && right[0]) {
    _disp->textRight(w - 4, y + 2, right, selected ? COL_BG : COL_TEXT_DIM, bg);
  }
}

void MenuManager::resetMarquee() {
  _marqIdx = 0;
  _marqAt = millis();
  _marqOverflow = false;
  _marqChars = 0;
}

void MenuManager::drawRowText(int x, int y, int maxW, const char* utf8, uint16_t fg,
                              uint16_t bg, bool selected, bool ellipsis) {
   if (!utf8) return;
  if (!utf8[0]) return;
  int need = _disp->textWidth(utf8);
  if (need <= maxW) {
    _disp->text(x, y, utf8, fg, bg);
    return;
  }
  if (!selected) {
    // 非选中行：维持“截断 + …”，只是不再挡住选中行的完整阅读
    _disp->textFit(x, y, maxW, utf8, fg, bg, ellipsis);
    return;
  }
  // 选中行且放不下 → 跑马灯：按字符轮转，tick() 定时推进
  _marqOverflow = true;
  _marqChars = cpCount(utf8);
  char rot[256];
  cpRotate(utf8, _marqIdx, rot, sizeof(rot));
  _disp->textFit(x, y, maxW, rot, fg, bg, false);
}

void MenuManager::renderConvs() {
  _disp->fill(COL_BG);
  renderStatusBar();
  const char* title = (_scr == SCR_FRIENDS) ? "联系人" : (_listFilter == 0 ? "私聊" : "群聊");
  char cnt[12];
  int total = (_scr == SCR_FRIENDS) ? _client->friendCount() : convCountFiltered();
  snprintf(cnt, sizeof(cnt), "%d", total);
  _disp->text(4, 18, title, COL_TEXT, COL_BG);
  _disp->textRight(SCR_W - 4, 18, cnt, COL_TEXT_DIM, COL_BG);

  if (total <= 0) {
    _disp->text(6, 60, "暂无内容", COL_TEXT_DIM, COL_BG);
    _disp->text(6, 80, _auth->hasSession() ? "等待同步..." : "请先登录", COL_TEXT_DIM, COL_BG);
    return;
  }
  int first = 0;
  if (_sel >= LIST_ROWS) first = _sel - LIST_ROWS + 1;
  for (int i = 0; i < LIST_ROWS; ++i) {
    int idx = first + i;
    if (idx >= total) break;
    int y = LIST_TOP + i * ROW_H;
    char badge[8] = {0};
    const char* name = "";
    if (_scr == SCR_FRIENDS) {
      const FriendInfo* f = _client->friend_(idx);
      if (!f) break;
      name = f->remark[0] ? f->remark : f->nickname;
    } else {
      const ConversationInfo* c = convFiltered(idx);
      if (!c) break;
      name = c->title;
      if (c->unread > 0) snprintf(badge, sizeof(badge), "%d", c->unread);
    }
    drawListRow(y, SCR_W - 4, name, nullptr, idx == _sel, COL_UNREAD, badge);
  }
}

void MenuManager::renderChat() {
  _disp->fill(COL_BG);
  renderStatusBar();
  const ConversationInfo* c = _client->findConversation(_client->openConvId());
  const char* title = c ? c->title : "会话";
  // 顶部只放完整昵称/备注；过长时这条也会横向滚动，保证能看全
  drawRowText(4, 16, SCR_W - 40, title, COL_TEXT, COL_BG, true);
  char meta[16];
  snprintf(meta, sizeof(meta), "%d", _client->messageCount());
  _disp->textRight(SCR_W - 4, 16, meta, COL_TEXT_DIM, COL_BG);
  _disp->hline(0, 32, SCR_W, COL_PANEL);

  int n = _client->messageCount();
  if (_chatSel < 0 || _chatSel >= n) _chatSel = n - 1;
  const int AREA_TOP = 34;
  const int AREA_BOT = 124;              // 124..126 是输入预览条，不占消息区
  bool wrapMode = (g_settings.msgView() == 1);

  if (!wrapMode) {
    const int VIS = 5;
    // 单行模式：窗口跟随消息光标，选中那条尽量停在最下面一行
    int first = 0;
    if (n > VIS) {
      first = (_chatSel >= 0) ? (_chatSel - VIS + 1) : (n - VIS);
      if (first > n - VIS) first = n - VIS;
      if (first < 0) first = 0;
    }
    for (int i = 0; i < VIS; ++i) {
      int idx = first + i;
      if (idx >= n) break;
      const MessageInfo* m = _client->message(idx);
      if (!m) break;
      int y = AREA_TOP + i * 18;
      bool selected = (idx == _chatSel);
      if (m->system) {
        drawRowText(4, y, SCR_W - 8, m->body, COL_WARN, COL_BG, selected);
        continue;
      }
      uint16_t bg = m->mine ? COL_BUBBLE_ME : COL_BUBBLE_OT;
      int w = SCR_W - 8;
      _disp->fillRect(4, y, w, 17, bg);
      if (selected) _disp->fillRect(2, y, 2, 17, COL_ACCENT);   // 选中标记
      char line[MSG_SENDER_MAX + MSG_BODY_MAX];
      if (m->mine) {
        snprintf(line, sizeof(line), "%s", m->recalled ? "已撤回" : m->body);
        drawRowText(8, y, w - 8, line, COL_WHITE, bg, selected);
      } else {
        // 聊天框里只放昵称的第一个字 + 冒号，省宽度给正文
        char g[6];
        cpFirst(m->sender, g, sizeof(g));
        snprintf(line, sizeof(line), "%s:%s", g,
                 m->recalled ? "撤回了一条消息" : m->body);
        drawRowText(8, y, w - 8, line, COL_TEXT, bg, selected);
      }
    }
  } else {
    // 自动换行模式：每条最多 2 行（17px/行），窗口按剩余高度倒推
    auto fullLine = [&](int idx, char* out, int outSize) {
      const MessageInfo* m = _client->message(idx);
      if (!m) { out[0] = 0; return; }
      if (m->system || m->mine) {
        snprintf(out, outSize, "%s", m->recalled ? "已撤回" : m->body);
        return;
      }
      char g[6];
      cpFirst(m->sender, g, sizeof(g));
      snprintf(out, outSize, "%s:%s", g, m->recalled ? "撤回了一条消息" : m->body);
    };
    auto heightOf = [&](int idx) {
      char full[MSG_SENDER_MAX + MSG_BODY_MAX];
      fullLine(idx, full, sizeof(full));
      const MessageInfo* m = _client->message(idx);
      int avail = (m && m->system) ? (SCR_W - 8) : (SCR_W - 16);
      return (_disp->textWidth(full) > avail) ? 34 : 17;   // 两行 / 一行
    };

    int first = (_chatSel >= 0) ? _chatSel : 0;
    int used = 0;
    for (int i = _chatSel; i >= 0; --i) {
      int h = heightOf(i) + 1;
      if (used + h > (AREA_BOT - AREA_TOP) && i != _chatSel) break;
      used += h;
      first = i;
    }
    int y = AREA_TOP + 2;
    for (int idx = first; idx < n; ++idx) {
      int h = heightOf(idx);
      if (y + h > AREA_BOT) break;
      const MessageInfo* m = _client->message(idx);
      if (!m) break;
      bool selected = (idx == _chatSel);
      if (m->system) {
        if (selected) _disp->fillRect(2, y - 1, 2, h, COL_ACCENT);
        _disp->textFit(4, y, SCR_W - 8, m->body, COL_WARN, COL_BG, false);
        y += h + 1;
        continue;
      }
      uint16_t bg = m->mine ? COL_BUBBLE_ME : COL_BUBBLE_OT;
      int w = SCR_W - 8;
      _disp->fillRect(4, y, w, h, bg);
      if (selected) _disp->fillRect(2, y, 2, h, COL_ACCENT);
      char full[MSG_SENDER_MAX + MSG_BODY_MAX];
      fullLine(idx, full, sizeof(full));
      char lines[2][96];
      int ln = wrapLines(full, w - 14, lines, 2, 96);
      for (int k = 0; k < ln; ++k) {
        _disp->text(8, y + k * 17, lines[k], m->mine ? COL_WHITE : COL_TEXT, bg);
      }
      y += h + 1;
    }
  }
  if (n == 0) _disp->text(6, 60, "还没有消息", COL_TEXT_DIM, COL_BG);

  // 输入预览条
  const char* pv = _editor->preview();
  _disp->fillRect(0, 126, SCR_W, 16, COL_PANEL_HI);
  if (pv[0]) {
    _disp->textFit(4, 126, SCR_W - 8, pv, COL_TEXT, COL_PANEL_HI);
  } else {
    _disp->text(4, 126, "点确认键开始输入", COL_TEXT_DIM, COL_PANEL_HI);
  }
}

void MenuManager::renderCompose() {
  _disp->fill(COL_BG);
  renderStatusBar();

  // 第一行：输入内容预览 + 当前模式
  const char* pv = _editor->preview();
  char shown[MSG_BODY_MAX + 8];
  if (_target == CT_LOGIN_PW || _target == CT_WIFI_PASS) {
    int n = (int)strlen(pv);
    int k = 0;
    for (int i = 0; i < n && k < (int)sizeof(shown) - 2; ++i) shown[k++] = '*';
    shown[k] = 0;
  } else {
    strncpy(shown, pv, sizeof(shown) - 1);
    shown[sizeof(shown) - 1] = 0;
  }
  _disp->fillRect(0, 16, SCR_W, 16, COL_PANEL_HI);
  _disp->textFit(3, 16, SCR_W - 34, shown[0] ? shown : "_", COL_TEXT, COL_PANEL_HI);
  char modeLabel[8];
  snprintf(modeLabel, sizeof(modeLabel), "%s%s", modeName(_editor->mode()),
           (_editor->mode() == TextEditor::MODE_EN && _editor->upper()) ? "↑" : "");
  _disp->textRight(SCR_W - 3, 16, modeLabel, COL_ACCENT, COL_PANEL_HI);

  // 第二行：编码 + 切分拼音
  char line2[40] = {0};
  if (_editor->mode() == TextEditor::MODE_CN) {
    snprintf(line2, sizeof(line2), "%s", _editor->digits());
  }
  _disp->text(3, 32, line2, COL_ACCENT, COL_BG);
  if (_editor->mode() == TextEditor::MODE_CN && _editor->hasDigits()) {
    const char* seg = _editor->candidates().segmentedPinyin();
    _disp->textFit(3 + 8 * 8, 32, SCR_W - 82, seg, COL_TEXT_DIM, COL_BG);
    if (_editor->phase() == TextEditor::PHASE_CAND) {
      char page[16];
      int rc = _editor->candidates().readingCount();
      if (rc > 1) {
        snprintf(page, sizeof(page), "读%d/%d", _editor->candidates().readingIndex() + 1, rc);
      } else {
        snprintf(page, sizeof(page), "%d/%d", _editor->candidates().page() + 1,
                 _editor->candidates().pageCount());
      }
      _disp->textRight(SCR_W - 3, 32, page, COL_ACCENT, COL_BG);
    } else {
      // 提示：上键把光标提到候选栏，进候选栏后用左右键选字
      _disp->textRight(SCR_W - 3, 32, "↑选字", COL_TEXT_DIM, COL_BG);
    }
  } else if (_target == CT_CHAT) {
    // 没有编码时提示快捷键：长按上键直接发送
    _disp->textRight(SCR_W - 3, 32, "长按↑ 发送", COL_TEXT_DIM, COL_BG);
  }

  // 候选区：进候选栏后是 4×5 的候选格（一页 20 个），否则是 4 格候选行 + 九宫格
  bool inCand = (_editor->phase() == TextEditor::PHASE_CAND);
  if (inCand) {
    const int CW = 32;
    const int CH = 20;
    const int GAP = 2;
    const int TOP = 48;
    const int COLS = 4;
    CandidateManager& c = _editor->candidates();
    int base = c.page() * c.pageSize();
    for (int i = 0; i < c.pageSize() && i < 20; ++i) {
      int x = (i % COLS) * CW;
      int y = TOP + (i / COLS) * (CH + GAP);
      int absIdx = base + i;
      const DictHit* h = c.at(absIdx);
      bool sel = (absIdx == c.selectedIndex());
      uint16_t bg = sel ? COL_ACCENT : COL_PANEL;
      _disp->fillRect(x + 1, y, CW - 2, CH, bg);
      if (h) _disp->textFit(x + 2, y + 2, CW - 4, h->text, sel ? COL_BG : COL_TEXT, bg);
    }
  } else {
    const int SLOT = 32;
    for (int i = 0; i < 4; ++i) {
      int y = 48;
      int x = i * SLOT;
      _disp->fillRect(x + 1, y, SLOT - 2, 18, COL_PANEL);
      int absIdx = _editor->candidates().page() * _editor->candidates().pageSize() + i;
      const DictHit* h = _editor->candidates().at(absIdx);
      if (h) {
        _disp->textFit(x + 2, y, SLOT - 4, h->text, COL_TEXT, COL_PANEL);
      } else {
        _disp->text(x + 6, y, "-", COL_TEXT_DIM, COL_PANEL);
      }
    }

    // 九宫格（4 行 × 3 列，128x160 上必须压紧：66 + 3*24 + 22 = 160，最后一行不再出屏）
    const int CELL_W = 42;
    const int CELL_H = 22;
    const int GRID_TOP = 66;
    for (int idx = 0; idx < 12; ++idx) {
      int r = idx / 3, cc = idx % 3;
      int x = cc * CELL_W;
      int y = GRID_TOP + r * (CELL_H + 2);
      bool cur = (r == _editor->gridRow() && cc == _editor->gridCol());
      uint16_t bg = cur ? COL_ACCENT : COL_PANEL;
      _disp->fillRect(x + 1, y, CELL_W - 2, CELL_H, bg);
      const char* lab = cellLabel(idx);
      uint16_t fg = cur ? COL_BG : COL_TEXT;
      _disp->text(x + 4, y + 3, lab, fg, bg);
      char d = cellDigit(idx);
      if (d && idx != 10) {
        const char* letters = T9Pinyin::lettersFor(d);
        _disp->textFit(x + 14, y + 3, CELL_W - 18, letters, cur ? COL_ACCENT_DK : COL_TEXT_DIM, bg);
      }
    }
  }
}

void MenuManager::renderSettings() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "设置", COL_TEXT, COL_BG);
  char pos[12];
  snprintf(pos, sizeof(pos), "%d/11", _settingsSel + 1);
  _disp->textRight(SCR_W - 4, 18, pos, COL_TEXT_DIM, COL_BG);

  static const char* items[11] = {"网络设置", "飞行模式", "设备密码", "删除密码",
                                  "设备名称", "屏幕校准", "消息显示", "账号信息",
                                  "退出登录", "清空词库", "关于本机"};
  // 5 行窗口，跟着选中项滚动（11 项放不进 160 高）
  int first = 0;
  if (_settingsSel >= 5) first = _settingsSel - 4;
  for (int i = 0; i < 5; ++i) {
    int idx = first + i;
    if (idx >= 11) break;
    int y = 36 + i * 19;
    bool sel = (idx == _settingsSel);
    _disp->fillRect(2, y, SCR_W - 4, 18, sel ? COL_ACCENT : COL_PANEL);
    uint16_t fg = sel ? COL_BG : COL_TEXT;
    if (idx == 1) {
      fg = sel ? COL_BG : (_wifi->airplane() ? COL_WARN : COL_TEXT_DIM);
    } else if (idx == 3 && !g_settings.pinEnabled()) {
      fg = sel ? COL_BG : COL_TEXT_DIM;      // 没设密码时「删除密码」是灰的
    }
    _disp->text(6, y + 1, items[idx], fg, sel ? COL_ACCENT : COL_PANEL);
    if (idx == 1) {
      _disp->textRight(SCR_W - 8, y + 1, _wifi->airplane() ? "开" : "关",
                       sel ? COL_BG : COL_TEXT_DIM, sel ? COL_ACCENT : COL_PANEL);
    } else if (idx == 2) {
      _disp->textRight(SCR_W - 8, y + 1, g_settings.pinEnabled() ? "已设" : "未设",
                       sel ? COL_BG : COL_TEXT_DIM, sel ? COL_ACCENT : COL_PANEL);
    } else if (idx == 6) {
      _disp->textRight(SCR_W - 8, y + 1, g_settings.msgView() == 0 ? "跑马灯" : "自动换行",
                       sel ? COL_BG : COL_ACCENT, sel ? COL_ACCENT : COL_PANEL);
    }
  }
  char stat[44];
  snprintf(stat, sizeof(stat), "%s %s", _wifi->statusText(),
           _wifi->ssid()[0] ? _wifi->ssid() : "未配置");
  // SSID 常常很长：状态行放不下就横向滚动，保证 SSID 能看全
  drawRowText(4, 140, SCR_W - 8, stat, COL_TEXT_DIM, COL_BG, true, false);
}

void MenuManager::renderLogin() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "登录 LChat", COL_TEXT, COL_BG);
  _disp->textFit(4, 34, SCR_W - 8, "使用现有账号，密码不写入固件", COL_TEXT_DIM, COL_BG);

  // 字段 1
  uint16_t bg1 = (_loginField == 0) ? COL_PANEL_HI : COL_PANEL;
  _disp->fillRect(4, 54, SCR_W - 8, 18, bg1);
  _disp->text(7, 54, _fieldId[0] ? _fieldId : "L 号", _fieldId[0] ? COL_TEXT : COL_TEXT_DIM, bg1);

  // 字段 2
  uint16_t bg2 = (_loginField == 1) ? COL_PANEL_HI : COL_PANEL;
  _disp->fillRect(4, 76, SCR_W - 8, 18, bg2);
  if (_fieldPw[0]) {
    int n = (int)strlen(_fieldPw);
    char mask[32];
    int k = 0;
    for (int i = 0; i < n && k < (int)sizeof(mask) - 1; ++i) mask[k++] = '*';
    mask[k] = 0;
    _disp->text(7, 76, mask, COL_TEXT, bg2);
  } else {
    _disp->text(7, 76, "密码", COL_TEXT_DIM, bg2);
  }

  // 登录按钮
  uint16_t bg3 = (_loginField == 2) ? COL_OK : COL_ACCENT_DK;
  _disp->fillRect(4, 102, SCR_W - 8, 20, bg3);
  _disp->text(SCR_W / 2 - 16, 104, "登录", COL_WHITE, bg3);

  _disp->text(4, 130, "上下选字段 确认编辑", COL_TEXT_DIM, COL_BG);
  _disp->text(4, 146, "长按右 = 设置/配 Wi-Fi", COL_TEXT_DIM, COL_BG);
}

void MenuManager::renderCalib() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->drawRect(0, 0, SCR_W, SCR_H, COL_ACCENT);
  _disp->hline(0, SCR_H / 2, SCR_W, COL_PANEL_HI);
  _disp->vline(SCR_W / 2, 0, SCR_H, COL_PANEL_HI);
  char info[32];
  snprintf(info, sizeof(info), "off %d,%d rot %d", _offX, _offY, _rot);
  _disp->textFit(4, 100, SCR_W - 8, info, COL_TEXT, COL_BG);
  _disp->text(4, 118, "上下左右微调边框", COL_TEXT_DIM, COL_BG);
  _disp->text(4, 132, "确认键切换旋转", COL_TEXT_DIM, COL_BG);
}

/* renderAbout 移到 MenuExtra.cpp（关于本机内容改成可翻页 + 设备名可改） */

void MenuManager::renderToast() {
  if (!_toast[0]) return;
  _disp->fillRect(0, SCR_H - 22, SCR_W, 22, COL_PANEL_HI);
  _disp->fillRect(0, SCR_H - 22, 3, 22, _toastColor);
  _disp->textFit(6, SCR_H - 20, SCR_W - 10, _toast, _toastColor, COL_PANEL_HI);
}
