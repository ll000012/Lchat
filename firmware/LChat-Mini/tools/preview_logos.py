import struct, io

def load(p):
    d = open(p, 'rb').read()
    off = struct.unpack('<I', d[10:14])[0]
    w, h = struct.unpack('<ii', d[18:26])
    stride = ((w + 31) // 32) * 4
    rows = []
    for y in range(h):
        base = off + (h - 1 - y) * stride
        row = []
        for x in range(w):
            row.append(1 if d[base + (x >> 3)] & (0x80 >> (x & 7)) else 0)
        rows.append(row)
    return w, h, rows

paths = [
    (r'C:\Users\user\Documents\xwechat_files\wxid_nsyg9sycnnd112_4d61\msg\file\2026-11\飞远科技.bmp', 'feiyuan'),
    (r'C:\Users\user\Documents\xwechat_files\wxid_nsyg9sycnnd112_4d61\msg\file\2026-11\FAY.bmp', 'fay'),
]
out = []
for p, name in paths:
    w, h, rows = load(p)
    out.append('%s %dx%d' % (name, w, h))
    for y in range(0, h, 4):
        r = rows[y]
        out.append(''.join('#' if r[x * 2:x * 2 + 2].count(1) else '.' for x in range(w // 2)))
open(r'D:\espchat\Lchat\firmware\LChat-Mini\logo_preview.txt', 'w', encoding='utf-8').write('\n'.join(out))
print('ok')
