import io

p = r'D:\espchat\Lchat\firmware\LChat-Mini\tools\build_dict.py'
src = io.open(p, encoding='utf-8').read()

pairs = [
    (
        '        records.append((digits, min(final_freq, 65535), word, "\'".join(py)))',
        '        records.append((digits, min(final_freq, 65535), word, "\'".join(py), 1))',
    ),
    (
        '            f = min(freq * 4, 63000) if idx == 0 else max(freq // 6, 1)\n'
        '            records.append((digits, min(f, 65535), ch, reading))',
        '            # 权重保持真实词频；「主读音优先」改用排序键实现（见 write_dict）\n'
        '            records.append((digits, min(freq, 65535), ch, reading, 1 if idx == 0 else 0))',
    ),
    (
        '        records.append((digits, min(boost, 65535), word, "\'".join(py)))',
        '        records.append((digits, min(boost, 65535), word, "\'".join(py), 1))',
    ),
    (
        "    # 排序：数字串（NUL 补齐后按字节序）=> 词频降序\n"
        "    records.sort(key=lambda r: (r[0].ljust(KEY_MAX, '\\x00'), -r[1]))",
        "    # 排序：数字串（NUL 补齐后按字节序）=> 主读音优先 => 词频降序\n"
        "    # 同一按键会混入多个音节（948=zhu/xiu、586=jun/luo/kun/lun/kuo），\n"
        "    # 把「该字的主读音」排前面、多音字的别读排后面，固件顺序读取即得到合理排序。\n"
        "    records.sort(key=lambda r: (r[0].ljust(KEY_MAX, '\\x00'), -r[4], -r[1]))",
    ),
    (
        '    for digits, freq, text, py in records:',
        '    for digits, freq, text, py, primary in records:',
    ),
]

for old, new in pairs:
    if old not in src:
        print('MISS:', old.splitlines()[0])
        continue
    src = src.replace(old, new, 1)
    print('OK  :', new.splitlines()[0][:90])

io.open(p, 'w', encoding='utf-8', newline='\n').write(src)
print('written')
