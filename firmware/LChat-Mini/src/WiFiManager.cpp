#include "WiFiManager.h"

#include <time.h>

namespace {
constexpr uint32_t CONNECT_TIMEOUT_MS = 15000;
constexpr uint32_t RETRY_INTERVAL_MS = 6000;
}  // namespace

bool WiFiManager::begin() {
  _airplane = g_settings.airplane();
  if (_airplane) {
    WiFi.mode(WIFI_OFF);
    _state = ST_IDLE;
    LOGLN("[WIFI] 飞行模式，Wi-Fi 关闭");
    return false;
  }

  // 优先用上次连接成功的那条（DeviceSettings 列表第 0 条）
  const SavedWifi* w = g_settings.wifiAt(0);
  if (w) {
    strncpy(_ssid, w->ssid, sizeof(_ssid) - 1);
    strncpy(_pass, w->pass, sizeof(_pass) - 1);
  } else if (LC_WIFI_SSID_DEFAULT[0] != 0) {
    strncpy(_ssid, LC_WIFI_SSID_DEFAULT, sizeof(_ssid) - 1);
    strncpy(_pass, LC_WIFI_PASS_DEFAULT, sizeof(_pass) - 1);
  }

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);

  if (!_ssid[0]) {
    LOGLN("[WIFI] 还没有保存过 Wi-Fi，需要在设置页扫描配网");
    _state = ST_IDLE;
    return false;
  }
  return connectTo(_ssid, _pass);
}

void WiFiManager::startConnect() {
  if (_airplane || !_ssid[0]) return;
  WiFi.disconnect(true, false);
  delay(50);
  WiFi.begin(_ssid, _pass, 0, nullptr, true);
  _state = ST_CONNECTING;
  _tAttempt = millis();
}

bool WiFiManager::connectTo(const char* ssid, const char* pass) {
  if (!ssid || !ssid[0]) return false;
  strncpy(_ssid, ssid, sizeof(_ssid) - 1);
  _ssid[sizeof(_ssid) - 1] = 0;
  strncpy(_pass, pass ? pass : "", sizeof(_pass) - 1);
  _pass[sizeof(_pass) - 1] = 0;
  g_settings.saveWifi(_ssid, _pass);
  if (_airplane) {
    setAirplane(false);  // 选网络即退出飞行模式
  }
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  _retry = 0;
  startConnect();
  LOGF("[WIFI] 连接 %s ...\n", _ssid);
  return true;
}

bool WiFiManager::connectSaved(int idx) {
  const SavedWifi* w = g_settings.wifiAt(idx);
  if (!w) return false;
  // 置顶（下次开机优先连这条）
  g_settings.saveWifi(w->ssid, w->pass);
  return connectTo(w->ssid, w->pass);
}

void WiFiManager::forget() {
  if (_ssid[0]) g_settings.forgetWifi(_ssid);
  _ssid[0] = 0;
  _pass[0] = 0;
  WiFi.disconnect(true, true);
  _state = ST_IDLE;
}

bool WiFiManager::forgetSavedAt(int idx) {
  const SavedWifi* w = g_settings.wifiAt(idx);
  if (!w) return false;
  bool isCurrent = _ssid[0] && strcmp(_ssid, w->ssid) == 0;
  if (!g_settings.forgetWifiAt(idx)) return false;
  if (isCurrent) {
    WiFi.disconnect(true, true);
    _ssid[0] = 0;
    _pass[0] = 0;
    _state = ST_IDLE;
  }
  return true;
}

void WiFiManager::loop() {
  if (_airplane) return;

  // 扫描结果收割（非阻塞）
  if (_scanBusy) {
    int n = WiFi.scanComplete();
    if (n >= 0) {
      _scanBusy = false;
      _scanDone = true;
      _scanN = 0;
      for (int i = 0; i < n && _scanN < WIFI_SCAN_MAX; ++i) {
        String s = WiFi.SSID(i);
        if (s.length() == 0) continue;  // 隐藏 SSID 不列
        strncpy(_scan[_scanN].ssid, s.c_str(), 32);
        _scan[_scanN].ssid[32] = 0;
        _scan[_scanN].rssi = (int8_t)WiFi.RSSI(i);
        _scan[_scanN].secure = WiFi.encryptionType(i) != WIFI_AUTH_OPEN;
        ++_scanN;
      }
      WiFi.scanDelete();
      LOGF("[WIFI] 扫描完成 %d 个\n", _scanN);
      for (int i = 0; i < _scanN; ++i) {
        LOGF("[WIFI] #%d ssid=%s rssi=%d\n", i, _scan[i].ssid, (int)_scan[i].rssi);
      }
      // 一条都没扫到时多半是这次的扫描窗口没赶上信标，自动再扫两次
      if (_scanN == 0 && _scanRetry < 2) {
        ++_scanRetry;
        WiFi.scanDelete();
        if (WiFi.scanNetworks(true, false, false, 200) != WIFI_SCAN_FAILED) {
          _scanBusy = true;
          _scanDone = false;
          LOGLN("[WIFI] 没扫到，自动重扫");
        }
      } else {
        _scanRetry = 0;
      }
    }
  }

  switch (_state) {
    case ST_IDLE:
    case ST_FAILED:
      if (_ssid[0] && millis() >= _tNextRetry) {
        startConnect();
      }
      break;
    case ST_CONNECTING:
      if (WiFi.status() == WL_CONNECTED) {
        _state = ST_CONNECTED;
        _retry = 0;
        LOGF("[WIFI] 已连接 IP=%s RSSI=%d\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
        restartNtp();
      } else if (millis() - _tAttempt > CONNECT_TIMEOUT_MS) {
        _state = ST_FAILED;
        ++_retry;
        _tNextRetry = millis() + RETRY_INTERVAL_MS;
        LOGF("[WIFI] 连接超时（%d），稍后重试\n", _retry);
      }
      break;
    case ST_CONNECTED:
      if (WiFi.status() != WL_CONNECTED) {
        _state = ST_CONNECTING;
        _tAttempt = millis();
        LOGLN("[WIFI] 掉线，重新连接");
      }
      break;
  }
}

bool WiFiManager::scanStart() {
  if (_airplane) return false;
  if (_scanBusy) return true;
  // 扫描必须处于 STA 模式；飞行模式退出/切网后可能还留在别的模式
  if (WiFi.getMode() != WIFI_STA) {
    WiFi.mode(WIFI_STA);
    delay(20);
  }
  _scanDone = false;
  _scanN = 0;
  _scanRetry = 0;
  WiFi.scanDelete();
  // true = 异步（不阻塞 UI）；show_hidden=false；主动扫描(passive=false)找到的更快更多
  int r = WiFi.scanNetworks(true, false, false, 150);
  if (r == WIFI_SCAN_FAILED) {
    LOGLN("[WIFI] 扫描启动失败");
    return false;
  }
  _scanBusy = true;
  LOGLN("[WIFI] 开始扫描");
  return true;
}

bool WiFiManager::takeScanDone() {
  bool f = _scanDone;
  _scanDone = false;
  return f;
}

const char* WiFiManager::scanSsid(int idx) {
  if (idx < 0 || idx >= _scanN) return "";
  return _scan[idx].ssid;
}

int8_t WiFiManager::scanRssi(int idx) {
  if (idx < 0 || idx >= _scanN) return 0;
  return _scan[idx].rssi;
}

bool WiFiManager::scanSecure(int idx) {
  if (idx < 0 || idx >= _scanN) return true;
  return _scan[idx].secure;
}

void WiFiManager::setAirplane(bool on) {
  if (_airplane == on) return;
  _airplane = on;
  g_settings.setAirplane(on);
  if (on) {
    WiFi.disconnect(true, true);
    WiFi.mode(WIFI_OFF);
    _state = ST_IDLE;
    LOGLN("[WIFI] 进入飞行模式");
  } else {
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(true);
    if (_ssid[0]) startConnect();
    LOGLN("[WIFI] 退出飞行模式");
  }
}

const char* WiFiManager::statusText() {
  if (_airplane) return "飞行模式";
  switch (_state) {
    case ST_IDLE: return "未配置";
    case ST_CONNECTING: return "连接中";
    case ST_CONNECTED: return "已连接";
    default: return "连接失败";
  }
}

int8_t WiFiManager::rssi() { return _state == ST_CONNECTED ? (int8_t)WiFi.RSSI() : 0; }

IPAddress WiFiManager::ip() { return WiFi.localIP(); }

void WiFiManager::restartNtp() {
  configTime(LC_TZ_OFFSET_SEC, 0, LC_NTP_SERVER_1, LC_NTP_SERVER_2);
  _ntpStarted = true;
  LOGLN("[TIME] 已启动 NTP 校时");
}

bool WiFiManager::timeReady() {
  if (!_ntpStarted) return false;
  time_t now = time(nullptr);
  return now > 1600000000;
}

int WiFiManager::hourNow() {
  time_t now = time(nullptr);
  struct tm tmNow;
  localtime_r(&now, &tmNow);
  return tmNow.tm_hour;
}

int WiFiManager::minuteNow() {
  time_t now = time(nullptr);
  struct tm tmNow;
  localtime_r(&now, &tmNow);
  return tmNow.tm_min;
}

void WiFiManager::clockText(char* out, int outLen) {
  if (!timeReady()) {
    snprintf(out, outLen, "--:--");
    return;
  }
  time_t now = time(nullptr);
  struct tm tmNow;
  localtime_r(&now, &tmNow);
  snprintf(out, outLen, "%02d:%02d", tmNow.tm_hour, tmNow.tm_min);
}

void WiFiManager::dateText(char* out, int outLen) {
  if (!timeReady()) {
    snprintf(out, outLen, "--/--");
    return;
  }
  static const char* kWeek[] = {"日", "一", "二", "三", "四", "五", "六"};
  time_t now = time(nullptr);
  struct tm tmNow;
  localtime_r(&now, &tmNow);
  snprintf(out, outLen, "%02d/%02d %s", tmNow.tm_mon + 1, tmNow.tm_mday,
           kWeek[tmNow.tm_wday]);
}
