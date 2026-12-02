import struct
d=open(r"data\pinyin\dict.bin","rb").read()
magic,ver,rec,count=struct.unpack("<IHHI",d[:12])
body=d[12:]
for i in range(count):
    r=body[i*rec:(i+1)*rec]
    t=r[28:28+r[26]].decode("utf-8")
    if t in ("路","罗","果","格","猪","俊","术","之"):
        print(i, repr(r[0:24].rstrip(b"\0").decode()), "freq",struct.unpack("<H",r[24:26])[0], "text",t,"py",repr(r[44:44+r[27]].decode()),"tlen",r[26],"plen",r[27])
