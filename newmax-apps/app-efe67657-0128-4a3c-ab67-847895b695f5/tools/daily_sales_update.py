# -*- coding: utf-8 -*-
"""
每日 08:00 自动更新日销售数据（由 NewMax 定时任务调用，也可手动执行）。

数据来源：商家服务中心 → 采购管理 → 「日销售备货需求表」
（https://b.ruizehealth.com/purchase/perDaySellStockupRequirement），统计区间 = 当前日期的近 30 天，
点击「导出（带明细）」得到 xlsx。

流程：
  1. 读取导出的 xlsx（工作表「日销售数据」/「日销售备货需求表」/「日销售备货报表」）；
  2. 以《看板数据.xlsx》为底本（采购 入库日期 / 供应商情况 / 中宝库存 / 对码关系 等不变），
     用导出文件替换「日销售数据」表；若 <appData>/daily-sales/latest-yq.xlsx（最近一次摇钱树库存导出）
     存在则同时替换「摇钱树库存」表；调用 tools/build_kanban_seed.py 的 build() 按内置种子同口径重算全部品种周转；
  3. 成功后写出：
     - <appData>/daily-sales/latest-sales.xlsx        本次日销售导出的固定缓存（下次摇钱树更新重算时沿用）
     - <appData>/daily-sales/sources.json             两个来源最近一次导出文件的元信息
     - <appData>/daily-sales/latest.json
         应用启动 / 窗口获得焦点 / 每 5 分钟自动读取并应用：替换「品种周转」（turnItems），不改供应商与公司指标；
     - <appData>/daily-sales/history.json
         每日导出汇总记录（应用顶栏「每日导出数据」视图）：按导出日期（本地日期）每天一条，同一天重复导出覆盖当天记录；
         含统计区间、7 天窗口、7 天 / 30 天销量合计、总库存与三渠道构成、平均库存金额、周转天数、补货建议（目标 30 天）与商品数；
     - <appData>/daily-sales/source/<时间>_<导出文件名>.xlsx
         导出源文件留档（当日日销售数据可追溯）；
     - src/kanban-seed.js（可用 --no-seed 关闭）
         更新内置种子：下次「载入看板原始数据」或全新打开时使用最新数据。

用法：
  python -I -X utf8 tools/daily_sales_update.py "<导出的 xlsx 路径>" [--base 看板数据.xlsx] [--payments 妙答原始数据.xlsx] [--app-data <dir>] [--no-seed]

摇钱树库存每日更新见 tools/daily_yq_update.py（写入同一个 latest.json / history.json）。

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
SALES_SHEETS = ("日销售数据", "日销售备货需求表", "日销售备货报表")
REQUIRED_COLS = [
    "门店名称", "发货渠道", "睿择编码", "中宝编码", "乐药编码", "商品名称",
    "安全库存(近7天销量)", "安全库存(近30天销量)", "库存（仓库/门店剩余可用库存）",
]


def _norm_h(x):
    return re.sub(r"\s+", "", str(x or "")).replace("（", "(").replace("）", ")")


def inspect_sales_workbook(path):
    """返回 (sheet 名, 日期列列表, 行数)；缺表 / 缺列时抛 ValueError。"""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        names = list(wb.sheetnames)
        sheet = next((n for n in SALES_SHEETS if n in names), None)
        if not sheet:
            # 平台实际导出的工作表名为「日销售备货1」等（前缀「日销售」），一并兼容
            sheet = next((n for n in names if str(n).startswith("日销售")), None)
        if not sheet:
            raise ValueError("导出文件中未找到日销售工作表（需要「日销售数据」/「日销售备货需求表」/「日销售备货报表」或以「日销售」开头的工作表）；实际工作表：" + str(names))
        ws = wb[sheet]
        if hasattr(ws, "reset_dimensions"):
            # 平台导出的 xlsx 工作表 dimension 写为 A1（流式写出），read_only 模式需重置后再按实际单元格读取
            ws.reset_dimensions()
        it = ws.iter_rows(values_only=True)
        try:
            hdr = list(next(it))
        except StopIteration:
            raise ValueError("日销售导出表「" + sheet + "」为空（没有表头行）")
        have = {_norm_h(h) for h in hdr if h is not None}
        missing = [c for c in REQUIRED_COLS if _norm_h(c) not in have]
        if missing:
            raise ValueError("日销售导出表缺少必要列：" + "、".join(missing) + "（实际前 20 列：" + str([str(h)[:20] for h in hdr[:20] if h is not None]) + "）")
        dates = [str(h) for h in hdr if isinstance(h, str) and re.match(r"^\d{4}-\d{2}-\d{2}$", h)]
        rows = 0
        for _ in it:
            rows += 1
        return sheet, dates, rows
    finally:
        try:
            wb.close()
        except Exception:
            pass


def main():
    ap = argparse.ArgumentParser(description="用日销售备货需求表导出文件更新应用日销售数据")
    ap.add_argument("sales_xlsx", help="从商家服务中心「日销售备货需求表」导出的 xlsx 路径")
    ap.add_argument("--base", default=DEFAULT_BASE, help="底本工作簿（缺省：%s）" % DEFAULT_BASE)
    ap.add_argument("--payments", default=DEFAULT_PAYMENTS, help="「付款时长」表来源（缺省：%s）" % DEFAULT_PAYMENTS)
    ap.add_argument("--app-data", default=DEFAULT_APP_DATA, help="NewMax 应用数据目录")
    ap.add_argument("--no-seed", action="store_true", help="只写 daily-sales/latest.json，不改写 src/kanban-seed.js")
    ap.add_argument("--no-publish", action="store_true", help="不把更新后的数据同步到只读分享观看页（默认写出种子后自动重新生成并推送到 GitHub Pages）")
    args = ap.parse_args()

    sales_file = os.path.abspath(args.sales_xlsx)
    if not os.path.isfile(sales_file):
        dc.fail("找不到日销售导出文件：" + sales_file)
    if not sales_file.lower().endswith(".xlsx"):
        dc.fail("导出文件必须是 .xlsx：" + os.path.basename(sales_file))
    base_file = os.path.abspath(args.base)
    if not os.path.isfile(base_file):
        dc.fail("找不到底本《看板数据.xlsx》：" + base_file + "（可用 --base 指定）")

    try:
        sheet, dates, rows = inspect_sales_workbook(sales_file)
    except Exception as e:
        dc.fail(str(e))

    warnings = []
    today = dc.local_now().date()
    if dates:
        try:
            last_d = dc.datetime.date.fromisoformat(dates[-1])
            gap = (today - last_d).days
            if gap > 3:
                warnings.append("导出表最后一个日期 %s 距今天（%s）已 %d 天，统计区间可能未更新到最近 30 天" % (dates[-1], today.isoformat(), gap))
        except ValueError:
            pass
        if len(dates) < 25:
            warnings.append("导出表只含 %d 个日期列（不足近 30 天）" % len(dates))
    else:
        warnings.append("导出表未找到日期列（格式 YYYY-MM-DD）")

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
    latest_yq = os.path.join(ddir, dc.LATEST_YQ_NAME)
    yq_used = latest_yq if os.path.isfile(latest_yq) else None
    latest_inbound = os.path.join(ddir, dc.LATEST_INBOUND_NAME)
    inbound_used = latest_inbound if os.path.isfile(latest_inbound) else None
    latest_zb = os.path.join(ddir, dc.LATEST_ZB_NAME)
    zb_used = latest_zb if os.path.isfile(latest_zb) else None

    try:
        seed, summary = bk.build(base_file, payments, sales_file, yq_used, inbound_used, zb_used)
    except Exception as e:
        if os.environ.get("DAILY_SALES_DEBUG"):
            raise
        dc.fail("重算失败：" + (str(e) or e.__class__.__name__))
        return

    meta = seed.get("meta") or {}
    turn_items = seed.get("turnItems") or []
    if not turn_items:
        dc.fail("重算结果没有任何品种周转记录，已中止（未写入应用数据）")

    now_local = dc.local_now()
    updated_at = dc.utc_iso()
    updated_local = dc.local_iso()

    # 重算成功后才落盘：本次日销售导出固定缓存 + 来源元信息
    latest_sales = dc.copy_file_atomic(sales_file, os.path.join(ddir, dc.LATEST_SALES_NAME))
    src = dc.update_sources(app_data, "sales", {
        "file": os.path.basename(sales_file), "sheet": sheet, "rows": rows,
        "dates": len(dates), "dateLast": dates[-1] if dates else "",
        "updatedAt": updated_at, "updatedAtLocal": updated_local,
    })
    yq_src = src.get("yq") or {}
    zb_src = src.get("zb") or {}
    in_src = src.get("inbound") or {}

    payload = {
        "schema": 1,
        "updatedAt": updated_at,
        "updatedAtLocal": updated_local,
        "salesFile": os.path.basename(sales_file),
        "salesSheet": sheet,
        "salesDateLast": dates[-1] if dates else "",
        "salesDays": len(dates),
        "salesRange": meta.get("salesRange", ""),
        "sales7Range": meta.get("sales7Range", ""),
        "salesUpdatedAtLocal": updated_local,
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

    latest_path = dc.write_latest(app_data, payload)

    # 每日导出汇总记录（应用「每日导出数据」视图）：按导出日期每天一条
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
        "salesSheet": sheet,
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
        archive_path = dc.archive_source(app_data, sales_file, now_local)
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
        "rows": rows,
        "salesRange": payload["salesRange"],
        "sales7Range": payload["sales7Range"],
        "salesDays": payload["salesDays"],
        "salesDateLast": payload["salesDateLast"],
        "count": payload["count"],
        "salesTotal7": payload["salesTotal7"],
        "salesTotal30": payload["salesTotal30"],
        "yqFile": payload["yqFile"],
        "yqSheet": payload["yqSheet"],
        "yqRows": payload["yqRows"],
        "yqStock": payload["yqStock"],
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
