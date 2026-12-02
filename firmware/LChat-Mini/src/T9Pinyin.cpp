#include "T9Pinyin.h"

namespace {
const char* const LETTERS[10] = {
    " 0",     // '0' 空格
    "",       // '1' 标点
    "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ",
};
const char* const SYMBOLS[10] = {
    " ",           // 0
    ",.;:?!",      // 1 常见的标点，循环选择
    "()[]",        // 2
    "<>{}",        // 3
    "+-*/",        // 4
    "=_~^",        // 5
    "%&#@",        // 6
    "\"'`",        // 7
    "￥$€",        // 8
    "…—·",         // 9
};
}  // namespace

char T9Pinyin::letterToDigit(char c) {
  if (c >= 'A' && c <= 'Z') c = (char)(c - 'A' + 'a');
  switch (c) {
    case 'a': case 'b': case 'c': return '2';
    case 'd': case 'e': case 'f': return '3';
    case 'g': case 'h': case 'i': return '4';
    case 'j': case 'k': case 'l': return '5';
    case 'm': case 'n': case 'o': return '6';
    case 'p': case 'q': case 'r': case 's': return '7';
    case 't': case 'u': case 'v': return '8';
    case 'w': case 'x': case 'y': case 'z': return '9';
    default: return 0;
  }
}

const char* T9Pinyin::lettersFor(char digit) {
  if (digit < '0' || digit > '9') return "";
  return LETTERS[digit - '0'];
}

const char* T9Pinyin::symbolGroup(char digit) {
  if (digit < '0' || digit > '9') return "";
  return SYMBOLS[digit - '0'];
}

int T9Pinyin::encodePhrase(const char* pinyin, char* out, int outMax) {
  int n = 0;
  for (const char* p = pinyin; *p; ++p) {
    if (*p == '\'') continue;
    char d = letterToDigit(*p);
    if (!d) return -1;
    if (n >= outMax - 1) return -1;
    out[n++] = d;
  }
  out[n] = 0;
  return n;
}
