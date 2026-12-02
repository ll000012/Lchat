// 开机动画位图（自动生成，勿手改；改图请重跑 tools/make_boot_logos.py）
#pragma once

#include <Arduino.h>

#define BOOT_LOGO_W 120
#define BOOT_LOGO_H 160
#define BOOT_LOGO_BYTES 2400

extern const uint8_t kBootLogoCompany[BOOT_LOGO_BYTES];  // 飞远科技
extern const uint8_t kBootLogoFay[BOOT_LOGO_BYTES];      // FAY
