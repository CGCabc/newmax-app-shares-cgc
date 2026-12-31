# -*- coding: utf-8 -*-
"""
每日 08:00 自动更新摇钱树库存（由 NewMax 定时任务调用，也可手动执行）。

数据来源：乐药供应商服务 → 商品管理 → 「品种管理」（运营中品种）
（https://isupplier.leyopharm.com/create-supply/create#/），点击「导出」得到 xlsx。

流程：
  1. 读取导出的 xlsx（工作表「摇钱树库存」/ 含「品种」「库存」的表 / 第一个工作表；
     兼容单行表头与两行合并表头，列名兼容「乐药编码、可售库存（可售）、近7天销量、近30天销量、商品名称、规格、
     生产厂家、合作公司、合作仓、本公司商品编码、上次补货价格、库存金额、门店名称（可选）」）；
  2. 以《看板数据.xlsx》为底本（采购 入库日期 / 供应商情况 / 日销售数据 / 中宝库存 / 对码关系 等不变），
     用导出文件替换「摇钱树库存」表；若 <appData>/daily-sales/latest-sales.xlsx（最近一次日销售导出）
     存在则同时替换「日销售数据」表；导出表没有「门店名称」列时按底本「合作仓 → 门店名称」对应关系归属门店；
     调用 tools/build_kanban_seed.py 的 build() 按内置种子同口径重算全部品种周转；
  3. 成功后写出：
     - <appData>/daily-sales/latest-yq.xlsx         本次摇钱树导出的固定缓存（下次日销售更新重算时沿用）
     - <appData>/daily-sales/sources.json           两个来源最近一次导出文件的元信息
     - <appData>/daily-sales/latest.json
         应用启动 / 窗口获得焦点 / 每 5 分钟自动读取并应用：替换「品种周转」（turnItems），不改供应商与公司指标；
     - <appData>/daily-sales/history.json
         每日导出汇总记录（应用顶栏「每日导出数据」视图）：按导出日期（本地日期）每天一条，同一天重复导出覆盖当天记录；
     - <appData>/daily-sales/source/<时间>_<导出文件名>.xlsx
         导出源文件留档；
     - src/kanban-seed.js（可用 --no-seed 关闭）
         更新内置种子：下次「载入看板原始数据」或全新打开时使用最新数据。

用法：
  python -I -X utf8 tools/daily_yq_update.py "<导出的 xlsx 路径>" [--base 看板数据.xlsx] [--payments 妙答原始数据.xlsx] [--app-data <dir>] [--no-seed]

日销售数据每日更新见 tools/daily_sales_update.py（写入同一个 latest.json / history.json）。

退出码：0 = 成功；1 = 失败（stdout 输出 JSON 说明原因，不改动现有数据）。
"""
import sys
import os
import re
import json
import argparse

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
APP_ROOT = os.path.dirname(HERE)

import daily_update_common as dc

SEED_PATH = os.path.join(APP_ROOT, "src", "kanban-seed.js")
DEFAULT_BASE = r"C:/Users/EDY/Desktop/看板数据.xlsx"
DEFAULT_PAYMENTS = r"C:/Users/EDY/Desktop/妙答原始数据.xlsx"
DEFAULT_APP_DATA = r"C:/Users/EDY/.newmax/app-data/app-efe67657-0128-4a3c-ab67-847895b695f5"


def _norm(x):
    return re.sub(r"\s+", "", str(x or "")).replace("（", "(").replace("）", ")")


def _find_col(normed, exact, contains=None, exclude=None):
    for nm in exact:
        t = _norm(nm)
        if t in normed:
            return normed.index(t)
    if contains:
        for i, h in enumerate(normed):
            if any(c in h for c in contains) and not any(e in h for e in (exclude or [])):
                return i
    return -1


def _num(v):
    if v is None or v == "":
        return 0.0
    try:
        if isinstance(v, (int, float)):
            return float(v)
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return 0.0


def inspect_yq_workbook(path):
    """返回 (sheet 名, 有效行数, 不同乐药编码数, 可售库存合计)；缺表 / 缺列时抛 ValueError。"""
    import build_kanban_seed as bk
    hdr, rows, sheet = bk._load_yq_export(path)
    normed = [_norm(h) for h in hdr]
    c_ly = _find_col(normed, ["乐药编码"], ["乐药编码"])
    c_stock = _find_col(normed, ["可售库存"], ["可售库存", "可售数量", "可售"], ["金额", "天数", "日均", "价格", "价"])
    c_s7 = _find_col(normed, ["近7天销量"], ["近7天销量"])
    c_s30 = _find_col(normed, ["近30天销量"], ["近30天销量"])
    missing = []
    if c_ly < 0:
        missing.append("乐药编码")
    if c_stock < 0:
        missing.append("可售库存")
    if c_s7 < 0:
        missing.append("近7天销量")
    if c_s30 < 0:
        missing.append("近30天销量")
    if missing:
        raise ValueError("摇钱树导出表缺少必要列：" + "、".join(missing) + "（工作表「" + str(sheet) + "」，实际前 30 列表头：" + str([str(h)[:24] for h in hdr if h is not None][:30]) + "）")
    row_count = 0
    total = 0.0
    codes = set()
    for r in rows:
        k = str(r[c_ly] or "").strip()
        if not k:
            continue
        row_count += 1
        total += max(0.0, _num(r[c_stock]))
        codes.add(k)
    return sheet, row_count, len(codes), total


def main():
    ap = argparse.ArgumentParser(description="用乐药供应商服务「品种管理 → 运营中品种 → 导出」文件更新应用摇钱树库存")
    ap.add_argument("yq_xlsx", help="从乐药供应商服务「品种管理（运营中品种）」导出的 xlsx 路径")
    ap.add_argument("--base", default=DEFAULT_BASE, help="底本工作簿（缺省：%s）" % DEFAULT_BASE)
    ap.add_argument("--payments", default=DEFAULT_PAYMENTS, help="「付款时长」表来源（缺省：%s）" % DEFAULT_PAYMENTS)
    ap.add_argument("--app-data", default=DEFAULT_APP_DATA, help="NewMax 应用数据目录")
    ap.add_argument("--no-seed", action="store_true", help="只写 daily-sales/latest.json，不改写 src/kanban-seed.js")
    ap.add_argument("--no-publish", action="store_true", help="不把更新后的数据同步到只读分享观看页（默认写出种子后自动重新生成并推送到 GitHub Pages）")
    args = ap.parse_args()

    yq_file = os.path.abspath(args.yq_xlsx)
    if not os.path.isfile(yq_file):
        dc.fail("找不到摇钱树导出文件：" + yq_file)
    if not yq_file.lower().endswith(".xlsx"):
        dc.fail("导出文件必须是 .xlsx：" + os.path.basename(yq_file))
    base_file = os.path.abspath(args.base)
    if not os.path.isfile(base_file):
        dc.fail("找不到底本《看板数据.xlsx》：" + base_file + "（可用 --base 指定）")

    try:
        sheet, row_count, code_count, stock_total = inspect_yq_workbook(yq_file)
    except Exception as e:
        dc.fail(str(e))

    if row_count <= 0:
        dc.fail("摇钱树导出表没有任何有效行（「乐药编码」列为空）；工作表：" + str(sheet))
    if stock_total <= 0:
        dc.fail("摇钱树导出表「可售库存」合计为 0，可能导出的是空表或列不对；工作表：" + str(sheet))

    import build_kanban_seed as bk
    payments = os.path.abspath(args.payments) if args.payments else None
    if payments and not os.path.isfile(payments):
        payments = None

    app_data = args.app_data
    try:
        dc.acquire_lock(app_data)
    except Exception as e:
        dc.fail(str(e))
    ddir = dc.ensure_daily_dir(app_data)
    latest_sales = os.path.join(ddir, dc.LATEST_SALES_NAME)
    sales_used = latest_sales if os.path.isfile(latest_sales) else None
    latest_inbound = os.path.join(ddir, dc.LATEST_INBOUND_NAME)
    inbound_used = latest_inbound if os.path.isfile(latest_inbound) else None
    latest_zb = os.path.join(ddir, dc.LATEST_ZB_NAME)
    zb_used = latest_zb if os.path.isfile(latest_zb) else None

    try:
        seed, summary = bk.build(base_file, payments, sales_used, yq_file, inbound_used, zb_used)
    except Exception as e:
        if os.environ.get("DAILY_YQ_DEBUG"):
            raise
        dc.fail("重算失败：" + (str(e) or e.__class__.__name__))
        return

    meta = seed.get("meta") or {}
    turn_items = seed.get("turnItems") or []
    if not turn_items:
        dc.fail("重算结果没有任何品种周转记录，已中止（未写入应用数据）")

    warnings = []
    other = summary.get("turn_yqOtherStock") or 0
    if other > 0:
        warnings.append("摇钱树可售库存中有 %s 件未归属到 10 家药房门店（合作仓不在底本「合作仓 → 门店名称」对应关系或不属于 10 家药房），仍计入摇钱树库存但不计入分门店明细" % ("%g" % other))

    now_local = dc.local_now()
    updated_at = dc.utc_iso()
    updated_local = dc.local_iso()

    # 重算成功后才落盘：本次摇钱树导出固定缓存 + 来源元信息
    latest_yq = dc.copy_file_atomic(yq_file, os.path.join(ddir, dc.LATEST_YQ_NAME))
    src = dc.update_sources(app_data, "yq", {
        "file": os.path.basename(yq_file), "sheet": sheet,
        "rows": row_count, "codes": code_count, "stockTotal": round(stock_total, 2),
        "updatedAt": updated_at, "updatedAtLocal": updated_local,
    })
    sales_src = src.get("sales") or {}
    zb_src = src.get("zb") or {}
    in_src = src.get("inbound") or {}

    payload = {
        "schema": 1,
        "updatedAt": updated_at,
        "updatedAtLocal": updated_local,
        "salesFile": str(sales_src.get("file") or ""),
        "salesSheet": str(sales_src.get("sheet") or ""),
        "salesDateLast": str(sales_src.get("dateLast") or ""),
        "salesDays": int(sales_src.get("dates") or 0),
        "salesRange": meta.get("salesRange", ""),
        "sales7Range": meta.get("sales7Range", ""),
        "salesUpdatedAtLocal": str(sales_src.get("updatedAtLocal") or ""),
        "yqFile": os.path.basename(yq_file),
        "yqSheet": sheet,
        "yqRows": row_count,
        "yqUpdatedAtLocal": updated_local,
        "yqStock": summary.get("turn_yqStock"),
        "zbFile": str(zb_src.get("file") or ""),
        "zbSheet": str(meta.get("zbOverrideSheet") or meta.get("zbSheet") or zb_src.get("sheet") or ""),
        "zbRows": int(zb_src.get("rows") or 0),
        "zbUpdatedAtLocal": str(zb_src.get("updatedAtLocal") or ""),
        "zbStock": summary.get("turn_zbStock"),
        "inboundFile": str(in_src.get("file") or ""),
        "inboundSheet": str(meta.get("purchaseSheet") or in_src.get("sheet") or ""),
        "inboundRows": int(in_src.get("rows") or 0),
        "inboundUpdatedAtLocal": str(in_src.get("updatedAtLocal") or ""),
        "suppliersUpdatedAtLocal": str(in_src.get("updatedAtLocal") or ""),
        "generatedAt": meta.get("generatedAt", ""),
        "salesTotal7": summary.get("turn_sales7"),
        "salesTotal30": summary.get("turn_sales30"),
        "count": len(turn_items),
        "turnVersion": meta.get("turnVersion"),
        "warnings": warnings,
        "turnItems": turn_items,
    }

    latest_path = dc.write_latest(app_data, payload)

    record = {
        "date": now_local.strftime("%Y-%m-%d"),
        "updatedAt": updated_at,
        "updatedAtLocal": updated_local,
        "salesRange": payload["salesRange"],
        "sales7Range": payload["sales7Range"],
        "salesDateLast": payload["salesDateLast"],
        "salesDays": payload["salesDays"],
        "salesTotal7": payload["salesTotal7"],
        "salesTotal30": payload["salesTotal30"],
        "count": payload["count"],
        "totalStock": summary.get("turn_totalStock"),
        "stockZb": summary.get("turn_zbStock"),
        "stockYq": summary.get("turn_yqStock"),
        "stockStore": summary.get("turn_storeStock"),
        "avgAmt": summary.get("turn_avgAmt"),
        "salesAmt": summary.get("turn_salesAmt"),
        "turnDaysAmt": summary.get("turn_daysAmt"),
        "withAmt": summary.get("turn_withAmt"),
        "suggest7": summary.get("turn_suggest7"),
        "suggest30": summary.get("turn_suggest30"),
        "suggest7Count": summary.get("turn_suggest7Count"),
        "suggest30Count": summary.get("turn_suggest30Count"),
        "targetDays": summary.get("turn_targetDays"),
        "salesFile": payload["salesFile"],
        "salesSheet": payload["salesSheet"],
        "yqFile": payload["yqFile"],
        "yqSheet": payload["yqSheet"],
        "yqRows": payload["yqRows"],
        "zbFile": payload["zbFile"],
        "zbRows": payload["zbRows"],
        "inboundFile": payload["inboundFile"],
        "inboundRows": payload["inboundRows"],
        "warnings": warnings,
    }
    history_path, history_count = "", 0
    try:
        history_path, history_count = dc.update_history(app_data, record)
    except Exception as e:
        warnings.append("写入每日导出记录 history.json 失败（不影响应用更新）：" + str(e))

    archive_path = ""
    try:
        archive_path = dc.archive_source(app_data, yq_file, now_local)
    except Exception as e:
        warnings.append("导出源文件留档失败（不影响更新）：" + str(e))

    seed_written = False
    if not args.no_seed:
        try:
            dc.write_seed(seed, SEED_PATH)
            seed_written = True
        except Exception as e:
            warnings.append("更新内置种子 src/kanban-seed.js 失败（不影响应用自动更新）：" + str(e))

    # 自动同步只读分享观看页（其他人刷新链接即可看到最新数据）：重新生成 share/index.html 并推送到 GitHub Pages
    viewer_sync = {"ok": False, "skipped": True}
    if seed_written and not args.no_publish:
        try:
            import publish_share_viewer as psv
            viewer_sync = psv.publish(app_data=app_data, data_updated_at=updated_at, build=True, verify=True)
        except Exception as e:
            viewer_sync = {"ok": False, "error": str(e)}
        if not viewer_sync.get("ok"):
            warnings.append("只读观看页同步失败（不影响数据更新）：" + (str(viewer_sync.get("error")) or "未知错误") + "；可运行 python -I -X utf8 tools/publish_share_viewer.py 重试")
        elif viewer_sync.get("warning"):
            warnings.append("只读观看页：" + str(viewer_sync.get("warning")))

    print(json.dumps({
        "ok": True,
        "sheet": sheet,
        "rows": row_count,
        "codes": code_count,
        "stockTotal": round(stock_total, 2),
        "yqFile": payload["yqFile"],
        "yqSheet": payload["yqSheet"],
        "yqRows": payload["yqRows"],
        "yqStock": payload["yqStock"],
        "salesFile": payload["salesFile"],
        "salesRange": payload["salesRange"],
        "sales7Range": payload["sales7Range"],
        "count": payload["count"],
        "salesTotal7": payload["salesTotal7"],
        "salesTotal30": payload["salesTotal30"],
        "updatedAt": updated_at,
        "warnings": warnings,
        "latestPath": latest_path,
        "latestBytes": os.path.getsize(latest_path),
        "historyPath": history_path,
        "historyCount": history_count,
        "recordDate": record["date"],
        "sourceArchive": archive_path,
        "seedPath": SEED_PATH if seed_written else "",
        "seedBytes": os.path.getsize(SEED_PATH) if seed_written else 0,
        "viewerSync": viewer_sync,
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
