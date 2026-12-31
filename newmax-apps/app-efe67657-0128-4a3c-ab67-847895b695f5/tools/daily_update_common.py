# -*- coding: utf-8 -*-
"""每日导出更新（日销售数据 + 摇钱树库存）共用的读写工具。

由 tools/daily_sales_update.py 与 tools/daily_yq_update.py 共用。

应用数据目录 <appData>/daily-sales/ 下的文件：
  latest.json        应用启动 / 窗口获得焦点 / 每 5 分钟自动读取；updatedAt 比已应用的更新时替换「品种周转」（turnItems）
  history.json       顶栏「每日导出数据」视图的每日汇总记录（按导出日期每天一条，同一天重复导出覆盖当天记录）
  latest-sales.xlsx  最近一次成功采用的「日销售备货需求表」导出（摇钱树更新重算时沿用）
  latest-yq.xlsx     最近一次成功采用的「摇钱树库存」导出（日销售更新重算时沿用）
  sources.json       两个来源最近一次导出文件的元信息（原始文件名、工作表、行数、更新时间）
  source/            每次运行的导出源文件留档
"""
import os
import re
import json
import shutil
import atexit
import time
import datetime

DAILY_DIR = "daily-sales"
LATEST_NAME = "latest.json"
HISTORY_NAME = "history.json"
SOURCES_NAME = "sources.json"
LATEST_SALES_NAME = "latest-sales.xlsx"
LATEST_YQ_NAME = "latest-yq.xlsx"
LATEST_INBOUND_NAME = "latest-inbound.xlsx"
LATEST_ZB_NAME = "latest-zb.xlsx"
SOURCE_DIR = "source"
LOCK_NAME = ".update.lock"

_lock_paths = []


def _release_locks():
    for p in list(_lock_paths):
        try:
            os.remove(p)
        except OSError:
            pass
    _lock_paths.clear()


atexit.register(_release_locks)


def acquire_lock(app_data, timeout=480.0):
    """每日更新脚本共用的文件锁：同一时刻只有一个脚本在「读缓存 → 重算 → 写 latest/缓存/种子」，
    避免日销售 / 摇钱树 / 中宝三个每日任务同时运行时 latest.json 被较早读缓存的进程覆盖。
    进程退出（含 dc.fail 的 SystemExit）时由 atexit 自动释放；超过 10 分钟的陈旧锁自动清理。"""
    d = ensure_daily_dir(app_data)
    p = os.path.join(d, LOCK_NAME)
    t0 = time.time()
    while True:
        try:
            fd = os.open(p, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, str(os.getpid()).encode("ascii"))
            os.close(fd)
            _lock_paths.append(p)
            return p
        except FileExistsError:
            try:
                if time.time() - os.path.getmtime(p) > 600:
                    os.remove(p)
                    continue
            except OSError:
                pass
            if time.time() - t0 > timeout:
                raise RuntimeError("等待每日更新锁超时：" + p + "（另一每日更新脚本仍在运行）")
            time.sleep(1.5)


def fail(msg):
    """打印 JSON 错误并以退出码 1 结束（不改动现有数据）。"""
    print(json.dumps({"ok": False, "error": msg}, ensure_ascii=False))
    raise SystemExit(1)


def daily_dir(app_data):
    return os.path.join(app_data, DAILY_DIR)


def ensure_daily_dir(app_data):
    d = daily_dir(app_data)
    os.makedirs(d, exist_ok=True)
    return d


def write_text_atomic(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(tmp, path)


def copy_file_atomic(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".tmp"
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)
    return dst


def now_utc():
    return datetime.datetime.now(datetime.timezone.utc)


def utc_iso(dt=None):
    return (dt or now_utc()).strftime("%Y-%m-%dT%H:%M:%SZ")


def local_iso(dt=None):
    d = dt or datetime.datetime.now().astimezone()
    return d.astimezone().isoformat(timespec="seconds")


def local_now():
    return datetime.datetime.now().astimezone()


def read_json(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def read_sources(app_data):
    """读取 sources.json：{"schema":1,"sales":{...},"yq":{...}}（键可能缺失）。"""
    p = os.path.join(daily_dir(app_data), SOURCES_NAME)
    src = read_json(p, None)
    if not isinstance(src, dict):
        src = {}
    if not isinstance(src.get("sales"), dict):
        src["sales"] = {}
    if not isinstance(src.get("yq"), dict):
        src["yq"] = {}
    src["schema"] = 1
    return src


def update_sources(app_data, key, info):
    """更新 sources.json 的某个来源（key = "sales" | "yq"）并返回完整 sources。"""
    src = read_sources(app_data)
    src[key] = dict(info or {})
    src["updatedAt"] = utc_iso()
    p = os.path.join(daily_dir(app_data), SOURCES_NAME)
    write_text_atomic(p, json.dumps(src, ensure_ascii=False, separators=(",", ":")))
    return src


def write_latest(app_data, payload):
    p = os.path.join(daily_dir(app_data), LATEST_NAME)
    write_text_atomic(p, json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    return p


def update_history(app_data, record):
    """按导出日期（本地日期）每天一条：同一天重复导出覆盖当天记录，按日期升序保留最近 400 天。"""
    hist_path = os.path.join(daily_dir(app_data), HISTORY_NAME)
    records = []
    hist = read_json(hist_path, None)
    if isinstance(hist, dict) and isinstance(hist.get("records"), list):
        records = [r for r in hist["records"] if isinstance(r, dict) and r.get("date")]
    records = [r for r in records if r.get("date") != record["date"]]
    records.append(record)
    records.sort(key=lambda r: str(r.get("date") or ""))
    if len(records) > 400:
        records = records[-400:]
    payload = {"schema": 1, "updatedAt": record["updatedAt"], "records": records}
    write_text_atomic(hist_path, json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    return hist_path, len(records)


def archive_source(app_data, src_path, now_local):
    """把原始导出文件复制留档到 daily-sales/source/<时间>_<文件名>，返回留档路径。"""
    d = os.path.join(daily_dir(app_data), SOURCE_DIR)
    os.makedirs(d, exist_ok=True)
    stamp = now_local.strftime("%Y%m%d_%H%M%S")
    safe_base = re.sub(r"[\\/:*?\"<>|]+", "_", os.path.basename(src_path))
    dst = os.path.join(d, stamp + "_" + safe_base)
    shutil.copyfile(src_path, dst)
    return dst


def write_seed(seed, seed_path):
    """写出内置种子 src/kanban-seed.js（window.KANBAN_SEED = {...};）。"""
    js = "/* 由 tools/build_kanban_seed.py 根据《看板数据.xlsx》生成，请勿手工修改。 */\n"
    js += "window.KANBAN_SEED = " + json.dumps(seed, ensure_ascii=False, separators=(",", ":")) + ";\n"
    write_text_atomic(seed_path, js)
    return seed_path
