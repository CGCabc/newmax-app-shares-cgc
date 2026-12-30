# -*- coding: utf-8 -*-
"""批量 OCR 上游合同文件夹到 tools/ocr_text/<名称>.txt（幂等，可断点续跑）。"""
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SRC_DIR = r"C:/Users/EDY/Desktop/浙江睿泽工作/上游合同（双方盖章）"
OUT_DIR = os.path.join(HERE, "ocr_text")
PY = sys.executable


def ocr_image_to(path, out_txt):
    sys.path.insert(0, HERE)
    from ocr_pdf import ocr_image
    # 用 PIL 降采样到最长边 <= 2400
    from PIL import Image
    tmpdir = tempfile.mkdtemp(prefix="ocr_img_")
    png = os.path.join(tmpdir, "img.png")
    im = Image.open(path)
    im = im.convert("RGB")
    w, h = im.size
    if max(w, h) > 2400:
        sc = 2400.0 / max(w, h)
        im = im.resize((int(w * sc), int(h * sc)))
    im.save(png)
    txt, err = ocr_image(png, out_txt)
    try:
        os.remove(png)
        os.rmdir(tmpdir)
    except OSError:
        pass
    if err:
        raise RuntimeError(err)
    return txt or ""


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    files = sorted(os.listdir(SRC_DIR))
    total = len(files)
    t0 = time.time()
    for i, f in enumerate(files, 1):
        base = os.path.splitext(f)[0]
        out = os.path.join(OUT_DIR, base + ".txt")
        if os.path.exists(out) and os.path.getsize(out) > 20:
            print("[%d/%d] skip %s" % (i, total, f), flush=True)
            continue
        src = os.path.join(SRC_DIR, f)
        st = time.time()
        try:
            if f.lower().endswith(".pdf"):
                r = subprocess.run([PY, os.path.join(HERE, "ocr_pdf.py"), "--pdf", src, "--out", out],
                                   capture_output=True, text=True, encoding="utf-8", errors="replace")
                msg = (r.stdout or "").strip()
                if r.returncode != 0:
                    print("[%d/%d] FAIL %s :: %s %s" % (i, total, f, msg, (r.stderr or '')[-300:]), flush=True)
                    continue
            else:
                ocr_image_to(src, out)
                msg = "image ok"
        except Exception as e:
            print("[%d/%d] ERR %s :: %s" % (i, total, f, e), flush=True)
            continue
        print("[%d/%d] done %s (%.1fs) %s" % (i, total, f, time.time() - st, msg), flush=True)
    print("ALL DONE in %.1fs" % (time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
