#include "Browser.h"

#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ctype.h>
#include <string.h>

#include "FontRenderer.h"

namespace {
constexpr int LINES_PER_PAGE = 5;
constexpr int MAX_LINES = 900;

bool startsWith(const char* s, const char* p) { return strncmp(s, p, strlen(p)) == 0; }
}  // namespace

bool Browser::begin() {
  if (!_text) {
    _text = (char*)malloc(BROWSER_TEXT_MAX);
    _lines = (LineRef*)malloc(sizeof(LineRef) * MAX_LINES);
    if (!_text || !_lines) {
      if (_text) free(_text);
      if (_lines) free(_lines);
      _text = nullptr;
      _lines = nullptr;
      return false;
    }
  }
  _text[0] = 0;
  _lineN = 0;
  _linkN = 0;
  _page = 0;
  _histN = 0;
  _ok = false;
  snprintf(_title, sizeof(_title), "浏览器");
  snprintf(_url, sizeof(_url), "about:home");
  return true;
}

void Browser::end() {
  if (_text) {
    free(_text);
    _text = nullptr;
  }
  if (_lines) {
    free(_lines);
    _lines = nullptr;
  }
}

bool Browser::absoluteUrl(const char* base, const char* href, char* out, int outLen) {
  if (!href || !href[0]) return false;
  if (startsWith(href, "http://") || startsWith(href, "https://")) {
    strncpy(out, href, outLen - 1);
    out[outLen - 1] = 0;
    return true;
  }
  if (startsWith(href, "mailto:") || startsWith(href, "javascript:") || href[0] == '#') {
    return false;
  }
  if (!base || !strstr(base, "://")) return false;
  bool tls = startsWith(base, "https://");
  const char* p = strstr(base, "://");
  const char* hostEnd = strchr(p + 3, '/');
  int originLen = hostEnd ? (int)(hostEnd - base) : (int)strlen(base);

  if (startsWith(href, "//")) {
    snprintf(out, outLen, "%s:%s", tls ? "https" : "http", href);
    return true;
  }
  if (href[0] == '/') {
    snprintf(out, outLen, "%.*s%s", originLen, base, href);
    return true;
  }
  int dirLen = originLen;
  for (int i = (int)strlen(base) - 1; i > originLen; --i) {
    if (base[i] == '/') {
      dirLen = i + 1;
      break;
    }
  }
  snprintf(out, outLen, "%.*s%s", dirLen, base, href);
  return true;
}

bool Browser::open(const char* url) {
  if (!_text && !begin()) return false;
  if (!url || !url[0]) {
    snprintf(_err, sizeof(_err), "地址为空");
    _ok = false;
    return false;
  }
  char full[BROWSER_URL_MAX];
  if (startsWith(url, "http://") || startsWith(url, "https://")) {
    strncpy(full, url, sizeof(full) - 1);
    full[sizeof(full) - 1] = 0;
  } else {
    snprintf(full, sizeof(full), "https://%s", url);
  }
  if (!fetch(full)) return false;
  if (_url[0] && !startsWith(_url, "about:") && strcmp(_url, full) != 0) {
    if (_histN < BROWSER_HISTORY) {
      strncpy(_hist[_histN], _url, BROWSER_URL_MAX - 1);
      _hist[_histN][BROWSER_URL_MAX - 1] = 0;
      ++_histN;
    } else {
      for (int i = 0; i < BROWSER_HISTORY - 1; ++i) {
        strncpy(_hist[i], _hist[i + 1], BROWSER_URL_MAX - 1);
      }
      strncpy(_hist[BROWSER_HISTORY - 1], _url, BROWSER_URL_MAX - 1);
    }
  }
  strncpy(_url, full, sizeof(_url) - 1);
  _url[sizeof(_url) - 1] = 0;
  setPage(0);
  _linkPage = 0;
  _ok = true;
  return true;
}

bool Browser::reload() { return open(_url); }

bool Browser::back() {
  if (_histN <= 0) return false;
  char target[BROWSER_URL_MAX];
  strncpy(target, _hist[_histN - 1], BROWSER_URL_MAX - 1);
  target[BROWSER_URL_MAX - 1] = 0;
  _histN--;
  bool ok = open(target);
  _url[0] = 0;
  strncpy(_url, target, sizeof(_url) - 1);
  return ok;
}

bool Browser::openLink(int idx) {
  if (idx < 0 || idx >= _linkN) return false;
  return open(_links[idx].url);
}

bool Browser::fetch(const char* url) {
  _busy = true;
  _ok = false;
  _err[0] = 0;
  _lineN = 0;
  _linkN = 0;
  _text[0] = 0;
  snprintf(_title, sizeof(_title), "加载中…");

  char cur[BROWSER_URL_MAX];
  strncpy(cur, url, sizeof(cur) - 1);
  cur[sizeof(cur) - 1] = 0;

  for (int hop = 0; hop < 3; ++hop) {
    if (!(startsWith(cur, "http://") || startsWith(cur, "https://"))) break;
    bool tls = startsWith(cur, "https://");
    WiFiClientSecure sec;
    WiFiClient plain;
    HTTPClient http;
    http.setTimeout(8000);
    http.setConnectTimeout(6000);
    http.setUserAgent(
        "Mozilla/5.0 (Linux; LChat Mini) AppleWebKit/537.36 Chrome/120 Safari/537.36");
    http.addHeader("Accept", "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8");
    http.addHeader("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.6");
    http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
    int code = 0;
    if (tls) {
      sec.setInsecure();
      if (!http.begin(sec, cur)) {
        snprintf(_err, sizeof(_err), "HTTPS 初始化失败");
        _busy = false;
        return false;
      }
      code = http.GET();
    } else {
      if (!http.begin(plain, cur)) {
        snprintf(_err, sizeof(_err), "HTTP 初始化失败");
        _busy = false;
        return false;
      }
      code = http.GET();
    }

    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
      String loc = http.header("Location");
      http.end();
      if (!loc.length()) {
        snprintf(_err, sizeof(_err), "重定向缺 Location");
        _busy = false;
        return false;
      }
      char next[BROWSER_URL_MAX];
      if (!absoluteUrl(cur, loc.c_str(), next, sizeof(next))) {
        snprintf(_err, sizeof(_err), "重定向地址非法");
        _busy = false;
        return false;
      }
      strncpy(cur, next, sizeof(cur) - 1);
      continue;
    }
    if (code <= 0) {
      snprintf(_err, sizeof(_err), "连接失败(%d)", code);
      http.end();
      _busy = false;
      return false;
    }
    if (code >= 400) {
      snprintf(_err, sizeof(_err), "HTTP %d", code);
      http.end();
      _busy = false;
      return false;
    }

    String body = http.getString();
    http.end();
    int n = (int)body.length();
    if (n > BROWSER_TEXT_MAX - 1) n = BROWSER_TEXT_MAX - 1;
    if (n <= 0) {
      snprintf(_err, sizeof(_err), "空页面");
      _busy = false;
      return false;
    }
    memcpy(_text, body.c_str(), n);
    _text[n] = 0;
    extractTitle(_text);
    extractLinks(_text, cur);
    htmlToText(_text);
    buildLines();
    if (!_title[0]) {
      const char* p = strstr(cur, "://");
      const char* h = p ? p + 3 : cur;
      const char* e = strchr(h, '/');
      int len = e ? (int)(e - h) : (int)strlen(h);
      snprintf(_title, sizeof(_title), "%.*s", len, h);
    }
    _busy = false;
    _ok = true;
    return true;
  }
  snprintf(_err, sizeof(_err), "重定向过多");
  _busy = false;
  return false;
}

void Browser::extractTitle(char* html) {
  _title[0] = 0;
  char* t1 = strstr(html, "<title");
  if (!t1) return;
  char* t2 = strchr(t1, '>');
  if (!t2) return;
  char* t3 = strstr(t2, "</title");
  if (!t3) return;
  int len = (int)(t3 - t2 - 1);
  if (len <= 0 || len > 46) return;
  int k = 0;
  for (char* p = t2 + 1; p < t3 && k < 46; ++p) {
    if (*p == '\r' || *p == '\n' || *p == '\t') continue;
    _title[k++] = *p;
  }
  _title[k] = 0;
  decodeEntities(_title);
}

void Browser::decodeEntities(char* s) {
  struct Ent {
    const char* k;
    char v;
  };
  static const Ent kEnts[] = {
      {"&nbsp;", ' '}, {"&amp;", '&'},  {"&lt;", '<'},   {"&gt;", '>'},
      {"&quot;", '"'}, {"&#39;", '\''}, {"&apos;", '\''}, {"&mdash;", '-'},
      {"&ndash;", '-'}, {"&hellip;", '.'}, {"&middot;", '.'}, {"&times;", 'x'},
  };
  for (const Ent& e : kEnts) {
    char* p = s;
    int klen = (int)strlen(e.k);
    while ((p = strstr(p, e.k)) != nullptr) {
      *p = e.v;
      memmove(p + 1, p + klen, strlen(p + klen) + 1);
      ++p;
    }
  }
  // 数字实体 &#NNNN; —— 不查表，直接去掉（保留一个 '?' 更诚实）
  char* q = s;
  while ((q = strstr(q, "&#")) != nullptr) {
    char* semi = strchr(q, ';');
    if (!semi || semi - q > 8) {
      ++q;
      continue;
    }
    *q = '?';
    memmove(q + 1, semi + 1, strlen(semi + 1) + 1);
  }
}

void Browser::htmlToText(char* html) {
  char* r = html;
  char* w = html;
  bool inTag = false, inScript = false, inStyle = false;

  while (*r) {
    if (inScript) {
      if (strncmp(r, "</script", 8) == 0) inScript = false;
      ++r;
      continue;
    }
    if (inStyle) {
      if (strncmp(r, "</style", 7) == 0) inStyle = false;
      ++r;
      continue;
    }
    if (inTag) {
      if (*r == '>') inTag = false;
      ++r;
      continue;
    }
    if (*r == '<') {
      if (strncmp(r, "<script", 7) == 0) {
        inScript = true;
        ++r;
        continue;
      }
      if (strncmp(r, "<style", 6) == 0) {
        inStyle = true;
        ++r;
        continue;
      }
      static const char* kBlocks[] = {
          "<br", "<p", "</p", "<div", "</div", "<li", "</li", "<tr", "</tr",
          "<h1", "<h2", "<h3", "<h4", "<h5", "<h6", "</h",  "<ul", "</ul",
          "<table", "</table", "<section", "</section", "<article", "<article",
          "<header", "<footer", "<body", "</body", "<dd", "<dt", "<td", "</td",
      };
      bool isBlock = false;
      for (unsigned i = 0; i < sizeof(kBlocks) / sizeof(kBlocks[0]); ++i) {
        if (strncmp(r, kBlocks[i], strlen(kBlocks[i])) == 0) {
          isBlock = true;
          break;
        }
      }
      if (isBlock && w > html && *(w - 1) != '\n' && w < r) *w++ = '\n';
      inTag = true;
      ++r;
      continue;
    }
    char ch = *r;
    if (ch == '\r') {
      ++r;
      continue;
    }
    if (ch == '\n' || ch == '\t') ch = ' ';
    if (ch == ' ' && w > html && (*(w - 1) == ' ' || *(w - 1) == '\n')) {
      ++r;
      continue;
    }
    if (ch == ' ' && w == html) {
      ++r;
      continue;
    }
    if ((w - html) >= BROWSER_TEXT_MAX - 4) break;
    *w++ = ch;
    ++r;
  }
  *w = 0;
  decodeEntities(html);
}

void Browser::extractLinks(char* html, const char* baseUrl) {
  _linkN = 0;
  char* p = html;
  while ((p = strstr(p, "<a")) && _linkN < BROWSER_LINKS_MAX) {
    char* href = strstr(p, "href=");
    char* tagEnd = strchr(p, '>');
    if (!href || (tagEnd && href > tagEnd)) {
      p += 2;
      continue;
    }
    char quote = '"';
    int vs = 5;
    if (href[5] == '\'' || href[5] == '"') {
      quote = href[5];
      vs = 6;
    }
    char* valStart = href + vs;
    char* valEnd = strchr(valStart, quote);
    if (!valEnd) {
      p += 2;
      continue;
    }
    char raw[BROWSER_LINK_URL];
    int n = (int)(valEnd - valStart);
    if (n > BROWSER_LINK_URL - 1) n = BROWSER_LINK_URL - 1;
    memcpy(raw, valStart, n);
    raw[n] = 0;
    char abs[BROWSER_LINK_URL];
    if (!absoluteUrl(baseUrl, raw, abs, sizeof(abs))) {
      p = valEnd;
      continue;
    }
    char text[BROWSER_LINK_TXT];
    text[0] = 0;
    char* t = tagEnd ? tagEnd + 1 : valEnd;
    char* te = strstr(t, "</a");
    if (te) {
      int k = 0;
      bool skip = false;
      for (char* q = t; q < te && k < BROWSER_LINK_TXT - 1; ++q) {
        if (*q == '<') {
          skip = true;
        } else if (*q == '>') {
          skip = false;
        } else if (!skip && *q != '\n' && *q != '\r') {
          text[k++] = *q;
        }
      }
      while (k > 0 && text[k - 1] == ' ') --k;
      text[k] = 0;
      decodeEntities(text);
    }
    if (!text[0]) {
      strncpy(text, abs, BROWSER_LINK_TXT - 1);
      text[BROWSER_LINK_TXT - 1] = 0;
    }
    bool dup = false;
    for (int i = 0; i < _linkN; ++i) {
      if (strcmp(_links[i].url, abs) == 0) {
        dup = true;
        break;
      }
    }
    if (!dup) {
      strncpy(_links[_linkN].text, text, BROWSER_LINK_TXT - 1);
      _links[_linkN].text[BROWSER_LINK_TXT - 1] = 0;
      strncpy(_links[_linkN].url, abs, BROWSER_LINK_URL - 1);
      _links[_linkN].url[BROWSER_LINK_URL - 1] = 0;
      ++_linkN;
    }
    p = te ? te + 3 : valEnd;
  }
}

void Browser::buildLines() {
  _lineN = 0;
  if (!_text || !_lines) return;
  const int maxPx = 124;
  int len = (int)strlen(_text);
  int i = 0;
  while (i < len && _lineN < MAX_LINES) {
    while (i < len && (_text[i] == ' ' || _text[i] == '\n')) ++i;
    if (i >= len) break;
    int start = i;
    int px = 0;
    while (i < len && _text[i] != '\n') {
      uint32_t cp = 0;
      int adv = FontRenderer::decode(_text + i, &cp);
      if (adv <= 0) break;
      int cw = (cp < 0x80 ? 8 : 16);
      if (px + cw > maxPx) break;
      px += cw;
      i += adv;
    }
    _lines[_lineN].off = (uint16_t)start;
    _lines[_lineN].len = (uint16_t)(i - start);
    ++_lineN;
    // 断行处写 0 作为行尾（正文后续内容从下一行开始读，不会受影响）
    if (i < len) _text[i++] = 0;
    else break;
    // 续行的起点：跳掉原有的换行
    while (i < len && _text[i] == '\n') ++i;
  }
  setPage(0);
}

int Browser::pageCount() const {
  if (_lineN <= 0) return 1;
  return (_lineN + LINES_PER_PAGE - 1) / LINES_PER_PAGE;
}

void Browser::setPage(int p) {
  if (p < 0) p = 0;
  if (p >= pageCount()) p = pageCount() - 1;
  _page = p;
  _lineStart = p * LINES_PER_PAGE;
  _lineEnd = _lineStart + LINES_PER_PAGE;
  if (_lineEnd > _lineN) _lineEnd = _lineN;
  _lineBegin = _lineStart;
}

bool Browser::nextPage() {
  if (_page + 1 >= pageCount()) return false;
  setPage(_page + 1);
  return true;
}

bool Browser::prevPage() {
  if (_page <= 0) return false;
  setPage(_page - 1);
  return true;
}

int Browser::linkPageCount() const {
  if (_linkN <= 0) return 1;
  return (_linkN + 2) / 3;
}

const BrowserLink* Browser::link(int idx) const {
  if (idx < 0 || idx >= _linkN) return nullptr;
  return &_links[idx];
}

bool Browser::linkInPage(int idx) const {
  int base = _linkPage * 3;
  return idx >= base && idx < base + 3;
}

const char* Browser::line(int idx) const {
  if (!_text || !_lines || idx < 0 || idx >= _lineN) return "";
  return _text + _lines[idx].off;
}

