// ============================================================================
//  ButtonManager.h  —  五个实体按键：消抖 / 短按 / 长按 / 连发
//
//  事件语义（避免短按与长按互相踩踏的关键）：
//    · CLICK  ：按下并在 600ms 内松开，在「松开」时上报一次
//    · LONG   ：按住满 600ms 立即上报一次，之后不再上报（松开时也不补 CLICK）
//    · REPEAT ：只有开启连发的键（上/下）在长按后周期性上报
//  因此同一个按键在任意一次接触中，只会产生 CLICK 或 (LONG/REPEAT) 其中一类，
//  不会出现「短按功能 + 长按功能」同时触发。
// ============================================================================
#pragma once

#include <Arduino.h>

#include "config.h"

enum BtnId : uint8_t { BTN_UP = 0, BTN_DOWN, BTN_LEFT, BTN_RIGHT, BTN_OK, BTN_COUNT };

enum BtnEvent : uint8_t { EV_NONE = 0, EV_CLICK, EV_LONG, EV_REPEAT, EV_RELEASE };

struct ButtonEvent {
  BtnId id;
  BtnEvent type;
};

class ButtonManager {
 public:
  void begin();

  // 每轮 loop 调用；内部完成消抖、长按、连发判定并把事件压入队列
  void update();

  // 取事件（FIFO），无事件返回 false
  bool poll(ButtonEvent& out);

  bool isHeld(BtnId id) const { return _st[id].down; }
  uint32_t heldMs(BtnId id) const;

 private:
  struct State {
    uint8_t pin;
    bool stable;       // 消抖后的电平，true = 按下
    bool raw;
    uint32_t tLevel;   // 最后一次电平变化
    uint32_t tDown;    // 按下的时刻
    uint32_t tLastRep;
    bool longSent;
    bool down;
    bool repeatable;
  };
  void push(BtnId id, BtnEvent ev);

  State _st[BTN_COUNT] = {
      {PIN_BTN_UP, false, false, 0, 0, 0, false, false, true},
      {PIN_BTN_DOWN, false, false, 0, 0, 0, false, false, true},
      {PIN_BTN_LEFT, false, false, 0, 0, 0, false, false, false},
      {PIN_BTN_RIGHT, false, false, 0, 0, 0, false, false, false},
      {PIN_BTN_OK, false, false, 0, 0, 0, false, false, false},
  };
  static const uint8_t QUEUE_LEN = 16;
  ButtonEvent _q[QUEUE_LEN];
  uint8_t _head = 0, _tail = 0;
};
