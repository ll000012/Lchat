from pypinyin import pinyin, Style
for ch in ("路","罗","果","格","俊","猪","之","术","顿"):
    print(ch, pinyin(ch, style=Style.NORMAL, heteronym=True))
