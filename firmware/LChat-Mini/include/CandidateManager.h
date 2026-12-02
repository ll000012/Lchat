// ============================================================================
//  CandidateManager.h  —  候选构建、排序、分页、选择
//
//  构建逻辑（真实计算，不含任何硬编码短语）：
//    1. 用拼音音节表把数字串做 DP 切分，得到“音节边界”
//    2. 只有落在音节边界上的长度才可能是合法词条（词条的编码本来就是空音节拼接）
//    3. 对每个边界长度 L 做词库精确查找，L == 全长即“整串命中”，
//       L <  全长即“前缀命中”（上屏后剩余数字继续留在编码里）
//    4. 排序：整串命中优先 → 词频降序 → 覆盖长度降序
// ============================================================================
#pragma once

#include <Arduino.h>

#include "PinyinDictionary.h"
#include "config.h"

class CandidateManager {
 public:
  void begin(PinyinDictionary* dict) { _dict = dict; }

  // 依据编码重建候选；返回候选数量
  int build(const char* digits, int len);
  void clear();

  int count() const { return _n; }
  const DictHit* at(int i) const { return (i >= 0 && i < _n) ? &_items[i] : nullptr; }
  const DictHit* selected() const { return at(_sel); }

  void setPageSize(int size) { _pageSize = size < 1 ? 1 : size; }
  int pageSize() const { return _pageSize; }
  int pageCount() const;
  int page() const { return _page; }
  bool nextPage();
  bool prevPage();
  void setPage(int p);

  int selectedIndex() const { return _sel; }
  void selectFirst();
  void selectNext();
  void selectPrev();
  // 把绝对下标选中
  void selectIndex(int i);

  // 当前编码的切分展示，例如 "ni'hao"，未覆盖部分以数字追加
  const char* segmentedPinyin() const { return _seg; }

  // ---- 同键多读音（九键固有歧义：948 = zhu/xiu，586 = jun/luo/kun/lun/kuo）----
  // 单音节整串输入时按读音分组，默认只显示「最常用读音」的字，
  // 长按确认键可以换成下一个读音（否则 200+ 条混在一起，猪/俊根本翻不到）。
  int readingCount() const { return _altN; }
  int readingIndex() const { return _altN > 0 ? _altSel : 0; }
  bool cycleReading();

 private:
  void rebuildSegment(const char* digits, int len);
  int buildSingleSyllable(const char* digits, int len);
  void fillFromGroup(int8_t idx);

  PinyinDictionary* _dict = nullptr;
  DictHit _items[MAX_CANDIDATES];
  int _n = 0;
  int _sel = 0;
  int _page = 0;
  int _pageSize = 6;
  char _seg[48] = {0};

  static const int GROUP_CACHE = 96;
  DictHit _cache[GROUP_CACHE];   // 单音节键的全部命中（按文件顺序：主读音在前）
  int _cacheN = 0;
  char _alt[8][12];              // 该键出现过的读音
  int _altN = 0;
  int _altSel = 0;
  int _keyLen = 0;               // 当前单音节整串的编码长度
};
