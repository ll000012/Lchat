#include "TftSpi.h"

#include <SPI.h>

#include "Log.h"
#include "config.h"

namespace {
// 20 MHz：比 TFT_eSPI 原来的 27MHz 保守一点，面包板+杜邦线更稳
constexpr uint32_t SPI_HZ = 20000000;

// ST7735S 标准 gamma（与 TFT_eSPI / 厂商例程一致）
const uint8_t GAMMA_P[] = {0x02, 0x1C, 0x07, 0x12, 0x37, 0x32, 0x29, 0x2D,
                           0x29, 0x25, 0x2B, 0x39, 0x00, 0x01, 0x03, 0x10};
const uint8_t GAMMA_N[] = {0x03, 0x1D, 0x07, 0x06, 0x2E, 0x2C, 0x29, 0x2D,
                           0x2E, 0x2E, 0x37, 0x3F, 0x00, 0x00, 0x02, 0x10};
}  // namespace

void TftSpi::writeBytes(const uint8_t* p, uint32_t n) {
  SPI.writeBytes(p, n);
}

void TftSpi::cmd(uint8_t c) {
  digitalWrite(PIN_TFT_DC, LOW);
  digitalWrite(PIN_TFT_CS, LOW);
  SPI.write(c);
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::data8(uint8_t d) {
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  SPI.write(d);
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::data16(uint16_t v) {
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  SPI.write((uint8_t)(v >> 8));
  SPI.write((uint8_t)(v & 0xFF));
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::dataN(const uint8_t* d, int n) {
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  writeBytes(d, n);
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::reset() {
  digitalWrite(PIN_TFT_RST, LOW);
  delay(20);
  digitalWrite(PIN_TFT_RST, HIGH);
  delay(120);
}

void TftSpi::initSequence() {
  reset();
  cmd(0x01);  // SWRESET
  delay(120);
  cmd(0x11);  // SLPOUT
  delay(120);

  cmd(0xB1); { uint8_t a[3] = {0x01, 0x2C, 0x2D}; dataN(a, 3); }   // FRMCTR1
  cmd(0xB2); { uint8_t a[3] = {0x01, 0x2C, 0x2D}; dataN(a, 3); }   // FRMCTR2
  cmd(0xB3); { uint8_t a[6] = {0x01, 0x2C, 0x2D, 0x01, 0x2C, 0x2D}; dataN(a, 6); }  // FRMCTR3
  cmd(0xB4); data8(0x07);                                         // INVCTR: 点反转
  cmd(0xC0); { uint8_t a[3] = {0xA2, 0x02, 0x84}; dataN(a, 3); }   // PWCTR1
  cmd(0xC1); data8(0xC5);                                         // PWCTR2
  cmd(0xC2); { uint8_t a[2] = {0x0A, 0x00}; dataN(a, 2); }         // PWCTR3
  cmd(0xC3); { uint8_t a[2] = {0x8A, 0x2A}; dataN(a, 2); }         // PWCTR4
  cmd(0xC4); { uint8_t a[2] = {0x8A, 0xEE}; dataN(a, 2); }         // PWCTR5
  cmd(0xC5); data8(0x0E);                                         // VMCTR1

  cmd(0x20);  // INVOFF —— 实测这块屏必须 INVOFF：INVON 时黑底会显示成白色
  cmd(0x3A); data8(0x05);  // COLMOD 16bit
  cmd(0x36); data8(0x00);  // MADCTL：竖屏 + RGB（bit3=0）
  cmd(0xE0); dataN(GAMMA_P, 16);
  cmd(0xE1); dataN(GAMMA_N, 16);
  cmd(0x13);  // NORON
  delay(10);
  cmd(0x29);  // DISPON
  delay(50);
}

bool TftSpi::begin(uint8_t rotation) {
  pinMode(PIN_TFT_SCLK, OUTPUT);
  pinMode(PIN_TFT_MOSI, OUTPUT);
  pinMode(PIN_TFT_CS, OUTPUT);
  pinMode(PIN_TFT_DC, OUTPUT);
  pinMode(PIN_TFT_RST, OUTPUT);
  digitalWrite(PIN_TFT_CS, HIGH);
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_SCLK, LOW);

  // MISO 传 -1：本屏没有 SDO，不需要读
  SPI.begin(PIN_TFT_SCLK, -1, PIN_TFT_MOSI, -1);
  SPI.beginTransaction(SPISettings(SPI_HZ, MSBFIRST, SPI_MODE0));

  _rot = rotation & 3;
  initSequence();
  setRotation(_rot);
  fillScreen(0x0000);
  _ok = true;
  LOGF("[PANEL] 自绘驱动就绪 %dx%d @ %u MHz\n", width(), height(), (unsigned)(SPI_HZ / 1000000));
  return true;
}

void TftSpi::setRotation(uint8_t r) {
  _rot = r & 3;
  static const uint8_t madctl[4] = {0x00, 0x60, 0xC0, 0xA0};
  cmd(0x36);
  data8(madctl[_rot]);
}

void TftSpi::setWindow(int x, int y, int w, int h) {
  if (w <= 0 || h <= 0) return;
  int x1 = x + w - 1;
  int y1 = y + h - 1;
  cmd(0x2A);  // CASET
  data8(0x00); data8((uint8_t)x);
  data8(0x00); data8((uint8_t)x1);
  cmd(0x2B);  // RASET
  data8(0x00); data8((uint8_t)y);
  data8(0x00); data8((uint8_t)y1);
  cmd(0x2C);  // RAMWR
}

void TftSpi::pushFrame(uint16_t* buf) {
  if (!_ok || !buf) return;
  int w = width(), h = height();
  if (w > TftSpi::ROW_PX_MAX) w = TftSpi::ROW_PX_MAX;   // 防御，正常不会触发

  // 关键：绝不能就地改写 sprite 缓冲（画图函数写入的是 native 小端值，
  // 一旦被翻成大端，下一帧的图元又按小端写进去，两种字节序混在一起，
  // 于是每帧都“翻一次”，屏幕表现为持续闪烁。这里逐行换序到独立行缓冲。
  setWindow(0, 0, w, h);
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  for (int y = 0; y < h; ++y) {
    const uint16_t* src = buf + (int)y * width();
    for (int x = 0; x < w; ++x) {
      uint16_t v = src[x];
      _line[x * 2]     = (uint8_t)(v >> 8);
      _line[x * 2 + 1] = (uint8_t)(v & 0xFF);
    }
    writeBytes(_line, (uint32_t)w * 2);
  }
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::fillScreen(uint16_t color) {
  if (!_ok) return;
  int w = width(), h = height();
  setWindow(0, 0, w, h);
  digitalWrite(PIN_TFT_DC, HIGH);
  digitalWrite(PIN_TFT_CS, LOW);
  for (int i = 0; i < w * h; ++i) {
    SPI.write((uint8_t)(color >> 8));
    SPI.write((uint8_t)(color & 0xFF));
  }
  digitalWrite(PIN_TFT_CS, HIGH);
}

void TftSpi::invert(bool on) {
  cmd(on ? 0x21 : 0x20);
}
