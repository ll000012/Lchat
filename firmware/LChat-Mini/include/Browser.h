// ============================================================================
//  Browser.h  —  128×160 / 5 键条件下的「文本模式」网页浏览器
//
//  能做的：http/https GET、跟随 3 次重定向、识别 chunked（HTTPClient 自动处理）、
//          HTML→纯文本、抽出页面里的链接、正文分页、点链接继续跳。
//  做不到的（诚实声明）：不解析 CSS/JS、不加载图片、不做输入框提交（GET 搜索链接
//          除外，比如 /search?q=xxx 这类整条 URL 能直接开）。
//
//  内存：正文缓冲 BROWSER_TEXT_MAX=20KB 在 PSRAM/堆上分配；链接表 20 条。
//  为什么这样设计：128×160 只有 3~4 行中文可见，渲染 CSS 布局没有意义；
//  文本 + 链接列表是在这个屏幕尺寸下唯一能把内容真正读出来的形态。
// ============================================================================
#pragma once

#include <Arduino.h>

#define BROWSER_TEXT_MAX   20480
#define BROWSER_LINKS_MAX  20
#define BROWSER_LINK_URL   112
#define BROWSER_LINK_TXT   40
#define BROWSER_URL_MAX    160
#define BROWSER_HISTORY    3

struct BrowserLink {
  char text[BROWSER_LINK_TXT];
  char url[BROWSER_LINK_URL];
};

class Browser {
 public:
  bool begin();
  void end();

  // 打开一个地址：可写 "example.com"、"https://example.com/a?b=1"
  bool open(const char* url);
  bool reload();
  bool back();
  bool canBack() const { return _histN > 0; }

  // 打开链接列表里的第 idx 条
  bool openLink(int idx);

  bool loading() const { return _busy; }
  bool ok() const { return _ok; }
  const char* errorText() const { return _err; }
  const char* title() const { return _title; }
  const char* url() const { return _url; }

  // 正文分页
  int pageCount() const;
  void setPage(int p);
  int page() const { return _page; }
  bool nextPage();
  bool prevPage();
  int linesPerPage() const { return 5; }
  int lineBegin() const { return _lineBegin; }   // 当前页第一行在 line() 里的下标
  int lineAt(int row) const { return _lineBegin + row; }

  int linkCount() const { return _linkN; }
  const BrowserLink* link(int idx) const;
  bool linkInPage(int idx) const;  // 该链接是否在当前页可见（列表分页用）
  int linkPageCount() const;
  void setLinkPage(int p) { _linkPage = p; }
  int linkPage() const { return _linkPage; }
  int linksPerPage() const { return 3; }

  // 供 UI 取正文行：把正文按宽度切成行，最多 BROWSER_LINES_MAX 行
  int lineCount() const { return _lineN; }
  const char* line(int idx) const;

 private:
  bool fetch(const char* url);
  void buildLines();
  void extractTitle(char* html);
  void extractLinks(char* html, const char* baseUrl);
  void htmlToText(char* html);
  static bool absoluteUrl(const char* base, const char* href, char* out, int outLen);
  static void decodeEntities(char* s);

  bool _busy = false;
  bool _ok = false;
  char _err[40] = {0};
  char _title[48] = {0};
  char _url[BROWSER_URL_MAX] = {0};
  char _hist[BROWSER_HISTORY][BROWSER_URL_MAX];
  int _histN = 0;

  char* _text = nullptr;
  int _lineN = 0;
  int _page = 0;
  int _lineStart = 0;
  int _lineEnd = 0;
  int _lineBegin = 0;

  BrowserLink _links[BROWSER_LINKS_MAX];
  int _linkN = 0;
  int _linkPage = 0;

  // 行索引表：每行在 _text 里的起始偏移 + 长度
  struct LineRef {
    uint16_t off;
    uint16_t len;
  };
  LineRef* _lines = nullptr;
};
