import struct
from collections import OrderedDict
d=open(r"data\pinyin\dict.bin","rb").read()
magic,ver,rec,count=struct.unpack("<IHHI",d[:12])
body=d[12:]
def rows(key):
    out=[]
    for i in range(count):
        r=body[i*rec:(i+1)*rec]
        if r[0:24].rstrip(b"\0").decode()!=key: continue
        f=struct.unpack("<H",r[24:26])[0]
        t=r[28:28+r[26]].decode("utf-8"); p=r[44:44+r[27]].decode()
        out.append((f,t,p))
    return out
for key in ("948","586","943"):
    rs=rows(key)
    g=OrderedDict()
    for f,t,p in rs: g.setdefault(p.split("'")[0],[]).append((f,t))
    print("key",key,"first rec",rs[0][1],rs[0][2],"groups:",[(k,len(v),v[0][1]) for k,v in g.items()])
