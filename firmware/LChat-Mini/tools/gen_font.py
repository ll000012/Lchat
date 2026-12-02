"""把系统 TTF 转成 LChat Mini 用的 16x16 单色点阵字库（全量常用字符版）。

输出 data/fonts/lcfont16.bin，格式：
    header   16 字节：magic('LCF1') / version / bpp / w / h / count / reserved
    dir      count * 6 字节：uint16 codepoint + uint32 位图偏移
    bitmap   count * 32 字节：16 行，每行 2 字节（高位在左）

覆盖范围（比旧版 GB2312 大得多，解决「很多字没有」）：
  · ASCII 0x20-0x7E
  · Latin-1 补充 0xA0-0xFF
  · 通用标点 2000-206F、货币/字母式 20A0-20CF、箭头 2190-21FF、数学 2200-22FF
  · 几何图形 25A0-25FF、杂项符号 2600-26FF、装饰符 2700-27BF
  · CJK 标点 3000-303F、注音/部首 3100-312F + 31A0-31BF
  · CJK 扩展 A 3400-4DBF、CJK 基本区 4E00-9FFF（含 GB2312 全部 6763 字）
  · 兼容/全角 FF00-FFEF（全角字母数字、全角标点）
  合计约 3 万字形，单字 32 字节，文件约 1.1 MB，放 LittleFS，不占 RAM。

用法：
    python tools/gen_font.py                        # 默认 SimHei
    python tools/gen_font.py --font C:/Windows/Fonts/simsun.ttc
"""

import argparse
import os
import struct

from PIL import Image, ImageDraw, ImageFont

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(BASE_DIR, 'data', 'fonts')

FONT_SIZE = 16
CELL = 16
THRESHOLD = 96

# 需要覆盖的码点区间（闭区间）
RANGES = [
    (0x20, 0x7E),      # ASCII
    (0xA0, 0xFF),      # Latin-1 补充（含 ° ± × ÷ 等）
    (0x2000, 0x206F),  # 通用标点：— … ‘’ “” · ※ 等
    (0x20A0, 0x20CF),  # 货币符号
    (0x2100, 0x214F),  # 字母式符号（℃ ℉ № ™ 等）
    (0x2190, 0x21FF),  # 箭头
    (0x2200, 0x22FF),  # 数学运算符
    (0x2460, 0x24FF),  # 带圈数字/字母 ①②③
    (0x2500, 0x257F),  # 制表符 ─│┌
    (0x25A0, 0x25FF),  # 几何图形 ★ ● ■ ▲ ◆
    (0x2600, 0x26FF),  # 杂项符号 ☀ ☁ ☂
    (0x2700, 0x27BF),  # 装饰符 ✓ ✗
    (0x3000, 0x303F),  # CJK 标点 、。《》「」
    (0x3100, 0x312F),  # 注音符号
    (0x31A0, 0x31BF),  # 注音扩展
    (0x3400, 0x4DBF),  # CJK 扩展 A
    (0x4E00, 0x9FFF),  # CJK 基本区（20992 字）
    (0xFF00, 0xFFEF),  # 全角/兼容形式
]


def codepoints():
    cps = []
    for lo, hi in RANGES:
        cps.extend(range(lo, hi + 1))
    return sorted(set(cps))


def make_font(path, size):
    return ImageFont.truetype(path, size, index=0)


def render(font, ch):
    img = Image.new('L', (CELL * 2, CELL * 2), 0)
    draw = ImageDraw.Draw(img)
    bbox = draw.textbbox((0, 0), ch, font=font)
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    x = (CELL - w) / 2 - bbox[0]
    if ord(ch) < 0x7F:
        x = min(max(0 - bbox[0], (CELL - 8 - w) / 2 - bbox[0]), CELL - w - bbox[0])
        x = max(x, -bbox[0])
    y = (CELL - h) / 2 - bbox[1]
    draw.text((x, y), ch, font=font, fill=255)
    return img.crop((0, 0, CELL, CELL))


def to_bitmap(img):
    px = img.load()
    out = bytearray()
    for row in range(CELL):
        word = 0
        for col in range(CELL):
            if px[col, row] >= THRESHOLD:
                word |= 1 << (15 - col)
        out += struct.pack('>H', word)
    return bytes(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--font', default=r'C:\Windows\Fonts\simhei.ttf')
    ap.add_argument('--size', type=int, default=FONT_SIZE)
    args = ap.parse_args()
    if not os.path.exists(args.font):
        raise SystemExit('找不到字体文件：%s' % args.font)

    cps = codepoints()
    font = make_font(args.font, args.size)
    bitmaps = []
    # 渲染前先按 32 字节/字估算体积，超了就提前报警
    print('待渲染 %d 个字形（约 %.1f MB）' % (len(cps), len(cps) * 32 / 1024 / 1024))
    for i, cp in enumerate(cps):
        bitmaps.append(to_bitmap(render(font, chr(cp))))
        if (i + 1) % 5000 == 0:
            print('  ... %d/%d' % (i + 1, len(cps)))

    os.makedirs(OUT_DIR, exist_ok=True)
    dir_start = 16
    data_start = dir_start + 6 * len(cps)
    header = bytearray()
    header += b'LCF1'
    header += struct.pack('<HBBBB', 1, 1, CELL, CELL, 0)
    header += struct.pack('<IH', len(cps), 0)
    dir_bytes = bytearray()
    for idx, cp in enumerate(cps):
        dir_bytes += struct.pack('<HI', cp, data_start + idx * 32)

    path = os.path.join(OUT_DIR, 'lcfont%d.bin' % CELL)
    with open(path, 'wb') as fp:
        fp.write(header)
        fp.write(dir_bytes)
        for bm in bitmaps:
            fp.write(bm)
    print('字库: %s  %d 字形  %.1f KB' % (path, len(cps), os.path.getsize(path) / 1024))


if __name__ == '__main__':
    main()
