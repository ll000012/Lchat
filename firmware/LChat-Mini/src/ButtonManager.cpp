#include "ButtonManager.h"

void ButtonManager::begin() {
  for (int i = 0; i < BTN_COUNT; ++i) {
    pinMode(_st[i].pin, INPUT_PULLUP);
    _st[i].raw = _st[i].stable = (digitalRead(_st[i].pin) == LOW);
    _st[i].tLevel = millis();
  }

  LOGLN("[BTN] 5 键初始化完成 (INPUT_PULLUP, 低电平有效)");
}

uint32_t ButtonManager::heldMs(BtnId id) const {
  if (!_st[id].down) return 0;
  return millis() - _st[id].tDown;
}

void ButtonManager::push(BtnId id, BtnEvent ev) {
  uint8_t next = (uint8_t)((_tail + 1) % QUEUE_LEN);
  if (next == _head) {  // 队列满，丢最旧的
    _head = (uint8_t)((_head + 1) % QUEUE_LEN);
  }
  _q[_tail].id = id;
  _q[_tail].type = ev;
  _tail = next;
}

bool ButtonManager::poll(ButtonEvent& out) {
  if (_head == _tail) return false;
  out = _q[_head];
  _head = (uint8_t)((_head + 1) % QUEUE_LEN);
  return true;
}

void ButtonManager::update() {
  const uint32_t now = millis();
  for (int i = 0; i < BTN_COUNT; ++i) {
    State& s = _st[i];
    bool raw = (digitalRead(s.pin) == LOW);
    if (raw != s.raw) {
      s.raw = raw;
      s.tLevel = now;

    }
    // 电平稳定超过消抖窗口才认账
    if (s.raw != s.stable && (now - s.tLevel) >= BTN_DEBOUNCE_MS) {
      s.stable = s.raw;
      if (s.stable) {  // 按下
        s.down = true;
        s.tDown = now;
        s.tLastRep = now;
        s.longSent = false;
      } else {  // 松开
        if (s.down && !s.longSent) push((BtnId)i, EV_CLICK);
        s.down = false;
        push((BtnId)i, EV_RELEASE);
      }
    }
    if (!s.down) continue;

    uint32_t held = now - s.tDown;
    if (!s.repeatable) {
      if (!s.longSent && held >= BTN_LONG_PRESS_MS) {
        s.longSent = true;
        push((BtnId)i, EV_LONG);
      }
    } else {
      // 连发键：长按后周期性上报 REPEAT，不产生 LONG
      if (held >= BTN_REPEAT_DELAY_MS &&
          (now - s.tLastRep) >= BTN_REPEAT_PERIOD_MS) {
        s.tLastRep = now;
        s.longSent = true;  // 已进入长按行为，松开时不再补发 CLICK
        push((BtnId)i, EV_REPEAT);
      }
    }
  }
}
