// ============================================================================
//  DisplayManager.h  —  ST7735S 驱动封装（整屏双缓冲 + 局部能力）
//
//  为什么要双缓冲：以前每个按键都直接往 SPI 屏上逐个图元写，128×160 全屏要写
//  40KB 且中间会被看见（闪一下）。现在所有图元先画进 40KB 的 TFT_eSprite，
//  一帧结束时一次 pushSprite 把整屏推上去：
//    · 不再闪烁（一帧是原子的）
//    · 少了每图元的 setAddrWindow 开销，整屏 40KB@27MHz 约 12ms
//  若内部 RAM 不足、sprite 创建失败，会自动退回「直写屏幕」，功能不受影响。
// ============================================================================
#pragma once

#include <Arduino.h>
#include <TFT_eSPI.h>

#include "FontRenderer.h"
#include "TftSpi.h"

class DisplayManager {
 public:
  bool begin();
  void end();

  void setRotation(uint8_t r);        // 0/2 竖屏, 1/3 横屏
  uint8_t rotation() const { return _rot; }
  bool isLandscape() const { return (_rot & 1) != 0; }
  int width() const { return isLandscape() ? SCR_H : SCR_W; }
  int height() const { return isLandscape() ? SCR_W : SCR_H; }

  // 面板偏移校准：自绘驱动按 0/0 起始地址，本屏无需偏移；接口保留以兼容设置页
  void setOffset(int16_t dx, int16_t dy);
  int16_t offsetX() const { return _dx; }
  int16_t offsetY() const { return _dy; }

  void setBacklight(uint8_t percent);

  TFT_eSPI& tft() { return _tft; }
  FontRenderer& font() { return _font; }
  bool doubleBuffered() const { return _spr != nullptr; }

  // 把这一帧推到屏幕（sprite 模式才有意义；直写模式是空操作）
  void present();

  // 开机硬件自检：整屏依次刷 红/绿/蓝/白/黑，每色 700ms，串口同步打印色名。
  // 用途：区分「SPI 没通（屏幕一直是白）」和「反色/tab/偏移不对（颜色能看到但不正确）」。
  void colorTest();

  // ---- 图元（自动夹取到屏幕内）----
  void fill(uint16_t color);
  void fillRect(int x, int y, int w, int h, uint16_t color);
  void drawRect(int x, int y, int w, int h, uint16_t color);
  void hline(int x, int y, int w, uint16_t color) { fillRect(x, y, w, 1, color); }
  void vline(int x, int y, int h, uint16_t color) { fillRect(x, y, 1, h, color); }
  void highlight(int x, int y, int w, int h, uint16_t bg) { fillRect(x, y, w, h, bg); }

  // ---- 文本 ----
  int text(int x, int y, const char* utf8, uint16_t fg, uint16_t bg);
  int textFit(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
              bool dots = true);
  int textRight(int xRight, int y, const char* utf8, uint16_t fg, uint16_t bg);
  int textWidth(const char* utf8) { return _font.textWidth(utf8); }

  // 自动换行：按像素宽度折行（16px 汉字 / 8px 半角），最多 maxLines 行，返回实际行数
  int wrapText(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
               int maxLines, int lineGap = 1);

  void progressBar(int x, int y, int w, int h, int percent, uint16_t fg, uint16_t bg);

  // 1bpp 位图（bit=1 画 fg，bit=0 画 bg），逐行按连续段填充，比逐像素快得多
  void drawMono(int x, int y, int w, int h, const uint8_t* bits, uint16_t fg, uint16_t bg);

  // 表情（走 FontRenderer 的表情字库）
  bool drawEmoji(uint32_t cp, int x, int y, uint16_t fg, uint16_t bg) {
    return _font.drawEmoji(cp, x, y, fg, bg);
  }
  bool hasEmoji() { return _font.hasEmoji(); }

 private:
  bool makeSprite();
  void applyOffsetMode();

  TFT_eSPI _tft;    // 只作为 TFT_eSprite 的挂靠对象与几何参照，不再负责发数据
  TftSpi _panel;    // 真正的输出通道（自己的硬件 SPI 驱动）
  TFT_eSprite* _spr = nullptr;
  FontRenderer _font;
  uint8_t _rot = 0;
  int16_t _dx = 0, _dy = 0;
  bool _ready = false;
};
