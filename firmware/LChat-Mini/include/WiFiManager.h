// ============================================================================
//  WiFiManager.h  —  Wi-Fi 状态机（非阻塞）+ 扫描 + 多网络 + NTP 校时
//
//  扫描是异步的：scanStart() 立刻返回，loop() 里轮询，界面不会因此卡住。
//  已保存网络列表存在 DeviceSettings（NVS），支持连接/更换/删除。
//  飞行模式 = WiFi.mode(WIFI_OFF)，状态机暂停，退出时自动重连上次的 SSID。
// ============================================================================
#pragma once

#include <Arduino.h>
#include <WiFi.h>

#include "DeviceSettings.h"
#include "config.h"

#define WIFI_SCAN_MAX 16

class WiFiManager {
 public:
  enum State : uint8_t { ST_IDLE, ST_CONNECTING, ST_CONNECTED, ST_FAILED };

  bool begin();
  void loop();

  State state() const { return _state; }
  bool connected() const { return _state == ST_CONNECTED; }
  const char* statusText();
  int8_t rssi();
  IPAddress ip();
  const char* ssid() const { return _ssid; }
  bool hasCredentials() const { return _ssid[0] != 0; }

  // 连接（会写入 DeviceSettings 的列表并置顶）
  bool connectTo(const char* ssid, const char* pass);
  bool connectSaved(int idx);      // 用已保存的密码重连
  void forget();                   // 断开并清空“当前网络”
  bool forgetSavedAt(int idx);     // 删除一条已保存网络

  // ---- 扫描 ----
  bool scanStart();                // 异步开始，最多 WIFI_SCAN_MAX 条
  bool scanDone() const { return _scanDone; }
  bool takeScanDone();             // 读一次“刚扫完”事件并清标志（用于界面自动刷新）
  bool scanBusy() const { return _scanBusy; }
  int scanCount() const { return _scanN; }
  const char* scanSsid(int idx);
  int8_t scanRssi(int idx);
  bool scanSecure(int idx);

  // ---- 飞行模式 ----
  bool airplane() const { return _airplane; }
  void setAirplane(bool on);

  // 时间
  bool timeReady();
  void restartNtp();
  int hourNow();
  int minuteNow();
  void clockText(char* out, int outLen);  // "HH:MM"
  void dateText(char* out, int outLen);   // "MM/DD 周X"

 private:
  void startConnect();

  State _state = ST_IDLE;
  char _ssid[33] = {0};
  char _pass[65] = {0};
  uint32_t _tAttempt = 0;
  uint32_t _tNextRetry = 0;
  int _retry = 0;
  bool _ntpStarted = false;

  bool _airplane = false;
  bool _scanBusy = false;
  bool _scanDone = false;
  int _scanN = 0;
  int _scanRetry = 0;   // 一次扫不到时自动重扫的次数
  struct ScanEntry {
    char ssid[33];
    int8_t rssi;
    bool secure;
  };
  ScanEntry _scan[WIFI_SCAN_MAX];
};
