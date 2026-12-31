# -*- coding: utf-8 -*-
"""把只读分享观看页（share/index.html）重新生成并同步到 GitHub Pages，让其他人刷新链接即可看到最新数据。

流程：
  1. 调用 tools/build_share_viewer.py 的 build_viewer()，用最新的内置种子 src/kanban-seed.js 重新生成 share/index.html；
  2. 比较本地文件的 git blob sha 与 GitHub 仓库 CGCabc/pharma-metrics-view（main 分支 index.html）的 blob sha：
     不同则用 `gh api --method PUT` 更新（沿用本机 gh CLI 的登录态，不保存任何令牌）；
  3. 轮询线上 https://cgcabc.github.io/pharma-metrics-view/ 直到 sha256 与本地一致（GitHub Pages 构建生效）；
  4. 把同步结果写入 <appData>/daily-sales/sync.json（主应用的「手动更新」「分享」「每日导出数据」读取并展示）。

由 tools/daily_sales_update.py / daily_yq_update.py / daily_zb_update.py 在数据更新并重写内置种子后自动调用，
也可单独运行（例如上传失败后重试）：

  python -I -X utf8 tools/publish_share_viewer.py [--no-build] [--no-verify] [--app-data <dir>]

stdout 输出一行 JSON（ok / uploaded / changed / verified / sha256 / bytes / commit / syncedAtLocal / viewerUrl / dataUpdatedAt / error / warning）。
失败时 ok=false（不改动本地数据），退出码 1。可用环境变量 NEWMAX_GH_BIN 指定 gh 可执行文件路径。
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
APP_ROOT = os.path.dirname(HERE)

import build_share_viewer as bsv

REPO = "CGCabc/pharma-metrics-view"
BRANCH = "main"
REMOTE_PATH = "index.html"
VIEWER_URL = "https://cgcabc.github.io/pharma-metrics-view/"
DEFAULT_APP_DATA = r"C:/Users/EDY/.newmax/app-data/app-efe67657-0128-4a3c-ab67-847895b695f5"
SYNC_NAME = "sync.json"
GH_BIN = os.environ.get("NEWMAX_GH_BIN") or shutil.which("gh") or "gh"


def _gh_base():
    return os.environ.get("NEWMAX_GH_BIN") or shutil.which("gh") or "gh"


def _utc_iso(dt=None):
    return (dt or datetime.datetime.now(datetime.timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _local_iso(dt=None):
    return (dt or datetime.datetime.now().astimezone()).astimezone().isoformat(timespec="seconds")


def git_blob_sha(data):
    """与 git hash-object 相同的 blob sha（GitHub contents API 返回的 content sha 即此值）。"""
    h = hashlib.sha1()
    h.update(("blob %d\0" % len(data)).encode("ascii"))
    h.update(data)
    return h.hexdigest()


def _run_gh(args, timeout=90):
    """运行 gh 命令，返回 (returncode, stdout, stderr)。"""
    try:
        pr = subprocess.run([_gh_base()] + list(args), capture_output=True, timeout=timeout)
    except FileNotFoundError:
        return 127, "", "未找到 gh 命令（GitHub CLI），无法推送观看页"
    except subprocess.TimeoutExpired:
        return 124, "", "gh 命令超时（%s 秒）：gh %s" % (timeout, " ".join(args[:3]))
    out = (pr.stdout or b"").decode("utf-8", "replace")
    err = (pr.stderr or b"").decode("utf-8", "replace")
    return pr.returncode, out, err


def _gh_json(args, timeout=90):
    rc, out, err = _run_gh(args, timeout)
    if rc != 0:
        raise RuntimeError("gh api 失败（" + " ".join(args[:3]) + "）：" + (err.strip() or out.strip() or ("退出码 %d" % rc))[:300])
    txt = out.strip()
    if not txt:
        return {}
    try:
        return json.loads(txt)
    except ValueError:
        raise RuntimeError("gh api 返回非 JSON：" + txt[:200])


def remote_info():
    """远端 index.html 的元信息：{"sha": git blob sha, ...}；文件不存在（404）时返回 {"sha": ""}。"""
    rc, out, err = _run_gh(["api", "repos/%s/contents/%s?ref=%s" % (REPO, REMOTE_PATH, BRANCH)], timeout=60)
    if rc != 0:
        if "404" in (err or "") or "Not Found" in (err or ""):
            return {"sha": ""}
        raise RuntimeError("读取远端 index.html 失败：" + (err.strip() or out.strip() or ("退出码 %d" % rc))[:300])
    j = json.loads(out)
    return {"sha": str(j.get("sha") or ""), "size": j.get("size")}


def remote_head():
    try:
        j = _gh_json(["api", "repos/%s/commits/%s" % (REPO, BRANCH)], timeout=60)
        return str(j.get("sha") or "")
    except Exception:
        return ""


def upload_viewer(data, old_sha, message):
    """PUT 更新远端 index.html，返回 commit sha。遇到超时 / 网络错误先回查远端是否其实已更新成功（避免重复提交冲突）。"""
    local_blob = git_blob_sha(data)
    payload = {"message": message, "content": base64.b64encode(data).decode("ascii"), "branch": BRANCH}
    if old_sha:
        payload["sha"] = old_sha
    fd, payload_path = tempfile.mkstemp(prefix="pmv_payload_", suffix=".json")
    last_err = ""
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)
        for attempt in range(1, 4):
            rc, out, err = _run_gh(["api", "--method", "PUT", "repos/%s/contents/%s" % (REPO, REMOTE_PATH), "--input", payload_path], timeout=150)
            if rc == 0:
                try:
                    j = json.loads(out)
                    commit = str((j.get("commit") or {}).get("sha") or "")
                except ValueError:
                    commit = ""
                return commit or remote_head()
            last_err = (err.strip() or out.strip() or ("退出码 %d" % rc))[:400]
            # 可能是上一次 PUT 实际已在服务端成功（响应丢失 / 超时）：回查远端 blob 是否已与本地一致
            try:
                ri = remote_info()
                if ri.get("sha") and ri.get("sha") == local_blob:
                    return remote_head()
            except Exception:
                pass
            if attempt < 3:
                time.sleep(3)
        raise RuntimeError("上传观看页到 GitHub 失败：" + last_err)
    finally:
        try:
            os.remove(payload_path)
        except OSError:
            pass


def verify_online(expected_sha256, timeout_s=45, interval_s=4):
    """轮询线上观看页，直到下载内容的 sha256 与本地一致。返回 (verified, note)。
    请求放在守护线程中执行，总等待时间严格不超过 timeout_s（本机访问 GitHub Pages 偶发很慢，
    不阻塞数据更新脚本与定时任务；线上校验未通过只作为 warning，不影响已上传到 GitHub 的结果）。"""
    t0 = time.time()
    state = {"ok": False, "last": "正在访问线上观看页…（尚未返回）"}
    done = threading.Event()

    def worker():
        while not done.is_set():
            try:
                req = urllib.request.Request(VIEWER_URL + "?v=" + str(int(time.time() * 1000)), headers={
                    "Cache-Control": "no-cache", "Pragma": "no-cache", "User-Agent": "newmax-app-viewer-sync",
                })
                with urllib.request.urlopen(req, timeout=12) as resp:
                    body = resp.read()
                got = hashlib.sha256(body).hexdigest()
                if got == expected_sha256:
                    state["ok"] = True
                    done.set()
                    return
                state["last"] = "线上版本尚未更新（下载 %d 字节）" % len(body)
            except Exception as e:
                state["last"] = "访问线上观看页失败：" + (str(e) or e.__class__.__name__)
            if done.wait(interval_s):
                return

    th = threading.Thread(target=worker, name="pmv-verify", daemon=True)
    th.start()
    done.wait(timeout=timeout_s)
    done.set()
    if state["ok"]:
        return True, "线上已生效（%d 秒）" % int(time.time() - t0)
    return False, str(state["last"])[:200]


def _read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _write_text_atomic(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(tmp, path)


def sync_file(app_data):
    return os.path.join(app_data, "daily-sales", SYNC_NAME)


def read_sync(app_data):
    d = _read_json(sync_file(app_data), None)
    return d if isinstance(d, dict) else None


def _write_sync(app_data, rec):
    p = sync_file(app_data)
    prev = _read_json(p, None)
    if not isinstance(prev, dict):
        prev = {}
    ok = bool(rec.get("ok"))
    out = {
        "schema": 1,
        "viewerUrl": VIEWER_URL,
        "repo": REPO,
        "branch": BRANCH,
        "lastAttemptAt": rec.get("attemptedAt", ""),
        "lastAttemptAtLocal": rec.get("attemptedAtLocal", ""),
        "ok": ok,
        "error": rec.get("error", ""),
        "warning": rec.get("warning", ""),
        "uploaded": bool(rec.get("uploaded")),
        "changed": bool(rec.get("changed")),
        "verified": bool(rec.get("verified")),
        "sha256": rec.get("sha256", ""),
        "bytes": int(rec.get("bytes") or 0),
        "commit": rec.get("commit", ""),
        "dataUpdatedAt": rec.get("dataUpdatedAt", ""),
        "genText": rec.get("genText", ""),
    }
    if ok:
        out["syncedAt"] = rec.get("attemptedAt", "")
        out["syncedAtLocal"] = rec.get("attemptedAtLocal", "")
        out["dataUpdatedAtSynced"] = rec.get("dataUpdatedAt", "")
    else:
        out["syncedAt"] = prev.get("syncedAt", "")
        out["syncedAtLocal"] = prev.get("syncedAtLocal", "")
        out["dataUpdatedAtSynced"] = prev.get("dataUpdatedAtSynced", "")
        out["lastSuccess"] = prev.get("lastSuccess") or None
    if ok:
        out["lastSuccess"] = {
            "at": rec.get("attemptedAt", ""),
            "atLocal": rec.get("attemptedAtLocal", ""),
            "sha256": rec.get("sha256", ""),
            "commit": rec.get("commit", ""),
            "verified": bool(rec.get("verified")),
            "dataUpdatedAt": rec.get("dataUpdatedAt", ""),
        }
    try:
        _write_text_atomic(p, json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    except Exception:
        pass
    return out


def _latest_data_updated_at(app_data):
    d = _read_json(os.path.join(app_data, "daily-sales", "latest.json"), None)
    if isinstance(d, dict):
        return str(d.get("updatedAt") or "")
    return ""


def publish(app_data=None, data_updated_at="", build=True, verify=True, timeout_s=45, message=""):
    """生成观看页并同步到 GitHub Pages；返回结果 dict（同时写入 <appData>/daily-sales/sync.json）。"""
    app_data = app_data or DEFAULT_APP_DATA
    attempted_at = _utc_iso()
    attempted_at_local = _local_iso()
    if not data_updated_at:
        data_updated_at = _latest_data_updated_at(app_data)
    rec = {
        "ok": False, "uploaded": False, "changed": False, "verified": False,
        "sha256": "", "bytes": 0, "commit": "", "dataUpdatedAt": data_updated_at,
        "genText": "", "error": "", "warning": "",
        "attemptedAt": attempted_at, "attemptedAtLocal": attempted_at_local,
    }
    prev_sync = read_sync(app_data)
    try:
        if build or not os.path.exists(bsv.OUT_PATH):
            info = bsv.build_viewer()
        else:
            with open(bsv.OUT_PATH, "rb") as f:
                data0 = f.read()
            info = {"path": bsv.OUT_PATH, "bytes": len(data0), "sha256": hashlib.sha256(data0).hexdigest(), "genText": ""}
        with open(bsv.OUT_PATH, "rb") as f:
            data = f.read()
        rec["sha256"] = info.get("sha256") or hashlib.sha256(data).hexdigest()
        rec["bytes"] = len(data)
        rec["genText"] = str(info.get("genText") or "")
        local_blob = git_blob_sha(data)

        ri = remote_info()
        remote_blob = ri.get("sha") or ""
        if remote_blob and remote_blob == local_blob:
            rec["changed"] = False
            rec["uploaded"] = False
            rec["commit"] = remote_head()
        else:
            msg = message or ("chore(viewer): 同步只读观看页（数据更新于 %s）" % (rec["genText"] or datetime.datetime.now().strftime("%Y-%m-%d %H:%M")))
            rec["commit"] = upload_viewer(data, remote_blob, msg)
            rec["changed"] = True
            rec["uploaded"] = True
        rec["ok"] = True
        if verify:
            okv, note = verify_online(rec["sha256"], timeout_s=timeout_s)
            rec["verified"] = bool(okv)
            if not okv:
                prev_ok = False
                if not rec["changed"]:
                    # 远端 GitHub 已是最新版本时：若上次同一 sha256 已校验通过，沿用已验证状态（本机访问 GitHub Pages 很慢时不重复等待）
                    ls = (prev_sync or {}).get("lastSuccess") or {}
                    prev_ok = bool(ls.get("verified")) and str(ls.get("sha256") or "") == rec["sha256"]
                if prev_ok:
                    rec["verified"] = True
                elif rec["changed"]:
                    rec["warning"] = "已上传到 GitHub，但线上观看页校验未在 %d 秒内通过：%s（GitHub Pages 构建/网络较慢时稍后会自动生效）" % (timeout_s, note)
                else:
                    rec["warning"] = "远端 GitHub 已是最新版本，但线上观看页校验未在 %d 秒内通过：%s（本机访问 GitHub Pages 较慢时属正常）" % (timeout_s, note)
        else:
            rec["warning"] = "未做线上校验（--no-verify）"
    except Exception as e:
        rec["ok"] = False
        rec["error"] = str(e) or e.__class__.__name__
    sync = _write_sync(app_data, rec)
    result = {
        "ok": bool(rec["ok"]),
        "uploaded": bool(rec["uploaded"]),
        "changed": bool(rec["changed"]),
        "verified": bool(rec["verified"]),
        "sha256": rec["sha256"],
        "bytes": rec["bytes"],
        "commit": rec["commit"],
        "viewerUrl": VIEWER_URL,
        "dataUpdatedAt": rec["dataUpdatedAt"],
        "genText": rec["genText"],
        "syncedAt": sync.get("syncedAt", ""),
        "syncedAtLocal": sync.get("syncedAtLocal", ""),
        "error": rec["error"],
        "warning": rec["warning"],
        "syncPath": sync_file(app_data),
    }
    return result


def main():
    ap = argparse.ArgumentParser(description="重新生成只读分享观看页并同步到 GitHub Pages")
    ap.add_argument("--app-data", default=DEFAULT_APP_DATA, help="NewMax 应用数据目录（写入 daily-sales/sync.json）")
    ap.add_argument("--no-build", action="store_true", help="不重新生成 share/index.html，直接使用现有文件")
    ap.add_argument("--no-verify", action="store_true", help="跳过线上 sha256 校验")
    ap.add_argument("--timeout", type=int, default=45, help="线上校验最长等待秒数（默认 45；超时只记 warning，不影响已上传结果）")
    ap.add_argument("--data-updated-at", default="", help="本次同步对应的数据更新时间（默认读取 latest.json 的 updatedAt）")
    ap.add_argument("--message", default="", help="GitHub 提交说明")
    args = ap.parse_args()
    res = publish(app_data=args.app_data, data_updated_at=args.data_updated_at, build=not args.no_build,
                  verify=not args.no_verify, timeout_s=args.timeout, message=args.message)
    print(json.dumps(res, ensure_ascii=False))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
