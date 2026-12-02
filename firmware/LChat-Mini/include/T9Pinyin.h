// ============================================================================
//  T9Pinyin.h  —  九键字母表与编码工具
//
//  与 tools/t9_map.py 使用同一张映射表，保证「生成端」与「固件端」的编码一致。
// ============================================================================
#pragma once

#include <Arduino.h>

class T9Pinyin {
 public:
  static char letterToDigit(char c);          // 'a' -> '2'，非法返回 0
  static const char* lettersFor(char digit);  // '2' -> "ABC"
  static const char* symbolGroup(char digit); // 符号模式下的候选组
  static bool isDigit(char c) { return c >= '0' && c <= '9'; }

  // 拼音串（可带 ' 分隔符）转九键数字串，返回长度，失败返回 -1
  static int encodePhrase(const char* pinyin, char* out, int outMax);
};
