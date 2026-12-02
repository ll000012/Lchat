import struct
from collections import defaultdict
d=open(r"data\pinyin\dict.bin","rb").read()
magic,ver,rec,count=struct.unpack("<IHHI",d[:12])
body=d[12:]
def groups(key):
    g=defaultdict(list)
    for i in range(count):
        r=body[i*rec:(i+1)*rec]
        k=r[0:24].rstrip(b"\0").decode()
        if k!=key: continue
        f=struct.unpack("<H",r[24:26])[0]
        t=r[28:28+r[26]].decode("utf-8"); p=r[44:44+r[27]].decode()
        g[p.split("'")[0]].append((f,t))
    for v in g.values(): v.sort(key=lambda x:-x[0])
    return g
for key in ("948","586","386"):
    g=groups(key)
    print("key",key)
    for p,l in sorted(g.items(), key=lambda kv:-kv[1][0][0]):
        print("   %-5s head=%-6d n=%3d top=%s" % (p,l[0][0],len(l),[t for f,t in l[:6]]))
# count records per key order check
print("first 6 keys:", [body[i*rec:i*rec+6].decode(errors='replace') for i in range(3)])
