// ============================================================================
//  FontRenderer.h  —  16x16 点阵渲染（中文主字库 + 表情字库）
//
//  两套表：
//    /fonts/lcfont16.bin  magic LCF1，目录 6B（u16 码点 + u32 偏移）→ ASCII + GB2312
//    /fonts/emoji16.bin   magic LCE1，目录 8B（u32 码点 + u32 偏移）→ U+1F600 这类表情
//
//  性能要点（「不卡」的关键）：
//    · 启动时把码点表整体读进 RAM（主字库 6878×2B≈13.7KB，表情 96×4B≈0.4KB），
//      查找在 RAM 里二分，不再每画一个字去 Flash 里读 13 次目录；
//    · 单字形只读一次 32 字节，另有 8 个最近字形的缓存；
//    · 绘制目标可以是 TFT_eSPI，也可以是 TFT_eSprite（整屏双缓冲，见 DisplayManager）。
// ============================================================================
#pragma once

#include <Arduino.h>
#include <FS.h>

#include "config.h"

class TFT_eSPI;
class TFT_eSprite;

class FontRenderer {
 public:
  ~FontRenderer() { end(); }

  bool begin(TFT_eSPI* tft, const char* path);      // 主字库
  bool beginEmoji(const char* path);                // 表情字库（可选）
  void end();

  // 绘制目标：sprite 非空时优先画 sprite（双缓冲），否则直写屏幕
  void setSprite(TFT_eSprite* s) { _spr = s; }

  bool ready() const { return _ready; }
  bool hasEmoji() const { return _emojiReady; }
  uint32_t glyphCount() const { return _count; }
  uint32_t emojiCount() const { return _ecount; }

  void setOrigin(int16_t dx, int16_t dy) { _ox = dx; _oy = dy; }

  int textWidth(const char* utf8) const;
  int charWidth(uint16_t cp) const { return cp < 0x80 ? FONT_ASCII_ADV : FONT_CELL; }

  int drawText(int x, int y, const char* utf8, uint16_t fg);
  int drawTextBg(int x, int y, const char* utf8, uint16_t fg, uint16_t bg);
  int drawTextFit(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
                  bool ellipsis = true);
  int drawTextRight(int xRight, int y, const char* utf8, uint16_t fg, uint16_t bg);

  // 单独画一个表情（表情选择器用）
  bool drawEmoji(uint32_t cp, int x, int y, uint16_t fg, uint16_t bg);

  static int decode(const char* p, uint32_t* cp);

 private:
  int32_t lookupMain(uint16_t cp);
  int32_t lookupEmoji(uint32_t cp);
  bool renderCp(uint32_t cp, int x, int y, uint16_t fg, uint16_t bg);
  void readRows(fs::File& f, uint32_t offset, uint16_t* rows);
  void pushBuf(int x, int y, int w, uint16_t* buf, int stride);

  TFT_eSPI* _tft = nullptr;
  TFT_eSprite* _spr = nullptr;

  fs::File _f;
  bool _ready = false;
  uint32_t _count = 0;
  uint32_t _dataStart = 0;
  uint16_t* _cps = nullptr;   // RAM 索引（主字库）

  fs::File _ef;
  bool _emojiReady = false;
  uint32_t _ecount = 0;
  uint32_t _edataStart = 0;
  uint32_t* _ecps = nullptr;  // RAM 索引（表情）

  static const int CACHE_N = 8;
  uint32_t _cacheKey[CACHE_N] = {0};
  uint16_t _cacheRows[CACHE_N][FONT_CELL] = {{0}};
  int _cacheNext = 0;

  int16_t _ox = 0, _oy = 0;
};
