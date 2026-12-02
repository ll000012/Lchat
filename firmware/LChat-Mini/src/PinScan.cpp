// ============================================================================
//  PinScan.cpp  —  实物诊断：GPIO 实时扫描屏
//
//  用途：按键完全没反应、又不想开串口时，用屏幕直接看电平。
//  屏幕上列出 44pin 板可用的一组 GPIO，全部开 INPUT_PULLUP：
//    · 格子偏绿 = 该脚被拉低（接到 GND 了 / 按键按下）
//    · 格子偏暗 = 该脚为高（悬空）
//  按一下你的按键，对应格子会亮 —— 一眼就能知道按键实际接在哪几个脚。
//
//  说明：跳过 USB(19/20)、屏幕占用(7~11)、Flash(26~32)、UART0(43/44)、
//  以及 22~25 之类在本板上不引出的脚。
// ============================================================================
#include <Arduino.h>

#include "DisplayManager.h"
#include "Log.h"
#include "config.h"

namespace {

// 待扫描引脚（44pin N16R8 板上常引出的安全脚）
// 注意：绝不能扫 33~37 —— N16R8 的 8MB 八线 PSRAM 占这五个脚，
// 加内部上拉会把内存总线搞挂，表现就是任务看门狗复位循环 + 屏幕黑白闪。
const int PINS[] = {1, 2, 3, 4, 5, 6, 13, 14, 15, 16, 17, 18, 21, 38, 39, 40, 41, 42, 47, 48};
const int PIN_N = sizeof(PINS) / sizeof(PINS[0]);

const int COLS = 5;
const int CELL_W = 25;
const int CELL_H = 18;
const int X0 = 2;
const int Y0 = 26;

}  // namespace

// 在屏幕上跑 seconds 秒的扫描；期间按任意键都能看到对应格子变化。
void pinScanScreen(DisplayManager& d, int seconds) {
  for (int i = 0; i < PIN_N; ++i) pinMode(PINS[i], INPUT_PULLUP);

  uint32_t end = millis() + (uint32_t)seconds * 1000;
  while ((int32_t)(end - millis()) > 0) {
    d.fill(COL_BG);
    d.text(4, 4, "GPIO 扫描（按任意键看哪个亮）", COL_ACCENT, COL_BG);
    d.text(4, 20, "绿=被拉低  暗=高电平", COL_TEXT_DIM, COL_BG);

    for (int i = 0; i < PIN_N; ++i) {
      int col = i % COLS;
      int row = i / COLS;
      int x = X0 + col * CELL_W;
      int y = Y0 + row * CELL_H;
      bool low = (digitalRead(PINS[i]) == LOW);
      d.fillRect(x, y, CELL_W - 2, CELL_H - 2, low ? COL_OK : COL_PANEL);
      char buf[8];
      snprintf(buf, sizeof(buf), "%d", PINS[i]);
      d.text(x + 2, y + 1, buf, low ? COL_BG : COL_TEXT_DIM, low ? COL_OK : COL_PANEL);
    }

    int y = Y0 + ((PIN_N + COLS - 1) / COLS) * CELL_H + 8;
    d.text(4, y, "按完键看哪格变绿，", COL_TEXT, COL_BG);
    d.text(4, y + 16, "把对应脚号告诉我即可。", COL_TEXT, COL_BG);
    d.present();
    delay(80);
  }
  LOGLN("[SCAN] GPIO 扫描结束");
}
