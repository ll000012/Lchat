"""从 jieba 词典 + pypinyin 生成 LChat Mini 的九键拼音词库。

输入：
    - jieba 自带 dict.txt（词 + 语料词频 + 词性），约 35 万条
    - pypinyin（汉字/词语读音）

输出：
    data/pinyin/syl.bin    音节表（数字串 <-> 拼音音节）
    data/pinyin/dict.bin   定长记录词库（单字 + 词语），按数字串排序，可二分查找

设计要点：
    1. 每条记录都用同一套九键编码，因此输入 64 -> ni/mi，输入 426 -> hao，
       输入 64426 -> nihao -> "你好" 都是同一份数据算出来的，不是硬编码。
    2. 记录定长（68 字节），固件用二分查找直接在 LittleFS 里定位，不整库加载进
       RAM。
    3. 多音字：单字会为每个读音各写一条记录，共用同一个汉字，因此
       "行" 同时出现在 xing / hang / heng 三组候选中。
    4. 可扩展：追加词条只需按同一格式扩容 dict.bin，或由固件写入 user.bin。

用法：
    python tools/build_dict.py
"""

import os
import struct
import sys
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE_DIR, 'tools'))

from t9_map import (  # noqa: E402
    RECORD_SIZE, OFF_KEY, KEY_MAX, TEXT_MAX, PY_MAX, syllable_to_digits,
)

from pypinyin import lazy_pinyin, pinyin, Style  # noqa: E402

OUT_DIR = os.path.join(BASE_DIR, 'data', 'pinyin')

# 收词规模：词语 12000 条；单字 **全量**（CJK 基本区 20992 字 + 词典里的字），
# 以前只取 4200 个单字，导致「猪(zhu)」「俊(jun)」这类字排不进候选。
MAX_WORDS = 12000
MAX_CHARS = None
MAX_WORD_LEN = 4
MIN_WORD_FREQ = 60

# 聊天高频短语补充（这些词条同样来自公开语料，只是未必排在 jieba 前列，
# 手工提高权重让它们在候选里优先出现）。这不是“硬编码输入结果”，
# 而是词库数据的一部分，用户完全可以自行增删。
CHAT_BOOST = {
    '你好': 90000, '在吗': 86000, '在不在': 70000, '谢谢': 88000, '好的': 87000,
    '收到': 82000, '可以': 84000, '不行': 60000, '哈哈': 83000, '晚安': 76000,
    '早安': 70000, '再见': 78000, '没事': 74000, '知道了': 72000, '为什么': 79000,
    '什么': 85000, '怎么': 83000, '哪里': 73000, '现在': 80000, '今天': 81000,
    '明天': 77000, '昨天': 70000, '吃饭': 69000, '睡觉': 66000, '好好学习': 50000,
    '不好意思': 62000, '对不起': 70000, '没关系': 68000, '等一下': 65000,
    '马上': 64000, '在干嘛': 61000, '叫什么': 58000, '男朋友': 56000,
    '女朋友': 56000, '生日快乐': 54000, '新年快乐': 52000,
}


def is_cjk(ch: str) -> bool:
    return '\u4e00' <= ch <= '\u9fff'


def all_cjk_chars():
    """CJK 基本区全量（4E00-9FFF），保证常用字一个不漏。"""
    return [chr(cp) for cp in range(0x4E00, 0x9FFF + 1)]


def load_jieba_dict():
    import jieba
    path = os.path.join(os.path.dirname(jieba.__file__), 'dict.txt')
    words = {}
    chars = {}
    with open(path, 'r', encoding='utf-8') as fp:
        for line in fp:
            parts = line.split()
            if len(parts) < 2:
                continue
            word, freq = parts[0], parts[1]
            try:
                f = int(freq)
            except ValueError:
                continue
            if len(word) == 1:
                if is_cjk(word) and word not in chars:
                    chars[word] = f
            elif 2 <= len(word) <= MAX_WORD_LEN:
                if all(is_cjk(c) for c in word):
                    words[word] = max(words.get(word, 0), f)
    return words, chars


def char_scores(words, chars):
    """单字权重：取「词典单字频」与「含该字的词语频之和」的较大者。

    这样像「猪」「俊」这种单独出现频率一般、但常出现在高频词（猪肉/英俊）里的字，
    也能排到同音候选的前面，而不是被 4000 个高频字挤掉。
    """
    word_sum = defaultdict(int)
    for w, f in words.items():
        for ch in set(w):
            word_sum[ch] += f
    score = {}
    for ch in all_cjk_chars():
        s = max(chars.get(ch, 0), word_sum.get(ch, 0), 1)
        score[ch] = s
    # 词典里若有基本区之外的字，也一起收
    for ch, f in chars.items():
        score[ch] = max(score.get(ch, 1), f)
    return score


def collect_syllables(chars):
    """收集全部合法无声调音节（只保留 a-z 组成、且能映射到数字键的）。"""
    syl_freq = defaultdict(int)
    readings = {}
    for i, (ch, freq) in enumerate(chars.items()):
        for reading in pinyin(ch, style=Style.NORMAL, heteronym=True)[0]:
            reading = reading.strip()
            digits = syllable_to_digits(reading)
            if not digits:
                continue
            readings.setdefault(ch, []).append(reading)
            syl_freq[reading] = max(syl_freq[reading], freq)
        if (i + 1) % 4000 == 0:
            print('  读音 %d/%d' % (i + 1, len(chars)))
    return syl_freq, readings


def build_records(words, chars, readings):
    records = []
    used_syllables = set()

    # 1) 词语
    ranked = sorted(words.items(), key=lambda kv: -kv[1])[:MAX_WORDS]
    seen = {w for w, _ in ranked}
    # 聊天高频词必须进库，即使语料排名靠后
    for word in CHAT_BOOST:
        if word in words and word not in seen:
            ranked.append((word, words[word]))
            seen.add(word)
    for word, freq in ranked:
        py = lazy_pinyin(word)
        if len(py) != len(word):
            continue
        digits = ''
        ok = True
        for syl in py:
            d = syllable_to_digits(syl)
            if not d:
                ok = False
                break
            digits += d
        if not ok or len(digits) > KEY_MAX:
            continue
        used_syllables.update(py)
        boost = CHAT_BOOST.get(word)
        final_freq = max(freq, boost) if boost else freq
        records.append((digits, min(final_freq, 65535), word, "'".join(py), 1))

    # 2) 单字（全量；多音字每个读音一条，最多 3 个读音）
    ranked_chars = sorted(chars.items(), key=lambda kv: -kv[1])
    if MAX_CHARS:
        ranked_chars = ranked_chars[:MAX_CHARS]
    for ch, freq in ranked_chars:
        for idx, reading in enumerate(readings.get(ch, [])[:3]):
            digits = syllable_to_digits(reading)
            if not digits:
                continue
            used_syllables.add(reading)
            # 九键里一个键会混进多个音节（948 同时是 zhu 和 xiu，586 同时是 jun/luo/kun/lun），
            # 所以「本字主读音」必须优先：主读音 = 权重放大，次要读音（多音字的别读）压后。
            # 这样 zhu 里猪、竹、祝不会被「术(zhú)」「之(zhu 异读)」这类挤到后面。
            # 权重保持真实词频；「主读音优先」改用排序键实现（见 write_dict）
            records.append((digits, min(freq, 65535), ch, reading, 1 if idx == 0 else 0))

    # 3) 聊天短语（若词典里没有）
    for word, boost in CHAT_BOOST.items():
        if word in words:
            continue
        py = lazy_pinyin(word)
        digits = ''.join(syllable_to_digits(s) for s in py)
        if not digits or len(digits) > KEY_MAX:
            continue
        used_syllables.update(py)
        records.append((digits, min(boost, 65535), word, "'".join(py), 1))

    return records, used_syllables


SYL_RECORD = 20  # digits[8] + digitsLen(1) + syl[8] + sylLen(1) + 保留2


def write_syllables(syl_freq, used):
    os.makedirs(OUT_DIR, exist_ok=True)
    items = sorted(syl_freq.items())
    data = bytearray()
    data += struct.pack('<IHH', 0x4C435931, 1, len(items))  # magic 'LCY1', ver, count
    for syl, freq in items:
        digits = syllable_to_digits(syl)
        rec = bytearray(SYL_RECORD)
        rec[0:len(digits)] = digits.encode('ascii')
        rec[8] = len(digits)
        rec[9:9 + len(syl)] = syl.encode('ascii')
        rec[17] = len(syl)
        rec[18] = 1 if syl in used else 0
        rec[19] = min(freq // 64, 255)
        data += rec
    path = os.path.join(OUT_DIR, 'syl.bin')
    with open(path, 'wb') as fp:
        fp.write(data)
    return path, len(items)


def write_dict(records):
    os.makedirs(OUT_DIR, exist_ok=True)
    # 排序：数字串（NUL 补齐后按字节序）=> 主读音优先 => 词频降序
    # 同一按键会混入多个音节（948=zhu/xiu、586=jun/luo/kun/lun/kuo），
    # 把「该字的主读音」排前面、多音字的别读排后面，固件顺序读取即得到合理排序。
    records.sort(key=lambda r: (r[0].ljust(KEY_MAX, '\x00'), -r[4], -r[1]))
    body = bytearray()
    dedup = {}
    for digits, freq, text, py, primary in records:
        key = (digits, text, py)
        if key in dedup:
            continue
        dedup[key] = True
        rec = bytearray(RECORD_SIZE)
        rec[OFF_KEY:OFF_KEY + len(digits)] = digits.encode('ascii')
        struct.pack_into('<H', rec, 24, freq)
        tb = text.encode('utf-8')
        pb = py.encode('ascii')
        if len(tb) > TEXT_MAX:
            continue
        rec[26] = len(tb)
        rec[27] = min(len(pb), PY_MAX - 1)
        rec[28:28 + len(tb)] = tb
        rec[44:44 + min(len(pb), PY_MAX - 1)] = pb[:PY_MAX - 1]
        body += rec
    count = len(body) // RECORD_SIZE
    header = struct.pack('<IHHI', 0x4C434431, 1, RECORD_SIZE, count)  # magic 'LCD1'
    path = os.path.join(OUT_DIR, 'dict.bin')
    with open(path, 'wb') as fp:
        fp.write(header)
        fp.write(body)
    return path, count


def main():
    words, raw_chars = load_jieba_dict()
    chars = char_scores(words, raw_chars)
    print('  单字数 %d，词语数 %d' % (len(chars), len(words)))
    syl_freq, readings = collect_syllables(chars)
    records, used = build_records(words, chars, readings)
    dict_path, dict_count = write_dict(records)
    syl_path, syl_count = write_syllables(syl_freq, used)

    total_words = sum(1 for r in records if len(r[2]) > 1)
    print('音节表 : %s  %d 个音节  %.1f KB'
          % (syl_path, syl_count, os.path.getsize(syl_path) / 1024))
    print('词库   : %s  %d 条记录（词语 %d + 单字多读音） %.1f KB'
          % (dict_path, dict_count, total_words, os.path.getsize(dict_path) / 1024))

    # 自检：题目里给出的三个编码必须由数据算出
    for probe, expect in (('64', 'ni'), ('426', 'hao'), ('64426', 'ni\'hao')):
        hits = sorted([r for r in records if r[0] == probe], key=lambda r: -r[1])[:5]
        print('  自检 %s -> %s (目标 %s)'
              % (probe, [(r[2], r[3]) for r in hits], expect))

    # 自检：以前打不出来的字必须在同音候选里（排名 = 固件真实顺序：主读音优先，再词频）
    for ch in ('猪', '俊', '囧', '喆'):
        key = None
        for r in records:
            if r[2] == ch:
                key = r[0]
                break
        if not key:
            print('  自检 %s -> 不在词库！' % ch)
            continue
        same = sorted([r for r in records if r[0] == key],
                      key=lambda r: (-r[4], -r[1]))
        pos = [i for i, r in enumerate(same) if r[2] == ch]
        head = same[0][3] if same else ''
        print('  自检 %s -> 编码 %s，默认读音 %s，该键共 %d 条，排名 %s'
              % (ch, key, head, len(same), pos[0] + 1 if pos else '无'))
        # 该字所在读音组内的排名（固件按读音分组后就是这个位置）
        grp = [r for r in same if r[3].split("'")[0] == same[pos[0]][3].split("'")[0]] if pos else []
        gpos = [i for i, r in enumerate(grp) if r[2] == ch]
        print('       读音 %s 组内排名 %s / %d'
              % (grp[0][3].split("'")[0] if grp else '?',
                 gpos[0] + 1 if gpos else '无', len(grp)))


if __name__ == '__main__':
    main()
