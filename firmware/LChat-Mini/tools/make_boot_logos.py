# -*- coding: utf-8 -*-
"""把 1bpp BMP 开机图转成固件里能直接画的黑白位图。

用法：
  python tools/make_boot_logos.py --company 飞远科技.bmp --fay FAY.bmp

产物：
  include/BootLogos.h   尺寸 + 两张位图声明
  src/BootLogos.cpp     位图数据（bit=1 表示要画的“亮点”）

BMP 要求：1bpp、无压缩（否则先另存为 1 位色位图）。
自下而上存储的 BMP 会自动翻转成自上而下，行步长按 4 字节对齐处理。
"""
import argparse
import struct
import sys

W, H = 120, 160          # 屏是 128x160，图 120x160 居中留白


def load_1bpp(path):
    data = open(path, 'rb').read()
    if data[:2] != b'BM':
        raise SystemExit('不是 BMP：%s' % path)
    off = struct.unpack('<I', data[10:14])[0]
    hdr = struct.unpack('<I', data[14:18])[0]
    w, h = struct.unpack('<ii', data[18:26])
    bpp = struct.unpack('<H', data[26:28])[0]
    comp = struct.unpack('<I', data[30:34])[0]
    if bpp != 1 or comp != 0:
        raise SystemExit('%s：需要 1bpp 无压缩 BMP（当前 %dbpp comp=%d）' % (path, bpp, comp))
    if h < 0:
        raise SystemExit('%s：不支持自上而下的 BMP' % path)

    stride = ((w + 31) // 32) * 4
    rows = []
    for y in range(h):
        base = off + (h - 1 - y) * stride       # BMP 自下而上，翻转成自上而下
        bits = bytearray((w + 7) // 8)
        for x in range(w):
            if data[base + (x >> 3)] & (0x80 >> (x & 7)):
                bits[x >> 3] |= (0x80 >> (x & 7))   # 调色板 1 = 白（要画的亮点）
        rows.append(bytes(bits))
    return w, h, rows


def emit(name, src, dst, w, h, rows):
    out = bytearray()
    # 统一成 W×H：居中放置，四周补黑（不缩放，保证原图一个像素不被丢）
    ox, oy = (W - w) // 2, (H - h) // 2
    for y in range(H):
        bits = bytearray((W + 7) // 8)
        if 0 <= y - oy < h:
            for x in range(w):
                if rows[y - oy][x >> 3] & (0x80 >> (x & 7)):
                    px = x + ox
                    bits[px >> 3] |= (0x80 >> (px & 7))
        out += bits
    hex_rows = []
    per = 16
    for i in range(0, len(out), per):
        chunk = out[i:i + per]
        hex_rows.append('  ' + ', '.join('0x%02X' % b for b in chunk) + ',')
    body = '\n'.join(hex_rows)
    src.write('// 自动生成：tools/make_boot_logos.py（源文件 %s，%dx%d）\n' % (dst, w, h))
    src.write('#include "BootLogos.h"\n\n')
    src.write('const uint8_t %s[BOOT_LOGO_BYTES] = {\n%s\n};\n\n' % (name, body))
    print('%s: %d 字节（%dx%d 居中到 %dx%d）' % (name, len(out), w, h, W, H))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--company', required=True, help='第一阶段：飞远科技.bmp')
    ap.add_argument('--fay', required=True, help='第二阶段：FAY.bmp')
    ap.add_argument('--header', default='include/BootLogos.h')
    ap.add_argument('--source', default='src/BootLogos.cpp')
    args = ap.parse_args()

    hdr = open(args.header, 'w', encoding='utf-8')
    hdr.write('// 开机动画位图（自动生成，勿手改；改图请重跑 tools/make_boot_logos.py）\n')
    hdr.write('#pragma once\n\n#include <Arduino.h>\n\n')
    hdr.write('#define BOOT_LOGO_W %d\n#define BOOT_LOGO_H %d\n' % (W, H))
    hdr.write('#define BOOT_LOGO_BYTES %d\n\n' % (W * H // 8))
    hdr.write('extern const uint8_t kBootLogoCompany[BOOT_LOGO_BYTES];  // 飞远科技\n')
    hdr.write('extern const uint8_t kBootLogoFay[BOOT_LOGO_BYTES];      // FAY\n')
    hdr.close()

    src = open(args.source, 'w', encoding='utf-8')
    w, h, rows = load_1bpp(args.company)
    emit('kBootLogoCompany', src, '飞远科技.bmp', w, h, rows)
    w, h, rows = load_1bpp(args.fay)
    emit('kBootLogoFay', src, 'FAY.bmp', w, h, rows)
    src.close()


if __name__ == '__main__':
    main()
