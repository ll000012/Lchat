#include "PinyinDictionary.h"

#include <LittleFS.h>
#include <string.h>

namespace {
constexpr uint32_t DICT_MAGIC = 0x4C434431;  // 'LCD1'
constexpr uint32_t SYL_MAGIC = 0x4C435931;   // 'LCY1'
constexpr int KEY_LEN = 24;
constexpr int REC_KEY = 0;
constexpr int REC_FREQ = 24;
constexpr int REC_TLEN = 26;
constexpr int REC_PLEN = 27;
constexpr int REC_TEXT = 28;
constexpr int REC_PY = 44;
constexpr int TEXT_MAXB = 16;
constexpr int PY_MAXB = 24;
}  // namespace

bool PinyinDictionary::begin() {
  _dict = LittleFS.open(FS_DICT_PATH, "r");
  _sylFile = LittleFS.open(FS_SYL_PATH, "r");
  if (!_dict || !_sylFile) {
    LOGLN("[DICT] 词库或音节表打开失败");
    return false;
  }

  uint8_t hdr[12] = {0};
  _sylFile.seek(0);
  _sylFile.read(hdr, 8);
  uint32_t sylMagic = (uint32_t)hdr[0] | ((uint32_t)hdr[1] << 8) | ((uint32_t)hdr[2] << 16) |
                      ((uint32_t)hdr[3] << 24);
  if (sylMagic != SYL_MAGIC) {
    LOGLN("[DICT] syl.bin magic 不匹配");
    return false;
  }
  _sylCount = (int)(uint16_t)(hdr[6] | (hdr[7] << 8));
  if (_sylCount > 512) _sylCount = 512;
  for (int i = 0; i < _sylCount; ++i) {
    uint8_t rec[20];
    _sylFile.seek(8 + i * 20);
    if (_sylFile.read(rec, 20) != 20) break;
    memcpy(_syl[i].digits, rec, 8);
    _syl[i].dlen = rec[8];
    memcpy(_syl[i].syl, rec + 9, 8);
    _syl[i].slen = rec[17];
  }

  memset(hdr, 0, sizeof(hdr));
  _dict.seek(0);
  _dict.read(hdr, 12);
  uint32_t dictMagic = (uint32_t)hdr[0] | ((uint32_t)hdr[1] << 8) | ((uint32_t)hdr[2] << 16) |
                       ((uint32_t)hdr[3] << 24);
  if (dictMagic != DICT_MAGIC) {
    LOGLN("[DICT] dict.bin magic 不匹配");
    return false;
  }
  // 头 12 字节：magic(4) + ver(u16,偏移4) + recSize(u16,偏移6) + count(u32,偏移8)
  // 记录从偏移 12 开始（下面 seek 用的也是 12），必须与 tools/build_dict.py 对齐。
  uint16_t ver = (uint16_t)(hdr[4] | (hdr[5] << 8));
  _recSize = (uint16_t)(hdr[6] | (hdr[7] << 8));
  _dictCount = (uint32_t)hdr[8] | ((uint32_t)hdr[9] << 8) | ((uint32_t)hdr[10] << 16) |
               ((uint32_t)hdr[11] << 24);
  LOGF("[DICT] 版本 v%u 记录 %u 字节\n", (unsigned)ver, (unsigned)_recSize);
  if (_recSize != 68) {
    LOGF("[DICT] 记录长度 %u 与固件不符（应为 68）\n", _recSize);
    return false;
  }
  loadUserDict();
  LOGF("[DICT] 音节 %d 个，词条 %u 条，用户词 %u 条\n", _sylCount, (unsigned)_dictCount,
       (unsigned)_userCount);
  return _sylCount > 0 && _dictCount > 0;
}

const SyllableInfo* PinyinDictionary::syllable(int idx) const {
  if (idx < 0 || idx >= _sylCount) return nullptr;
  return &_syl[idx];
}

int PinyinDictionary::findSyllableByDigits(const char* digits, int len) const {
  if (len <= 0 || len > 6) return -1;
  for (int i = 0; i < _sylCount; ++i) {
    if (_syl[i].dlen != len) continue;
    if (_syl[i].digits[0] != digits[0]) continue;
    if (memcmp(_syl[i].digits, digits, len) == 0) return i;
  }
  return -1;
}

int PinyinDictionary::segment(const char* digits, int len, int* outIdx, int maxOut,
                              int* coveredLen) const {
  const int MAXD = DIGIT_BUFFER_MAX + 1;
  int dp[MAXD], prev[MAXD], prevSyl[MAXD];
  for (int i = 0; i <= len && i < MAXD; ++i) {
    dp[i] = 0x7FFF;
    prev[i] = -1;
    prevSyl[i] = -1;
  }
  dp[0] = 0;
  for (int i = 0; i < len; ++i) {
    if (dp[i] == 0x7FFF) continue;
    for (int l = 1; l <= 6 && i + l <= len; ++l) {
      int idx = findSyllableByDigits(digits + i, l);
      if (idx < 0) continue;
      if (dp[i] + 1 < dp[i + l]) {
        dp[i + l] = dp[i] + 1;
        prev[i + l] = i;
        prevSyl[i + l] = idx;
      }
    }
  }
  int best = len;
  while (best > 0 && dp[best] == 0x7FFF) --best;
  if (coveredLen) *coveredLen = best;

  int n = 0;
  int back[MAXD];
  int p = best;
  while (p > 0 && prev[p] >= 0 && n < MAXD) {
    back[n++] = prevSyl[p];
    p = prev[p];
  }
  int out = 0;
  for (int i = n - 1; i >= 0 && out < maxOut; --i) outIdx[out++] = back[i];
  return out;
}

bool PinyinDictionary::readRecord(uint32_t index, DictHit* out, char* key24) const {
  if (index >= _dictCount) return false;
  uint8_t rec[68];
  _dict.seek(12 + index * 68);
  if (_dict.read(rec, 68) != 68) return false;
  if (key24) memcpy(key24, rec + REC_KEY, KEY_LEN);
  if (out) {
    uint8_t tlen = rec[REC_TLEN];
    uint8_t plen = rec[REC_PLEN];
    if (tlen > TEXT_MAXB - 1) tlen = TEXT_MAXB - 1;
    if (plen > PY_MAXB - 1) plen = PY_MAXB - 1;
    memcpy(out->text, rec + REC_TEXT, tlen);
    out->text[tlen] = 0;
    memcpy(out->py, rec + REC_PY, plen);
    out->py[plen] = 0;
    out->textLen = tlen;
    out->freq = (uint16_t)(rec[REC_FREQ] | (rec[REC_FREQ + 1] << 8));
    out->userWord = false;
  }
  return true;
}

int PinyinDictionary::scanEquals(const char* key24, DictHit* out, int maxOut) {
  uint32_t lo = 0, hi = _dictCount;
  uint8_t rec[68];
  // lower_bound：第一个 key >= target 的记录
  while (lo < hi) {
    uint32_t mid = lo + (hi - lo) / 2;
    _dict.seek(12 + mid * 68);
    if (_dict.read(rec, 68) != 68) return 0;
    int cmp = memcmp(rec + REC_KEY, key24, KEY_LEN);
    if (cmp < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  int n = 0;
  uint32_t idx = lo;
  while (idx < _dictCount && n < maxOut) {
    _dict.seek(12 + idx * 68);
    if (_dict.read(rec, 68) != 68) break;
    if (memcmp(rec + REC_KEY, key24, KEY_LEN) != 0) break;
    DictHit hit;
    uint8_t tlen = rec[REC_TLEN];
    uint8_t plen = rec[REC_PLEN];
    if (tlen > TEXT_MAXB - 1) tlen = TEXT_MAXB - 1;
    if (plen > PY_MAXB - 1) plen = PY_MAXB - 1;
    memcpy(hit.text, rec + REC_TEXT, tlen);
    hit.text[tlen] = 0;
    memcpy(hit.py, rec + REC_PY, plen);
    hit.py[plen] = 0;
    hit.textLen = tlen;
    hit.freq = (uint16_t)(rec[REC_FREQ] | (rec[REC_FREQ + 1] << 8));
    hit.userWord = false;
    out[n++] = hit;
    ++idx;
  }
  return n;
}

int PinyinDictionary::lookupExact(const char* digits, int len, DictHit* out, int maxOut) {
  if (len <= 0 || len > KEY_LEN || maxOut <= 0) return 0;
  char key[KEY_LEN];
  memset(key, 0, KEY_LEN);
  memcpy(key, digits, len);
  int n = scanEquals(key, out, maxOut);

  // 用户词库优先（同键命中放在最前，词频已抬高）
  for (uint32_t i = 0; i < _userCount && n < maxOut; ++i) {
    if (memcmp(_userKeys[i], key, KEY_LEN) != 0) continue;
    DictHit hit = _user[i];
    hit.userWord = true;
    // 避免与词库内完全相同的词重复
    bool dup = false;
    for (int k = 0; k < n; ++k) {
      if (strcmp(out[k].text, hit.text) == 0) {
        dup = true;
        if (hit.freq > out[k].freq) out[k].freq = hit.freq;
        out[k].userWord = true;
        break;
      }
    }
    if (!dup) out[n++] = hit;
  }
  return n;
}

bool PinyinDictionary::loadUserDict() {
  _userCount = 0;
  // 首次开机没有 user.bin 是正常的，先判断存在性避免底层刷 “no permits for creation”
  if (!LittleFS.exists(FS_USERDICT_PATH)) return true;
  fs::File f = LittleFS.open(FS_USERDICT_PATH, "r");
  if (!f) return true;  // 还没有用户词，正常
  uint8_t rec[68];
  while (_userCount < USER_MAX && f.read(rec, 68) == 68) {
    DictHit hit;
    uint8_t tlen = rec[REC_TLEN];
    uint8_t plen = rec[REC_PLEN];
    if (tlen > TEXT_MAXB - 1) tlen = TEXT_MAXB - 1;
    if (plen > PY_MAXB - 1) plen = PY_MAXB - 1;
    memcpy(hit.text, rec + REC_TEXT, tlen);
    hit.text[tlen] = 0;
    memcpy(hit.py, rec + REC_PY, plen);
    hit.py[plen] = 0;
    hit.textLen = tlen;
    hit.freq = (uint16_t)(rec[REC_FREQ] | (rec[REC_FREQ + 1] << 8));
    hit.userWord = true;
    memcpy(_userKeys[_userCount], rec + REC_KEY, KEY_LEN);
    _user[_userCount] = hit;
    ++_userCount;
  }
  f.close();
  return true;
}

bool PinyinDictionary::addUserWord(const char* text, const char* digits, const char* py,
                                   uint16_t freq) {
  if (_userCount >= USER_MAX) return false;
  fs::File f = LittleFS.open(FS_USERDICT_PATH, "a");
  if (!f) return false;
  uint8_t rec[68];
  memset(rec, 0, sizeof(rec));
  int dlen = strlen(digits);
  if (dlen > KEY_LEN) dlen = KEY_LEN;
  memcpy(rec + REC_KEY, digits, dlen);
  rec[REC_FREQ] = (uint8_t)(freq & 0xFF);
  rec[REC_FREQ + 1] = (uint8_t)((freq >> 8) & 0xFF);
  int tlen = strlen(text);
  if (tlen > TEXT_MAXB - 1) tlen = TEXT_MAXB - 1;
  rec[REC_TLEN] = (uint8_t)tlen;
  memcpy(rec + REC_TEXT, text, tlen);
  int plen = strlen(py);
  if (plen > PY_MAXB - 1) plen = PY_MAXB - 1;
  rec[REC_PLEN] = (uint8_t)plen;
  memcpy(rec + REC_PY, py, plen);
  f.write(rec, 68);
  f.close();

  DictHit hit;
  memset(&hit, 0, sizeof(hit));
  strncpy(hit.text, text, TEXT_MAXB - 1);
  strncpy(hit.py, py, PY_MAXB - 1);
  hit.textLen = (uint8_t)tlen;
  hit.freq = freq;
  hit.userWord = true;
  memset(_userKeys[_userCount], 0, KEY_LEN);
  memcpy(_userKeys[_userCount], rec + REC_KEY, KEY_LEN);
  _user[_userCount] = hit;
  ++_userCount;
  return true;
}

void PinyinDictionary::bumpUsage(const char* text, const char* digits, const char* py) {
  for (uint32_t i = 0; i < _userCount; ++i) {
    if (strcmp(_user[i].text, text) != 0) continue;
    uint16_t f = _user[i].freq;
    f = (uint16_t)((f > 64000) ? 65500 : f + 300);
    _user[i].freq = f;
    fs::File f2 = LittleFS.open(FS_USERDICT_PATH, "r+");
    if (f2) {
      uint8_t rec[68];
      f2.seek(i * 68);
      if (f2.read(rec, 68) == 68) {
        rec[REC_FREQ] = (uint8_t)(f & 0xFF);
        rec[REC_FREQ + 1] = (uint8_t)((f >> 8) & 0xFF);
        f2.seek(i * 68);
        f2.write(rec, 68);
      }
      f2.close();
    }
    return;
  }
  // 新词：以较高基础词频加入，下一次就会排在前面
  if (_userCount < USER_MAX) addUserWord(text, digits, py, 20000);
}

bool PinyinDictionary::resetUserDict() {
  _userCount = 0;
  return LittleFS.remove(FS_USERDICT_PATH) || !LittleFS.exists(FS_USERDICT_PATH);
}
