#include "AuthManager.h"

#include <Preferences.h>
#include <string.h>

bool AuthManager::begin() {
  Preferences p;
  p.begin("lchat", false);
  String ck = p.getString("cookie", "");
  String qq = p.getString("qqid", "");
  String nick = p.getString("nick", "");
  String role = p.getString("role", "");
  _userId = p.getInt("uid", 0);
  p.end();

  if (ck.length()) strncpy(_cookie, ck.c_str(), sizeof(_cookie) - 1);
  if (qq.length()) strncpy(_qqId, qq.c_str(), sizeof(_qqId) - 1);
  if (nick.length()) strncpy(_nickname, nick.c_str(), sizeof(_nickname) - 1);
  if (role.length()) strncpy(_role, role.c_str(), sizeof(_role) - 1);
  LOGF("[AUTH] 本地令牌：%s (L号=%s, uid=%d)\n", _cookie[0] ? "已保存" : "无", _qqId, _userId);
  return true;
}

void AuthManager::adopt(const char* cookie, int32_t userId, const char* qqId,
                        const char* nickname, const char* role) {
  strncpy(_cookie, cookie, sizeof(_cookie) - 1);
  _cookie[sizeof(_cookie) - 1] = 0;
  _userId = userId;
  strncpy(_qqId, qqId ? qqId : "", sizeof(_qqId) - 1);
  strncpy(_nickname, nickname ? nickname : "", sizeof(_nickname) - 1);
  strncpy(_role, role ? role : "user", sizeof(_role) - 1);

  Preferences p;
  p.begin("lchat", false);
  p.putString("cookie", _cookie);
  p.putString("qqid", _qqId);
  p.putString("nick", _nickname);
  p.putString("role", _role);
  p.putInt("uid", _userId);
  p.end();
  LOGF("[AUTH] 令牌已保存到 NVS（uid=%d）\n", _userId);
}

void AuthManager::clearLocal() {
  _cookie[0] = 0;
  _nickname[0] = 0;
  _qqId[0] = 0;
  _role[0] = 0;
  _userId = 0;
  Preferences p;
  p.begin("lchat", false);
  p.remove("cookie");
  p.remove("qqid");
  p.remove("nick");
  p.remove("role");
  p.remove("uid");
  p.end();
  LOGLN("[AUTH] 本地令牌已清除");
}
