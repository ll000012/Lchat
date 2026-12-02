// ============================================================================
//  AuthManager.h  —  会话令牌管理（设备配对）
//
//  本站认证是 HttpOnly 会话 Cookie（`lchat_session=<32字节随机串>`），
//  服务端只存 token 的 SHA-256。设备的做法：
//    1. 用户在设备上输入一次 L 号 + 密码，走 /api/login 换取会话 Cookie
//    2. **密码不落盘、不进固件**，只在这一次登录的内存里存在
//    3. 令牌写进 NVS，后续请求直接带 Cookie
//    4. 撤销：设备「退出登录」走 /api/logout 删除服务端会话；
//       或在网页端修改密码，服务端会删除该用户其它所有会话（见 worker 1197 行）
// ============================================================================
#pragma once

#include <Arduino.h>

#include "config.h"

class HttpSession;

class AuthManager {
 public:
  bool begin();

  bool hasSession() const { return _cookie[0] != 0; }
  const char* cookie() const { return _cookie; }

  // 登录成功后由 LChatClient 调用
  void adopt(const char* cookie, int32_t userId, const char* qqId, const char* nickname,
             const char* role);
  // 服务端 401 时调用：只清本地，不发网络请求
  void clearLocal();

  int32_t userId() const { return _userId; }
  const char* qqId() const { return _qqId; }
  const char* nickname() const { return _nickname; }
  const char* role() const { return _role; }
  bool isDeveloper() const { return strcmp(_role, "developer") == 0; }

 private:
  char _cookie[96] = {0};
  int32_t _userId = 0;
  char _qqId[12] = {0};
  char _nickname[24] = {0};
  char _role[12] = {0};
};
