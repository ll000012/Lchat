import struct
d=open(r"data\pinyin\syl.bin","rb").read()
magic,ver,cnt=struct.unpack("<IHH",d[:8])
body=d[8:]
print("count",cnt)
for i in range(cnt):
    r=body[i*20:(i+1)*20]
    dg=r[0:8].rstrip(b"\0").decode(); sy=r[9:17].rstrip(b"\0").decode()
    if dg in ("586","948","386","943","44626"):
        print(i, dg, sy, "used",r[18], "fq64",r[19])
