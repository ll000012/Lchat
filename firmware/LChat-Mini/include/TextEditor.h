// ============================================================================
//  TextEditor.h  —  输入状态机 + 文本缓冲
//
//  Phase：
//    PHASE_NUM  九宫格数字编码阶段：按键往编码里加数字，候选只是预览
//    PHASE_CAND 候选选择阶段：上下切换候选、确认上屏、右键翻页
//  Mode：
//    MODE_CN 拼音  MODE_EN 英文多击  MODE_NUM 纯数字  MODE_SYM 符号多击
//
//  设计上刻意把「数字输入」和「候选确认」分成两个互斥阶段，
//  避免「选字时误删数字」「输数字时误确认候选」这两类冲突。
// ============================================================================
#pragma once

#include <Arduino.h>

#include "CandidateManager.h"
#include "PinyinDictionary.h"
#include "config.h"

class TextEditor {
 public:
  enum Mode : uint8_t { MODE_CN = 0, MODE_EN, MODE_NUM, MODE_SYM };
  enum Phase : uint8_t { PHASE_NUM = 0, PHASE_CAND };

  void begin(PinyinDictionary* dict, CandidateManager* cand);

  void reset();
  void clearText();

  Mode mode() const { return _mode; }
  void setMode(Mode m);
  void cycleMode();

  // 英文模式的大写开关（Wi-Fi 密码 / 账号密码常含大写字母）
  bool upper() const { return _upper; }
  void toggleUpper() { _upper = !_upper; }

  Phase phase() const { return _phase; }
  void enterCandidate();
  void exitCandidate();

  // 九宫格按键：'0'~'9'
  void pressDigit(char d);
  bool backspace();        // 删文本最后一个字符
  bool popDigit();         // 删最后一位编码
  bool clearComposing();   // 清空整段编码
  bool commitSelected();   // 上屏当前候选

  const char* text() const { return _text; }
  int byteLen() const { return (int)strlen(_text); }
  bool hasText() const { return _text[0] != 0; }
  bool empty() const { return _text[0] == 0 && _digits[0] == 0; }

  const char* digits() const { return _digits; }
  int digitLen() const { return _digitLen; }
  bool hasDigits() const { return _digitLen > 0; }

  CandidateManager& candidates() { return *_cand; }
  PinyinDictionary* dict() { return _dict; }

  // 输入框预览：已上屏文本 + 未上屏的候选（用于聊天界面底部）
  const char* preview();
  bool canSend() const;

  // 外部直接追加（登录页输入 L 号 / 密码时使用）
  bool append(const char* utf8);

  // 九宫格光标
  int gridRow() const { return _gridRow; }
  int gridCol() const { return _gridCol; }
  void setGridPos(int row, int col) { _gridRow = row; _gridCol = col; }

 private:
  bool appendByteSafe(const char* utf8, int n);
  void rebuildCandidates();
  void multiTap(char d, const char* group);
  void dropLastChar();

  PinyinDictionary* _dict = nullptr;
  CandidateManager* _cand = nullptr;

  char _text[TEXT_BUFFER_MAX + 1] = {0};
  char _digits[DIGIT_BUFFER_MAX + 1] = {0};
  int _digitLen = 0;

  Mode _mode = MODE_CN;
  bool _upper = false;   // 英文模式大写开关
  Phase _phase = PHASE_NUM;

  // 多击输入状态
  char _tapKey = 0;
  int _tapIndex = 0;
  uint32_t _tapDeadline = 0;
  int _tapStart = -1;   // -1 = 当前没有正在多击的字符（0 是合法下标，不能拿 0 当哨兵）

  int _gridRow = 0;
  int _gridCol = 0;

  char _preview[MSG_BODY_MAX + 48] = {0};
};
