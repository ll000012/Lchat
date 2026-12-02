#include "DeviceSettings.h"

#include <Preferences.h>
#include <string.h>

#include "config.h"

namespace {
constexpr const char* NS = "lcdev";
constexpr const char* K_NAME = "name";
constexpr const char* K_PIN = "pin";
constexpr const char* K_AIR = "air";
constexpr const char* K_BRIGHT = "bright";
constexpr const char* K_WIFI_N = "wnum";
constexpr const char* K_MSGVIEW = "msgview";
// 每条 Wi-Fi 用 98 字节 blob（ssid 33 + pass 65），6 条 ≈ 588 字节 NVS
constexpr size_t WIFI_REC = 33 + 65;
Preferences prefs;

uint8_t s_bright = 100;
bool s_air = false;
uint8_t s_msgview = 0;
char s_name[DEV_NAME_MAX + 1] = {0};
char s_pin[5] = {0};
SavedWifi s_wifi[DEV_MAX_WIFI];
int s_wifiN = 0;
bool s_loaded = false;

void loadWifi() {
  s_wifiN = 0;
  prefs.begin(NS, false);
  int n = prefs.getUChar(K_WIFI_N, 0);
  char key[8];
  for (int i = 0; i < n && i < DEV_MAX_WIFI; ++i) {
    snprintf(key, sizeof(key), "w%d", i);
    uint8_t buf[WIFI_REC];
    size_t got = prefs.getBytesLength(key);
    if (got != WIFI_REC) continue;
    if (prefs.getBytes(key, buf, WIFI_REC) != WIFI_REC) continue;
    memcpy(s_wifi[s_wifiN].ssid, buf, 33);
    memcpy(s_wifi[s_wifiN].pass, buf + 33, 65);
    s_wifi[s_wifiN].ssid[32] = 0;
    s_wifi[s_wifiN].pass[64] = 0;
    if (s_wifi[s_wifiN].ssid[0]) ++s_wifiN;
  }
  prefs.end();
}

void flushWifi() {
  prefs.begin(NS, false);
  prefs.putUChar(K_WIFI_N, (uint8_t)s_wifiN);
  char key[8];
  for (int i = 0; i < s_wifiN; ++i) {
    snprintf(key, sizeof(key), "w%d", i);
    uint8_t buf[WIFI_REC];
    memset(buf, 0, sizeof(buf));
    memcpy(buf, s_wifi[i].ssid, 32);
    memcpy(buf + 33, s_wifi[i].pass, 64);
    prefs.putBytes(key, buf, WIFI_REC);
  }
  // 清掉多余旧键，避免删除后残留
  for (int i = s_wifiN; i < DEV_MAX_WIFI; ++i) {
    snprintf(key, sizeof(key), "w%d", i);
    prefs.remove(key);
  }
  prefs.end();
}
}  // namespace

DeviceSettings g_settings;

void DeviceSettings::begin() {
  prefs.begin(NS, false);
  // 首次开机这些键都不存在，先 isKey 判断，避免底层刷 nvs_get_str NOT_FOUND
  String nm = prefs.isKey(K_NAME) ? prefs.getString(K_NAME, "") : String();
  String pn = prefs.isKey(K_PIN) ? prefs.getString(K_PIN, "") : String();
  s_air = prefs.getBool(K_AIR, false);
  s_bright = prefs.getUChar(K_BRIGHT, 100);
  s_msgview = prefs.getUChar(K_MSGVIEW, 0);
  prefs.end();
  if (nm.length()) {
    strncpy(s_name, nm.c_str(), sizeof(s_name) - 1);
  } else {
    strncpy(s_name, LC_DEVICE_NAME_DEFAULT, sizeof(s_name) - 1);
  }
  if (pn.length() == 4) strncpy(s_pin, pn.c_str(), 4);
  if (s_bright < 10) s_bright = 10;
  if (s_bright > 100) s_bright = 100;
  loadWifi();
  s_loaded = true;
}

const char* DeviceSettings::deviceName() {
  if (!s_name[0]) strncpy(s_name, LC_DEVICE_NAME_DEFAULT, sizeof(s_name) - 1);
  return s_name;
}

bool DeviceSettings::setDeviceName(const char* name) {
  if (!name || !name[0]) return false;
  size_t len = strlen(name);
  if (len > 24) return false;
  strncpy(s_name, name, sizeof(s_name) - 1);
  s_name[sizeof(s_name) - 1] = 0;
  prefs.begin(NS, false);
  prefs.putString(K_NAME, s_name);
  prefs.end();
  return true;
}

bool DeviceSettings::pinEnabled() { return s_pin[0] != 0; }
const char* DeviceSettings::pin() { return s_pin; }

bool DeviceSettings::setPin(const char* p4) {
  if (!p4 || strlen(p4) != 4) return false;
  for (int i = 0; i < 4; ++i) {
    if (p4[i] < '0' || p4[i] > '9') return false;
  }
  strncpy(s_pin, p4, 4);
  s_pin[4] = 0;
  prefs.begin(NS, false);
  prefs.putString(K_PIN, s_pin);
  prefs.end();
  return true;
}

void DeviceSettings::clearPin() {
  s_pin[0] = 0;
  prefs.begin(NS, false);
  prefs.remove(K_PIN);
  prefs.end();
}

bool DeviceSettings::checkPin(const char* p4) {
  if (!pinEnabled()) return true;
  return p4 && strcmp(p4, s_pin) == 0;
}

bool DeviceSettings::airplane() { return s_air; }

void DeviceSettings::setAirplane(bool on) {
  s_air = on;
  prefs.begin(NS, false);
  prefs.putBool(K_AIR, s_air);
  prefs.end();
}

uint8_t DeviceSettings::brightness() { return s_bright; }
void DeviceSettings::setBrightness(uint8_t percent) {
  if (percent < 10) percent = 10;
  if (percent > 100) percent = 100;
  s_bright = percent;
  prefs.begin(NS, false);
  prefs.putUChar(K_BRIGHT, s_bright);
  prefs.end();
}

uint8_t DeviceSettings::msgView() { return s_msgview; }

void DeviceSettings::setMsgView(uint8_t mode) {
  s_msgview = (mode == 0) ? 0 : 1;
  prefs.begin(NS, false);
  prefs.putUChar(K_MSGVIEW, s_msgview);
  prefs.end();
}

int DeviceSettings::wifiCount() { return s_wifiN; }

const SavedWifi* DeviceSettings::wifiAt(int idx) {
  if (idx < 0 || idx >= s_wifiN) return nullptr;
  return &s_wifi[idx];
}

int DeviceSettings::wifiIndexBySsid(const char* ssid) {
  if (!ssid) return -1;
  for (int i = 0; i < s_wifiN; ++i) {
    if (strcmp(s_wifi[i].ssid, ssid) == 0) return i;
  }
  return -1;
}

bool DeviceSettings::saveWifi(const char* ssid, const char* pass) {
  if (!ssid || !ssid[0]) return false;
  int idx = wifiIndexBySsid(ssid);
  if (idx < 0) {
    if (s_wifiN >= DEV_MAX_WIFI) {
      // 满了：最旧的一条（列表尾）让位
      s_wifiN = DEV_MAX_WIFI - 1;
      idx = s_wifiN;
    } else {
      idx = s_wifiN++;
    }
  }
  // 置顶：把目标条移到 0，其余顺延
  SavedWifi tmp;
  memset(&tmp, 0, sizeof(tmp));
  strncpy(tmp.ssid, ssid, 32);
  strncpy(tmp.pass, pass ? pass : "", 64);
  for (int i = idx; i > 0; --i) s_wifi[i] = s_wifi[i - 1];
  s_wifi[0] = tmp;
  flushWifi();
  return true;
}

bool DeviceSettings::forgetWifi(const char* ssid) {
  int idx = wifiIndexBySsid(ssid);
  if (idx < 0) return false;
  return forgetWifiAt(idx);
}

bool DeviceSettings::forgetWifiAt(int idx) {
  if (idx < 0 || idx >= s_wifiN) return false;
  for (int i = idx; i < s_wifiN - 1; ++i) s_wifi[i] = s_wifi[i + 1];
  --s_wifiN;
  memset(&s_wifi[s_wifiN], 0, sizeof(SavedWifi));
  flushWifi();
  return true;
}
