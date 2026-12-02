#include "HttpSession.h"

#include <string.h>

namespace {
int readLine(WiFiClientSecure& c, char* buf, int maxLen, uint32_t timeoutMs) {
  int n = 0;
  uint32_t start = millis();
  while (true) {
    if (!c.available()) {
      if (!c.connected()) return -1;
      if (millis() - start > timeoutMs) return -1;
      delay(1);
      continue;
    }
    int ch = c.read();
    if (ch < 0) return -1;
    if (ch == '\n') {
      if (n > 0 && buf[n - 1] == '\r') --n;
      buf[n] = 0;
      return n;
    }
    if (n < maxLen - 1) buf[n++] = (char)ch;
    start = millis();
  }
}
}  // namespace

bool HttpSession::begin(const char* host, uint16_t port, bool insecure) {
  _host = host;
  _port = port;
  _insecure = insecure;
  _client.setTimeout(LC_HTTP_TIMEOUT_MS / 1000);
#if defined(ESP32)
  _client.setHandshakeTimeout(LC_HTTP_TIMEOUT_MS / 1000);
#endif
  if (insecure) {
    _client.setInsecure();  // 见 config.h 的说明：默认不校验证书
  }
  return true;
}

void HttpSession::setError(const char* e) {
  strncpy(_err, e, sizeof(_err) - 1);
  _err[sizeof(_err) - 1] = 0;
}

bool HttpSession::ensureConnection() {
  if (_connected && _client.connected()) return true;
  _client.stop();
  _connected = false;
  LOGF("[HTTP] 连接 https://%s:%u ...\n", _host, _port);
  if (_client.connect(_host, _port)) {
    _connected = true;
    return true;
  }
  setError("TCP/TLS 连接失败");
  LOGLN("[HTTP] 连接失败");
  return false;
}

void HttpSession::close() {
  _client.stop();
  _connected = false;
}

void HttpSession::setCookie(const char* cookie) {
  if (!cookie) {
    clearCookie();
    return;
  }
  strncpy(_cookie, cookie, sizeof(_cookie) - 1);
  _cookie[sizeof(_cookie) - 1] = 0;
}

int HttpSession::request(const char* method, const char* path, const char* jsonBody,
                         bool keepAlive) {
  _err[0] = 0;
  _status = 0;
  _contentLen = -1;
  _chunked = false;

  for (int attempt = 0; attempt < 2; ++attempt) {
    if (!ensureConnection()) return -1;

    _counter.resetCount();
    _consumedBefore = 0;

    size_t bodyLen = jsonBody ? strlen(jsonBody) : 0;
    _client.printf("%s %s HTTP/1.1\r\n", method, path);
    _client.printf("Host: %s\r\n", _host);
    _client.printf("User-Agent: %s/%s\r\n", LC_FW_NAME, LC_FW_VERSION);
    _client.print("Accept: application/json\r\n");
    _client.print("Accept-Encoding: identity\r\n");
    if (bodyLen) {
      _client.print("Content-Type: application/json\r\n");
      _client.printf("Content-Length: %u\r\n", (unsigned)bodyLen);
    }
    if (_cookie[0]) _client.printf("Cookie: %s\r\n", _cookie);
    _client.printf("Connection: %s\r\n\r\n", keepAlive ? "keep-alive" : "close");
    if (bodyLen) _client.write((const uint8_t*)jsonBody, bodyLen);

    if (!readHeaders()) {
      setError("读取响应头部失败");
      close();
      if (attempt == 0) continue;  // 重连一次再试
      return -1;
    }
    ++_requests;
    return _status;
  }
  return -1;
}

bool HttpSession::readHeaders() {
  char line[256];
  int n = readLine(_client, line, sizeof(line), LC_HTTP_TIMEOUT_MS);
  if (n <= 0) return false;
  // 形如：HTTP/1.1 200 OK
  const char* sp = strchr(line, ' ');
  _status = sp ? atoi(sp + 1) : 0;
  if (_status <= 0) return false;

  while (true) {
    n = readLine(_client, line, sizeof(line), LC_HTTP_TIMEOUT_MS);
    if (n < 0) return false;
    if (n == 0) break;  // 空行结束
    const char* colon = strchr(line, ':');
    if (!colon) continue;
    int nameLen = (int)(colon - line);
    const char* val = colon + 1;
    while (*val == ' ') ++val;

    auto ieq = [nameLen](const char* a, const char* b) {
      for (int i = 0; i < nameLen; ++i) {
        char ca = (char)tolower((unsigned char)a[i]);
        char cb = (char)tolower((unsigned char)b[i]);
        if (cb == 0 || ca != cb) return false;
      }
      return b[nameLen] == 0;
    };

    if (ieq(line, "content-length")) {
      _contentLen = atoi(val);
    } else if (ieq(line, "transfer-encoding")) {
      if (strstr(val, "chunked")) _chunked = true;
    } else if (ieq(line, "set-cookie")) {
      // 只认本站的会话 Cookie
      const char* key = "lchat_session=";
      const char* p = strstr(val, key);
      if (p) {
        p += strlen(key);
        int len = 0;
        while (p[len] && p[len] != ';' && len < (int)sizeof(_cookie) - 1) ++len;
        memcpy(_cookie, key, strlen(key));
        memcpy(_cookie + strlen(key), p, len);
        _cookie[strlen(key) + len] = 0;
        LOGF("[HTTP] 取得会话 Cookie (%d 字节)\n", (int)(strlen(key) + len));
      }
    }
  }
  return true;
}

void HttpSession::finish() {
  if (!_connected) return;
  int64_t consumed = _counter.consumed();
  if (_chunked) {
    // 分块编码无法精确对齐，读完即关，牺牲一次长连接换取正确性
    while (_client.available()) _client.read();
    close();
    return;
  }
  if (_contentLen >= 0) {
    int64_t remain = (int64_t)_contentLen - consumed;
    uint32_t start = millis();
    while (remain > 0 && millis() - start < 3000) {
      if (_client.available()) {
        _client.read();
        --remain;
        start = millis();
      } else if (!_client.connected()) {
        close();
        return;
      } else {
        delay(1);
      }
    }
    if (remain > 0) close();
  }
}
