// ============================================================================
//  Storage.h  —  LittleFS 挂载与文件状态检查
// ============================================================================
#pragma once

#include <Arduino.h>

namespace LCStorage {

// 挂载 LittleFS。成功返回 true。
bool begin();

// 检查字库/词库是否齐全，并把缺失项写进 missing（逗号分隔）。
bool checkAssets(String& missing);

// 分区与容量信息（设置页展示用）
void printInfo();

}  // namespace LCStorage
