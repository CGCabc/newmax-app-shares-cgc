# -*- coding: utf-8 -*-
"""从 OCR 合同文本中抽取与付款/结算相关的上下文，输出到 tools/ocr_context.txt 便于审阅。"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "ocr_text")
OUT = os.path.join(HERE, "ocr_context.txt")

STRONG = re.compile(r"(结算方式|结算及|结算条款|付款方式|付款周期|付款期限|付款时间|付款节点|付款条件|账期|月结|预付款|预付|货到付款|款到发货|先款后货|先货后款|款清发货|现款交易|承兑|票到|对账|货款.{0,6}(支付|结清|付)|支付.{0,4}货款|日内付|日内结|天内|个工作日.{0,3}付款|付款)")
WEAK = re.compile(r"(结算|支付|付款|货款|账期|预付|月结|承兑|电汇|对账|发票|开票)")


def extract(path, max_lines=16):
    t = open(path, encoding="utf-8", errors="replace").read()
    lines = [l.strip() for l in t.split("\n") if l.strip()]
    chosen = []
    chosen_set = set()
    for i, l in enumerate(lines):
        if "=== PAGE" in l:
            continue
        if STRONG.search(l) and len(l) >= 5:
            for j in range(max(0, i - 1), min(len(lines), i + 2)):
                if "=== PAGE" not in lines[j] and j not in chosen_set:
                    chosen_set.add(j)
                    chosen.append(j)
    if not chosen:
        for i, l in enumerate(lines):
            if "=== PAGE" in l:
                continue
            if WEAK.search(l) and len(l) >= 8:
                for j in range(max(0, i - 1), min(len(lines), i + 2)):
                    if "=== PAGE" not in lines[j] and j not in chosen_set:
                        chosen_set.add(j)
                        chosen.append(j)
    chosen = sorted(chosen)
    out = []
    prev = None
    for j in chosen:
        if prev is not None and j - prev > 1:
            out.append("  …")
        out.append("  " + lines[j][:170])
        prev = j
    if len(out) > max_lines:
        out = out[:max_lines] + ["  …（截断）"]
    return out


def main():
    files = sorted(os.listdir(SRC))
    start = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    end = int(sys.argv[2]) if len(sys.argv) > 2 else len(files)
    chunks = []
    for f in files[start:end]:
        if not f.endswith(".txt"):
            continue
        p = os.path.join(SRC, f)
        t = open(p, encoding="utf-8", errors="replace").read()
        if "=== PAGE" not in t:
            continue
        chunks.append("### " + f[:-4])
        chunks.extend(extract(p))
        chunks.append("")
    txt = "\n".join(chunks)
    if len(sys.argv) > 3:
        with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as fh:
            fh.write(txt)
        print("written", sys.argv[3], len(txt))
    else:
        print(txt)


if __name__ == "__main__":
    main()
