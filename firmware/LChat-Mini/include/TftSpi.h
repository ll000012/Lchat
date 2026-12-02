// ============================================================================
//  TftSpi.h  —  自己的 ST7735S 硬件 SPI 驱动（只负责“把像素送进屏”）
//
//  为什么不用 TFT_eSPI 的 pushSprite：
//    TFT_eSPI 2.5.43 在 ESP32-S3 上靠直接写 SPI 寄存器发送数据。实物实测：
//      · 纯 GPIO 软件 SPI 探针能正常刷出颜色（红/绿/蓝/黑，反色后被看成 蓝/紫/黄/白）
//      · TFT_eSPI 路径同一块屏、同样引脚，画面一直纯白
//    说明 SPI 外设寄存器路径在这套 core/库组合下没把数据发出去。这里改用
//    Arduino 官方 SPIClass（core 自己维护的总线，稳定），只发数据、不碰寄存器。
//
//  分工：
//    · 画图仍在 TFT_eSprite（纯 RAM 操作，与 SPI 无关）
//    · 一帧结束时由本类把 40KB 帧缓冲一次性推上屏（MSB first，RGB565）
// ============================================================================
#pragma once

#include <Arduino.h>

class TftSpi {
 public:
  bool begin(uint8_t rotation = 0);

  void setRotation(uint8_t r);
  uint8_t rotation() const { return _rot; }
  bool landscape() const { return (_rot & 1) != 0; }
  int width() const { return landscape() ? _h0 : _w0; }
  int height() const { return landscape() ? _w0 : _h0; }

  // 16 位色的窗口（坐标是“旋转后”的坐标系）
  void setWindow(int x, int y, int w, int h);

  // 推一整屏：buf 是 width*height 个 RGB565，函数内部会就地做字节交换（MSB first）
  void pushFrame(uint16_t* buf);

  void fillScreen(uint16_t color);
  void invert(bool on);

  int panelWidth() const { return _w0; }
  int panelHeight() const { return _h0; }

  static constexpr int ROW_PX_MAX = 160;   // 单行像素上限（横屏 160）

 private:
  uint8_t _line[ROW_PX_MAX * 2] = {0};     // 逐行换序用的行缓冲（320B，静态）
  void cmd(uint8_t c);
  void data8(uint8_t d);
  void data16(uint16_t v);
  void dataN(const uint8_t* d, int n);
  void reset();
  void initSequence();
  void writeBytes(const uint8_t* p, uint32_t n);

  uint8_t _rot = 0;
  bool _ok = false;
  int _w0 = 128;   // 面板原生宽（竖屏）
  int _h0 = 160;
};
