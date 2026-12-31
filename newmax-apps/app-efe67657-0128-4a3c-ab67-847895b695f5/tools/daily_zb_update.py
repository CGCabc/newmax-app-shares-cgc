# -*- coding: utf-8 -*-
"""
每日 08:00 自动更新中宝库存与中宝入库单（由 NewMax 定时任务调用，也可手动执行）。

数据来源（中宝数智供应链管理系统，桌面客户端「睿择 ERP 外网客户端」Xdwlnet，在已登录的客户端内操作）：
  1. 中宝库存：仓库管理 → 库存管理 → 「商品库存查询」→ 查询结果表格右键「文件导出」→ xlsx
     （列：商品编码、品名规格、生产企业、单位、包装规格、仓库库存、业务库存、最近进价、国零价、零售编码）
     → 替换底本《看板数据.xlsx》的「中宝库存1229」表，更新中宝业务库存；
  2. 中宝入库单：进货管理 → 进货业务单查询 → 「入库单查询」→ 查询结果表格右键「文件导出」→ xlsx
     （列：票据号码、业务类别、制单日期、单据状态、采购订单日期、供货单位、商品编码、品名、生产厂家、数量、含税单价、含税金额 等 36 列）
     → 替换底本《看板数据.xlsx》的「采购 入库日期」表，更新供应商规模金额（入库金额）、品种数量、报货在途天数。

用法：
  python -I -X utf8 tools/daily_zb_update.py --stock "<商品库存查询导出.xlsx>" --inbound "<入库单查询导出.xlsx>"
  两个参数可只给其一：给哪个就更新哪个，另一个沿用 <appData>/daily-sales/latest-zb.xlsx / latest-inbound.xlsx 最近一次导出。
  [--base 看板数据.xlsx] [--payments 妙答原始数据.xlsx] [--app-data <dir>] [--no-seed]

与日销售 / 摇钱树每日脚本共用 <appData>/daily-sales/latest.json（应用启动 / 获得焦点 / 每 5 分钟读取并应用：
替换「品种周转」；payload 带 suppliers 时同时替换「供应商」的规模金额等）与 history.json（「每日导出数据」按天汇总）。
三个每日脚本共用一把文件锁（daily-sales/.update.lock），同时运行时串行重算，互不覆盖。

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


def _find_col(normed, exact, contains=None):
    for nm in exact:
        t = _norm(nm)
        if t in normed:
            return normed.index(t)
    if contains:
        for i, h in enumerate(normed):
            if any(c in h for c in contains):
                return i
    return -1


def _num(v):
    if v is None or v == "":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return 0.0


def inspect_zb_workbook(path):
    """校验「商品库存查询」导出表。返回 (sheet, 有效行数, 不同商品编码数, 业务库存合计)。"""
    import build_kanban_seed as bk
    hdr, data, sheet = bk._load_zb_export(path)
    normed = [_norm(h) for h in hdr]
    c_code = _find_col(normed, ["商品编码"], ["商品编码"])
    c_stock = _find_col(normed, ["业务库存"], ["业务库存"])
    c_name = _find_col(normed, ["品名规格"], ["品名规格", "品名"])
    missing = []
    if c_code < 0:
        missing.append("商品编码")
    if c_stock < 0:
        missing.append("业务库存")
    if c_name < 0:
        missing.append("品名规格")
    if missing:
        raise ValueError("中宝商品库存导出表缺少必要列：" + "、".join(missing) + "（工作表「" + str(sheet) + "」，实际前 16 列表头：" + str([str(h)[:20] for h in hdr if h is not None][:16]) + "）")
    rows = 0
    codes = set()
    total = 0.0
    for r in data:
        code = str(r[c_code] or "").strip() if c_code < len(r) else ""
        if not code:
            continue
        rows += 1
        codes.add(code)
        total += max(0.0, _num(r[c_stock] if c_stock < len(r) else 0))
    return sheet, rows, len(codes), round(total, 2)


def inspect_inbound_workbook(path):
    """校验「入库单查询」导出表。返回 (sheet, 有效行数, 不同供货单位数, 购进·正式含税金额合计)。"""
    import build_kanban_seed as bk
    hdr, data, sheet = bk._load_inbound_export(path)
    normed = [_norm(h) for h in hdr]
    need = ["供货单位", "业务类别", "单据状态", "含税金额", "采购订单日期", "制单日期", "商品编码", "品名"]
    idx = {n: _find_col(normed, [n]) for n in need}
    missing = [n for n in need if idx[n] < 0]
    if missing:
        raise ValueError("中宝入库单导出表缺少必要列：" + "、".join(missing) + "（工作表「" + str(sheet) + "」，实际前 24 列表头：" + str([str(h)[:20] for h in hdr if h is not None][:24]) + "）")
    rows = 0
    sups = set()
    amt = 0.0
    for r in data:
        sup = str(r[idx["供货单位"]] or "").strip()
        if not sup:
            continue
        rows += 1
        sups.add(sup)
        if str(r[idx["业务类别"]] or "").strip() == "购进" and str(r[idx["单据状态"]] or "").strip() == "正式":
            amt += _num(r[idx["含税金额"]])
    return sheet, rows, len(sups), round(amt, 2)


def main():
    ap = argparse.ArgumentParser(description="用中宝 ERP 导出的商品库存 / 入库单更新应用数据（中宝库存、供应商入库金额）")
    ap.add_argument("--stock", default="", help="中宝「仓库管理 → 库存管理 → 商品库存查询 → 文件导出」的 xlsx 路径（可选）")
    ap.add_argument("--inbound", default="", help="中宝「进货管理 → 进货业务单查询 → 入库单查询 → 文件导出」的 xlsx 路径（可选）")
    ap.add_argument("--base", default=DEFAULT_BASE, help="底本工作簿（缺省：%s）" % DEFAULT_BASE)
    ap.add_argument("--payments", default=DEFAULT_PAYMENTS, help="「付款时长」表来源（缺省：%s）" % DEFAULT_PAYMENTS)
    ap.add_argument("--app-data", default=DEFAULT_APP_DATA, help="NewMax 应用数据目录")
    ap.add_argument("--no-seed", action="store_true", help="只写 daily-sales/latest.json，不改写 src/kanban-seed.js")
    ap.add_argument("--no-publish", action="store_true", help="不把更新后的数据同步到只读分享观看页（默认写出种子后自动重新生成并推送到 GitHub Pages）")
    args = ap.parse_args()

    if not args.stock and not args.inbound:
        dc.fail("至少提供 --stock <商品库存查询导出.xlsx> 或 --inbound <入库单查询导出.xlsx> 之一")

    stock_file = os.path.abspath(args.stock) if args.stock else ""
    inbound_file = os.path.abspath(args.inbound) if args.inbound else ""
    for label, f in (("中宝库存导出文件", stock_file), ("中宝入库单导出文件", inbound_file)):
        if not f:
            continue
        if not os.path.isfile(f):
            dc.fail("找不到" + label + "：" + f)
        if not f.lower().endswith(".xlsx"):
            dc.fail(label + "必须是 .xlsx：" + os.path.basename(f))
    base_file = os.path.abspath(args.base)
    if not os.path.isfile(base_file):
        dc.fail("找不到底本《看板数据.xlsx》：" + base_file + "（可用 --base 指定）")

    stock_info = None
    inbound_info = None
    try:
        if stock_file:
            stock_info = inspect_zb_workbook(stock_file)
            if stock_info[1] <= 0:
                dc.fail("中宝库存导出表没有任何有效行（「商品编码」列为空）；工作表：" + str(stock_info[0]))
        if inbound_file:
            inbound_info = inspect_inbound_workbook(inbound_file)
            if inbound_info[1] <= 0:
                dc.fail("中宝入库单导出表没有任何有效行（「供货单位」列为空）；工作表：" + str(inbound_info[0]))
    except SystemExit:
        raise
    except Exception as e:
        dc.fail(str(e))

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
    latest_zb = os.path.join(ddir, dc.LATEST_ZB_NAME)
    latest_inbound = os.path.join(ddir, dc.LATEST_INBOUND_NAME)
    latest_sales = os.path.join(ddir, dc.LATEST_SALES_NAME)
    latest_yq = os.path.join(ddir, dc.LATEST_YQ_NAME)
    zb_used = stock_file if stock_file else (latest_zb if os.path.isfile(latest_zb) else None)
    inbound_used = inbound_file if inbound_file else (latest_inbound if os.path.isfile(latest_inbound) else None)
    sales_used = latest_sales if os.path.isfile(latest_sales) else None
    yq_used = latest_yq if os.path.isfile(latest_yq) else None

    try:
        seed, summary = bk.build(base_file, payments, sales_used, yq_used, inbound_used, zb_used)
    except Exception as e:
        if os.environ.get("DAILY_ZB_DEBUG"):
            raise
        dc.fail("重算失败：" + (str(e) or e.__class__.__name__))
        return

    meta = seed.get("meta") or {}
    turn_items = seed.get("turnItems") or []
    suppliers = seed.get("suppliers") or []
    if not turn_items:
        dc.fail("重算结果没有任何品种周转记录，已中止（未写入应用数据）")

    now_local = dc.local_now()
    updated_at = dc.utc_iso()
    updated_local = dc.local_iso()

    # 重算成功后才落盘：本次导出固定缓存 + 来源元信息
    src = dc.read_sources(app_data)
    if stock_file:
        dc.copy_file_atomic(stock_file, latest_zb)
        src = dc.update_sources(app_data, "zb", {
            "file": os.path.basename(stock_file), "sheet": stock_info[0], "rows": stock_info[1],
            "codes": stock_info[2], "stockTotal": stock_info[3],
            "updatedAt": updated_at, "updatedAtLocal": updated_local,
        })
    if inbound_file:
        dc.copy_file_atomic(inbound_file, latest_inbound)
        src = dc.update_sources(app_data, "inbound", {
            "file": os.path.basename(inbound_file), "sheet": inbound_info[0], "rows": inbound_info[1],
            "suppliers": inbound_info[2], "amount": inbound_info[3],
            "updatedAt": updated_at, "updatedAtLocal": updated_local,
        })
    zb_src = src.get("zb") or {}
    in_src = src.get("inbound") or {}
    sales_src = src.get("sales") or {}
    yq_src = src.get("yq") or {}

    warnings = []
    if stock_info and stock_info[3] <= 0:
        warnings.append("中宝库存导出表「业务库存」合计为 0，可能导出的是空表或列不对")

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
        "yqFile": str(yq_src.get("file") or ""),
        "yqSheet": str(meta.get("yqSheet") or yq_src.get("sheet") or "摇钱树库存"),
        "yqRows": int(yq_src.get("rows") or 0),
        "yqUpdatedAtLocal": str(yq_src.get("updatedAtLocal") or ""),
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
    if inbound_used:
        # 有入库单（本次或缓存）参与重算时：把重算后的供应商档案（规模金额 / 品种数量 / 报货在途天数等）一并交给应用
        payload["suppliers"] = suppliers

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

    archives = []
    for f in (stock_file, inbound_file):
        if not f:
            continue
        try:
            archives.append(dc.archive_source(app_data, f, now_local))
        except Exception as e:
            warnings.append("导出源文件留档失败（不影响更新）：" + str(e))
    archive_path = ";".join(archives)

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
        "stock": ({"file": os.path.basename(stock_file), "sheet": stock_info[0], "rows": stock_info[1], "codes": stock_info[2], "stockTotal": stock_info[3]} if stock_info else None),
        "inbound": ({"file": os.path.basename(inbound_file), "sheet": inbound_info[0], "rows": inbound_info[1], "suppliers": inbound_info[2], "amount": inbound_info[3]} if inbound_info else None),
        "zbFile": payload["zbFile"],
        "zbRows": payload["zbRows"],
        "zbStock": payload["zbStock"],
        "inboundFile": payload["inboundFile"],
        "suppliers": len(suppliers),
        "suppliersUpdatedAtLocal": payload["suppliersUpdatedAtLocal"],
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
