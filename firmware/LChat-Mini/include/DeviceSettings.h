// ============================================================================
//  DeviceSettings.h  —  设备本地设置（NVS 持久化）
//
//  为什么单独一层：这些设置不属于「服务端账号」，是这台机器自己的状态：
//    设备名称（关于本机里可改）、设备密码（锁屏 PIN）、飞行模式、屏幕亮度、
//    已保存的 Wi-Fi 列表（可多个，支持添加/更换/删除）。
//  WiFiManager 只管连接状态机，列表读写都走这里，避免两个模块各自写 NVS。
// ============================================================================
#pragma once

#include <Arduino.h>

#define DEV_MAX_WIFI 6
#define DEV_NAME_MAX 32

struct SavedWifi {
  char ssid[33];
  char pass[65];
};

class DeviceSettings {
 public:
  void begin();

  // ---- 设备名 ----
  const char* deviceName();
  bool setDeviceName(const char* name);   // 1~24 字节

  // ---- 设备密码（4 位数字，空 = 未启用）----
  bool pinEnabled();
  const char* pin();
  bool setPin(const char* p4);
  void clearPin();
  bool checkPin(const char* p4);

  // ---- 飞行模式 ----
  bool airplane();
  void setAirplane(bool on);

  // ---- 亮度（10~100）----
  uint8_t brightness();
  void setBrightness(uint8_t percent);

  // ---- 消息显示方式 ----
  // 0 = 跑马灯（单行，选中行横向滚动）；1 = 自动换行（过长折到下一行）
  uint8_t msgView();
  void setMsgView(uint8_t mode);

  // ---- Wi-Fi 列表 ----
  int wifiCount();
  const SavedWifi* wifiAt(int idx);
  int wifiIndexBySsid(const char* ssid);
  // 保存（同 SSID 覆盖密码并置顶）；满了踢掉最旧的一条
  bool saveWifi(const char* ssid, const char* pass);
  bool forgetWifi(const char* ssid);
  bool forgetWifiAt(int idx);
};

extern DeviceSettings g_settings;
