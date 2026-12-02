import struct, sys

path = r'D:\espchat\Lchat\firmware\LChat-Mini\data\fonts\lcfont16.bin'
d = open(path, 'rb').read()
magic, ver, bpp, w, h = d[:4], struct.unpack('<H', d[4:6])[0], d[6], d[7], d[8]
count = struct.unpack('<I', d[10:14])[0]
dir_start = 16
cps = {}
blank = 0
for i in range(count):
    cp, off = struct.unpack('<HI', d[dir_start + i * 6: dir_start + i * 6 + 6])
    cps[cp] = off
    if not any(d[off:off + 32]):
        blank += 1
print('magic=%r ver=%d bpp=%d %dx%d count=%d blank=%d (%.1f%%) size=%.1fKB'
      % (magic, ver, bpp, w, h, count, blank, blank * 100.0 / count, len(d) / 1024))
tests = [(0x56E7, '囧'), (0x2460, '①'), (0x2103, '℃'), (0x2605, '★'), (0x3001, '、'),
         (0xFF01, '！'), (0x4E00, '一'), (0x9FA5, '龚'), (0x3400, '㐀'), (0x1F600, '😀')]
for cp, ch in tests:
    print('U+%04X %s -> %s' % (cp, ch, '有' if cp in cps else '缺'))
