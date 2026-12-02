#include "DisplayManager.h"

#include <SPI.h>

#include "config.h"

bool DisplayManager::makeSprite() {
  if (_spr) {
    _spr->deleteSprite();
    delete _spr;
    _spr = nullptr;
  }
  TFT_eSprite* spr = new TFT_eSprite(&_tft);
  if (!spr) return false;
  spr->setColorDepth(16);
  // 优先用 PSRAM（8MB 都用不完），失败再用内部 RAM；都失败就退回直写
  void* p = spr->createSprite(width(), height(), 1);
  if (!p) {
    delete spr;
    LOGLN("[TFT] sprite 创建失败，退回直写模式");
    return false;
  }
  _spr = spr;
  _font.setSprite(_spr);
  LOGF("[TFT] 双缓冲 %dx%d (40KB)\n", width(), height());
  return true;
}

bool DisplayManager::begin() {
  // 面板初始化走自己的硬件 SPI 驱动（见 TftSpi.cpp：TFT_eSPI 在 S3 上的寄存器
  // 输出路径实测发不出数据，整屏纯白；自绘驱动用 Arduino SPIClass 直发）
  _panel.begin(_rot);
  _ready = _font.begin(&_tft, FS_FONT_PATH);
  _font.beginEmoji(FS_EMOJI_PATH);
  makeSprite();
  applyOffsetMode();
  fill(COL_BG);   // 面板出厂 RAM 内容随机，先整屏刷底色，避免上电一片白
  present();

  if (PIN_TFT_BL >= 0) {
    ledcSetup(0, 5000, 8);
    ledcAttachPin(PIN_TFT_BL, 0);
    ledcWrite(0, 0);
  }
  LOGF("[TFT] ST7735S 初始化完成 rot=%u %dx%d font=%s emoji=%s\n", _rot, width(), height(),
       _ready ? "ok" : "FAIL", _font.hasEmoji() ? "ok" : "off");
  return _ready;
}

void DisplayManager::end() {
  if (_spr) {
    _spr->deleteSprite();
    delete _spr;
    _spr = nullptr;
  }
  _font.end();
}

void DisplayManager::setRotation(uint8_t r) {
  _rot = r & 3;
  _panel.setRotation(_rot);
  makeSprite();
  fill(COL_BG);
  present();
  applyOffsetMode();
  // 背光不在这里改，避免校准页切旋转时亮度被拉到 100%
}

void DisplayManager::setOffset(int16_t dx, int16_t dy) {
  _dx = dx;
  _dy = dy;
  applyOffsetMode();
}

void DisplayManager::applyOffsetMode() {
  // sprite 模式下字体原点保持 0，偏移在 push 时整体平移
  if (_spr) _font.setOrigin(0, 0);
  else _font.setOrigin(_dx, _dy);
}

void DisplayManager::setBacklight(uint8_t percent) {
  if (PIN_TFT_BL < 0) return;
  if (percent > 100) percent = 100;
  ledcWrite(0, (uint8_t)((255 * percent) / 100));
}

void DisplayManager::present() {
  if (!_spr) return;
  _panel.pushFrame(reinterpret_cast<uint16_t*>(_spr->getPointer()));
}

void DisplayManager::fill(uint16_t color) {
  if (_spr) _spr->fillSprite(color);
  else _panel.fillScreen(color);
}

// 开机自检：整屏刷 5 种颜色，用来判断 SPI 到底有没有把数据送到屏上。
// 看到红/绿/蓝/白/黑依次出现 = SPI 通路 OK，剩下的只是反色/tab/偏移问题；
// 一直纯白 = 数据没送到（接线/DC/CS/RST/端口问题）。
void DisplayManager::colorTest() {
  struct { const char* name; uint16_t c; } seq[] = {
      {"RED", 0xF800}, {"GREEN", 0x07E0}, {"BLUE", 0x001F},
      {"WHITE", 0xFFFF}, {"BLACK", 0x0000}};
  for (int i = 0; i < 5; ++i) {
    LOGF("[TEST] fill %s\n", seq[i].name);
    fill(seq[i].c);
    present();
    delay(700);
  }
  LOGLN("[TEST] color test done");
}

void DisplayManager::fillRect(int x, int y, int w, int h, uint16_t color) {
  if (w <= 0 || h <= 0) return;
  int x0 = x, y0 = y, x1 = x + w - 1, y1 = y + h - 1;
  int W = width(), H = height();
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 >= W) x1 = W - 1;
  if (y1 >= H) y1 = H - 1;
  if (x1 < x0 || y1 < y0) return;
  if (_spr) _spr->fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1, color);
  else {
    _panel.setWindow(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    digitalWrite(PIN_TFT_DC, HIGH);
    digitalWrite(PIN_TFT_CS, LOW);
    for (int i = 0; i < (x1 - x0 + 1) * (y1 - y0 + 1); ++i) {
      SPI.write((uint8_t)(color >> 8));
      SPI.write((uint8_t)(color & 0xFF));
    }
    digitalWrite(PIN_TFT_CS, HIGH);
  }
}

void DisplayManager::drawRect(int x, int y, int w, int h, uint16_t color) {
  if (w <= 0 || h <= 0) return;
  if (_spr) _spr->drawRect(x, y, w, h, color);
  else {
    fillRect(x, y, w, 1, color);
    fillRect(x, y + h - 1, w, 1, color);
    fillRect(x, y, 1, h, color);
    fillRect(x + w - 1, y, 1, h, color);
  }
}

int DisplayManager::text(int x, int y, const char* utf8, uint16_t fg, uint16_t bg) {
  int r = _font.drawTextBg(x, y, utf8, fg, bg);
  return r - (_spr ? 0 : _dx);
}

int DisplayManager::textFit(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
                            bool dots) {
  return _font.drawTextFit(x, y, maxW, utf8, fg, bg, dots);
}

int DisplayManager::textRight(int xRight, int y, const char* utf8, uint16_t fg, uint16_t bg) {
  return _font.drawTextRight(xRight, y, utf8, fg, bg);
}

void DisplayManager::progressBar(int x, int y, int w, int h, int percent, uint16_t fg,
                                 uint16_t bg) {
  if (percent < 0) percent = 0;
  if (percent > 100) percent = 100;
  fillRect(x, y, w, h, bg);
  int inner = (w - 2) * percent / 100;
  if (inner > 0) fillRect(x + 1, y + 1, inner, h - 2, fg);
  drawRect(x, y, w, h, COL_TEXT_DIM);
}

int DisplayManager::wrapText(int x, int y, int maxW, const char* utf8, uint16_t fg, uint16_t bg,
                             int maxLines, int lineGap) {
  if (!utf8 || maxLines <= 0) return 0;
  const int lh = 16 + lineGap;
  char line[96];
  int k = 0, px = 0, row = 0;
  const char* p = utf8;
  while (*p && row < maxLines) {
    if (*p == '\n') {
      ++p;
      line[k] = 0;
      text(x, y + row * lh, line, fg, bg);
      ++row;
      k = 0;
      px = 0;
      continue;
    }
    uint32_t cp = 0;
    int adv = FontRenderer::decode(p, &cp);
    if (adv <= 0) break;
    int cw = (cp < 0x80) ? 8 : 16;
    if (px + cw > maxW && k > 0) {
      line[k] = 0;
      text(x, y + row * lh, line, fg, bg);
      ++row;
      k = 0;
      px = 0;
      if (row >= maxLines) break;
    }
    if (k + adv >= (int)sizeof(line) - 1) break;
    for (int i = 0; i < adv; ++i) line[k++] = p[i];
    px += cw;
    p += adv;
  }
  if (row < maxLines && k > 0) {
    line[k] = 0;
    text(x, y + row * lh, line, fg, bg);
    ++row;
  }
  return row;
}

void DisplayManager::drawMono(int x, int y, int w, int h, const uint8_t* bits, uint16_t fg,
                              uint16_t bg) {  if (!bits || w <= 0 || h <= 0) return;
  const int rowBytes = (w + 7) / 8;
  for (int row = 0; row < h; ++row) {
    const uint8_t* line = bits + row * rowBytes;
    int runStart = 0;
    bool runSet = (line[0] & 0x80) != 0;
    for (int col = 1; col <= w; ++col) {
      bool set = (col < w) && (line[col >> 3] & (0x80 >> (col & 7)));
      if (set == runSet && col < w) continue;
      if (col - runStart > 0) {
        fillRect(x + runStart, y + row, col - runStart, 1, runSet ? fg : bg);
      }
      runSet = set;
      runStart = col;
    }
  }
}
