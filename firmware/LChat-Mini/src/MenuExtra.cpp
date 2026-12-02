// ============================================================================
//  MenuExtra.cpp  —  本轮新增的页面与逻辑（刻意与 MenuManager.cpp 分开）
//
//  为什么单独一个文件：MenuManager.cpp 已经 900+ 行，把新页面堆进去风险太大
//  （改错一处就可能连带破坏原有页面）。这里只做「新增」，不改原有实现，
//  成员函数仍然属于 MenuManager，头文件里已声明。
//
//  页面：更多功能 / 网络设置 / 关于本机 / 锁屏 / 好友申请 / 搜人结果 /
//        建群选人 / 朋友圈 / 文本浏览器 / 表情面板
// ============================================================================
#include <Arduino.h>

#include "EmojiList.h"
#include "MenuManager.h"
#include "config.h"

namespace {
const int ROW_H = 20;
const int LIST_TOP = 36;
const int LIST_ROWS = 5;

// 把码点写成 UTF-8（表情要追加到输入缓冲，TextEditor::append 收的是 UTF-8）
void cpToUtf8(uint32_t cp, char* out) {
  if (cp < 0x80) {
    out[0] = (char)cp;
    out[1] = 0;
  } else if (cp < 0x800) {
    out[0] = (char)(0xC0 | (cp >> 6));
    out[1] = (char)(0x80 | (cp & 0x3F));
    out[2] = 0;
  } else if (cp < 0x10000) {
    out[0] = (char)(0xE0 | (cp >> 12));
    out[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
    out[2] = (char)(0x80 | (cp & 0x3F));
    out[3] = 0;
  } else {
    out[0] = (char)(0xF0 | (cp >> 18));
    out[1] = (char)(0x80 | ((cp >> 12) & 0x3F));
    out[2] = (char)(0x80 | ((cp >> 6) & 0x3F));
    out[3] = (char)(0x80 | (cp & 0x3F));
    out[4] = 0;
  }
}
}  // namespace

void MenuManager::enterLock() {
  _pinLen = 0;
  _pinBuf[0] = 0;
  _pinForSet = false;
  _pinPurpose = 0;          // 开机解锁
  _pinSel = 0;
  _scr = SCR_LOCK;
  _needFull = true;
}

/* ========================================================================== */
/*  更多功能                                                                  */
/* ========================================================================== */

void MenuManager::handleMore(const ButtonEvent& ev) {
  const int ITEMS = 5;
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _moreSel = (_moreSel + ITEMS - 1) % ITEMS;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _moreSel = (_moreSel + 1) % ITEMS;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    switch (_moreSel) {
      case 0:
        enterCompose(CT_FRIEND_KEY);
        toast("输入对方 L 号", COL_ACCENT);
        break;
      case 1:
        if (!_auth->hasSession()) {
          toast("请先登录", COL_WARN);
          break;
        }
        if (_client->fetchFriendRequests()) {
          _reqSel = 0;
          _scr = SCR_REQUESTS;
          _needFull = true;
        } else {
          toast(_client->errorText(), COL_ERR);
        }
        break;
      case 2:
        if (!_auth->hasSession()) {
          toast("请先登录", COL_WARN);
          break;
        }
        enterCompose(CT_GROUP_NAME);
        toast("先给群起个名字", COL_ACCENT);
        break;
      case 3:
        if (!_auth->hasSession()) {
          toast("请先登录", COL_WARN);
          break;
        }
        if (_client->fetchMoments(0)) {
          _momentSel = 0;
          _scr = SCR_MOMENTS;
          _needFull = true;
        } else {
          toast(_client->errorText(), COL_ERR);
        }
        break;
      default:  // 浏览器
        if (!_browser) {
          toast("浏览器未就绪", COL_ERR);
          break;
        }
        _scr = SCR_BROWSER;
        _needFull = true;
        break;
    }
  }
}

void MenuManager::renderMore() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "更多功能", COL_TEXT, COL_BG);
  static const char* items[5] = {"加好友", "好友申请", "创建群聊", "朋友圈", "浏览器"};
  drawMenuRows(items, 5, _moreSel, 40);
}

void MenuManager::drawMenuRows(const char* const* items, int count, int sel, int top) {
  for (int i = 0; i < count; ++i) {
    int y = top + i * 21;
    bool s = (i == sel);
    _disp->fillRect(4, y, SCR_W - 8, 19, s ? COL_ACCENT : COL_PANEL);
    _disp->text(10, y + 2, items[i], s ? COL_BG : COL_TEXT, s ? COL_ACCENT : COL_PANEL);
    _disp->text(SCR_W - 18, y + 2, ">", s ? COL_BG : COL_TEXT_DIM, s ? COL_ACCENT : COL_PANEL);
  }
}

/* ========================================================================== */
/*  网络设置：扫描 / 选择 / 连接 / 更换 / 删除                                */
/* ========================================================================== */

void MenuManager::handleNet(const ButtonEvent& ev) {
  int savedN = g_settings.wifiCount();
  int scanN = _wifi->scanCount();
  int total = savedN + scanN;

  if (ev.type == EV_CLICK && ev.id == BTN_RIGHT) {  // 右键 = 重新扫描
    if (_wifi->airplane()) toast("飞行模式下不能扫描", COL_WARN);
    else if (_wifi->scanStart()) toast("正在扫描…", COL_ACCENT);
    else toast("扫描启动失败", COL_ERR);
    _needFull = true;
    return;
  }
  if (ev.type == EV_LONG && ev.id == BTN_OK) {  // 长按确认 = 删除已保存网络
    if (_netSel >= 0 && _netSel < savedN) {
      const SavedWifi* w = g_settings.wifiAt(_netSel);
      char msg[48];
      if (w) snprintf(msg, sizeof(msg), "已删除 %s", w->ssid);
      else snprintf(msg, sizeof(msg), "已删除");
      if (_wifi->forgetSavedAt(_netSel)) toast(msg, COL_OK);
      else toast("删除失败", COL_ERR);
      if (_netSel >= g_settings.wifiCount()) _netSel = 0;
    } else {
      toast("只能在已保存网络上删除", COL_WARN);
    }
    _needFull = true;
    return;
  }
  if (total <= 0) {
    if (ev.type == EV_CLICK && ev.id == BTN_OK) {
      _wifi->scanStart();
      _needFull = true;
    }
    return;
  }
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _netSel = (_netSel + total - 1) % total;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _netSel = (_netSel + 1) % total;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    if (_netSel < savedN) {
      if (_wifi->connectSaved(_netSel)) toast("正在连接…", COL_ACCENT);
      else toast("连接失败", COL_ERR);
    } else {
      int si = _netSel - savedN;
      const char* ssid = _wifi->scanSsid(si);
      if (!ssid[0]) return;
      if (_wifi->scanSecure(si)) {
        strncpy(_pendingSsid, ssid, sizeof(_pendingSsid) - 1);
        _pendingSsid[sizeof(_pendingSsid) - 1] = 0;
        enterCompose(CT_WIFI_PASS2);
        toast("输入该网络密码", COL_ACCENT);
      } else if (_wifi->connectTo(ssid, "")) {
        toast("正在连接…", COL_ACCENT);
      }
    }
    _needFull = true;
  }
}

void MenuManager::renderNet() {
  _disp->fill(COL_BG);
  renderStatusBar();
  char head[28];
  snprintf(head, sizeof(head), "网络 %d/%d", g_settings.wifiCount(), _wifi->scanCount());
  _disp->text(4, 18, head, COL_TEXT, COL_BG);
  _disp->textRight(SCR_W - 4, 18, _wifi->airplane() ? "飞行" : _wifi->statusText(),
                   _wifi->airplane() ? COL_WARN : COL_TEXT_DIM, COL_BG);

  int savedN = g_settings.wifiCount();
  int scanN = _wifi->scanCount();
  int total = savedN + scanN;
  if (total <= 0) {
    _disp->text(6, 56, _wifi->scanBusy() ? "正在扫描…" : "没有找到网络", COL_TEXT_DIM, COL_BG);
    _disp->text(6, 76, "确认键=重新扫描", COL_TEXT_DIM, COL_BG);
    _disp->text(6, 92, "只能扫 2.4GHz（5G 扫不到）", COL_TEXT_DIM, COL_BG);
    _disp->text(6, 108, "路由隐藏SSID 也不会列出", COL_TEXT_DIM, COL_BG);
    return;
  }
  int first = 0;
  if (_netSel >= LIST_ROWS) first = _netSel - LIST_ROWS + 1;
  for (int i = 0; i < LIST_ROWS; ++i) {
    int idx = first + i;
    if (idx >= total) break;
    int y = LIST_TOP + i * 21;
    bool sel = (idx == _netSel);
    char title[40];
    char right[8] = {0};
    bool saved = idx < savedN;
    if (saved) {
      const SavedWifi* w = g_settings.wifiAt(idx);
      snprintf(title, sizeof(title), "★ %s", w ? w->ssid : "");
      if (_wifi->ssid()[0] && w && strcmp(_wifi->ssid(), w->ssid) == 0) {
        snprintf(right, sizeof(right), "%s", _wifi->connected() ? "已连" : "…");
      }
    } else {
      int si = idx - savedN;
      snprintf(title, sizeof(title), "%s%s", _wifi->scanSecure(si) ? "锁 " : "  ",
               _wifi->scanSsid(si));
      snprintf(right, sizeof(right), "%d", (int)_wifi->scanRssi(si));
    }
    _disp->fillRect(2, y, SCR_W - 4, 20, sel ? COL_ACCENT : COL_PANEL);
    drawRowText(6, y + 2, SCR_W - 40, title, sel ? COL_BG : COL_TEXT,
                sel ? COL_ACCENT : COL_PANEL, sel);
    if (right[0]) {
      _disp->textRight(SCR_W - 6, y + 2, right, sel ? COL_BG : COL_TEXT_DIM,
                       sel ? COL_ACCENT : COL_PANEL);
    }
  }
  _disp->textFit(4, 142, SCR_W - 8,
                 _wifi->scanBusy() ? "扫描中…" : "", COL_TEXT_DIM, COL_BG);
}

/* ========================================================================== */
/*  关于本机（4 页 × 3 条，值过长自动折行；设备名可改）                        */
/* ========================================================================== */

#define ABOUT_PAGES 4
#define ABOUT_PER_PAGE 3

void MenuManager::handleAbout(const ButtonEvent& ev) {
  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  if (ev.id == BTN_LEFT || ev.id == BTN_RIGHT || ev.id == BTN_UP || ev.id == BTN_DOWN) {
    _aboutPage = (_aboutPage + 1) % ABOUT_PAGES;
    _needFull = true;
  } else if (ev.id == BTN_OK) {
    if (_aboutPage == 0) {
      enterCompose(CT_DEV_NAME);
      toast("输入新的设备名称", COL_ACCENT);
    } else if (_auth->hasSession()) {
      enterCompose(CT_NICKNAME);
      toast("输入新的昵称", COL_ACCENT);
    } else {
      toast("未登录", COL_WARN);
    }
  }
}

void MenuManager::renderAbout() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "关于本机", COL_TEXT, COL_BG);
  char pos[16];
  snprintf(pos, sizeof(pos), "第 %d/%d 页", (int)(_aboutPage + 1), ABOUT_PAGES);
  _disp->textRight(SCR_W - 4, 18, pos, COL_TEXT_DIM, COL_BG);

  // 每条信息 = "标签 值" 一行文字，放不下就折到第二行（不再用 ... 截断）
  char info[11][64];
  uint16_t color[11];
  snprintf(info[0], sizeof(info[0]), "设备名称 %s", g_settings.deviceName());
  color[0] = COL_ACCENT;
  snprintf(info[1], sizeof(info[1]), "系统版本 v%s", LC_FW_VERSION);
  color[1] = COL_TEXT;
  snprintf(info[2], sizeof(info[2]), "设备型号 %s", LC_HW_TARGET);
  color[2] = COL_TEXT;
  snprintf(info[3], sizeof(info[3]), "屏幕 ST7735S 128x160 SPI");
  color[3] = COL_TEXT;
  snprintf(info[4], sizeof(info[4]), "开发者 %s", LC_DEV_NAME);
  color[4] = COL_OK;
  snprintf(info[5], sizeof(info[5]), "官网 %s", LC_DEV_SITE);
  color[5] = COL_ACCENT;
  snprintf(info[6], sizeof(info[6]), "内存 空闲%uK 总%uK",
           (unsigned)(ESP.getFreeHeap() / 1024), (unsigned)(ESP.getHeapSize() / 1024));
  color[6] = COL_TEXT;
  snprintf(info[7], sizeof(info[7]), "字库 %u 字形 词条 %u",
           (unsigned)_disp->font().glyphCount(),
           (unsigned)(_editor->dict() ? _editor->dict()->recordCount() : 0));
  color[7] = COL_TEXT;
  snprintf(info[8], sizeof(info[8]), "IP %s", _wifi->ip().toString().c_str());
  color[8] = COL_TEXT_DIM;
  snprintf(info[9], sizeof(info[9]), "WiFi %s %ddBm",
           _wifi->ssid()[0] ? _wifi->ssid() : "-", (int)_wifi->rssi());
  color[9] = COL_TEXT_DIM;
  snprintf(info[10], sizeof(info[10]), "账号 %s",
           _auth->hasSession() ? _auth->nickname() : "未登录");
  color[10] = COL_TEXT_DIM;

  int y = 32;
  int from = _aboutPage * ABOUT_PER_PAGE;
  for (int i = from; i < from + ABOUT_PER_PAGE && i < 11; ++i) {
    int lines = _disp->wrapText(4, y, SCR_W - 8, info[i], color[i], COL_BG, 2);
    if (lines < 1) lines = 1;
    y += lines * 17 + 2;
    if (y > 138) break;
  }
}


/* ========================================================================== */
/*  锁屏（设备密码）                                                          */
/* ========================================================================== */

void MenuManager::handleLock(const ButtonEvent& ev) {
  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  int row = _pinSel / 3;
  int col = _pinSel % 3;
  switch (ev.id) {
    case BTN_UP: row = (row + 3) % 4; break;
    case BTN_DOWN: row = (row + 1) % 4; break;
    case BTN_LEFT: col = (col + 2) % 3; break;
    case BTN_RIGHT: col = (col + 1) % 3; break;
    case BTN_OK: {
      int idx = row * 3 + col;
      if (idx < 9) {           // 1..9
        if (_pinLen < 4) _pinBuf[_pinLen++] = (char)('1' + idx);
      } else if (idx == 9) {   // 0
        if (_pinLen < 4) _pinBuf[_pinLen++] = '0';
      } else if (idx == 10) {  // 删除
        if (_pinLen > 0) --_pinLen;
      } else {                 // 确定
        _pinBuf[_pinLen] = 0;
        if (_pinLen < 4) {
          toast("要 4 位数字", COL_WARN);
          _needFull = true;
          return;
        }
        if (_pinPurpose == 1) {            // 设置新密码（首次或已验过旧密码）
          if (g_settings.setPin(_pinBuf)) {
            toast("设备密码已设置", COL_OK);
            _scr = SCR_SETTINGS;
            _pinPurpose = 0;
            _pinForSet = false;
          } else {
            toast("设置失败", COL_ERR);
          }
        } else if (_pinPurpose == 2) {     // 验旧密码 → 转去输入新密码
          if (g_settings.checkPin(_pinBuf)) {
            _pinLen = 0;
            _pinBuf[0] = 0;
            _pinPurpose = 1;
            _pinForSet = true;
            toast("旧密码正确，输入新密码", COL_OK);
          } else {
            _pinLen = 0;
            toast("密码不对", COL_ERR);
          }
        } else if (_pinPurpose == 3) {     // 验旧密码 → 删除
          if (g_settings.checkPin(_pinBuf)) {
            g_settings.clearPin();
            _pinLen = 0;
            _pinBuf[0] = 0;
            _pinPurpose = 0;
            _scr = SCR_SETTINGS;
            toast("设备密码已删除", COL_OK);
          } else {
            _pinLen = 0;
            toast("密码不对", COL_ERR);
          }
        } else if (g_settings.checkPin(_pinBuf)) {
          _pinLen = 0;
          _pinBuf[0] = 0;
          if (_auth->hasSession()) _scr = SCR_HOME;
          else _scr = SCR_LOGIN;
          toast("已解锁", COL_OK);
        } else {
          _pinLen = 0;
          toast("密码不对", COL_ERR);
        }
      }
      _pinBuf[_pinLen] = 0;
      _needFull = true;
      return;
    }
    default: break;
  }
  _pinSel = row * 3 + col;
  _needFull = true;
}

void MenuManager::renderLock() {
  _disp->fill(COL_BG);
  _disp->fillRect(0, 0, SCR_W, 16, COL_PANEL);
  const char* title = "设备已锁定";
  uint16_t titleColor = COL_WARN;
  if (_pinPurpose == 1) { title = "设置新密码"; titleColor = COL_ACCENT; }
  else if (_pinPurpose == 2) { title = "输入旧密码(改)"; titleColor = COL_ACCENT; }
  else if (_pinPurpose == 3) { title = "输入旧密码(删)"; titleColor = COL_WARN; }
  _disp->text(4, 0, title, titleColor, COL_PANEL);
  _disp->textRight(SCR_W - 4, 0, LC_FW_NAME, COL_TEXT_DIM, COL_PANEL);

  // 4 个密码格
  for (int i = 0; i < 4; ++i) {
    int x = 20 + i * 24;
    uint16_t bg = (i < _pinLen) ? COL_ACCENT : COL_PANEL;
    _disp->fillRect(x, 22, 20, 20, bg);
    if (i < _pinLen) _disp->text(x + 6, 22, "*", COL_BG, COL_ACCENT);
  }
  // 键盘 4 行 3 列
  const int CW = 40, CH = 22;
  for (int idx = 0; idx < 12; ++idx) {
    int r = idx / 3, c = idx % 3;
    int x = 4 + c * (CW + 2);
    int y = 50 + r * (CH + 1);
    bool cur = (idx == _pinSel);
    uint16_t bg = cur ? COL_ACCENT : COL_PANEL;
    _disp->fillRect(x, y, CW, CH, bg);
    const char* lab = "确定";
    char d[4] = {0};
    if (idx < 9) {
      snprintf(d, sizeof(d), "%d", idx + 1);
      lab = d;
    } else if (idx == 9) {
      lab = "0";
    } else if (idx == 10) {
      lab = "删除";
    }
    _disp->textFit(x + 4, y + 3, CW - 6, lab, cur ? COL_BG : COL_TEXT, bg);
  }
}

/* ========================================================================== */
/*  好友申请（只读：接受/拒绝的接口后端没有注册路由，网页端才能处理）          */
/* ========================================================================== */

void MenuManager::handleRequests(const ButtonEvent& ev) {
  int n = _client->requestCount();
  if (n <= 0) {
    if (ev.type == EV_CLICK && ev.id == BTN_OK) go(SCR_MORE);
    return;
  }
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _reqSel = (_reqSel + n - 1) % n;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _reqSel = (_reqSel + 1) % n;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    toast("处理申请请在网页端操作", COL_WARN);
  }
}

void MenuManager::renderRequests() {
  _disp->fill(COL_BG);
  renderStatusBar();
  char head[24];
  snprintf(head, sizeof(head), "好友申请 %d", _client->requestCount());
  _disp->text(4, 18, head, COL_TEXT, COL_BG);
  int n = _client->requestCount();
  if (n <= 0) {
    _disp->text(6, 60, "暂无待处理申请", COL_TEXT_DIM, COL_BG);
  } else {
    const int R = 4;          // 4 行，每行 26px（标题 + 一句话）
    int first = 0;
    if (_reqSel >= R) first = _reqSel - R + 1;
    for (int i = 0; i < R; ++i) {
      int idx = first + i;
      if (idx >= n) break;
      const FriendReqInfo* r = _client->request_(idx);
      if (!r) break;
      int y = 36 + i * 26;
      bool sel = (idx == _reqSel);
      int h = (i < R - 1) ? 25 : 22;
      _disp->fillRect(2, y, SCR_W - 4, h, sel ? COL_ACCENT : COL_PANEL);
      char title[36];
      snprintf(title, sizeof(title), "%s (%s)", r->nickname, r->qqId);
      drawRowText(6, y + 1, SCR_W - 12, title, sel ? COL_BG : COL_TEXT,
                  sel ? COL_ACCENT : COL_PANEL, sel);
      if (r->message[0]) {
        drawRowText(6, y + 12, SCR_W - 12, r->message, sel ? COL_BG : COL_TEXT_DIM,
                    sel ? COL_ACCENT : COL_PANEL, sel);
      } else {
        _disp->text(6, y + 12, "(无附言)", sel ? COL_BG : COL_TEXT_DIM,
                    sel ? COL_ACCENT : COL_PANEL);
      }
    }
  }
  _disp->textFit(4, 142, SCR_W - 8, "接受/拒绝需在网页端", COL_TEXT_DIM, COL_BG);
}

/* ========================================================================== */
/*  搜人结果 → 发好友申请                                                     */
/* ========================================================================== */

void MenuManager::handleUserHits(const ButtonEvent& ev) {
  int n = _client->userHitCount();
  if (n <= 0) {
    if (ev.type == EV_CLICK && ev.id == BTN_OK) go(SCR_MORE);
    return;
  }
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _hitSel = (_hitSel + n - 1) % n;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _hitSel = (_hitSel + 1) % n;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    const UserHit* h = _client->userHit(_hitSel);
    if (!h) return;
    if (_client->requestFriend(h->qqId, "通过 LChat Mini 加你")) {
      toast(_client->errorText(), COL_OK);
      _scr = SCR_MORE;
    } else {
      toast(_client->errorText(), COL_ERR);
    }
    _needFull = true;
  }
}

void MenuManager::renderUserHits() {
  _disp->fill(COL_BG);
  renderStatusBar();
  _disp->text(4, 18, "选择要添加的人", COL_TEXT, COL_BG);
  int n = _client->userHitCount();
  for (int i = 0; i < n && i < LIST_ROWS; ++i) {
    const UserHit* h = _client->userHit(i);
    if (!h) break;
    int y = LIST_TOP + i * 21;
    bool sel = (i == _hitSel);
    _disp->fillRect(2, y, SCR_W - 4, 20, sel ? COL_ACCENT : COL_PANEL);
    char title[36];
    snprintf(title, sizeof(title), "%s (%s)", h->nickname, h->qqId);
    drawRowText(6, y + 2, SCR_W - 12, title, sel ? COL_BG : COL_TEXT,
                sel ? COL_ACCENT : COL_PANEL, sel);
  }
}

/* ========================================================================== */
/*  建群：勾选好友（最多 15 位），长按确认创建                                */
/* ========================================================================== */

void MenuManager::handleGroup(const ButtonEvent& ev) {
  int n = _client->friendCount();
  if (n <= 0) {
    if (ev.type == EV_CLICK && ev.id == BTN_OK) go(SCR_MORE);
    return;
  }
  if (ev.type == EV_CLICK && ev.id == BTN_UP) {
    _groupSel = (_groupSel + n - 1) % n;
    _needFull = true;
  } else if ((ev.type == EV_CLICK || ev.type == EV_REPEAT) && ev.id == BTN_DOWN) {
    _groupSel = (_groupSel + 1) % n;
    _needFull = true;
  } else if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    if (_groupSel >= 0 && _groupSel < 16) {
      _groupPick[_groupSel] = !_groupPick[_groupSel];
      int c = 0;
      for (int i = 0; i < 16; ++i) {
        if (_groupPick[i]) ++c;
      }
      _groupCount = c;
      _needFull = true;
    }
  } else if (ev.type == EV_LONG && ev.id == BTN_OK) {
    int32_t ids[16];
    int k = 0;
    for (int i = 0; i < n && i < 16; ++i) {
      if (!_groupPick[i]) continue;
      const FriendInfo* f = _client->friend_(i);
      if (f) ids[k++] = f->id;
    }
    if (k == 0) {
      toast("至少选一位好友", COL_WARN);
      return;
    }
    if (_client->createGroup(_groupName, ids, k)) {
      toast("群聊已创建", COL_OK);
      _scr = SCR_CHAT;
    } else {
      toast(_client->errorText(), COL_ERR);
    }
    _needFull = true;
  }
}

void MenuManager::renderGroup() {
  _disp->fill(COL_BG);
  renderStatusBar();
  char head[32];
  snprintf(head, sizeof(head), "%s 已选%d", _groupName, _groupCount);
  _disp->textFit(4, 18, SCR_W - 8, head, COL_TEXT, COL_BG);
  int n = _client->friendCount();
  int first = 0;
  if (_groupSel >= LIST_ROWS) first = _groupSel - LIST_ROWS + 1;
  for (int i = 0; i < LIST_ROWS; ++i) {
    int idx = first + i;
    if (idx >= n) break;
    const FriendInfo* f = _client->friend_(idx);
    if (!f) break;
    int y = LIST_TOP + i * 21;
    bool sel = (idx == _groupSel);
    uint16_t bg = sel ? COL_ACCENT : COL_PANEL;
    _disp->fillRect(2, y, SCR_W - 4, 20, bg);
    bool picked = (idx < 16) && _groupPick[idx];
    _disp->fillRect(6, y + 5, 10, 10, picked ? COL_OK : COL_PANEL_HI);
    // 昵称/备注过长时选中行跑马灯，其余行省略号
    drawRowText(22, y + 2, SCR_W - 30, f->remark[0] ? f->remark : f->nickname,
                sel ? COL_BG : COL_TEXT, bg, sel, false);
  }
}

/* ========================================================================== */
/*  朋友圈                                                                   */
/* ========================================================================== */

void MenuManager::handleMoments(const ButtonEvent& ev) {
  int n = _client->momentCount();
  if (ev.type == EV_CLICK && ev.id == BTN_OK) {
    const MomentInfo* m = _client->moment(_momentSel);
    if (!m) {
      toast("没有内容", COL_WARN);
      return;
    }
    if (_client->likeMoment(m->id)) {
      toast(m->liked ? "已取消赞" : "已点赞", COL_OK);
      _needFull = true;
    } else {
      toast(_client->errorText(), COL_ERR);
    }
    return;
  }
  if (ev.type == EV_LONG && ev.id == BTN_OK) {
    enterCompose(CT_MOMENT_TEXT);
    toast("写点内容，长按确认发布", COL_ACCENT);
    return;
  }
  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  if (ev.id == BTN_UP) {
    if (n > 0) _momentSel = (_momentSel + n - 1) % n;
    _needFull = true;
  } else if (ev.id == BTN_DOWN) {
    if (n > 0) _momentSel = (_momentSel + 1) % n;
    _needFull = true;
  } else if (ev.id == BTN_LEFT) {  // 刷新到最新
    if (_client->fetchMoments(0)) {
      _momentSel = 0;
      toast("已刷新", COL_OK);
    } else {
      toast(_client->errorText(), COL_ERR);
    }
    _needFull = true;
  } else if (ev.id == BTN_RIGHT) {  // 加载更早
    const MomentInfo* last = _client->moment(n - 1);
    if (last && _client->fetchMoments(last->id)) {
      _momentSel = 0;
      toast("加载更多", COL_OK);
    } else {
      toast(_client->errorText(), COL_ERR);
    }
    _needFull = true;
  }
}

void MenuManager::renderMoments() {
  _disp->fill(COL_BG);
  renderStatusBar();
  char head[24];
  snprintf(head, sizeof(head), "朋友圈 %d", _client->momentCount());
  _disp->text(4, 18, head, COL_TEXT, COL_BG);
  _disp->textRight(SCR_W - 4, 18, "左右翻页", COL_TEXT_DIM, COL_BG);
  int n = _client->momentCount();
  if (n <= 0) {
    _disp->text(6, 60, "还没有内容", COL_TEXT_DIM, COL_BG);
    _disp->text(6, 84, "长按确认=发布", COL_TEXT_DIM, COL_BG);
    return;
  }
  const MomentInfo* m = _client->moment(_momentSel);
  if (!m) return;
  int y = 34;
  char line[48];
  snprintf(line, sizeof(line), "%s  %u:%02u", m->author,
           (unsigned)((m->createdAt / 3600000UL) % 24),
           (unsigned)((m->createdAt / 60000UL) % 60));
  // 作者名可能带备注/长昵称：放不下就横向滚动，不截断
  drawRowText(4, y, SCR_W - 8, line, COL_ACCENT, COL_BG, true, false);
  y += 18;
  // 正文：按像素宽度折行（16px 汉字 / 8px 半角），最多 4 行
  const int maxPx = SCR_W - 8;
  char wrap[4][40];
  memset(wrap, 0, sizeof(wrap));
  int row = 0, k = 0, px = 0;
  const char* p = m->body;
  while (*p && row < 4) {
    if (*p == '\n') {  // 显式换行
      wrap[row][k] = 0;
      ++row;
      k = 0;
      px = 0;
      ++p;
      continue;
    }
    uint32_t cp = 0;
    int adv = FontRenderer::decode(p, &cp);
    if (adv <= 0) break;
    int cw = (cp < 0x80 ? 8 : 16);
    if (px + cw > maxPx) {
      wrap[row][k] = 0;
      ++row;
      k = 0;
      px = 0;
      if (row >= 4) break;
    }
    // 拷贝该 UTF-8 字符（adv 最多 4 字节，行宽 39 足够）
    for (int i = 0; i < adv && k < 39; ++i) wrap[row][k++] = p[i];
    px += cw;
    p += adv;
  }
  if (k > 0 && row < 4) wrap[row][k] = 0;
  int rows = (k > 0 && row < 4) ? row + 1 : row;
  for (int i = 0; i < rows; ++i) {
    _disp->textFit(4, y, SCR_W - 8, wrap[i], COL_TEXT, COL_BG);
    y += 17;
  }
  y += 4;
  snprintf(line, sizeof(line), "%s 赞%d 评%d", m->liked ? "[已赞]" : "[点赞]",
           (int)m->likeCount, (int)m->commentCount);
  _disp->textFit(4, y, SCR_W - 8, line, COL_TEXT_DIM, COL_BG);
}

/* ========================================================================== */
/*  文本浏览器                                                               */
/* ========================================================================== */

void MenuManager::handleBrowser(const ButtonEvent& ev) {
  if (!_browser) return;
  if (ev.type == EV_LONG && ev.id == BTN_OK) {
    enterCompose(CT_URL);
    toast("输入网址，如 example.com", COL_ACCENT);
    return;
  }
  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  switch (ev.id) {
    case BTN_UP:
      if (_browser->linkCount() > 0) {
        _browser->setLinkPage(_browser->linkPage() == 0
                                 ? _browser->linkPageCount() - 1
                                 : _browser->linkPage() - 1);
        _needFull = true;
      }
      break;
    case BTN_DOWN:
      if (_browser->linkCount() > 0) {
        int p = _browser->linkPage() + 1;
        if (p >= _browser->linkPageCount()) p = 0;
        _browser->setLinkPage(p);
        _needFull = true;
      }
      break;
    case BTN_LEFT:
      if (_browser->prevPage()) {
        _needFull = true;
      } else if (_browser->canBack()) {
        if (_browser->back()) toast("已返回上一页", COL_OK);
        else toast(_browser->errorText(), COL_ERR);
        _needFull = true;
      }
      break;
    case BTN_RIGHT:
      if (!_browser->nextPage()) {
        if (_browser->linkCount() > 0) {
          int p = _browser->linkPage() + 1;
          if (p >= _browser->linkPageCount()) p = 0;
          _browser->setLinkPage(p);
          _needFull = true;
        }
      } else {
        _needFull = true;
      }
      break;
    case BTN_OK: {
      int count = _browser->linkCount();
      if (count == 0) {
        enterCompose(CT_URL);
        toast("这个页面没有链接，输入新网址", COL_ACCENT);
        break;
      }
      int base = _browser->linkPage() * _browser->linksPerPage();
      if (base >= count) base = 0;
      if (!_wifi->connected()) {
        toast("先连网络", COL_ERR);
        break;
      }
      toast("正在打开链接…", COL_ACCENT);
      if (_browser->openLink(base)) toast("已加载", COL_OK);
      else toast(_browser->errorText(), COL_ERR);
      _needFull = true;
      break;
    }
    default: break;
  }
}

void MenuManager::renderBrowser() {
  _disp->fill(COL_BG);
  if (!_browser) {
    _disp->text(6, 60, "浏览器未初始化", COL_ERR, COL_BG);
    return;
  }
  _disp->fillRect(0, 0, SCR_W, 16, COL_PANEL);
  // 标题和域名都可能很长：超出就滚动，不显示 ...
  drawRowText(2, 0, SCR_W - 4, _browser->title(), COL_TEXT, COL_PANEL, true, false);
  _disp->fillRect(0, 16, SCR_W, 13, COL_PANEL_HI);
  drawRowText(2, 16, SCR_W - 34, _browser->url(), COL_ACCENT, COL_PANEL_HI, true, false);
  char pg[10];
  snprintf(pg, sizeof(pg), "%d/%d", _browser->page() + 1, _browser->pageCount());
  _disp->textRight(SCR_W - 2, 16, pg, COL_TEXT_DIM, COL_PANEL_HI);

  if (!_browser->ok()) {
    _disp->textFit(4, 36, SCR_W - 8, _browser->errorText(), COL_ERR, COL_BG);
    _disp->text(4, 62, "长按确认=输入网址", COL_TEXT_DIM, COL_BG);
    return;
  }

  for (int i = 0; i < _browser->linesPerPage(); ++i) {
    const char* ln = _browser->line(_browser->lineAt(i));
    if (!ln[0]) continue;
    _disp->textFit(2, 32 + i * 16, SCR_W - 4, ln, COL_TEXT, COL_BG);
  }
  // 链接区：3 条一页
  int base = _browser->linkPage() * _browser->linksPerPage();
  int count = _browser->linkCount();
  _disp->hline(0, 112, SCR_W, COL_PANEL);
  for (int i = 0; i < _browser->linksPerPage(); ++i) {
    int idx = base + i;
    if (idx >= count) break;
    const BrowserLink* L = _browser->link(idx);
    if (!L) break;
    int y = 116 + i * 15;
    _disp->fillRect(0, y, SCR_W, 14, COL_PANEL);
    _disp->text(2, y, i == 0 ? ">" : " ", COL_ACCENT, COL_PANEL);
    _disp->textFit(12, y, SCR_W - 14, L->text, COL_TEXT, COL_PANEL);
  }
  if (count == 0) _disp->text(4, 118, "无链接 长按确认=输网址", COL_TEXT_DIM, COL_BG);
}

/* ========================================================================== */
/*  表情面板（6×6 一页，共 3 页；确认插入，长按确认退出）                     */
/* ========================================================================== */

void MenuManager::handleEmoji(const ButtonEvent& ev) {
  const int COLS = 6, ROWS = 6, PER = COLS * ROWS;
  int maxPage = (EMOJI_COUNT + PER - 1) / PER;
  if (ev.type == EV_LONG && ev.id == BTN_OK) {
    _scr = (_target == CT_CHAT) ? SCR_CHAT : SCR_COMPOSE;
    _needFull = true;
    return;
  }
  bool nav = (ev.type == EV_CLICK || ev.type == EV_REPEAT);
  if (!nav) return;
  int row = _emojiSel / COLS;
  int col = _emojiSel % COLS;
  switch (ev.id) {
    case BTN_UP: row = (row + ROWS - 1) % ROWS; break;
    case BTN_DOWN: row = (row + 1) % ROWS; break;
    case BTN_LEFT:
      if (col == 0) {
        _emojiPage = (_emojiPage + maxPage - 1) % maxPage;
        col = COLS - 1;
      } else {
        --col;
      }
      break;
    case BTN_RIGHT:
      if (col == COLS - 1) {
        _emojiPage = (_emojiPage + 1) % maxPage;
        col = 0;
      } else {
        ++col;
      }
      break;
    case BTN_OK: {
      int idx = _emojiPage * PER + row * COLS + col;
      if (idx < EMOJI_COUNT) {
        char utf8[8];
        cpToUtf8(EMOJI_CP[idx], utf8);
        if (_editor->append(utf8)) {
          toast("已插入表情", COL_OK);
        } else {
          toast("输入区已满", COL_WARN);
        }
      }
      _needFull = true;
      return;
    }
    default: break;
  }
  _emojiSel = row * COLS + col;
  _needFull = true;
}

void MenuManager::renderEmoji() {
  _disp->fill(COL_BG);
  _disp->fillRect(0, 0, SCR_W, 16, COL_PANEL);
  _disp->text(3, 0, "表情", COL_TEXT, COL_PANEL);
  int per = 36;
  int maxPage = (EMOJI_COUNT + per - 1) / per;
  char pg[12];
  snprintf(pg, sizeof(pg), "%d/%d", _emojiPage + 1, maxPage);
  _disp->textRight(SCR_W - 4, 0, pg, COL_ACCENT, COL_PANEL);

  // 顶部显示已输入内容（截断）+ 操作提示
  const char* pv = _editor->text();
  _disp->fillRect(0, 16, SCR_W, 15, COL_PANEL_HI);
  _disp->textFit(3, 16, SCR_W - 42, pv[0] ? pv : "(空)", COL_TEXT, COL_PANEL_HI);
  _disp->textRight(SCR_W - 3, 16, "长按确认=完成", COL_TEXT_DIM, COL_PANEL_HI);

  if (!_disp->hasEmoji()) {
    _disp->text(6, 60, "表情字库缺失", COL_ERR, COL_BG);
    _disp->text(6, 80, "请烧写 emoji16.bin", COL_TEXT_DIM, COL_BG);
    return;
  }
  const int CW = 21, CH = 20;
  for (int i = 0; i < per; ++i) {
    int idx = _emojiPage * per + i;
    int r = i / 6, c = i % 6;
    int x = c * CW;
    int y = 32 + r * CH;
    bool cur = (i == _emojiSel);
    uint16_t bg = cur ? COL_ACCENT : COL_PANEL;
    _disp->fillRect(x + 1, y, CW - 2, CH - 2, bg);
    if (idx < EMOJI_COUNT) {
      _disp->drawEmoji(EMOJI_CP[idx], x + 2, y + 2, cur ? COL_BG : COL_TEXT, bg);
    }
  }
}
