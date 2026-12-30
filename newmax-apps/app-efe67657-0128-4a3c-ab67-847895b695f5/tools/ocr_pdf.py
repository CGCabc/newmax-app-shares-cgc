# -*- coding: utf-8 -*-
"""用 Windows 自带 OCR（zh-Hans-CN）逐页识别扫描件 PDF / 图片。

约束：每页单独渲染（DPI <= 180，最长边 <= 2400px），渲染成临时 PNG 后立即识别并删除。
用法：
    python tools/ocr_pdf.py --pdf "xxx.pdf" --out out.txt [--pages 1,2,3]
    python tools/ocr_pdf.py --image "xxx.jpg" --out out.txt
"""
import argparse
import os
import subprocess
import sys
import tempfile
import warnings

warnings.filterwarnings("ignore")
import fitz  # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
PS_SCRIPT = os.path.join(HERE, "win_ocr.ps1")
MAX_EDGE = 2400
MAX_DPI = 180


def ocr_image(image_path, out_txt):
    r = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS_SCRIPT,
         "-ImagePath", image_path, "-OutFile", out_txt],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if r.returncode != 0:
        return None, (r.stderr or r.stdout or "ocr failed").strip()
    if os.path.exists(out_txt):
        with open(out_txt, "r", encoding="utf-8-sig", errors="replace") as f:
            return f.read(), None
    return "", None


def render_page_png(doc, page_index, png_path):
    page = doc[page_index]
    w, h = page.rect.width, page.rect.height
    if w <= 0 or h <= 0:
        return False
    dpi = MAX_DPI
    longest_in = max(w, h) / 72.0
    if longest_in * dpi > MAX_EDGE:
        dpi = int(MAX_EDGE / longest_in)
    dpi = max(72, min(dpi, MAX_DPI))
    pix = page.get_pixmap(dpi=dpi, colorspace=fitz.csRGB, alpha=False)
    pix.save(png_path)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf")
    ap.add_argument("--image")
    ap.add_argument("--out", required=True)
    ap.add_argument("--pages", default="")
    args = ap.parse_args()

    tmpdir = tempfile.mkdtemp(prefix="ocr_pg_")
    png = os.path.join(tmpdir, "page.png")
    txt = os.path.join(tmpdir, "page.txt")
    parts = []
    try:
        if args.image:
            text, err = ocr_image(args.image, txt)
            if err:
                print("ERR:", err)
                sys.exit(1)
            parts.append("=== PAGE 1 ===\n" + (text or ""))
            total = 1
        else:
            doc = fitz.open(args.pdf)
            total = doc.page_count
            if args.pages:
                wanted = [int(x) for x in args.pages.split(",") if x.strip()]
            else:
                wanted = list(range(1, total + 1))
            for pno in wanted:
                if pno < 1 or pno > total:
                    continue
                # 已有文本层则直接取文本
                native = (doc[pno - 1].get_text() or "").strip()
                if len(native) > 80:
                    parts.append("=== PAGE %d ===\n%s" % (pno, native))
                    continue
                if not render_page_png(doc, pno - 1, png):
                    parts.append("=== PAGE %d ===\n[RENDER FAILED]" % pno)
                    continue
                text, err = ocr_image(png, txt)
                if err:
                    parts.append("=== PAGE %d ===\n[OCR ERROR] %s" % (pno, err))
                else:
                    parts.append("=== PAGE %d ===\n%s" % (pno, text or ""))
                if os.path.exists(png):
                    os.remove(png)
            doc.close()
        with open(args.out, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(parts))
        print("OK pages=%d total=%d out=%s" % (len(parts), total, args.out))
    finally:
        for p in (png, txt):
            try:
                if os.path.exists(p):
                    os.remove(p)
            except OSError:
                pass
        try:
            os.rmdir(tmpdir)
        except OSError:
            pass


if __name__ == "__main__":
    main()
