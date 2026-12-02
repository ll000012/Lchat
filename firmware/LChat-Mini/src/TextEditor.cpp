#include "TextEditor.h"

#include <ctype.h>
#include <string.h>

#include "T9Pinyin.h"

namespace {
constexpr uint32_t TAP_WINDOW_MS = 900;
}

void TextEditor::begin(PinyinDictionary* dict, CandidateManager* cand) {
  _dict = dict;
  _cand = cand;
  if (_cand) _cand->begin(dict);
  reset();
}

void TextEditor::reset() {
  _text[0] = 0;
  _digits[0] = 0;
  _digitLen = 0;
  _phase = PHASE_NUM;
  _gridRow = 0;
  _gridCol = 0;
  _tapKey = 0;
  _tapIndex = 0;
  _tapStart = -1;
  if (_cand) _cand->clear();
}

void TextEditor::clearText() {
  _text[0] = 0;
  _digits[0] = 0;
  _digitLen = 0;
  _phase = PHASE_NUM;
  if (_cand) _cand->clear();
}

void TextEditor::setMode(Mode m) {
  if (m == _mode) return;
  _mode = m;
  _tapKey = 0;
  // 切到非中文模式时，遗留编码直接上屏第一个候选或丢弃
  if (m != MODE_CN) {
    _digits[0] = 0;
    _digitLen = 0;
    _phase = PHASE_NUM;
    if (_cand) _cand->clear();
  }
}

void TextEditor::cycleMode() {
  switch (_mode) {
    case MODE_CN: setMode(MODE_EN); break;
    case MODE_EN: setMode(MODE_NUM); break;
    case MODE_NUM: setMode(MODE_SYM); break;
    default: setMode(MODE_CN); break;
  }
}

void TextEditor::enterCandidate() {
  if (_digitLen == 0) return;
  if (_cand && _cand->count() > 0) {
    _phase = PHASE_CAND;
  }
}

void TextEditor::exitCandidate() { _phase = PHASE_NUM; }

bool TextEditor::appendByteSafe(const char* utf8, int n) {
  int cur = (int)strlen(_text);
  if (cur + n >= TEXT_BUFFER_MAX) {
    LOGLN("[EDIT] 文本已满");
    return false;
  }
  memcpy(_text + cur, utf8, n);
  _text[cur + n] = 0;
  return true;
}

bool TextEditor::append(const char* utf8) {
  if (!utf8) return false;
  int n = (int)strlen(utf8);
  if (n <= 0) return true;
  return appendByteSafe(utf8, n);
}

void TextEditor::dropLastChar() {
  int cur = (int)strlen(_text);
  if (cur <= 0) return;
  int i = cur - 1;
  while (i > 0 && (_text[i] & 0xC0) == 0x80) --i;  // 回退到 UTF-8 首字节
  _text[i] = 0;
}

bool TextEditor::backspace() {
  if (_digitLen > 0) return popDigit();
  if (!_text[0]) return false;
  dropLastChar();
  _tapKey = 0;
  _tapStart = -1;      // 退格后重新开一组多击，避免替换到已删掉的位置
  return true;
}

bool TextEditor::popDigit() {
  if (_digitLen == 0) return false;
  _digits[--_digitLen] = 0;
  if (_digitLen == 0) {
    if (_cand) _cand->clear();
    _phase = PHASE_NUM;
  } else {
    rebuildCandidates();
    _phase = PHASE_NUM;
  }
  return true;
}

bool TextEditor::clearComposing() {
  if (_digitLen == 0) return false;
  _digits[0] = 0;
  _digitLen = 0;
  if (_cand) _cand->clear();
  _phase = PHASE_NUM;
  return true;
}

void TextEditor::rebuildCandidates() {
  if (!_cand) return;
  if (_digitLen <= 0) {
    _cand->clear();
    return;
  }
  _cand->build(_digits, _digitLen);
}

bool TextEditor::commitSelected() {
  if (!_cand) return false;
  const DictHit* hit = _cand->selected();
  if (!hit || hit->coverage == 0) return false;
  if (!appendByteSafe(hit->text, (int)strlen(hit->text))) return false;

  // 学习用户用词：记住这次选择，下次同编码时排前面
  if (_dict) _dict->bumpUsage(hit->text, _digits, hit->py);

  int cov = hit->coverage;
  if (cov > _digitLen) cov = _digitLen;
  int rest = _digitLen - cov;
  for (int i = 0; i < rest; ++i) _digits[i] = _digits[i + cov];
  _digitLen = rest;
  _digits[_digitLen] = 0;
  _phase = PHASE_NUM;
  if (_digitLen > 0) {
    rebuildCandidates();
  } else if (_cand) {
    _cand->clear();
  }
  return true;
}

void TextEditor::multiTap(char d, const char* group) {
  const uint32_t now = millis();
  int glen = (int)strlen(group);
  if (glen == 0) return;

  // 注意：_tapStart 可以用 0（文本的第一个字符），所以不能用 0 当「没有」的哨兵，
  // 否则在句首连按同一个键时永远替换不到第 1 个字符（a 锁死，选不到 b/c）。
  if (_tapKey == d && now <= _tapDeadline && _tapStart >= 0 &&
      _tapStart < (int)strlen(_text)) {
    // 同一个键连续按：替换上一次插入的字符，0→1→2→0 循环
    _tapIndex = (_tapIndex + 1) % glen;
    _text[_tapStart] = 0;
  } else {
    _tapStart = (int)strlen(_text);
    _tapIndex = 0;
  }
  _tapKey = d;
  _tapDeadline = now + TAP_WINDOW_MS;

  char buf[2];
  buf[0] = group[_tapIndex];
  buf[1] = 0;
  if (!appendByteSafe(buf, 1)) return;
}

void TextEditor::pressDigit(char d) {
  if (d < '0' || d > '9') return;
  switch (_mode) {
    case MODE_CN: {
      // 中文模式下 1 键 = 标点，0 键 = 空格（与手机九键一致，不进入编码）
      if (d == '1') {
        multiTap(d, "，。？！；：");
        return;
      }
      if (d == '0') {
        _tapKey = 0;
        _tapStart = -1;
        appendByteSafe(" ", 1);
        return;
      }
      if (_digitLen >= DIGIT_BUFFER_MAX) {
        LOGLN("[EDIT] 编码过长");
        return;
      }
      _digits[_digitLen++] = d;
      _digits[_digitLen] = 0;
      _tapKey = 0;
      rebuildCandidates();
      _phase = PHASE_NUM;
      return;
    }
    case MODE_EN:
      if (d == '0') {
        _tapKey = 0;
        _tapStart = -1;
        appendByteSafe(" ", 1);
        return;
      }
      if (d == '1') {
        multiTap(d, ",.'?!");
        return;
      }
      {
        const char* g = T9Pinyin::lettersFor(d);
        // LETTERS 表里是大写（键盘格子显示用），这里按当前大小写开关转换，
        // 否则英文模式永远只能打大写、长按上键的大小写切换形同虚设。
        char conv[8];
        int n = 0;
        for (; g[n] && n < 7; ++n) conv[n] = _upper ? (char)toupper(g[n]) : (char)tolower(g[n]);
        conv[n] = 0;
        multiTap(d, conv);
      }
      return;
    case MODE_NUM: {
      _tapKey = 0;
      char buf[2] = {d, 0};
      appendByteSafe(buf, 1);
      return;
    }
    case MODE_SYM:
      multiTap(d, T9Pinyin::symbolGroup(d));
      return;
  }
}

const char* TextEditor::preview() {
  _preview[0] = 0;
  const char* tail = nullptr;
  if (_digitLen > 0 && _cand) {
    const DictHit* hit = _cand->selected();
    if (hit) tail = hit->text;
  }
  int n = (int)strlen(_text);
  if (n > (int)sizeof(_preview) - 24) n = (int)sizeof(_preview) - 24;
  memcpy(_preview, _text, n);
  _preview[n] = 0;
  if (tail) {
    int t = (int)strlen(tail);
    if (n + t < (int)sizeof(_preview) - 1) {
      memcpy(_preview + n, tail, t);
      _preview[n + t] = 0;
    }
  }
  return _preview;
}

bool TextEditor::canSend() const { return _text[0] != 0; }
