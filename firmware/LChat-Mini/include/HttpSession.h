// ============================================================================
//  HttpSession.h  —  轻量 HTTPS 客户端（手动 HTTP/1.1 + 长连接）
//
//  为什么不直接用 HTTPClient：
//    · 需要自己管 Cookie（本站用 HttpOnly 会话 Cookie，不是 Bearer Token）
//    · 需要在 LittleFS 之外的 RAM 里流式解析 JSON（响应可达几十 KB）
//    · 需要长连接，避免每 3 秒重做一次 TLS 握手
//  因此这里直接写请求行/头部，读状态行/头部，body 交给调用方流式解析。
// ============================================================================
#pragma once

#include <Arduino.h>
#include <WiFiClientSecure.h>

#include "config.h"

// 记录“已经从 socket 读走多少字节”，用于 keep-alive 前把剩余 body 丢掉
class CountStream : public Stream {
 public:
  explicit CountStream(Client& c) : _c(c) {}
  int available() override { return _c.available(); }
  int read() override {
    int v = _c.read();
    if (v >= 0) ++_n;
    return v;
  }
  int peek() override { return _c.peek(); }
  void flush() override {}
  size_t write(uint8_t) override { return 0; }
  size_t write(const uint8_t*, size_t) override { return 0; }
  int64_t consumed() const { return _n; }
  void resetCount() { _n = 0; }
  void skip(int64_t n) { _n += n; }

 private:
  Client& _c;
  int64_t _n = 0;
};

class HttpSession {
 public:
  bool begin(const char* host, uint16_t port = LC_DEFAULT_PORT, bool insecure = true);
  void setHost(const char* host) { _host = host; }
  const char* host() const { return _host; }

  // 发起请求，body 可为 nullptr。返回 HTTP 状态码；<0 表示网络失败。
  int request(const char* method, const char* path, const char* jsonBody = nullptr,
              bool keepAlive = true);

  int status() const { return _status; }
  int contentLength() const { return _contentLen; }
  bool chunked() const { return _chunked; }

  // body 流：配合 ArduinoJson 的 deserializeJson(doc, stream, filter) 使用
  Stream& body() { return _counter; }

  // 读完之后调用：把没读走的字节丢掉，保持连接可复用
  void finish();
  void close();

  void setCookie(const char* cookie);
  const char* cookie() const { return _cookie; }
  void clearCookie() { _cookie[0] = 0; }

  const char* lastError() const { return _err; }
  int lastStatus() const { return _status; }
  uint32_t requestCount() const { return _requests; }

 private:
  bool ensureConnection();
  bool readHeaders();
  void setError(const char* e);

  WiFiClientSecure _client;
  CountStream _counter{_client};
  const char* _host = LC_DEFAULT_HOST;
  uint16_t _port = LC_DEFAULT_PORT;
  bool _insecure = true;
  bool _connected = false;
  bool _chunked = false;
  int _status = 0;
  int _contentLen = -1;
  int64_t _consumedBefore = 0;
  char _cookie[96] = {0};
  char _err[64] = {0};
  uint32_t _requests = 0;
};
