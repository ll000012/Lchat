#pragma once

#include <Arduino.h>
#include <TFT_eSPI.h>

#include "config.h"

[[noreturn]] inline void lcFatal(const char* msg) {
  Serial.printf("[FATAL] %s\n", msg);
  while (true) delay(1000);
}
