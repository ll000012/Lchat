import struct
d=open(r"data\pinyin\dict.bin","rb").read()
magic,ver,rec,count=struct.unpack("<IHHI",d[:12])
body=d[12:]
def emulate(key, maxout=96, cap=40):
    hits=[]
    for i in range(count):
        r=body[i*rec:(i+1)*rec]
        if r[0:24].rstrip(b"\0").decode()==key:
            f=struct.unpack("<H",r[24:26])[0]
            t=r[28:28+r[26]].decode("utf-8"); p=r[44:44+r[27]].decode()
            hits.append((f,t,p))
            if len(hits)>=maxout: break
    alts=[]
    for f,t,p in hits:
        tok=p.split("'")[0]
        if tok not in alts: alts.append(tok)
    sel=alts[0]
    grp=[(f,t) for f,t,p in hits if p.split("'")[0]==sel][:cap]
    return alts, sel, [t for f,t in grp]
for key,target in (("948","猪"),("586","俊"),("943","喆"),("64","你")):
    alts,sel,grp=emulate(key)
    print(key,"读音",alts,"默认",sel,"候选前20:",grp[:20],"目标位置:",grp.index(target)+1 if target in grp else "无")
