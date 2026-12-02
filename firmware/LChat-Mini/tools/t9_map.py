"""九键（T9）映射公共模块。

数字键 -> 字母（与手机传统九宫格一致）：
    1 标点      2 ABC   3 DEF
    4 GHI       5 JKL   6 MNO
    7 PQRS      8 TUV   9 WXYZ
    0 空格

固件的 T9Pinyin.cpp 使用同一张表，因此生成端与运行端编码必然一致。
"""

T9_LETTER_TO_DIGIT = {
    'a': '2', 'b': '2', 'c': '2',
    'd': '3', 'e': '3', 'f': '3',
    'g': '4', 'h': '4', 'i': '4',
    'j': '5', 'k': '5', 'l': '5',
    'm': '6', 'n': '6', 'o': '6',
    'p': '7', 'q': '7', 'r': '7', 's': '7',
    't': '8', 'u': '8', 'v': '8',
    'w': '9', 'x': '9', 'y': '9', 'z': '9',
}

# 记录格式（固件 PinyinDictionary.cpp 必须与此保持一致）
RECORD_SIZE = 68
OFF_KEY = 0        # 24 字节：九键数字串，NUL 补齐
OFF_FREQ = 24      # uint16 LE
OFF_TEXT_LEN = 26  # uint8：汉字 UTF-8 字节数
OFF_PY_LEN = 27    # uint8：拼音显示串字节数
OFF_TEXT = 28      # 16 字节
OFF_PY = 44        # 24 字节
KEY_MAX = 24
TEXT_MAX = 16
PY_MAX = 24


def syllable_to_digits(syllable: str) -> str:
    """把无声调拼音音节转换为九键数字串，非法字符返回空串。"""
    out = []
    for ch in syllable:
        digit = T9_LETTER_TO_DIGIT.get(ch)
        if digit is None:
            return ''
        out.append(digit)
    return ''.join(out)


def t9_letters(digit: str) -> str:
    return ''.join(sorted(k for k, v in T9_LETTER_TO_DIGIT.items() if v == digit))
