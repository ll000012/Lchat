"""生成 LChat Mini 用的 16x16 单色表情字库 + C++ 码点表。

输出：
    data/fonts/emoji16.bin   格式：header 16B / dir(count*8B: u32 cp + u32 offset) / bitmap 32B
    include/EmojiList.h      EMOJI_COUNT + EMOJI_CP[]（固件表情选择器用同一份顺序）

为什么单独一个文件：主字库的目录项是 u16 码点，放不下 U+1F600 这类 4 字节表情，
所以表情单独建表，同样走 LittleFS 按需读 32 字节，不占 RAM。

字形来源：Windows 的 seguiemj.ttf（彩色 emoji 字体，PIL 以灰度渲染出轮廓），
渲染不出来的码点在生成时自动剔除，保证表里每个码点都能画出来。

用法：
    python tools/gen_emoji.py
    python tools/gen_emoji.py --font C:/Windows/Fonts/seguisym.ttf
"""

import argparse
import os
import struct

from PIL import Image, ImageDraw, ImageFont

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(BASE_DIR, 'data', 'fonts')
INC_DIR = os.path.join(BASE_DIR, 'include')

CELL = 16
THRESHOLD = 110
MIN_INK = 8          # 少于这么多墨点的视为“该字体没有这个字形”

# 96 个常用表情，都是单码点（不用 ZWJ 组合/变体选择符，避免设备端切分歧义）
CANDS = [
    0x1F600, 0x1F603, 0x1F604, 0x1F601, 0x1F606, 0x1F605, 0x1F602, 0x1F923,
    0x1F60A, 0x1F60D, 0x1F970, 0x1F618, 0x1F61C, 0x1F914, 0x1F610, 0x1F615,
    0x1F61E, 0x1F622, 0x1F62D, 0x1F620, 0x1F624, 0x1F631, 0x1F634, 0x1F92F,
    0x1F44D, 0x1F44E, 0x1F44C, 0x1F64F, 0x1F4AA, 0x1F44F, 0x1F91D, 0x270C,
    0x2764, 0x1F494, 0x1F525, 0x1F389, 0x1F381, 0x1F33A, 0x1F31F, 0x2600,
    0x1F319, 0x1F327, 0x26C4, 0x1F308, 0x1F36A, 0x1F37A, 0x1F355, 0x2615,
    0x1F4A9, 0x1F47B, 0x1F921, 0x1F480, 0x1F436, 0x1F431, 0x1F437, 0x1F414,
    0x1F680, 0x1F4B0, 0x1F4DA, 0x1F4F1, 0x1F4BB, 0x2705, 0x274C, 0x26A0,
    0x1F3B5, 0x1F3AE, 0x26BD, 0x1F3C6, 0x1F947, 0x1F4F7, 0x1F3AC, 0x1F4FA,
    0x1F6B4, 0x1F3C3, 0x1F483, 0x1F46F, 0x1F440, 0x1F441, 0x1F48B, 0x1F484,
    0x1F451, 0x1F452, 0x1F48E, 0x1F4F8, 0x1F50B, 0x1F4A1, 0x1F511, 0x1F512,
    0x1F4E6, 0x1F4E7, 0x1F4E2, 0x1F514, 0x23F0, 0x1F550, 0x1F4C5, 0x1F30D,
]


def render(font, ch):
    img = Image.new('L', (CELL * 2, CELL * 2), 0)
    draw = ImageDraw.Draw(img)
    bbox = draw.textbbox((0, 0), ch, font=font)
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    x = (CELL - w) / 2 - bbox[0]
    y = (CELL - h) / 2 - bbox[1]
    draw.text((x, y), ch, font=font, fill=255)
    return img.crop((0, 0, CELL, CELL))


def to_bitmap(img, thr):
    px = img.load()
    out = bytearray()
    ink = 0
    for row in range(CELL):
        word = 0
        for col in range(CELL):
            if px[col, row] >= thr:
                word |= 1 << (15 - col)
                ink += 1
        out += struct.pack('>H', word)
    return bytes(out), ink


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--font', default=r'C:\Windows\Fonts\seguiemj.ttf')
    ap.add_argument('--threshold', type=int, default=THRESHOLD)
    args = ap.parse_args()
    if not os.path.exists(args.font):
        raise SystemExit(f'找不到字体文件：{args.font}')
    font = ImageFont.truetype(args.font, CELL)

    kept, bitmaps = [], []
    for cp in CANDS:
        bm, ink = to_bitmap(render(font, chr(cp)), args.threshold)
        if ink < MIN_INK:
            print(f'  跳过 U+{cp:04X}（墨点 {ink}）')
            continue
        kept.append(cp)
        bitmaps.append(bm)

    os.makedirs(OUT_DIR, exist_ok=True)
    dir_start = 16
    data_start = dir_start + 8 * len(kept)
    header = bytearray()
    header += b'LCE1'
    header += struct.pack('<HBBBB', 1, 1, CELL, CELL, 0)
    header += struct.pack('<IH', len(kept), 0)
    dir_bytes = bytearray()
    for idx, cp in enumerate(kept):
        dir_bytes += struct.pack('<II', cp, data_start + idx * 32)

    path = os.path.join(OUT_DIR, 'emoji16.bin')
    with open(path, 'wb') as fp:
        fp.write(header)
        fp.write(dir_bytes)
        for bm in bitmaps:
            fp.write(bm)

    lines = ['// 由 tools/gen_emoji.py 自动生成，请勿手改。',
             '#pragma once', '#include <stdint.h>', '',
             f'#define EMOJI_COUNT {len(kept)}',
             'static const uint32_t EMOJI_CP[EMOJI_COUNT] = {']
    for i in range(0, len(kept), 8):
        chunk = ', '.join(f'0x{c:04X}' for c in kept[i:i + 8])
        lines.append('    ' + chunk + ',')
    lines.append('};')
    os.makedirs(INC_DIR, exist_ok=True)
    with open(os.path.join(INC_DIR, 'EmojiList.h'), 'w', encoding='utf-8') as fp:
        fp.write('\n'.join(lines) + '\n')

    print(f'表情字库: {path}  {len(kept)} 字形  {os.path.getsize(path) / 1024:.1f} KB')


if __name__ == '__main__':
    main()
