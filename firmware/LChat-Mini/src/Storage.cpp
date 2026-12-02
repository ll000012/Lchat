#include "Storage.h"

#include <LittleFS.h>

#include "config.h"

namespace LCStorage {

bool begin() {
  // formatOnFail=false：格式化会丢掉用户词库，必须显式由设置页触发
  if (!LittleFS.begin(false, "/littlefs", 10, "littlefs")) {
    LOGLN("[FS] LittleFS 挂载失败，请先执行 pio run -t uploadfs");
    return false;
  }
  LOGF("[FS] LittleFS 已挂载，总 %u KB / 已用 %u KB\n",
       (unsigned)(LittleFS.totalBytes() / 1024), (unsigned)(LittleFS.usedBytes() / 1024));
  return true;
}

bool checkAssets(String& missing) {
  missing = "";
  struct Item {
    const char* path;
    const char* what;
  } items[] = {
      {FS_FONT_PATH, "fonts/lcfont16.bin"},
      {FS_DICT_PATH, "pinyin/dict.bin"},
      {FS_SYL_PATH, "pinyin/syl.bin"},
  };
  bool ok = true;
  for (const auto& it : items) {
    if (!LittleFS.exists(it.path)) {
      ok = false;
      if (missing.length()) missing += ", ";
      missing += it.what;
    }
  }
  if (!ok) LOGF("[FS] 缺少文件：%s\n", missing.c_str());
  return ok;
}

void printInfo() {
  LOGF("[FS] total=%u used=%u\n", (unsigned)LittleFS.totalBytes(),
       (unsigned)LittleFS.usedBytes());
}

}  // namespace LCStorage
