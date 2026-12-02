import struct
from collections import defaultdict

path = r'D:\espchat\Lchat\firmware\LChat-Mini\data\pinyin\dict.bin'
d = open(path, 'rb').read()
magic, ver, rec, count = struct.unpack('<IHHI', d[:12])
body = d[12:]

groups = defaultdict(list)
for i in range(count):
    r = body[i * rec:(i + 1) * rec]
    key = r[0:24].rstrip(b'\x00').decode('ascii')
    freq = struct.unpack('<H', r[24:26])[0]
    tlen = r[26]
    plen = r[27]
    text = r[28:28 + tlen].decode('utf-8')
    py = r[44:44 + plen].decode('ascii')
    groups[key].append((freq, text, py))

for key, targets in (('948', ['猪']), ('586', ['俊', '军', '君'])):
    g = groups.get(key, [])
    print('key', key, 'total', len(g))
    by_py = defaultdict(list)
    for f, t, p in g:
        by_py[p.split("'")[0]].append((f, t))
    for py, lst in sorted(by_py.items(), key=lambda kv: -len(kv[1])):
        lst.sort(key=lambda x: -x[0])
        print('   py=%-6s n=%3d top8=%s' % (py, len(lst), [t for _, t in lst[:8]]))
    for tgt in targets:
        for py, lst in by_py.items():
            lst.sort(key=lambda x: -x[0])
            idx = [i for i, (f, t) in enumerate(lst) if t == tgt]
            if idx:
                print('   %s 在 %s 组排名 %d' % (tgt, py, idx[0] + 1))
