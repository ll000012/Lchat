// ============================================================================
//  PinyinDictionary.h  —  音节表 + 定长记录词库（LittleFS 内按需读取）
//
//  文件格式由 tools/build_dict.py 生成，字段偏移与接口常量一一对应：
//    dict.bin : magic/u16 ver/u16 recSize/u32 count，随后 68 字节定长记录
//               记录：key[24] freq(u16) textLen(1) pyLen(1) text[16] py[24]
//    syl.bin  : magic/u16 ver/u16 count，随后 20 字节定长记录
//               记录：digits[8] digitsLen syl[8] sylLen used freqHint
//    user.bin : 与 dict.bin 记录格式相同，仅追加，用于用户自定义词/词频学习
// ============================================================================
#pragma once

#include <Arduino.h>
#include <FS.h>

#include "config.h"

struct DictHit {
  char text[16];
  char py[24];
  uint16_t freq = 0;
  uint8_t textLen = 0;
  uint8_t coverage = 0;  // 该候选消耗掉的数字位数
  bool complete = false; // 是否覆盖了全部输入数字
  bool userWord = false;
};

struct SyllableInfo {
  char digits[8];
  char syl[8];
  uint8_t dlen = 0;
  uint8_t slen = 0;
};

class PinyinDictionary {
 public:
  bool begin();

  // ---- 音节表 ----
  int syllableCount() const { return _sylCount; }
  const SyllableInfo* syllable(int idx) const;
  int findSyllableByDigits(const char* digits, int len) const;

  // 把数字串切成音节：返回音节数量；coveredLen 返回被覆盖的数字位数
  // （结尾不足一个完整音节的数字会被留下，由上层当作“待续”处理）
  int segment(const char* digits, int len, int* outIdx, int maxOut, int* coveredLen) const;

  // ---- 词库 ----
  // 精确匹配某个数字串（不做前缀/后缀推断），结果按词频降序
  int lookupExact(const char* digits, int len, DictHit* out, int maxOut);
  int userCount() const { return _userCount; }
  uint32_t recordCount() const { return _recCount; }

  // ---- 用户词 / 历史词频 ----
  bool addUserWord(const char* text, const char* digits, const char* py, uint16_t freq);
  // 上屏后累加使用次数，实现“历史词频优化”
  void bumpUsage(const char* text, const char* digits, const char* py);
  bool resetUserDict();

 private:
  static const int USER_MAX = 200;
  bool loadUserDict();
  bool readRecord(uint32_t index, DictHit* out, char* key24) const;
  int scanEquals(const char* key24, DictHit* out, int maxOut);

  mutable fs::File _dict;
  mutable fs::File _sylFile;
  uint32_t _recCount = 0;
  uint16_t _recSize = 0;
  uint32_t _dictCount = 0;

  int _sylCount = 0;
  SyllableInfo _syl[512];

  DictHit _user[USER_MAX];
  char _userKeys[USER_MAX][24];
  uint32_t _userCount = 0;
};
