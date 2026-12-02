#include "LChatClient.h"

#include <string.h>

void LChatClient::setErr(Err e, const char* text) {
  _err = e;
  if (text) {
    strncpy(_errText, text, sizeof(_errText) - 1);
    _errText[sizeof(_errText) - 1] = 0;
  } else {
    _errText[0] = 0;
  }
  if (text) LOGF("[API] %s (status=%d)\n", text, _lastStatus);
}

bool LChatClient::requestAndParse(const char* method, const char* path, JsonDocument* reqBody,
                                  const JsonDocument* filter, JsonDocument& out) {
  if (!_http) return false;
  char payload[720];
  const char* body = nullptr;
  if (reqBody) {
    size_t n = serializeJson(*reqBody, payload, sizeof(payload));
    if (n == 0) {
      setErr(ERR_PARAM, "请求体序列化失败");
      return false;
    }
    body = payload;
  }
  int st = _http->request(method, path, body);
  _lastStatus = st;
  if (st <= 0) {
    setErr(ERR_NET, _http->lastError());
    return false;
  }
  DeserializationError e;
  if (filter && !filter->isNull()) {
    e = deserializeJson(out, _http->body(), DeserializationOption::Filter(*filter));
  } else {
    e = deserializeJson(out, _http->body());
  }
  _http->finish();
  if (e) {
    LOGF("[API] JSON 解析失败：%s (status=%d)\n", e.c_str(), st);
    setErr(ERR_SERVER, "响应不是有效 JSON");
    return false;
  }
  if (st >= 400 || !(out["ok"] | false)) {
    const char* msg = out["error"] | "请求失败";
    if (st == 401) {
      setErr(ERR_AUTH, msg);
    } else if (st == 403 && strstr(msg, "封禁")) {
      setErr(ERR_BANNED, msg);
    } else {
      setErr(ERR_SERVER, msg);
    }
    return false;
  }
  _err = ERR_NONE;
  return true;
}

bool LChatClient::login(const char* qqId, const char* password) {
  JsonDocument req;
  req["qqId"] = qqId;
  req["password"] = password;
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["user"]["id"] = true;
  filter["user"]["qqId"] = true;
  filter["user"]["nickname"] = true;
  filter["user"]["role"] = true;
  filter["user"]["mustChangePassword"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", "/api/login", &req, &filter, doc)) return false;

  bool mustChange = doc["user"]["mustChangePassword"] | false;
  if (mustChange) {
    setErr(ERR_AUTH, "该账号需先在网页端修改初始密码");
    return false;
  }
  _auth->adopt(_http->cookie(), doc["user"]["id"] | 0, doc["user"]["qqId"] | "",
               doc["user"]["nickname"] | "", doc["user"]["role"] | "user");
  return true;
}

bool LChatClient::fetchMe() {
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["user"]["id"] = true;
  filter["user"]["qqId"] = true;
  filter["user"]["nickname"] = true;
  filter["user"]["role"] = true;
  JsonDocument doc;
  if (!requestAndParse("GET", "/api/me", nullptr, &filter, doc)) return false;
  _auth->adopt(_auth->cookie(), doc["user"]["id"] | 0, doc["user"]["qqId"] | "",
               doc["user"]["nickname"] | "", doc["user"]["role"] | "user");
  return true;
}

bool LChatClient::logout() {
  char dummy[8] = {0};
  (void)dummy;
  JsonDocument req;
  JsonDocument filter;
  filter["ok"] = true;
  JsonDocument doc;
  bool ok = requestAndParse("POST", "/api/logout", &req, &filter, doc);
  _auth->clearLocal();
  _http->clearCookie();
  _convCount = 0;
  _friendCount = 0;
  _msgCount = 0;
  _openConv = 0;
  _lastMsgId = 0;
  return ok;
}

bool LChatClient::refreshConversations(JsonDocument& doc) {
  // 聊天页轮询只返回 messages（服务端跳过整份会话列表查询），此时保留已有列表，不要清空
  if (!doc["conversations"].is<JsonArray>()) return _convCount > 0;
  _convCount = 0;
  JsonArray arr = doc["conversations"].as<JsonArray>();
  for (JsonObject c : arr) {
    if (_convCount >= MAX_CONVERSATIONS) break;
    ConversationInfo& out = _convs[_convCount];
    out.id = c["id"] | 0;
    out.type = (strcmp(c["type"] | "direct", "group") == 0) ? 1 : 0;
    const char* title = c["title"] | "";
    strncpy(out.title, title, sizeof(out.title) - 1);
    out.title[sizeof(out.title) - 1] = 0;
    out.unread = (uint16_t)(c["unread"] | 0);
    uint64_t lastAt = c["lastAt"] | (uint64_t)0;
    out.lastAt = (uint32_t)(lastAt / 1000);
    out.lastMsgId = c["lastMessage"]["id"] | 0;
    out.memberCount = (uint8_t)(c["memberCount"] | 0);
    const char* prev = c["lastMessage"]["body"] | "";
    strncpy(out.preview, prev, sizeof(out.preview) - 1);
    out.preview[sizeof(out.preview) - 1] = 0;
    ++_convCount;
  }
  return _convCount > 0;
}

bool LChatClient::fetchConversations() {
  static const char* kFilterJson =
      "{\"ok\":true,\"error\":true,\"conversations\":[{\"id\":true,\"type\":true,"
      "\"title\":true,\"unread\":true,\"lastAt\":true,\"memberCount\":true,"
      "\"lastMessage\":{\"id\":true,\"body\":true}}]}";
  JsonDocument filter;
  deserializeJson(filter, kFilterJson);
  JsonDocument doc;
  if (!requestAndParse("GET", "/api/conversations", nullptr, &filter, doc)) return false;
  return refreshConversations(doc);
}

bool LChatClient::fetchFriends() {
  static const char* kFilterJson =
      "{\"ok\":true,\"error\":true,\"friends\":[{\"id\":true,\"qqId\":true,"
      "\"nickname\":true,\"remark\":true}]}";
  JsonDocument filter;
  deserializeJson(filter, kFilterJson);
  JsonDocument doc;
  if (!requestAndParse("GET", "/api/friends", nullptr, &filter, doc)) return false;
  _friendCount = 0;
  for (JsonObject f : doc["friends"].as<JsonArray>()) {
    if (_friendCount >= MAX_CONVERSATIONS) break;
    FriendInfo& out = _friends[_friendCount];
    out.id = f["id"] | 0;
    const char* nick = f["nickname"] | "";
    const char* remark = f["remark"] | "";
    strncpy(out.nickname, nick, sizeof(out.nickname) - 1);
    strncpy(out.remark, remark, sizeof(out.remark) - 1);
    strncpy(out.qqId, f["qqId"] | "", sizeof(out.qqId) - 1);
    ++_friendCount;
  }
  return true;
}

void LChatClient::appendMessage(const MessageInfo& m) {
  if (m.id <= _lastMsgId) return;  // 去重：只接受比已知最大 id 更新的
  if (_msgCount >= MAX_MESSAGES) {
    memmove(&_msgs[0], &_msgs[1], sizeof(MessageInfo) * (MAX_MESSAGES - 1));
    --_msgCount;
  }
  _msgs[_msgCount++] = m;
  _lastMsgId = m.id;
}

bool LChatClient::openConversation(int32_t convId) {
  if (convId <= 0) return false;
  _openConv = convId;
  _msgCount = 0;
  _lastMsgId = 0;

  static const char* kFilterJson =
      "{\"ok\":true,\"error\":true,\"messages\":[{\"id\":true,\"conversationId\":true,"
      "\"kind\":true,\"body\":true,\"createdAt\":true,\"recalled\":true,"
      "\"sender\":{\"id\":true,\"nickname\":true}}]}";
  JsonDocument filter;
  deserializeJson(filter, kFilterJson);
  char path[80];
  snprintf(path, sizeof(path), "/api/conversations/%d/messages?limit=25", (int)convId);
  JsonDocument doc;
  if (!requestAndParse("GET", path, nullptr, &filter, doc)) return false;

  for (JsonObject m : doc["messages"].as<JsonArray>()) {
    MessageInfo mi;
    mi.id = m["id"] | 0;
    mi.mine = (m["sender"]["id"] | 0) == _auth->userId();
    mi.recalled = m["recalled"] | false;
    mi.system = strcmp(m["kind"] | "text", "system") == 0;
    uint64_t ts = m["createdAt"] | (uint64_t)0;
    mi.ts = (uint32_t)(ts / 1000);
    const char* nick = m["sender"]["nickname"] | "";
    strncpy(mi.sender, nick, sizeof(mi.sender) - 1);
    const char* body = m["body"] | "";
    strncpy(mi.body, body, sizeof(mi.body) - 1);
    if (_msgCount < MAX_MESSAGES) {
      _msgs[_msgCount++] = mi;
      if (mi.id > _lastMsgId) _lastMsgId = mi.id;
    }
  }
  return true;
}

bool LChatClient::closeConversation() {
  _openConv = 0;
  _msgCount = 0;
  _lastMsgId = 0;
  return true;
}

bool LChatClient::poll() {
  static const char* kFilterJson =
      "{\"ok\":true,\"error\":true,\"conversations\":[{\"id\":true,\"type\":true,"
      "\"title\":true,\"unread\":true,\"lastAt\":true,\"memberCount\":true,"
      "\"lastMessage\":{\"id\":true,\"body\":true}}],"
      "\"messages\":[{\"id\":true,\"conversationId\":true,\"kind\":true,\"body\":true,"
      "\"createdAt\":true,\"recalled\":true,\"sender\":{\"id\":true,\"nickname\":true}}]}";
  JsonDocument filter;
  deserializeJson(filter, kFilterJson);
  JsonDocument doc;

  if (_openConv > 0) {
    char path[96];
    snprintf(path, sizeof(path), "/api/sync?conversationId=%d&after=%d&slim=1", (int)_openConv,
             (int)_lastMsgId);
    if (!requestAndParse("GET", path, nullptr, &filter, doc)) return false;
  } else {
    // slim=1：让服务端只返回设备要的字段，跳过成员名单/好友申请/资料重置等额外查询
    if (!requestAndParse("GET", "/api/sync?slim=1", nullptr, &filter, doc)) return false;
  }

  refreshConversations(doc);

  for (JsonObject m : doc["messages"].as<JsonArray>()) {
    MessageInfo mi;
    mi.id = m["id"] | 0;
    mi.mine = (m["sender"]["id"] | 0) == _auth->userId();
    mi.recalled = m["recalled"] | false;
    mi.system = strcmp(m["kind"] | "text", "system") == 0;
    uint64_t ts = m["createdAt"] | (uint64_t)0;
    mi.ts = (uint32_t)(ts / 1000);
    const char* nick = m["sender"]["nickname"] | "";
    strncpy(mi.sender, nick, sizeof(mi.sender) - 1);
    const char* body = m["body"] | "";
    strncpy(mi.body, body, sizeof(mi.body) - 1);
    mi.body[sizeof(mi.body) - 1] = 0;
    mi.sender[sizeof(mi.sender) - 1] = 0;
    appendMessage(mi);
  }
  return true;
}

int32_t LChatClient::nextClientSeed() {
  ++_seed;
  return (int32_t)((millis() & 0x7FFFFF) << 4 | (_seed & 0xF));
}

bool LChatClient::sendText(const char* utf8) {
  if (_openConv <= 0) {
    setErr(ERR_PARAM, "还没有打开会话");
    return false;
  }
  if (!utf8 || !utf8[0]) {
    setErr(ERR_PARAM, "消息为空");
    return false;
  }
  char cid[32];
  snprintf(cid, sizeof(cid), "lcmini-%08x", (unsigned)nextClientSeed());
  JsonDocument req;
  req["body"] = utf8;
  req["clientId"] = cid;

  static const char* kFilterJson =
      "{\"ok\":true,\"error\":true,\"duplicate\":true,"
      "\"message\":{\"id\":true,\"conversationId\":true,\"kind\":true,\"body\":true,"
      "\"createdAt\":true,\"recalled\":true,\"sender\":{\"id\":true,\"nickname\":true}}}";
  JsonDocument filter;
  deserializeJson(filter, kFilterJson);
  char path[80];
  snprintf(path, sizeof(path), "/api/conversations/%d/messages", (int)_openConv);
  JsonDocument doc;
  if (!requestAndParse("POST", path, &req, &filter, doc)) return false;

  MessageInfo mi;
  mi.id = doc["message"]["id"] | 0;
  mi.mine = true;
  mi.recalled = false;
  mi.ts = (uint32_t)((doc["message"]["createdAt"] | (uint64_t)0) / 1000);
  strncpy(mi.sender, _auth->nickname(), sizeof(mi.sender) - 1);
  strncpy(mi.body, utf8, sizeof(mi.body) - 1);
  if (mi.id > 0) {
    appendMessage(mi);
  }
  ++_sentCount;
  LOGF("[API] 已发送消息 id=%d\n", (int)mi.id);
  return true;
}

bool LChatClient::markRead() {
  if (_openConv <= 0 || _lastMsgId <= 0) return false;
  JsonDocument req;
  req["messageId"] = _lastMsgId;
  JsonDocument filter;
  filter["ok"] = true;
  JsonDocument doc;
  char path[80];
  snprintf(path, sizeof(path), "/api/conversations/%d/read", (int)_openConv);
  bool ok = requestAndParse("POST", path, &req, &filter, doc);
  if (ok) {
    for (int i = 0; i < _convCount; ++i) {
      if (_convs[i].id == _openConv) _convs[i].unread = 0;
    }
  }
  return ok;
}

bool LChatClient::openDirectWithFriend(int32_t friendId) {
  JsonDocument req;
  req["userId"] = friendId;
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["conversationId"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", "/api/conversations/direct", &req, &filter, doc)) return false;
  int32_t cid = doc["conversationId"] | 0;
  if (cid <= 0) {
    setErr(ERR_SERVER, "没有返回会话 ID");
    return false;
  }
  if (!fetchConversations()) {
    // 拉列表失败也继续打开，历史消息仍然可用
  }
  return openConversation(cid);
}

const ConversationInfo* LChatClient::findConversation(int32_t id) const {
  for (int i = 0; i < _convCount; ++i) {
    if (_convs[i].id == id) return &_convs[i];
  }
  return nullptr;
}

int LChatClient::totalUnread() const {
  int sum = 0;
  for (int i = 0; i < _convCount; ++i) sum += _convs[i].unread;
  return sum;
}

int LChatClient::unreadOf(int32_t convId) const {
  const ConversationInfo* c = findConversation(convId);
  return c ? c->unread : 0;
}

/* ========================================================================== */
/*  网站其余功能（全部走 _worker.js 里已经注册的路由，不新增后端）            */
/* ========================================================================== */

namespace {
void copyStr(char* dst, size_t dstLen, const char* src) {
  if (!dst || dstLen == 0) return;
  if (!src) {
    dst[0] = 0;
    return;
  }
  strncpy(dst, src, dstLen - 1);
  dst[dstLen - 1] = 0;
}

// 只对查询参数做最小转义（UTF-8 原样保留，Worker 端能正确解码）
char hexDigit(unsigned v) { return (char)(v < 10 ? ('0' + v) : ('A' + (v - 10))); }

void urlEncode(const char* in, char* out, int outLen) {
  int k = 0;
  for (const char* p = in; p && *p && k < outLen - 4; ++p) {
    unsigned char c = (unsigned char)*p;
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
        c == '-' || c == '_' || c == '.' || c == '~') {
      out[k++] = (char)c;
    } else {
      out[k++] = '%';
      out[k++] = hexDigit(c >> 4);
      out[k++] = hexDigit(c & 0x0F);
    }
  }
  out[k] = 0;
}
}  // namespace

bool LChatClient::searchUsers(const char* keyword) {
  _hitCount = 0;
  if (!keyword || !keyword[0]) {
    setErr(ERR_PARAM, "请输入 L 号或昵称");
    return false;
  }
  char enc[96];
  urlEncode(keyword, enc, sizeof(enc));
  char path[128];
  snprintf(path, sizeof(path), "/api/users/search?q=%s", enc);

  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  JsonArray users = filter["users"].to<JsonArray>();
  JsonObject u0 = users.add<JsonObject>();
  u0["id"] = true;
  u0["qqId"] = true;
  u0["nickname"] = true;

  JsonDocument doc;
  if (!requestAndParse("GET", path, nullptr, &filter, doc)) return false;
  JsonArray arr = doc["users"].as<JsonArray>();
  for (JsonObject u : arr) {
    if (_hitCount >= MAX_HITS) break;
    UserHit& h = _hits[_hitCount++];
    h.id = u["id"] | 0;
    copyStr(h.qqId, sizeof(h.qqId), u["qqId"] | "");
    copyStr(h.nickname, sizeof(h.nickname), u["nickname"] | "");
  }
  if (_hitCount == 0) {
    setErr(ERR_SERVER, "没有找到匹配的用户");
    return false;
  }
  return true;
}

bool LChatClient::requestFriend(const char* qqId, const char* msg) {
  if (!qqId || !qqId[0]) {
    setErr(ERR_PARAM, "L 号为空");
    return false;
  }
  JsonDocument req;
  req["qqId"] = qqId;
  req["message"] = msg ? msg : "";
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["status"] = true;
  filter["message"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", "/api/friend-requests", &req, &filter, doc)) return false;
  const char* st = doc["status"] | "";
  if (strcmp(st, "accepted") == 0) {
    setErr(ERR_NONE, "对方也申请过你，已直接成为好友");
  } else {
    setErr(ERR_NONE, "好友申请已发送");
  }
  return true;
}

bool LChatClient::fetchFriendRequests() {
  _reqCount = 0;
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  JsonArray list = filter["requests"].to<JsonArray>();
  JsonObject r0 = list.add<JsonObject>();
  r0["id"] = true;
  r0["message"] = true;
  r0["status"] = true;
  r0["createdAt"] = true;
  r0["from"]["id"] = true;
  r0["from"]["qqId"] = true;
  r0["from"]["nickname"] = true;

  JsonDocument doc;
  if (!requestAndParse("GET", "/api/friend-requests", nullptr, &filter, doc)) return false;
  JsonArray arr = doc["requests"].as<JsonArray>();
  for (JsonObject r : arr) {
    if (_reqCount >= MAX_REQS) break;
    FriendReqInfo& o = _reqs[_reqCount++];
    o.id = r["id"] | 0;
    o.fromId = r["from"]["id"] | 0;
    copyStr(o.nickname, sizeof(o.nickname), r["from"]["nickname"] | "");
    copyStr(o.qqId, sizeof(o.qqId), r["from"]["qqId"] | "");
    copyStr(o.message, sizeof(o.message), r["message"] | "");
    copyStr(o.status, sizeof(o.status), r["status"] | "pending");
  }
  return true;
}

bool LChatClient::createGroup(const char* name, const int32_t* ids, int n) {
  if (!name || !name[0] || n <= 0) {
    setErr(ERR_PARAM, "群名/成员为空");
    return false;
  }
  JsonDocument req;
  req["name"] = name;
  JsonArray arr = req["memberIds"].to<JsonArray>();
  for (int i = 0; i < n; ++i) arr.add(ids[i]);
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["conversationId"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", "/api/conversations/group", &req, &filter, doc)) return false;
  setErr(ERR_NONE, "群聊已创建");
  int32_t cid = doc["conversationId"] | 0;
  if (cid > 0) {
    fetchConversations();
    return openConversation(cid);
  }
  return true;
}

bool LChatClient::fetchMoments(int before) {
  _momentCount = 0;
  char path[64];
  if (before > 0) snprintf(path, sizeof(path), "/api/moments?limit=10&before=%d", before);
  else snprintf(path, sizeof(path), "/api/moments?limit=10");

  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["hasMore"] = true;
  filter["nextBefore"] = true;
  JsonArray ms = filter["moments"].to<JsonArray>();
  JsonObject m0 = ms.add<JsonObject>();
  m0["id"] = true;
  m0["body"] = true;
  m0["createdAt"] = true;
  m0["likeCount"] = true;
  m0["commentCount"] = true;
  m0["liked"] = true;
  m0["author"]["id"] = true;
  m0["author"]["qqId"] = true;
  m0["author"]["nickname"] = true;

  JsonDocument doc;
  if (!requestAndParse("GET", path, nullptr, &filter, doc)) return false;
  JsonArray arr = doc["moments"].as<JsonArray>();
  for (JsonObject m : arr) {
    if (_momentCount >= MAX_MOMENTS) break;
    MomentInfo& o = _moments[_momentCount++];
    o.id = m["id"] | 0;
    o.authorId = m["author"]["id"] | 0;
    copyStr(o.author, sizeof(o.author), m["author"]["nickname"] | "");
    copyStr(o.body, sizeof(o.body), m["body"] | "");
    o.createdAt = (uint32_t)(m["createdAt"] | 0u);
    o.likeCount = (uint16_t)(m["likeCount"] | 0);
    o.commentCount = (uint16_t)(m["commentCount"] | 0);
    o.liked = m["liked"] | false;
  }
  return true;
}

bool LChatClient::likeMoment(int32_t id) {
  char path[56];
  snprintf(path, sizeof(path), "/api/moments/%d/like", (int)id);
  JsonDocument req;
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["liked"] = true;
  filter["likeCount"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", path, &req, &filter, doc)) return false;
  for (int i = 0; i < _momentCount; ++i) {
    if (_moments[i].id == id) {
      _moments[i].liked = doc["liked"] | false;
      _moments[i].likeCount = (uint16_t)(doc["likeCount"] | _moments[i].likeCount);
      break;
    }
  }
  return true;
}

bool LChatClient::postMoment(const char* text) {
  if (!text || !text[0]) {
    setErr(ERR_PARAM, "内容为空");
    return false;
  }
  JsonDocument req;
  req["body"] = text;
  req["visibility"] = "public";
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  JsonDocument doc;
  if (!requestAndParse("POST", "/api/moments", &req, &filter, doc)) return false;
  setErr(ERR_NONE, "已发布");
  return true;
}

bool LChatClient::updateNickname(const char* nick) {
  if (!nick || !nick[0]) {
    setErr(ERR_PARAM, "昵称为空");
    return false;
  }
  JsonDocument req;
  req["nickname"] = nick;
  JsonDocument filter;
  filter["ok"] = true;
  filter["error"] = true;
  filter["user"]["nickname"] = true;
  JsonDocument doc;
  if (!requestAndParse("PATCH", "/api/me", &req, &filter, doc)) return false;
  const char* nm = doc["user"]["nickname"] | "";
  if (nm[0]) _auth->adopt(_auth->cookie(), _auth->userId(), _auth->qqId(), nm, _auth->role());
  return true;
}

