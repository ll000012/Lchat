// ============================================================================
//  LChatClient.h  —  现有 LChat 服务的设备端客户端
//
//  对接的是网站现有接口（public/_worker.js），不新建账号体系、不建独立数据库：
//    POST /api/login                          登录换取会话 Cookie
//    GET  /api/me                             校验令牌 / 取昵称
//    GET  /api/conversations                  会话列表（含未读数、最后一条）
//    GET  /api/conversations/{id}/messages    历史记录（limit / before）
//    GET  /api/sync?conversationId=&after=    轮询增量（会话列表 + 新消息）
//    POST /api/conversations/{id}/messages    发消息（带 clientId 幂等）
//    POST /api/conversations/{id}/read        上报已读
//    POST /api/conversations/direct           用好友 id 建私聊
//    GET  /api/friends                        好友列表
//    POST /api/logout                         撤销本设备令牌
// ============================================================================
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>

#include "AuthManager.h"
#include "HttpSession.h"
#include "config.h"

struct ConversationInfo {
  int32_t id = 0;
  uint8_t type = 0;  // 0=私聊 1=群聊
  uint16_t unread = 0;
  uint32_t lastAt = 0;
  int32_t lastMsgId = 0;
  uint8_t memberCount = 0;
  char title[CONV_TITLE_MAX] = {0};
  char preview[CONV_PREVIEW_MAX] = {0};
};

struct MessageInfo {
  int32_t id = 0;
  bool mine = false;
  bool recalled = false;
  bool system = false;
  uint32_t ts = 0;
  char sender[MSG_SENDER_MAX] = {0};
  char body[MSG_BODY_MAX] = {0};
};

struct FriendInfo {
  int32_t id = 0;
  char nickname[MSG_SENDER_MAX] = {0};
  char remark[MSG_SENDER_MAX] = {0};
  char qqId[12] = {0};
};

// 好友申请（GET /api/friend-requests）
struct FriendReqInfo {
  int32_t id = 0;
  int32_t fromId = 0;
  char nickname[MSG_SENDER_MAX] = {0};
  char qqId[12] = {0};
  char message[52] = {0};
  char status[12] = {0};
};

// 搜人结果（GET /api/users/search?q=）
struct UserHit {
  int32_t id = 0;
  char qqId[12] = {0};
  char nickname[MSG_SENDER_MAX] = {0};
};

// 朋友圈一条（GET /api/moments）
struct MomentInfo {
  int32_t id = 0;
  int32_t authorId = 0;
  char author[MSG_SENDER_MAX] = {0};
  char body[96] = {0};
  uint32_t createdAt = 0;
  uint16_t likeCount = 0;
  uint16_t commentCount = 0;
  bool liked = false;
};

class LChatClient {
 public:
  enum Err : uint8_t {
    ERR_NONE = 0,
    ERR_NET,
    ERR_AUTH,
    ERR_SERVER,
    ERR_BANNED,
    ERR_PARAM
  };

  void begin(HttpSession* http, AuthManager* auth) {
    _http = http;
    _auth = auth;
  }

  // ---- 认证 ----
  bool login(const char* qqId, const char* password);
  bool logout();
  bool fetchMe();

  // ---- 数据 ----
  bool fetchConversations();
  bool fetchFriends();
  bool openConversation(int32_t convId);
  bool closeConversation();
  bool poll();  // 3 秒一次：切换会话则拉历史，否则拉增量
  bool sendText(const char* utf8);
  bool markRead();
  bool openDirectWithFriend(int32_t friendId);

  // ---- 网站其余功能（与网页端同一套接口）----
  bool searchUsers(const char* keyword);                 // GET  /api/users/search
  bool requestFriend(const char* qqId, const char* msg);  // POST /api/friend-requests
  bool fetchFriendRequests();                            // GET  /api/friend-requests
  bool createGroup(const char* name, const int32_t* ids, int n);  // POST /api/conversations/group
  bool fetchMoments(int before);                         // GET  /api/moments
  bool likeMoment(int32_t id);                           // POST /api/moments/{id}/like
  bool postMoment(const char* text);                     // POST /api/moments
  bool updateNickname(const char* nick);                 // PATCH /api/me

  int requestCount() const { return _reqCount; }
  const FriendReqInfo* request_(int i) const {
    return (i >= 0 && i < _reqCount) ? &_reqs[i] : nullptr;
  }
  int userHitCount() const { return _hitCount; }
  const UserHit* userHit(int i) const { return (i >= 0 && i < _hitCount) ? &_hits[i] : nullptr; }
  int momentCount() const { return _momentCount; }
  const MomentInfo* moment(int i) const {
    return (i >= 0 && i < _momentCount) ? &_moments[i] : nullptr;
  }

  // ---- 结果访问 ----
  int conversationCount() const { return _convCount; }
  const ConversationInfo* conversation(int i) const {
    return (i >= 0 && i < _convCount) ? &_convs[i] : nullptr;
  }
  const ConversationInfo* findConversation(int32_t id) const;

  int friendCount() const { return _friendCount; }
  const FriendInfo* friend_(int i) const { return (i >= 0 && i < _friendCount) ? &_friends[i] : nullptr; }

  int messageCount() const { return _msgCount; }
  const MessageInfo* message(int i) const { return (i >= 0 && i < _msgCount) ? &_msgs[i] : nullptr; }

  int32_t openConvId() const { return _openConv; }
  int32_t lastMessageId() const { return _lastMsgId; }
  int totalUnread() const;
  int unreadOf(int32_t convId) const;
  bool online() const { return _lastStatus == 200 || _lastStatus == 201; }

  Err error() const { return _err; }
  const char* errorText() const { return _errText; }
  int lastHttpStatus() const { return _lastStatus; }
  uint32_t sentCount() const { return _sentCount; }

 private:
  bool requestAndParse(const char* method, const char* path, JsonDocument* reqBody,
                       const JsonDocument* filter, JsonDocument& out);
  void setErr(Err e, const char* text);
  void appendMessage(const MessageInfo& m);
  bool refreshConversations(JsonDocument& doc);
  int32_t nextClientSeed();

  HttpSession* _http = nullptr;
  AuthManager* _auth = nullptr;

  ConversationInfo _convs[MAX_CONVERSATIONS];
  int _convCount = 0;

  FriendInfo _friends[MAX_CONVERSATIONS];
  int _friendCount = 0;

  MessageInfo _msgs[MAX_MESSAGES];
  int _msgCount = 0;

  static const int MAX_REQS = 8;
  FriendReqInfo _reqs[MAX_REQS];
  int _reqCount = 0;

  static const int MAX_HITS = 6;
  UserHit _hits[MAX_HITS];
  int _hitCount = 0;

  static const int MAX_MOMENTS = 12;
  MomentInfo _moments[MAX_MOMENTS];
  int _momentCount = 0;

  int32_t _openConv = 0;
  int32_t _lastMsgId = 0;

  int _lastStatus = 0;
  Err _err = ERR_NONE;
  char _errText[64] = {0};
  uint32_t _sentCount = 0;
  uint32_t _seed = 0;
};
