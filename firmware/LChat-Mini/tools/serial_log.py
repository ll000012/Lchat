import serial, time, sys
port = serial.Serial("COM3", 115200, timeout=1)
port.setDTR(False); port.setRTS(True); time.sleep(0.12)
port.setRTS(False); time.sleep(0.05)
port.reset_input_buffer()
buf = []
t0 = time.time()
while time.time() - t0 < 18:
    line = port.readline()
    if not line:
        continue
    s = line.decode("utf-8", "replace").rstrip()
    buf.append(s)
port.close()
open("boot_new.txt", "w", encoding="utf-8").write("\n".join(buf))
for s in buf:
    if any(k in s for k in ("LChat", "[FS]", "[FONT]", "[WIFI]", "[AUTH]", "[PANEL]", "badreset", "WDT", "[DICT]", "[EDIT]")):
        print(s)
print("TOTAL", len(buf))
