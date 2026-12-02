// ============================================================================
//  TftBitbangProbe.cpp  —  纯 GPIO 软件 SPI 的 ST7735S 探针
//
//  为什么需要它：TFT_eSPI 在 ESP32-S3 上靠直接操作 SPI 寄存器发数据，
//  一旦端口/寄存器映射有任何偏差，表现就是「背光正常但屏幕一直纯白」。
//  这段代码完全不用 SPI 外设，只用 digitalWrite 逐位打 SPI，因此：
//    · 打出红/绿/蓝三色  → 接线、电平、面板本身都正常，问题在 TFT_eSPI 的寄存器路径
//    · 仍然纯白          → 接线/供电/DC/CS/RST/面板 tab 的问题，需要查线
//  速度很慢（约 0.4 s 刷一屏），只用于开机诊断，正常显示仍走 DisplayManager。
// ============================================================================
#include <Arduino.h>

#include "Log.h"
#include "config.h"

namespace {

// 半周期延时：约 1 MHz 时钟，跳线长也稳
inline void halfPeriod() { delayMicroseconds(1); }

void bbWrite(uint8_t b) {
  for (int i = 7; i >= 0; --i) {
    digitalWrite(PIN_TFT_MOSI, (b & (1 << i)) ? HIGH : LOW);
    halfPeriod();
    digitalWrite(PIN_TFT_SCLK, HIGH);
    halfPeriod();
    digitalWrite(PIN_TFT_SCLK, LOW);
  }
}

void bbCmd(uint8_t cmd) {
  digitalWrite(PIN_TFT_DC, LOW);
  digitalWrite(PIN_TFT_CS, LOW);
  bbWrite(cmd);
  digitalWrite(PIN_TFT_CS, HIGH);
}

void bbData8(uint8_t d) {
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  bbWrite(d);
  digitalWrite(PIN_TFT_CS, HIGH);
}

void bbData16(uint16_t v) {
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  bbWrite((uint8_t)(v >> 8));
  bbWrite((uint8_t)(v & 0xFF));
  digitalWrite(PIN_TFT_CS, HIGH);
}

void bbWindow(uint8_t x0, uint8_t y0, uint8_t x1, uint8_t y1) {
  bbCmd(0x2A);  // CASET
  bbData8(0x00); bbData8(x0);
  bbData8(0x00); bbData8(x1);
  bbCmd(0x2B);  // RASET
  bbData8(0x00); bbData8(y0);
  bbData8(0x00); bbData8(y1);
  bbCmd(0x2C);  // RAMWR
}

void bbFill(uint16_t color) {
  bbWindow(0, 0, SCR_W - 1, SCR_H - 1);
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  for (int i = 0; i < SCR_W * SCR_H; ++i) bbWrite((uint8_t)(color >> 8)), bbWrite((uint8_t)(color & 0xFF));
  digitalWrite(PIN_TFT_CS, HIGH);
}

}  // namespace

void tftBitbangProbe() {
  LOGLN("[PROBE] 软件 SPI 探针开始（红/绿/蓝各 1.2s）");

  pinMode(PIN_TFT_SCLK, OUTPUT);
  pinMode(PIN_TFT_MOSI, OUTPUT);
  pinMode(PIN_TFT_CS, OUTPUT);
  pinMode(PIN_TFT_DC, OUTPUT);
  pinMode(PIN_TFT_RST, OUTPUT);
  digitalWrite(PIN_TFT_SCLK, LOW);
  digitalWrite(PIN_TFT_CS, HIGH);
  digitalWrite(PIN_TFT_DC, HIGH);

  if (PIN_TFT_BL >= 0) {  // 先把背光点亮（纯 GPIO 拉高即可）
    pinMode(PIN_TFT_BL, OUTPUT);
    digitalWrite(PIN_TFT_BL, HIGH);
  }

  // 硬件复位
  digitalWrite(PIN_TFT_RST, LOW);
  delay(20);
  digitalWrite(PIN_TFT_RST, HIGH);
  delay(120);

  bbCmd(0x01);  // SWRESET
  delay(120);
  bbCmd(0x11);  // SLPOUT
  delay(120);
  bbCmd(0x3A); bbData8(0x05);  // COLMOD: 16bit
  bbCmd(0x36); bbData8(0x00);  // MADCTL: 竖屏 + RGB
  bbCmd(0x21);                 // INVON（先试反色，若看到奇怪颜色说明本该 INVOFF）
  bbCmd(0x13);                 // NORON
  bbCmd(0x29);                 // DISPON
  delay(50);

  bbFill(0xF800); LOGLN("[PROBE] RED");   delay(1200);
  bbFill(0x07E0); LOGLN("[PROBE] GREEN"); delay(1200);
  bbFill(0x001F); LOGLN("[PROBE] BLUE");  delay(1200);
  bbFill(0x0000); LOGLN("[PROBE] BLACK");
  LOGLN("[PROBE] 结束");
}
