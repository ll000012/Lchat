#include "CandidateManager.h"

#include <string.h>

namespace {
inline int rankOf(const DictHit& h) {
  // 整串命中 > 前缀命中；同组内比词频；用户词加权
  int r = h.complete ? 0 : 1;
  return r;
}
}  // namespace

void CandidateManager::clear() {
  _n = 0;
  _sel = 0;
  _page = 0;
  _seg[0] = 0;
  _cacheN = 0;
  _altN = 0;
  _altSel = 0;
}

void CandidateManager::rebuildSegment(const char* digits, int len) {
  _seg[0] = 0;
  if (!_dict || len <= 0) return;
  int idx[DIGIT_BUFFER_MAX];
  int covered = 0;
  int cnt = _dict->segment(digits, len, idx, DIGIT_BUFFER_MAX, &covered);
  int pos = 0;
  for (int i = 0; i < cnt; ++i) {
    const SyllableInfo* s = _dict->syllable(idx[i]);
    if (!s) continue;
    if (pos > 0) {
      if ((size_t)pos + 1 >= sizeof(_seg)) break;
      _seg[pos++] = '\'';
    }
    int sl = s->slen;
    if ((size_t)pos + sl + 2 >= sizeof(_seg)) break;
    memcpy(_seg + pos, s->syl, sl);
    pos += sl;
  }
  if (covered < len) {
    // 结尾还有没构成完整音节的数字，直接展示，方便用户判断还差几位
    if ((size_t)pos + 1 < sizeof(_seg)) _seg[pos++] = ' ';
    for (int i = covered; i < len && (size_t)pos + 2 < sizeof(_seg); ++i) _seg[pos++] = digits[i];
  }
  _seg[pos] = 0;
}

int CandidateManager::build(const char* digits, int len) {
  clear();
  if (!_dict || len <= 0) return 0;
  rebuildSegment(digits, len);

  // 音节边界长度（含全长）
  int idx[DIGIT_BUFFER_MAX];
  int covered = 0;
  int sylCnt = _dict->segment(digits, len, idx, DIGIT_BUFFER_MAX, &covered);

  // 单音节整串（zhu=948、jun=586 这类）先按读音分组：
  // 九键一个键会混进好几个音节，不分组的话 200+ 条候选按词频排，
  // 「猪」(在 zhu 组第 16)、「俊」(在 jun 组第 6) 根本翻不到。
  if (sylCnt == 1 && covered == len) {
    return buildSingleSyllable(digits, len);
  }

  int bounds[DIGIT_BUFFER_MAX + 1];
  int nBounds = 0;
  int acc = 0;
  for (int i = 0; i < sylCnt; ++i) {
    const SyllableInfo* s = _dict->syllable(idx[i]);
    if (!s) break;
    acc += s->dlen;
    bounds[nBounds++] = acc;
  }
  if (covered == len && nBounds > 0 && bounds[nBounds - 1] != len) bounds[nBounds++] = len;
  bounds[nBounds++] = len;  // 兜底：整串也查一次（可能不是音节边界，但仍允许命中）

  for (int bi = nBounds - 1; bi >= 0 && _n < MAX_CANDIDATES; --bi) {
    int L = bounds[bi];
    if (L <= 0 || L > len) continue;
    // 单音节（如 zhu）同音字很多，一页一页翻不出来：这里一次多取一些，
    // 让候选总数能到 MAX_CANDIDATES，靠左右键翻页就能翻到「猪」「俊」这类字。
    DictHit tmp[MAX_CANDIDATES];
    int want = MAX_CANDIDATES - _n;
    if (want <= 0) break;
    int got = _dict->lookupExact(digits, L, tmp, want);
    for (int k = 0; k < got && _n < MAX_CANDIDATES; ++k) {
      tmp[k].coverage = (uint8_t)L;
      tmp[k].complete = (L == len);
      _items[_n++] = tmp[k];
    }
  }

  // 插入排序：先按 整串命中，再按词频降，再按覆盖长度降
  for (int i = 1; i < _n; ++i) {
    DictHit key = _items[i];
    int j = i - 1;
    while (j >= 0) {
      const DictHit& cur = _items[j];
      bool better = (rankOf(key) < rankOf(cur)) ||
                    (rankOf(key) == rankOf(cur) && key.freq > cur.freq) ||
                    (rankOf(key) == rankOf(cur) && key.freq == cur.freq &&
                     key.coverage > cur.coverage);
      if (!better) break;
      _items[j + 1] = _items[j];
      --j;
    }
    _items[j + 1] = key;
  }

  // 去重（同字同拼音只留一条）
  int out = 0;
  for (int i = 0; i < _n; ++i) {
    bool dup = false;
    for (int j = 0; j < out; ++j) {
      if (strcmp(_items[j].text, _items[i].text) == 0) {
        dup = true;
        break;
      }
    }
    if (!dup) _items[out++] = _items[i];
  }
  _n = out;
  _sel = 0;
  _page = 0;
  return _n;
}

int CandidateManager::buildSingleSyllable(const char* digits, int len) {
  _keyLen = len;
  _cacheN = _dict->lookupExact(digits, len, _cache, GROUP_CACHE);
  if (_cacheN <= 0) return 0;

  // 收集这个键出现过的读音。文件内记录顺序是「主读音优先、词频降序」，
  // 所以第一条记录的读音就是最常用的那个读音。
  for (int i = 0; i < _cacheN; ++i) {
    char token[12];
    int k = 0;
    while (_cache[i].py[k] && _cache[i].py[k] != '\'' && k < 11) {
      token[k] = _cache[i].py[k];
      ++k;
    }
    token[k] = 0;
    if (k == 0) continue;
    int found = -1;
    for (int j = 0; j < _altN; ++j) {
      if (strcmp(_alt[j], token) == 0) {
        found = j;
        break;
      }
    }
    if (found < 0 && _altN < 8) {
      strncpy(_alt[_altN], token, 11);
      _alt[_altN][11] = 0;
      ++_altN;
    }
  }
  if (_altN == 0) return 0;
  _altSel = 0;
  fillFromGroup(_altSel);
  return _n;
}

void CandidateManager::fillFromGroup(int8_t idx) {
  _n = 0;
  _sel = 0;
  _page = 0;
  if (idx < 0 || idx >= _altN) return;
  const char* want = _alt[idx];
  int wantLen = (int)strlen(want);
  for (int i = 0; i < _cacheN && _n < MAX_CANDIDATES; ++i) {
    const char* py = _cache[i].py;
    if (strncmp(py, want, wantLen) != 0) continue;
    if (py[wantLen] != 0 && py[wantLen] != '\'') continue;
    DictHit hit = _cache[i];
    hit.coverage = (uint8_t)_keyLen;
    hit.complete = true;
    _items[_n++] = hit;
  }
  // 切分展示用当前读音，用户能看出现在是 zhu 还是 俊 所在的 jun
  snprintf(_seg, sizeof(_seg), "%s", want);
}

bool CandidateManager::cycleReading() {
  if (_altN <= 1) return false;
  _altSel = (_altSel + 1) % _altN;
  fillFromGroup(_altSel);
  return true;
}

int CandidateManager::pageCount() const {
  if (_n <= 0) return 1;
  return (_n + _pageSize - 1) / _pageSize;
}

bool CandidateManager::nextPage() {
  if (_page + 1 >= pageCount()) return false;
  ++_page;
  _sel = _page * _pageSize;
  if (_sel >= _n) _sel = _n - 1;
  return true;
}

bool CandidateManager::prevPage() {
  if (_page <= 0) return false;
  --_page;
  _sel = _page * _pageSize;
  if (_sel >= _n) _sel = _n - 1;
  return true;
}

void CandidateManager::setPage(int p) {
  if (p < 0) p = 0;
  if (p >= pageCount()) p = pageCount() - 1;
  _page = p;
  _sel = _page * _pageSize;
  if (_sel >= _n) _sel = _n > 0 ? _n - 1 : 0;
}

void CandidateManager::selectFirst() {
  _sel = 0;
  _page = 0;
}

void CandidateManager::selectNext() {
  if (_n <= 0) return;
  ++_sel;
  if (_sel >= _n) _sel = 0;
  _page = _sel / _pageSize;
}

void CandidateManager::selectPrev() {
  if (_n <= 0) return;
  --_sel;
  if (_sel < 0) _sel = _n - 1;
  _page = _sel / _pageSize;
}

void CandidateManager::selectIndex(int i) {
  if (i < 0 || i >= _n) return;
  _sel = i;
  _page = i / _pageSize;
}
