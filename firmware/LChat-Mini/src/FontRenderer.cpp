#include "FontRenderer.h"

#include <LittleFS.h>
#include <string.h>

#include <TFT_eSPI.h>

namespace {
constexpr uint32_t FONT_MAGIC = 0x3146434C;   // 'LCF1'（小端读作 0x3146434C）
constexpr uint32_t EMOJI_MAGIC = 0x3145434C;  // 'LCE1'
constexpr int HDR_SIZE = 16;
constexpr int MAIN_DIR_REC = 6;
constexpr int EMOJI_DIR_REC = 8;
constexpr int GLYPH_BYTES = FONT_CELL * 2;
}  // namespace

bool FontRenderer::begin(TFT_eSPI* tft, const char* path) {
  _tft = tft;
  _ready = false;
  _f = LittleFS.open(path, "r");
  if (!_f) {
    LOGF("[FONT] 打不开 %s\n", path);
    return false;
  }
  uint8_t hdr[HDR_SIZE];
  if (_f.read(hdr, HDR_SIZE) != HDR_SIZE) return false;
  uint32_t magic = (uint32_t)hdr[0] | ((uint32_t)hdr[1] << 8) | ((uint32_t)hdr[2] << 16) |
                   ((uint32_t)hdr[3] << 24);
  if (magic != FONT_MAGIC) {
    LOGLN("[FONT] magic 不符");
    return false;
  }
  _count = (uint32_t)hdr[10] | ((uint32_t)hdr[11] << 8) | ((uint32_t)hdr[12] << 16) |
           ((uint32_t)hdr[13] << 24);
  _dataStart = HDR_SIZE + _count * MAIN_DIR_REC;

  // 码点表读进 RAM（6878 条 ≈ 13.7KB），之后查找不再碰 Flash
  _cps = (uint16_t*)malloc(_count * sizeof(uint16_t));
  if (_cps) {
    _f.seek(HDR_SIZE);
    uint8_t chunk[MAIN_DIR_REC * 32];
    uint32_t got = 0;
    while (got < _count) {
      int want = (int)((_count - got) > 32 ? 32 : (_count - got));
      int n = _f.read(chunk, want * MAIN_DIR_REC);
      if (n <= 0) break;
      for (int i = 0; i < want; ++i) {
        _cps[got + i] = (uint16_t)(chunk[i * MAIN_DIR_REC] |
                                   (chunk[i * MAIN_DIR_REC + 1] << 8));
      }
      got += want;
      if (n < want * MAIN_DIR_REC) break;
    }
  }
  _cacheNext = 0;
  _ready = true;
  LOGF("[FONT] 主字库 %u 字形，索引=%s\n", (unsigned)_count, _cps ? "RAM" : "Flash");
  return true;
}

bool FontRenderer::beginEmoji(const char* path) {
  _emojiReady = false;
  _ef = LittleFS.open(path, "r");
  if (!_ef) {
    LOGF("[FONT] 打不开表情库 %s（不影响中文）\n", path);
    return false;
  }
  uint8_t hdr[HDR_SIZE];
  if (_ef.read(hdr, HDR_SIZE) != HDR_SIZE) return false;
  uint32_t magic = (uint32_t)hdr[0] | ((uint32_t)hdr[1] << 8) | ((uint32_t)hdr[2] << 16) |
                   ((uint32_t)hdr[3] << 24);
  if (magic != EMOJI_MAGIC) return false;
  _ecount = (uint32_t)hdr[10] | ((uint32_t)hdr[11] << 8) | ((uint32_t)hdr[12] << 16) |
            ((uint32_t)hdr[13] << 24);
  _edataStart = HDR_SIZE + _ecount * EMOJI_DIR_REC;
  _ecps = (uint32_t*)malloc(_ecount * sizeof(uint32_t));
  if (_ecps) {
    _ef.seek(HDR_SIZE);
    for (uint32_t i = 0; i < _ecount; ++i) {
      uint8_t rec[EMOJI_DIR_REC];
      if (_ef.read(rec, EMOJI_DIR_REC) != EMOJI_DIR_REC) break;
      _ecps[i] = (uint32_t)rec[0] | ((uint32_t)rec[1] << 8) | ((uint32_t)rec[2] << 16) |
                 ((uint32_t)rec[3] << 24);
    }
  }
  _emojiReady = true;
  LOGF("[FONT] 表情库 %u 字形\n", (unsigned)_ecount);
  return true;
}

void FontRenderer::end() {
  if (_f) _f.close();
  if (_ef) _ef.close();
  if (_cps) {
    free(_cps);
    _cps = nullptr;
  }
  if (_ecps) {
    free(_ecps);
    _ecps = nullptr;
  }
  _ready = _emojiReady = false;
}

int32_t FontRenderer::lookupMain(uint16_t cp) {
  if (!_ready || _count == 0) return -1;
  if (_cps) {
    uint32_t lo = 0, hi = _count;
    while (lo < hi) {
      uint32_t mid = (lo + hi) / 2;
      uint16_t v = _cps[mid];
      if (v == cp) return (int32_t)mid;
      if (v < cp) lo = mid + 1;
      else hi = mid;
    }
    return -1;
  }
  // 兜底：RAM 索引分配失败时走 Flash 二分
  uint8_t rec[MAIN_DIR_REC];
  uint32_t lo = 0, hi = _count;
  while (lo < hi) {
    uint32_t mid = (lo + hi) / 2;
    _f.seek(HDR_SIZE + mid * MAIN_DIR_REC);
    if (_f.read(rec, MAIN_DIR_REC) != MAIN_DIR_REC) return -1;
    uint16_t v = (uint16_t)(rec[0] | (rec[1] << 8));
    if (v == cp) return (int32_t)mid;
    if (v < cp) lo = mid + 1;
    else hi = mid;
  }
  return -1;
}

int32_t FontRenderer::lookupEmoji(uint32_t cp) {
  if (!_emojiReady || _ecount == 0) return -1;
  if (_ecps) {
    uint32_t lo = 0, hi = _ecount;
    while (lo < hi) {
      uint32_t mid = (lo + hi) / 2;
      uint32_t v = _ecps[mid];
      if (v == cp) return (int32_t)mid;
      if (v < cp) lo = mid + 1;
      else hi = mid;
    }
    return -1;
  }
  uint8_t rec[EMOJI_DIR_REC];
  uint32_t lo = 0, hi = _ecount;
  while (lo < hi) {
    uint32_t mid = (lo + hi) / 2;
    _ef.seek(HDR_SIZE + mid * EMOJI_DIR_REC);
    if (_ef.read(rec, EMOJI_DIR_REC) != EMOJI_DIR_REC) return -1;
    uint32_t v = (uint32_t)rec[0] | ((uint32_t)rec[1] << 8) | ((uint32_t)rec[2] << 16) |
                 ((uint32_t)rec[3] << 24);
    if (v == cp) return (int32_t)mid;
    if (v < cp) lo = mid + 1;
    else hi = mid;
  }
  return -1;
}

int FontRenderer::decode(const char* p, uint32_t* cp) {
  if (!p || !*p) {
    if (cp) *cp = 0;
    return 0;
  }
  uint8_t c = (uint8_t)p[0];
  if (c < 0x80) {
    if (cp) *cp = c;
    return 1;
  }
  if ((c & 0xE0) == 0xC0 && p[1]) {
    if (cp) *cp = ((uint32_t)(c & 0x1F) << 6) | ((uint8_t)p[1] & 0x3F);
    return 2;
  }
  if ((c & 0xF0) == 0xE0 && p[1] && p[2]) {
    if (cp)
      *cp = ((uint32_t)(c & 0x0F) << 12) | (((uint8_t)p[1] & 0x3F) << 6) |
            ((uint8_t)p[2] & 0x3F);
    return 3;
  }
  if ((c & 0xF8) == 0xF0 && p[1] && p[2] && p[3]) {
    if (cp)
      *cp = ((uint32_t)(c & 0x07) << 18) | (((uint8_t)p[1] & 0x3F) << 12) |
            (((uint8_t)p[2] & 0x3F) << 6) | ((uint8_t)p[3] & 0x3F);
    return 4;
  }
  if (cp) *cp = '?';
  return 1;
}

void FontRenderer::readRows(fs::File& f, uint32_t offset, uint16_t* rows) {
  f.seek(offset);
  uint8_t raw[GLYPH_BYTES];
  if (f.read(raw, GLYPH_BYTES) != GLYPH_BYTES) {
    memset(rows, 0, GLYPH_BYTES);
    return;
  }
  for (int r = 0; r < FONT_CELL; ++r) {
    rows[r] = (uint16_t)((raw[r * 2] << 8) | raw[r * 2 + 1]);
  }
}

void FontRenderer::pushBuf(int x, int y, int w, uint16_t* buf, int stride) {
  if (w == stride) {
    if (_spr) _spr->pushImage(x, y, w, FONT_CELL, buf);
    else if (_tft) _tft->pushImage(x, y, w, FONT_CELL, buf);
    return;
  }
  uint16_t narrow[FONT_CELL * FONT_CELL];
  for (int r = 0; r < FONT_CELL; ++r) {
    for (int c = 0; c < w; ++c) narrow[r * w + c] = buf[r * stride + c];
  }
  if (_spr) _spr->pushImage(x, y, w, FONT_CELL, narrow);
  else if (_tft) _tft->pushImage(x, y, w, FONT_CELL, narrow);
}

bool FontRenderer::renderCp(uint32_t cp, int x, int y, uint16_t fg, uint16_t bg) {
  int w = cp < 0x80 ? FONT_ASCII_ADV : FONT_CELL;
  uint16_t buf[FONT_CELL * FONT_CELL];
  for (int i = 0; i < FONT_CELL * FONT_CELL; ++i) buf[i] = bg;
  if (cp == ' ') {
    pushBuf(x, y, w, buf, FONT_CELL);
    return true;
  }

  uint16_t rows[FONT_CELL];
  int hit = -1;
  for (int i = 0; i < CACHE_N; ++i) {
    if (_cacheKey[i] == cp) {
      hit = i;
      break;
    }
  }
  if (hit >= 0) {
    memcpy(rows, _cacheRows[hit], sizeof(rows));
  } else {
    int32_t idx = -1;
    fs::File* src = &_f;
    uint32_t base = _dataStart;
    if (cp <= 0xFFFF) idx = lookupMain((uint16_t)cp);
    if (idx < 0) {
      idx = lookupEmoji(cp);
      src = &_ef;
      base = _edataStart;
    }
    memset(rows, 0, sizeof(rows));
    if (idx >= 0) {
      readRows(*src, base + (uint32_t)idx * GLYPH_BYTES, rows);
      // 表情/生僻字都可能缺字形：rows 全 0 时上层会看到空白，这里补成 '?'
      bool allZero = true;
      for (int r = 0; r < FONT_CELL && allZero; ++r) {
        if (rows[r]) allZero = false;
      }
      if (allZero) {
        idx = lookupMain('?');
        if (idx >= 0) readRows(_f, _dataStart + (uint32_t)idx * GLYPH_BYTES, rows);
      }
    } else {
      int32_t q = lookupMain('?');
      if (q >= 0) readRows(_f, _dataStart + (uint32_t)q * GLYPH_BYTES, rows);
    }
    memcpy(_cacheRows[_cacheNext], rows, sizeof(rows));
    _cacheKey[_cacheNext] = cp;
    _cacheNext = (_cacheNext + 1) % CACHE_N;
  }

  for (int r = 0; r < FONT_CELL; ++r) {
    uint16_t bits = rows[r];
    if (!bits) continue;
    for (int c = 0; c < FONT_CELL; ++c) {
      if (bits & (0x8000 >> c)) buf[r * FONT_CELL + c] = fg;
    }
  }
  pushBuf(x, y, w, buf, FONT_CELL);
  return true;
}

bool FontRenderer::drawEmoji(uint32_t cp, int x, int y, uint16_t fg, uint16_t bg) {
  return renderCp(cp, x, y, fg, bg);
}

int FontRenderer::textWidth(const char* utf8) const {
  if (!utf8) return 0;
  int w = 0;
  const char* p = utf8;
  while (*p) {
    uint32_t cp = 0;
    int n = decode(p, &cp);
    if (n <= 0) break;
    if (cp != 0xFE0F && cp != 0x200D) w += (cp < 0x80 ? FONT_ASCII_ADV : FONT_CELL);
    p += n;
  }
  return w;
}

int FontRenderer::drawText(int x, int y, const char* utf8, uint16_t fg) {
  return drawTextBg(x, y, utf8, fg, COL_BG);
}

int FontRenderer::drawTextBg(int x, int y, const char* utf8, uint16_t fg, uint16_t bg) {
  if (!utf8) return x;
  int cx = x + _ox;
  const int cy = y + _oy;
  const char* p = utf8;
  while (*p) {
    uint32_t cp = 0;
    int n = decode(p, &cp);
    if (n <= 0) break;
    if (cp == 0xFE0F || cp == 0x200D) {  // 变体选择符/零宽连接符：跳过
      p += n;
      continue;
    }
    renderCp(cp, cx, cy, fg, bg);
    cx += (cp < 0x80 ? FONT_ASCII_ADV : FONT_CELL);
    p += n;
  }
  return cx - _ox;
}

int FontRenderer::drawTextFit(int x, int y, int maxW, const char* utf8, uint16_t fg,
                              uint16_t bg, bool ellipsis) {
  if (!utf8) return x;
  int need = textWidth(utf8);
  if (need <= maxW) return drawTextBg(x, y, utf8, fg, bg);
  const int dotsW = FONT_CELL;
  int limit = maxW - (ellipsis ? dotsW : 0);
  int cx = x + _ox;
  const int cy = y + _oy;
  const char* p = utf8;
  int used = 0;
  while (*p) {
    uint32_t cp = 0;
    int n = decode(p, &cp);
    if (n <= 0) break;
    if (cp == 0xFE0F || cp == 0x200D) {
      p += n;
      continue;
    }
    int cw = (cp < 0x80 ? FONT_ASCII_ADV : FONT_CELL);
    if (used + cw > limit) break;
    renderCp(cp, cx, cy, fg, bg);
    cx += cw;
    used += cw;
    p += n;
  }
  if (ellipsis) {
    // 用主字库里的 '…'，没有则用三个 '.'
    uint16_t rows[FONT_CELL];
    int32_t idx = lookupMain(0x2026);
    uint16_t buf[FONT_CELL * FONT_CELL];
    for (int i = 0; i < FONT_CELL * FONT_CELL; ++i) buf[i] = bg;
    if (idx >= 0) {
      readRows(_f, _dataStart + (uint32_t)idx * GLYPH_BYTES, rows);
      for (int r = 0; r < FONT_CELL; ++r) {
        for (int c = 0; c < FONT_CELL; ++c) {
          if (rows[r] & (0x8000 >> c)) buf[r * FONT_CELL + c] = fg;
        }
      }
    } else {
      renderCp('.', cx, cy, fg, bg);
      cx += FONT_ASCII_ADV;
      renderCp('.', cx, cy, fg, bg);
      cx += FONT_ASCII_ADV;
      renderCp('.', cx, cy, fg, bg);
      cx += FONT_ASCII_ADV;
      return cx - _ox;
    }
    pushBuf(cx, cy, FONT_CELL, buf, FONT_CELL);
    cx += FONT_CELL;
  }
  return cx - _ox;
}

int FontRenderer::drawTextRight(int xRight, int y, const char* utf8, uint16_t fg, uint16_t bg) {
  int w = textWidth(utf8);
  return drawTextBg(xRight - w, y, utf8, fg, bg);
}
