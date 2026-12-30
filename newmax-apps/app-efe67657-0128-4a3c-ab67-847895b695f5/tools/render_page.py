# -*- coding: utf-8 -*-
"""单页渲染合同 PDF 为 PNG（DPI <= 180，最长边 <= 2400px），用于人工核对勾选项/手写内容。
用法：python tools/render_page.py --pdf "xxx.pdf" --page 3 --out tools/pages/xxx_p3.png
"""
import argparse
import os
import warnings

warnings.filterwarnings("ignore")
import fitz

SRC_DIR = r"C:/Users/EDY/Desktop/浙江睿泽工作/上游合同（双方盖章）"
MAX_EDGE = 2400
MAX_DPI = 180


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", required=True, help="合同文件名或子串")
    ap.add_argument("--page", type=int, required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--dpi", type=int, default=150)
    args = ap.parse_args()

    name = args.pdf
    if not os.path.exists(name):
        cands = [f for f in os.listdir(SRC_DIR) if name in f]
        if not cands:
            raise SystemExit("not found: " + name)
        name = os.path.join(SRC_DIR, cands[0])
    doc = fitz.open(name)
    pg = doc[args.page - 1]
    w, h = pg.rect.width, pg.rect.height
    dpi = min(MAX_DPI, max(72, args.dpi))
    if max(w, h) / 72.0 * dpi > MAX_EDGE:
        dpi = int(MAX_EDGE / (max(w, h) / 72.0))
    pix = pg.get_pixmap(dpi=dpi, colorspace=fitz.csRGB, alpha=False)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    pix.save(args.out)
    print("saved", args.out, pix.width, pix.height, "dpi", dpi, "page", args.page, "of", doc.page_count, os.path.basename(name))


if __name__ == "__main__":
    main()
