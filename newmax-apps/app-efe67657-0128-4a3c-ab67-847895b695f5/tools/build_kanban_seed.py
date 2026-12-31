# -*- coding: utf-8 -*-
"""
把《看板数据.xlsx》聚合为应用可载入的种子数据 src/kanban-seed.js。
（放在 src/ 根目录而不是 src/data/：NewMax 分享打包会排除名为 data 的目录，
  否则分享包不含内置种子、对方打开后没有「载入看板原始数据」按钮。）

用法：
    python tools/build_kanban_seed.py "C:/Users/EDY/Desktop/看板数据.xlsx" [妙答原始数据.xlsx] [日销售导出.xlsx] [摇钱树导出.xlsx] [中宝入库单导出.xlsx] [中宝库存导出.xlsx]
      第 3 个参数可选：用商家服务中心「日销售备货需求表」导出的 xlsx（含「日销售数据 / 日销售备货需求表 / 日销售备货报表」工作表）
      替换底本中的「日销售数据」表后重算（每日自动更新工具 tools/daily_sales_update.py 使用此入口）。
      第 4 个参数可选：用乐药供应商服务「商品管理 → 品种管理（运营中品种）→ 导出」的 xlsx
      替换底本中的「摇钱树库存」表后重算（每日自动更新工具 tools/daily_yq_update.py 使用此入口）。
      导出表没有「门店名称」列时，按底本「摇钱树库存」表的「合作仓 → 门店名称」对应关系补齐（合作仓对 10 家药房唯一）。
      第 5 个参数可选：中宝 ERP 客户端（Xdwlnet）「进货管理 → 进货业务单查询 → 入库单查询」导出的入库单 xlsx
      （列与底本「采购 入库日期」一致）替换底本「采购 入库日期」表，重算供应商规模金额 / 品种数量 / 报货在途天数。
      第 6 个参数可选：中宝 ERP 客户端「仓库管理 → 库存管理 → 商品库存查询」导出的商品库存 xlsx
      （列与底本「中宝库存1229」一致）替换底本「中宝库存1229」表，重算中宝业务库存。
      供应商台账（供应商管理的 10 列）：默认读取 tools/供应商台账_*.xlsx（取文件名日期最新的一份；
      也可用第 7 个参数指定路径），提供 定位、付款方式、账期额度、付款周期、27年付款方式、27年账期额度、
      27年付款周期，并在带 --ledger-amounts 时用台账的 品种数量 / 规模金额 覆盖采购表计算结果
      （用于整体替换为台账；日常每日更新不带该标记，规模金额 / 品种数量仍按入库单重算覆盖）。

工作表与口径：
  1. 采购 入库日期   -> 供应商报货在途天数（采购订单日期 -> 制单日期=品种入库日期）、品种数量、含税金额；
                        另按商品汇总报货在途天数；并记录每个商品最近一笔「购进·正式」的含税单价，用于金额折算。
  2. 供应商情况      -> 结算方式与结算分类（付款周期再与上游合同条款合并）。
  3. 日销售数据      -> 只取 10 家药房（STORE_NAMES）「发货渠道 = 门店」的门店剩余可用库存、
                        最近 7 天销量与最近 30 天（数据中全部日期）销量；同时提供商品主数据与编码映射。
  4. 中宝库存1229    -> 按商品编码（中宝编码）取「业务库存」作为中宝库存。
  5. 摇钱树库存      -> 按乐药编码汇总各合作仓的「可售库存」作为摇钱树库存；并按「门店名称」列
                        把可售库存归属到对应药房门店（分门店品种明细与门店汇总的门店库存 = 门店剩余可用 + 摇钱树可售）。
  6. 对码关系        -> 备用编码映射（当前按日销售表自身的中宝/乐药编码即可匹配）。

品种周转口径：
  - 总库存 = 中宝业务库存 + 摇钱树可售库存 + 10 家药房门店剩余可用库存；
  - 分门店品种明细 / 门店汇总的门店库存 = 该门店「发货渠道 = 门店」剩余可用库存 + 摇钱树表「门店名称」
    归属到该门店的「可售库存」；商品维度各渠道列保持原口径（摇钱树单列），不重复计库存；
  - 销量 = 10 家药房门店的 7 天销量与 30 天销量合计；
  - 销量：取 10 家药房「发货渠道 = 汇总」行（= 仓库 + 门店，即每个门店的销量汇总；同门店同商品另有 仓库 / 门店 两行）
    的两列：「安全库存(近7天销量)」= 最近 7 天每日销量之和；「安全库存(近30天销量)」= 近 30 天销量（真正的 30 天窗口，
    含 11-28~11-30 三天）。门店库存仍取「发货渠道 = 门店」行的「库存（仓库/门店剩余可用库存）」。
  - 周转天数（金额口径）：周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数。
    优先取「日销售数据」表新增的 4 个金额列（期初库存金额、期末库存金额、周期销售金额、销售周期天数，
    取 10 家药房「发货渠道 = 汇总」行；汇总行缺失时用 仓库 + 门店 行之和）；
    表格未含金额列时按成本价（进价）折算：期末 = 库存 × 进价、期初 = 期末、周期销售金额 = 30 天销量 × 进价、
    销售周期天数 = 30；进价优先取中宝库存「最近进价」，其次采购表最近一笔「购进·正式」含税单价，
    再次摇钱树「上次补货价格」（或 库存金额 ÷ 可售库存）；无进价时该商品不计算周转（amt = null，前端显示「—」）。
    分门店明细 / 门店汇总使用门店级金额（表格门店汇总行金额，或 门店库存 × 进价 / 门店 30 天销量 × 进价）。
    合计 / KPI 周转 = Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）（按销售金额日均加权）。
  - 补货建议由前端按 7 天 / 30 天两个销量口径计算（7 天日均 = 7 天销量 ÷ 有效天数，30 天日均 = 30 天销量 ÷ 30；
    目标库存天数可调，默认 30 天）。
"""
import sys
import os
import re
import json
import math
import glob
import datetime
import collections

import openpyxl

DEFAULT_XLSX = r"C:/Users/EDY/Desktop/看板数据.xlsx"
PAYMENTS_XLSX = r"C:/Users/EDY/Desktop/妙答原始数据.xlsx"   # 「付款时长」表来源（可选；不存在时跳过）
PAYMENT_SHEET = "付款时长"
SALES_SOURCE_NAME = "日销售备货需求表"
SALES_SOURCE_URL = "https://b.ruizehealth.com/purchase/perDaySellStockupRequirement"
YQ_SOURCE_NAME = "乐药供应商服务 · 商品管理 → 品种管理（运营中品种）导出"
YQ_SOURCE_URL = "https://isupplier.leyopharm.com/create-supply/create#/"
ZB_SOURCE_NAME = "中宝数智供应链管理系统（睿择 ERP 客户端 Xdwlnet）· 仓库管理 → 库存管理 → 商品库存查询 → 文件导出"
INBOUND_SOURCE_NAME = "中宝数智供应链管理系统（睿择 ERP 客户端 Xdwlnet）· 进货管理 → 进货业务单查询 → 入库单查询 → 文件导出"
OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "kanban-seed.js")
TERMS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "contract_payment_terms.json")

# 门店范围：只统计以下 10 家药房（日销售数据「发货渠道 = 门店」），顺序即界面展示顺序
STORE_NAMES = [
    "山东定惠大药房有限公司",
    "沈阳定惠大药房有限公司",
    "广州佑安药房有限公司",
    "重庆定惠大药房有限公司",
    "厦门定惠大药房有限公司",
    "金华定惠大药房有限公司",
    "苏州定惠大药房有限公司",
    "北京定惠大药房有限公司",
    "长沙定惠大药房有限公司",
    "遵义定惠大药房有限公司",
]
# 补货建议默认目标库存天数（前端可调）
TARGET_DAYS = 30


def load_contract_terms():
    """读取人工核对后的上游合同付款条款（供应商名 -> 条款）。缺失时返回空。"""
    if not os.path.exists(TERMS_PATH):
        return {}, {}
    with open(TERMS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    meta = data.get("meta") or {}
    meta["rules"] = data.get("rules") or []
    return (data.get("terms") or {}), meta


def short_contract_label(files):
    """合同文件名的短标签：去掉扩展名与常见前缀，多份时注明份数。"""
    if not files:
        return ""
    first = re.sub(r"\.(pdf|jpg|jpeg|png)$", "", files[0], flags=re.I)
    first = re.sub(r"^\d+[-.]\s*", "", first).strip()
    if len(first) > 22:
        first = first[:21] + "…"
    return first + (" 等 %d 份" % len(files) if len(files) > 1 else "")

# 定位推断关键词（大流通）
CIRCULATION_KEYWORDS = [
    "九州通", "英特", "华东医药", "阿里健康", "华润", "国药控股", "国药集团",
    "国药股份", "上药", "上海医药", "重药", "广州医药", "创美药业",
]

# 付款周期按结算方式估算（天）
PAYMENT_DAYS_BY_SETTLEMENT = {
    "预付款": 0,
    "货到付款": 0,
    "月结": 30,
    "账期30天": 30,
    "电汇承兑 60天": 60,
}


def parse_dt(s):
    if s is None:
        return None
    if isinstance(s, datetime.datetime):
        return s
    if isinstance(s, datetime.date):
        return datetime.datetime(s.year, s.month, s.day)
    s = str(s).strip()
    if not s:
        return None
    for fmt in ("%m/%d/%Y %I:%M:%S %p", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.datetime.strptime(s, fmt)
        except ValueError:
            pass
    return None


def norm(s):
    return re.sub(r"[\s（）()]", "", str(s or "")).replace("克", "g").replace("毫升", "ml").lower()


def round2(v):
    return round(float(v) + 0.0, 2)


def round1(v):
    return round(float(v) + 0.0, 1)


def num(v):
    if v is None or v == "":
        return 0.0
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def split_zb_name(raw):
    """中宝库存「品名规格」形如「复方感冒灵颗粒 14g*7袋」，拆成名称与规格。"""
    raw = str(raw or "").strip()
    parts = raw.split(None, 1)
    if not parts:
        return "", ""
    return parts[0], (parts[1].strip() if len(parts) > 1 else "")


def norm_payee_name(name):
    """付款时长表「收款方」名称规范化：去空白；末尾「有限公」补全为「有限公司」。"""
    s = re.sub(r"\s+", "", str(name or ""))
    if s.endswith("有限公"):
        s += "司"
    return s


def load_payment_stats(payments_path, supplier_names):
    """读取《妙答原始数据.xlsx》的「付款时长」表，计算每家供应商的单据类型与付款时长。

    - 按「收款方」匹配供应商名称（规范化后精确匹配）。
    - 单据类型：该供应商最新一张单据（按「首次提单日期」最大，其次「单据编号」最大）的「单据类型」，
      不限付款状态（待审批 / 待付款 / 付款中 / 已退回 也按最新一张单据取值）。
    - 供应商付款时长：该供应商所有已支付单据（「支付日期」有值）的
      （支付日期 − 首次提单日期）时间差换算为天的平均值，保留 1 位小数；无已支付单据为 None。
    返回 (stats, info)；文件或工作表不存在时返回 ({}, info)。
    """
    info = {"sheet": "", "source": "", "rows": 0, "paidRows": 0, "matched": 0, "unmatched": 0}
    if not payments_path or not os.path.exists(payments_path):
        return {}, info
    try:
        wb = openpyxl.load_workbook(payments_path, read_only=True, data_only=True)
    except Exception:
        return {}, info
    if PAYMENT_SHEET not in wb.sheetnames:
        return {}, info
    ws = wb[PAYMENT_SHEET]
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return {}, info
    hdr = [norm(h) for h in rows[0]]
    need = ["收款方", "单据类型", "支付日期", "首次提单日期"]
    if any(c not in hdr for c in need):
        return {}, info
    ci = {h: i for i, h in enumerate(hdr)}
    c_no = ci.get("单据编号", -1)
    sup_set = set(supplier_names)
    info["sheet"] = PAYMENT_SHEET
    info["source"] = os.path.basename(payments_path)
    acc = {}
    unmatched = set()
    for r in rows[1:]:
        if r is None:
            continue
        if not any(v not in (None, "") for v in r):
            continue
        info["rows"] += 1
        payee = norm_payee_name(r[ci["收款方"]])
        if payee not in sup_set:
            if payee:
                unmatched.add(payee)
            continue
        a = acc.setdefault(payee, {"latest_key": None, "docType": "", "durs": []})
        fd = parse_dt(r[ci["首次提单日期"]])
        pd = parse_dt(r[ci["支付日期"]])
        bid = ""
        if c_no >= 0 and r[c_no] is not None:
            bid = str(r[c_no]).strip()
        key = (fd or datetime.datetime(1900, 1, 1), bid)
        if a["latest_key"] is None or key > a["latest_key"]:
            a["latest_key"] = key
            a["docType"] = str(r[ci["单据类型"]] or "").strip()
        if pd is not None and fd is not None:
            a["durs"].append((pd - fd).total_seconds() / 86400.0)
            info["paidRows"] += 1
    stats = {}
    for name, a in acc.items():
        stats[name] = {
            "docType": a["docType"],
            "payDurationDays": round1(sum(a["durs"]) / len(a["durs"])) if a["durs"] else None,
            "paidDocs": len(a["durs"]),
        }
    info["matched"] = len(stats)
    info["unmatched"] = len(unmatched)
    return stats, info


# 供应商管理（10 列，来自《供应商台账_YYYY-MM-DD.xlsx》）：定位可选值
SUPPLIER_POSITIONS = ["大流通", "药企", "批发", "贴牌", "乐药"]
TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))


def resolve_ledger_path(path=None):
    """供应商台账路径：优先用传入的路径；否则取 tools/供应商台账_*.xlsx 中文件名最新的一份。"""
    if path:
        return path if os.path.isfile(path) else None
    cands = sorted(glob.glob(os.path.join(TOOLS_DIR, "供应商台账_*.xlsx")))
    return cands[-1] if cands else None


def _ledger_hdr_key(x):
    s = re.sub(r"[\s（）()：:]", "", str(x or ""))
    return s.replace("2027年", "27年").replace("2027", "27")


def _ledger_num(v):
    if v is None or str(v).strip() == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    f = round(f + 0.0, 2)
    return int(f) if f == int(f) else f


def load_supplier_ledger(path, supplier_names=None):
    """读取《供应商台账_YYYY-MM-DD.xlsx》（单工作表，第一行表头）：
    供应商、定位、品种数量(个)、规模金额(万元)、付款方式、账期额度（单位：万）、付款周期(天)、
    27年付款方式、27年账期额度、27年付款周期。

    返回 (ledger, info)：
      ledger: 供应商名称（按 supplier_names 规范化匹配）-> {
          positions: [定位], varietyCount, amount, payMethod, creditLimit, paymentDays,
          nextPayMethod, nextCreditLimit, nextPaymentDays }
      info: {source, sheet, rows, matched, unmatched}
    文件不存在时返回 ({}, info)；表头缺少必要列时抛 ValueError。
    """
    info = {"source": "", "sheet": "", "rows": 0, "matched": 0, "unmatched": 0, "unmatchedNames": []}
    if not path or not os.path.isfile(path):
        return {}, info
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        ws = wb.worksheets[0]
        if hasattr(ws, "reset_dimensions"):
            ws.reset_dimensions()
        rows = list(ws.iter_rows(values_only=True))
        info["source"] = os.path.basename(path)
        info["sheet"] = str(ws.title or "")
    finally:
        try:
            wb.close()
        except Exception:
            pass
    if not rows:
        return {}, info
    hi = -1
    keys = []
    for i in range(min(5, len(rows))):
        keys = [_ledger_hdr_key(c) for c in (rows[i] or [])]
        if "供应商" in keys and "付款方式" in keys:
            hi = i
            break
    if hi < 0:
        raise ValueError("供应商台账「%s」缺少表头（需包含「供应商」「付款方式」等列；实际首行：%s）" % (info["source"], str(rows[0])[:10]))

    def pick(exact=(), prefix=None, exclude_prefix=None):
        for i, k in enumerate(keys):
            if k in exact:
                return i
        if prefix:
            for i, k in enumerate(keys):
                if k.startswith(prefix) and not (exclude_prefix and k.startswith(exclude_prefix)):
                    return i
        return -1

    c_name = pick(("供应商",))
    c_pos = pick(("定位",))
    c_var = pick(("品种数量个", "品种数量"), prefix="品种数量")
    c_amt = pick(("规模金额万元", "规模金额"), prefix="规模金额")
    c_pm = pick(("付款方式",))
    c_lim = pick(("账期额度单位万", "账期额度万元", "账期额度"), prefix="账期额度", exclude_prefix="27年")
    c_pd = pick(("付款周期天", "付款周期"), prefix="付款周期", exclude_prefix="27年")
    c_npm = pick(("27年付款方式",), prefix="27年付款方式")
    c_nlim = pick(("27年账期额度",), prefix="27年账期额度")
    c_npd = pick(("27年付款周期",), prefix="27年付款周期")
    need = [("供应商", c_name), ("定位", c_pos), ("品种数量", c_var), ("规模金额", c_amt), ("付款方式", c_pm),
            ("账期额度", c_lim), ("付款周期", c_pd), ("27年付款方式", c_npm), ("27年账期额度", c_nlim), ("27年付款周期", c_npd)]
    missing = [n for n, i in need if i < 0]
    if missing:
        raise ValueError("供应商台账「%s」缺少列：%s（实际表头：%s）" % (info["source"], "、".join(missing), str(rows[hi])[:12]))

    canon = {}
    if supplier_names:
        for n in supplier_names:
            canon[re.sub(r"\s+", "", str(n or ""))] = n
    ledger = {}
    unmatched = 0
    for r in rows[hi + 1:]:
        if r is None:
            continue
        nm = str((r[c_name] if c_name < len(r) else "") or "").strip()
        if not nm:
            continue
        info["rows"] += 1
        key_norm = re.sub(r"\s+", "", nm)
        if supplier_names:
            key = canon.get(key_norm)
            if not key:
                unmatched += 1
                info["unmatchedNames"].append(nm)
                continue
        else:
            key = nm
        pos = []
        for p in re.split(r"[、,，/;；\s]+", str(r[c_pos] or "").strip()):
            p = p.strip()
            if p and p in SUPPLIER_POSITIONS and p not in pos:
                pos.append(p)
        ledger[key] = {
            "positions": pos,
            "varietyCount": _ledger_num(r[c_var]),
            "amount": _ledger_num(r[c_amt]),
            "payMethod": str(r[c_pm] or "").strip(),
            "creditLimit": _ledger_num(r[c_lim]),
            "paymentDays": _ledger_num(r[c_pd]),
            "nextPayMethod": str(r[c_npm] or "").strip(),
            "nextCreditLimit": _ledger_num(r[c_nlim]),
            "nextPaymentDays": _ledger_num(r[c_npd]),
        }
    info["matched"] = len(ledger)
    info["unmatched"] = unmatched
    return ledger, info


def _norm_h3(x):
    return re.sub(r"\s+", "", str(x or "")).replace("（", "(").replace("）", ")")


def _load_yq_export(path):
    """读取乐药供应商服务「商品管理 → 品种管理（运营中品种）→ 导出」的 xlsx。
    返回 (表头列表, 数据行列表, 工作表名)。
    兼容：单行表头 / 两行合并表头（如「商品编码 | 商品信息 | 合作公司 | 库存 ...」+ 第二行具体列名）；
    工作表名优先「摇钱树库存」，否则含「品种」或「库存」的表，再否则取第一个工作表。"""
    w = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        names = list(w.sheetnames)
        target = next((n for n in names if str(n) == "摇钱树库存"), None)
        if not target:
            target = next((n for n in names if ("品种" in str(n) or "库存" in str(n))), None)
        if not target:
            target = names[0]
        rows = list(w[target].iter_rows(values_only=True))
        if not rows:
            raise ValueError("摇钱树导出工作表「%s」为空" % target)
        hdr_a = list(rows[0])
        norm_a = [_norm_h3(x) for x in hdr_a]
        data = rows[1:]
        if "乐药编码" not in norm_a and len(rows) > 1:
            hdr_b = list(rows[1])
            norm_b = [_norm_h3(x) for x in hdr_b]
            if "乐药编码" in norm_b:
                width = max(len(hdr_a), len(hdr_b))
                merged = []
                for i in range(width):
                    b = hdr_b[i] if i < len(hdr_b) else None
                    a = hdr_a[i] if i < len(hdr_a) else None
                    merged.append(b if (b not in (None, "")) else a)
                hdr_a = merged
                data = rows[2:]
        return hdr_a, data, target
    finally:
        try:
            w.close()
        except Exception:
            pass


def _load_inbound_export(path):
    """读取中宝 ERP「进货管理 → 进货业务单查询 → 入库单查询」导出的 xlsx
    （与底本《看板数据.xlsx》「采购 入库日期」表同列：票据号码、业务类别、制单日期、单据状态、
    采购订单日期、供货单位、商品编码、品名、生产厂家、数量、含税单价、含税金额 等 36 列）。
    返回 (表头, 数据行(不含表头), 工作表名)。兼容单行 / 两行合并表头。"""
    w = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        names = list(w.sheetnames)
        target = next((n for n in names if str(n) == "采购 入库日期"), None)
        if not target:
            target = next((n for n in names if ("入库" in str(n) or "采购" in str(n))), None)
        if not target:
            target = names[0]
        rows = list(w[target].iter_rows(values_only=True))
        if not rows:
            raise ValueError("入库单导出工作表「%s」为空" % target)
        hdr = list(rows[0])
        data = rows[1:]
        norm = [_norm_h3(x) for x in hdr]
        if "供货单位" not in norm and len(rows) > 1 and "供货单位" in [_norm_h3(x) for x in rows[1]]:
            hb = list(rows[1])
            width = max(len(hdr), len(hb))
            hdr = [(hb[i] if (i < len(hb) and hb[i] not in (None, "")) else (hdr[i] if i < len(hdr) else None)) for i in range(width)]
            data = rows[2:]
        return hdr, data, target
    finally:
        try:
            w.close()
        except Exception:
            pass


def _load_zb_export(path):
    """读取中宝 ERP「仓库管理 → 库存管理 → 商品库存查询」导出的 xlsx（表格右键 → 文件导出）
    （与底本「中宝库存1229」表同列：商品编码、品名规格、生产企业、单位、包装规格、仓库库存、业务库存、最近进价、国零价、零售编码）。
    返回 (表头, 数据行(不含表头), 工作表名)。"""
    w = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        names = list(w.sheetnames)
        target = next((n for n in names if str(n).startswith("中宝库存")), None)
        if not target:
            target = next((n for n in names if "库存" in str(n)), None)
        if not target:
            target = names[0]
        rows = list(w[target].iter_rows(values_only=True))
        if not rows:
            raise ValueError("中宝库存导出工作表「%s」为空" % target)
        return list(rows[0]), rows[1:], target
    finally:
        try:
            w.close()
        except Exception:
            pass


def build(xlsx_path, payments_path=None, sales_path=None, yq_path=None, inbound_path=None, zb_path=None, ledger_path=None, ledger_amounts=False):
    if payments_path is None:
        payments_path = PAYMENTS_XLSX
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)

    # ---------------- 1. 采购 入库日期 ----------------
    # 可选用外部导出文件（中宝 ERP「进货管理 → 进货业务单查询 → 入库单查询」→ 表格右键「文件导出」）替换底本的「采购 入库日期」表
    purchase_override_sheet = ""
    if inbound_path:
        hdr, buy, purchase_override_sheet = _load_inbound_export(inbound_path)
    else:
        ws = wb["采购 入库日期"]
        rows = list(ws.iter_rows(values_only=True))
        hdr = list(rows[0])
        buy = rows[1:]

    def ci(name):
        if name in hdr:
            return hdr.index(name)
        tgt = _norm_h3(name)
        for _i, _h in enumerate(hdr):
            if _norm_h3(_h) == tgt:
                return _i
        raise ValueError("采购 / 入库单表缺少列「" + name + "」（实际表头：" + str(hdr[:24]) + "）")

    sup = {}  # name -> dict

    def sup_entry(name):
        name = str(name or "").strip()
        if name not in sup:
            sup[name] = {
                "arrival": [], "amount": 0.0, "varieties": set(),
                "fac_self": 0, "fac_total": 0, "docs": set(),
            }
        return sup[name]

    prod_arrival = collections.defaultdict(list)       # 采购商品编码 -> [到货天数（报货在途）]
    prod_name_arrival = collections.defaultdict(list)  # 归一化品名 -> [到货天数（报货在途）]
    prod_price = {}                                     # 商品编码 -> (最近制单日期, 含税单价)，用于按进价折算金额

    purchase_dates = []
    for r in buy:
        s_name = str(r[ci("供货单位")] or "").strip()
        if not s_name:
            continue
        se = sup_entry(s_name)
        cat = str(r[ci("业务类别")] or "").strip()
        status = str(r[ci("单据状态")] or "").strip()
        fac = str(r[ci("生产厂家")] or "")
        se["fac_total"] += 1
        if s_name and fac and (s_name in fac or fac in s_name):
            se["fac_self"] += 1
        o = parse_dt(r[ci("采购订单日期")])
        m = parse_dt(r[ci("制单日期")])
        if m:
            purchase_dates.append(m)
        if cat == "购进" and status == "正式":
            se["amount"] += num(r[ci("含税金额")])
            code_p = str(r[ci("商品编码")] or "").strip()
            se["varieties"].add(code_p)
            se["docs"].add(str(r[ci("采购单号")] or "").strip())
            price_p = num(r[ci("含税单价")])
            if code_p and price_p > 0:
                dt_p = m or o or datetime.datetime.min
                cur_p = prod_price.get(code_p)
                if cur_p is None or dt_p >= cur_p[0]:
                    prod_price[code_p] = (dt_p, price_p)
            if o and m:
                days = (m - o).total_seconds() / 86400.0
                if days >= 0:
                    se["arrival"].append(days)
                    code = str(r[ci("商品编码")] or "").strip()
                    prod_arrival[code].append(days)
                    prod_name_arrival[norm(r[ci("品名")])].append(days)

    # 品种报货在途天数（按商品编码、按归一化品名）；商品最近含税单价（成本价折算备用）
    code_arrival = {k: sum(v) / len(v) for k, v in prod_arrival.items() if v}
    name_arrival = {k: sum(v) / len(v) for k, v in prod_name_arrival.items() if v}
    prod_price_map = {k: v[1] for k, v in prod_price.items()}

    # ---------------- 供应商情况 ----------------
    ws4 = wb["供应商情况"]
    rows4 = list(ws4.iter_rows(values_only=True))[1:]
    settle = {}
    for r in rows4:
        name = str(r[1] or "").strip()
        if not name:
            continue
        st = str(r[2] or "").strip()
        cl = str(r[3] or "").strip()
        settle[name] = {"settlement": st, "class": cl}

    # ---------------- 对码表（负责人）：供货单位 -> 采购负责人；睿择 / 中宝 / 乐药编码 -> 采购负责人 ----------------
    owner_sheet = None
    for nm in wb.sheetnames:
        if str(nm) == "对码关系" or "对码" in str(nm):
            owner_sheet = nm
            break
    sup_owner_counts = collections.defaultdict(collections.Counter)
    rui_owner = {}
    zb_owner = {}
    ly_owner = {}
    skipped_owner_rows = 0   # 对码表中睿择编码（B 列）为空、负责人已忽略的行数
    if owner_sheet:
        rows_ow = list(wb[owner_sheet].iter_rows(values_only=True))
        if rows_ow:
            hdr_ow = list(rows_ow[0])

            def cow(name):
                return hdr_ow.index(name) if name in hdr_ow else -1

            c_ow_sup, c_ow_rui, c_ow_zb, c_ow_ly, c_ow_owner = (
                cow("供货单位"), cow("睿择编码"), cow("中宝编码"), cow("乐药编码"), cow("采购负责人"),
            )
            for r in rows_ow[1:]:
                if c_ow_owner < 0:
                    break
                owner = str(r[c_ow_owner] or "").strip()
                if not owner:
                    continue
                # B 列（首个「睿择编码」）为空的行：负责人无效，整行不参与供应商负责人统计，
                # 也不建立 睿择 / 中宝 / 乐药 编码 -> 负责人 映射。
                rui_c = str(r[c_ow_rui] or "").strip() if c_ow_rui >= 0 else ""
                if c_ow_rui >= 0 and not rui_c:
                    skipped_owner_rows += 1
                    continue
                if c_ow_sup >= 0:
                    sup_nm = str(r[c_ow_sup] or "").strip()
                    if sup_nm:
                        sup_owner_counts[sup_nm][owner] += 1
                if rui_c and rui_c not in rui_owner:
                    rui_owner[rui_c] = owner
                if c_ow_zb >= 0:
                    zb_c = str(r[c_ow_zb] or "").strip()
                    if zb_c and zb_c not in zb_owner:
                        zb_owner[zb_c] = owner
                if c_ow_ly >= 0:
                    ly_c = str(r[c_ow_ly] or "").strip()
                    if re.match(r"^SP\d+$", ly_c) and ly_c not in ly_owner:
                        ly_owner[ly_c] = owner

    def supplier_owner(name):
        cnt = sup_owner_counts.get(name)
        if not cnt:
            return ""
        arr = sorted(cnt.items(), key=lambda kv: -kv[1])  # 次数相同按对码表出现顺序
        return "、".join(k for k, _ in arr)

    def item_owner(rui=None, zb=None, ly=None):
        if rui and rui in rui_owner:
            return rui_owner[rui]
        if zb and zb in zb_owner:
            return zb_owner[zb]
        if ly and ly in ly_owner:
            return ly_owner[ly]
        return ""

    # 供应商主档 = 采购表 ∪ 供应商情况表（按名称去重），按购进金额从高到低排序（无购进的排最后）
    sup_names = []
    for n in list(sup.keys()) + list(settle.keys()):
        if n and n not in sup_names:
            sup_names.append(n)
    sup_names.sort(key=lambda n: (-(sup[n]["amount"] if n in sup else -1.0), n))

    def payment_days(settlement_text):
        if not settlement_text:
            return None
        if settlement_text in PAYMENT_DAYS_BY_SETTLEMENT:
            return PAYMENT_DAYS_BY_SETTLEMENT[settlement_text]
        m = re.search(r"(\d+)\s*天", settlement_text)
        if m:
            return int(m.group(1))
        return None

    def infer_positions(name, se):
        # 没有采购记录的供应商（仅见于供应商情况表）无法判断定位，留空待手工标注
        if se is None:
            return []
        pos = []
        is_manufacturer = bool(se["fac_total"] > 0 and se["fac_self"] / se["fac_total"] >= 0.5)
        if is_manufacturer:
            pos.append("药企")
        elif any(k in name for k in CIRCULATION_KEYWORDS):
            pos.append("大流通")
        else:
            pos.append("批发")
        return pos

    suppliers = []
    terms, terms_meta = load_contract_terms()
    # 供应商台账（tools/供应商台账_YYYY-MM-DD.xlsx）：供应商管理 10 列的来源
    #   定位、付款方式、账期额度、付款周期、27年付款方式、27年账期额度、27年付款周期 以台账为准；
    #   品种数量 / 规模金额默认按采购表（或中宝入库单导出）重算，带 ledger_amounts=True 时用台账值覆盖。
    ledger_used = resolve_ledger_path(ledger_path)
    ledger, ledger_info = load_supplier_ledger(ledger_used, sup_names)
    if ledger_info.get("unmatched"):
        sys.stderr.write("[build_kanban_seed] 供应商台账有 %d 个供应商名称未匹配到采购表 / 供应商情况表：%s\n" % (
            ledger_info["unmatched"], "、".join(ledger_info.get("unmatchedNames") or [])[:200]))
    for i, name in enumerate(sup_names):
        se = sup.get(name)
        lg = ledger.get(name)
        variety = len(se["varieties"]) if se else None
        amount = round2(se["amount"] / 10000.0) if se else None
        if lg:
            # 台账有该供应商：付款周期 / 定位以台账为准（台账「定位」为空表示未标注）
            pdays = lg.get("paymentDays")
            positions = lg.get("positions") or []
            if ledger_amounts:
                if lg.get("varietyCount") is not None:
                    variety = lg["varietyCount"]
                if lg.get("amount") is not None:
                    amount = lg["amount"]
        else:
            # 台账未收录：回退原口径（上游合同 / 供应商情况表估算付款周期，按采购关系推断定位）
            st = settle.get(name, {})
            sheet_settlement = st.get("settlement", "")
            pdays = payment_days(sheet_settlement)
            term = terms.get(name)
            if term:
                cdays = term.get("paymentDays")
                if cdays is not None:
                    pdays = round1(cdays) if float(cdays) != int(cdays) else int(cdays)
                else:
                    pdays = payment_days(sheet_settlement)
            positions = infer_positions(name, se)
        suppliers.append({
            "id": "kb_s_%02d" % (i + 1),
            "name": name,
            "positions": positions,
            "varietyCount": variety,
            "amount": amount,
            "payMethod": (lg.get("payMethod") or "") if lg else "",
            "creditLimit": lg.get("creditLimit") if lg else None,
            "paymentDays": pdays,
            "nextPayMethod": (lg.get("nextPayMethod") or "") if lg else "",
            "nextCreditLimit": lg.get("nextCreditLimit") if lg else None,
            "nextPaymentDays": lg.get("nextPaymentDays") if lg else None,
        })

    # ---------------- 2. 日销售数据（门店 = 10 家药房） ----------------
    # 可选用外部导出文件（商家服务中心「日销售备货需求表」按当前日期近 30 天导出）替换底本的「日销售数据」表
    sales_override_sheet = ""
    if sales_path:
        swb = openpyxl.load_workbook(sales_path, read_only=True, data_only=True)
        for _n in ("日销售数据", "日销售备货需求表", "日销售备货报表"):
            if _n in swb.sheetnames:
                sales_override_sheet = _n
                break
        if not sales_override_sheet:
            # 平台实际导出的工作表名为「日销售备货1」等（前缀「日销售」），一并兼容
            for _n in swb.sheetnames:
                if str(_n).startswith("日销售"):
                    sales_override_sheet = _n
                    break
        if not sales_override_sheet:
            raise ValueError("日销售导出文件中未找到「日销售数据」/「日销售备货需求表」/「日销售备货报表」或以「日销售」开头的工作表：" + str(swb.sheetnames))
        ws2 = swb[sales_override_sheet]
        if hasattr(ws2, "reset_dimensions"):
            # 平台导出的 xlsx 工作表 dimension 写为 A1（流式写出），read_only 模式需重置后再按实际单元格读取
            ws2.reset_dimensions()
    else:
        ws2 = wb["日销售数据"]
    rows2 = list(ws2.iter_rows(values_only=True))
    hdr2 = list(rows2[0])
    ds = rows2[1:]

    def _norm_h2(x):
        return re.sub(r"\s+", "", str(x or "")).replace("（", "(").replace("）", ")")

    def ci2(name):
        if name in hdr2:
            return hdr2.index(name)
        tgt = _norm_h2(name)
        for _i, _h in enumerate(hdr2):
            if _norm_h2(_h) == tgt:
                return _i
        raise ValueError("日销售数据表缺少列「" + name + "」（实际表头：" + str(hdr2[:20]) + "…）")

    date_cols = [i for i, h in enumerate(hdr2) if isinstance(h, str) and re.match(r"^\d{4}-\d{2}-\d{2}$", h)]
    d7 = date_cols[-7:]     # 最近 7 天（用于计算 7 天有效天数：有销量的天数）
    sales_range = [hdr2[date_cols[0]], hdr2[date_cols[-1]]] if date_cols else []
    sales7_range = [hdr2[d7[0]], hdr2[d7[-1]]] if d7 else []
    col_s7 = ci2("安全库存(近7天销量)")
    col_s30 = ci2("安全库存(近30天销量)")

    # ---- 金额列（可选，新表格新增）：期初库存金额 / 期末库存金额 / 周期销售金额 / 销售周期天数 ----
    AMT_ALIASES = {
        "b": ["期初库存金额", "起初库存金额", "期初金额", "期初库存额", "期初库存(金额)", "期初库存金额(元)", "期初金额(元)"],
        "e": ["期末库存金额", "期末金额", "期末库存额", "期末库存(金额)", "期末库存金额(元)", "期末金额(元)"],
        "s": ["周期销售金额", "周期销售额", "周期销售(金额)", "周期销售金额(元)", "销售金额", "销售额", "销售额(元)"],
        "c": ["销售周期天数", "销售周期(天)", "周期销售天数", "销售周期", "统计周期天数", "周期天数"],
    }

    def norm_h(x):
        return re.sub(r"\s+", "", str(x or "")).replace("（", "(").replace("）", ")")

    def find_amt_cols(hdr_row):
        normed = [norm_h(h) for h in hdr_row]
        found = {}
        for key, names in AMT_ALIASES.items():
            for nm in names:
                n = norm_h(nm)
                if n in normed:
                    found[key] = normed.index(n)
                    break
        return found

    amt_cols = find_amt_cols(hdr2)
    amt_mode = any(k in amt_cols for k in ("b", "e", "s"))

    def amt_cell(row, key):
        idx = amt_cols.get(key)
        if idx is None:
            return None
        v = row[idx]
        if v is None or v == "":
            return None
        return max(0.0, num(v))

    def read_row_amt(row):
        if not amt_mode:
            return None
        vals = {k: amt_cell(row, k) for k in ("b", "e", "s", "c")}
        if vals["b"] is None and vals["e"] is None and vals["s"] is None and vals["c"] is None:
            return None
        return vals

    def add_amt_bucket(bucket, vals):
        if vals["b"] is not None:
            bucket["b"] += vals["b"]
        if vals["e"] is not None:
            bucket["e"] += vals["e"]
        if vals["s"] is not None:
            bucket["s"] += vals["s"]
        if vals["c"] is not None and vals["c"] > 0:
            bucket["cs"][int(round(vals["c"]))] += 1

    def new_amt_bucket():
        return {"b": 0.0, "e": 0.0, "s": 0.0, "cs": collections.Counter()}

    prod = {}                                  # 睿择编码 -> 商品主数据
    zb_to_rui = collections.defaultdict(set)   # 中宝编码 -> {睿择编码}
    ly_to_rui = collections.defaultdict(set)   # 有效乐药编码（SP+数字）-> {睿择编码}
    md_store = {}                              # (睿择编码, 门店) -> {stock, sales7, sales30, days7}
    md_totals = collections.defaultdict(lambda: {"stock": 0.0, "sales7": 0.0, "sales30": 0.0})
    item_days7 = collections.defaultdict(lambda: [0.0] * len(d7))  # 商品级最近 7 天逐日销量（10 家药房门店合计）
    md_amt = {}                                # (睿择编码, 门店) -> 金额桶（取「发货渠道 = 汇总」行）
    fb_amt = {}                                # (睿择编码, 门店) -> 金额桶（仓库 + 门店 行，汇总行缺失金额时回退）
    item_amt = {}                              # 睿择编码 -> 金额桶（10 家药房合计）
    store_seen = set()

    for r in ds:
        code = str(r[ci2("睿择编码")] or "").strip()
        if not code:
            continue
        if code not in prod:
            prod[code] = {
                "name": str(r[ci2("商品名称")] or "").strip(),
                "gen": str(r[ci2("通用名")] or "").strip(),
                "spec": str(r[ci2("药品规格")] or "").strip(),
                "fac": str(r[ci2("厂家")] or "").strip(),
                "zb": str(r[ci2("中宝编码")] or "").strip(),
                "ly": str(r[ci2("乐药编码")] or "").strip(),
            }
        zb_code = str(r[ci2("中宝编码")] or "").strip()
        ly_code = str(r[ci2("乐药编码")] or "").strip()
        if zb_code:
            zb_to_rui[zb_code].add(code)
        # 「乐药编码」列存在 0、/、-、暂无 等占位符，只收 SP+数字 的有效编码
        if re.match(r"^SP\d+$", ly_code):
            ly_to_rui[ly_code].add(code)
        chan = str(r[ci2("发货渠道")] or "").strip()
        if chan not in ("仓库", "门店", "汇总"):
            continue   # 只需 门店（库存）、汇总（销量与金额）、仓库（金额回退）
        store = str(r[ci2("门店名称")] or "").strip()
        if store not in STORE_NAMES:
            continue
        # 金额列：汇总行优先，仓库 + 门店 行作为回退（汇总 = 仓库 + 门店）
        vals_amt = read_row_amt(r)
        if vals_amt is not None:
            akey = (code, store)
            if chan == "汇总":
                if akey not in md_amt:
                    md_amt[akey] = new_amt_bucket()
                add_amt_bucket(md_amt[akey], vals_amt)
            else:
                if akey not in fb_amt:
                    fb_amt[akey] = new_amt_bucket()
                add_amt_bucket(fb_amt[akey], vals_amt)
        if chan == "仓库":
            continue   # 忽略「仓库」行的销量与库存：「汇总」= 仓库 + 门店
        store_seen.add(store)
        key = (code, store)
        if key not in md_store:
            md_store[key] = {"stock": 0.0, "sales7": 0.0, "sales30": 0.0, "days7": [0.0] * len(d7)}
        if chan == "门店":
            # 门店剩余可用库存（负库存按 0 计）—— 库存只取「发货渠道 = 门店」行
            stock = max(0.0, num(r[ci2("库存（仓库/门店剩余可用库存）")]))
            md_store[key]["stock"] += stock
            md_totals[code]["stock"] += stock
        else:
            # 销量取「发货渠道 = 汇总」行（= 仓库 + 门店，每个门店的销量汇总）的「安全库存」两列与最近 7 天逐日销量
            s7 = max(0.0, num(r[col_s7]))
            s30 = max(0.0, num(r[col_s30]))
            days7 = [max(0.0, num(r[i])) for i in d7]
            md_store[key]["sales7"] += s7
            md_store[key]["sales30"] += s30
            for j, v in enumerate(days7):
                md_store[key]["days7"][j] += v
                item_days7[code][j] += v
            md_totals[code]["sales7"] += s7
            md_totals[code]["sales30"] += s30

    # 汇总行缺少金额的 门店 × 商品 用 仓库 + 门店 行之和回退；再把门店金额汇总到商品
    if amt_mode:
        for k, v in fb_amt.items():
            if k not in md_amt:
                md_amt[k] = v
        for (code_a, store_a), v in md_amt.items():
            if code_a not in item_amt:
                item_amt[code_a] = new_amt_bucket()
            it = item_amt[code_a]
            it["b"] += v["b"]
            it["e"] += v["e"]
            it["s"] += v["s"]
            it["cs"].update(v["cs"])

    # ---------------- 3. 中宝库存（业务库存） ----------------
    # 可选用外部导出文件（中宝 ERP「仓库管理 → 库存管理 → 商品库存查询」→ 表格右键「文件导出」）替换底本「中宝库存」表
    zb_sheet = None
    zb_override_sheet = ""
    hdr_zb = None
    zb_data = []
    if zb_path:
        hdr_zb, zb_data, zb_override_sheet = _load_zb_export(zb_path)
        zb_sheet = zb_override_sheet
    else:
        for nm in wb.sheetnames:
            if str(nm).startswith("中宝库存"):
                zb_sheet = nm
                break
    zb_stock = {}  # 中宝编码 -> {stock, name, spec, fac}
    if zb_sheet:
        if hdr_zb is None:
            ws_zb = wb[zb_sheet]
            rows_zb = list(ws_zb.iter_rows(values_only=True))
            hdr_zb = list(rows_zb[0])
            zb_data = rows_zb[1:]

        def ci_zb(name):
            if name in hdr_zb:
                return hdr_zb.index(name)
            tgt = _norm_h3(name)
            for _i, _h in enumerate(hdr_zb):
                if _norm_h3(_h) == tgt:
                    return _i
            raise ValueError("中宝库存表缺少列「" + name + "」（实际表头：" + str(hdr_zb[:16]) + "）")

        col_zb_price = ci_zb("最近进价") if any(_norm_h3(h) == "最近进价" for h in hdr_zb) else -1
        for r in zb_data:
            zc = str(r[ci_zb("商品编码")] or "").strip()
            if not zc:
                continue   # 剔除表尾无编码的合计行
            nm, sp = split_zb_name(r[ci_zb("品名规格")])
            zb_stock[zc] = {
                "stock": max(0.0, num(r[ci_zb("业务库存")])),
                "name": nm,
                "spec": sp,
                "fac": str(r[ci_zb("生产企业")] or "").strip(),
                "price": max(0.0, num(r[col_zb_price])) if col_zb_price >= 0 else 0.0,
            }

    # ---------------- 4. 摇钱树库存（可售库存） ----------------
    # 可选用外部导出文件（乐药供应商服务 → 商品管理 → 品种管理（运营中品种）→「导出」）替换底本的「摇钱树库存」表
    yq_override_sheet = ""
    if yq_path:
        hdr3, yq_rows, yq_override_sheet = _load_yq_export(yq_path)
    else:
        ws3 = wb["摇钱树库存"]
        rows3 = list(ws3.iter_rows(values_only=True))
        hdr3 = list(rows3[0])
        yq_rows = rows3[1:]

    def ci3(*names, contains=None, exclude=None):
        """定位列：精确匹配（忽略空白与全半角括号）→ 包含匹配；找不到返回 -1。"""
        normed = [_norm_h3(h) for h in hdr3]
        for nm in names:
            t = _norm_h3(nm)
            if t in normed:
                return normed.index(t)
        if contains:
            for i, h in enumerate(normed):
                if any(c in h for c in contains) and not any(e in h for e in (exclude or [])):
                    return i
        return -1

    def ci3_req(*names, **kw):
        idx = ci3(*names, **kw)
        if idx < 0:
            raise ValueError("摇钱树库存表缺少列「" + names[0] + "」" + ("（外部导出文件：%s）" % os.path.basename(yq_path) if yq_path else "") + "；实际表头：" + str([str(h) for h in hdr3 if h is not None][:30]))
        return idx

    c3_ly = ci3_req("乐药编码", contains=["乐药编码"])
    c3_stock = ci3_req("可售库存", contains=["可售库存", "可售数量", "可售"], exclude=["金额", "天数", "日均", "价格", "价"])
    c3_s7 = ci3_req("近7天销量", contains=["近7天销量"])
    c3_s30 = ci3_req("近30天销量", contains=["近30天销量"])
    c3_name = ci3("商品名称", contains=["商品名称", "商品信息"])
    c3_spec = ci3("规格", contains=["规格"])
    c3_fac = ci3("生产厂家", contains=["生产厂家"])
    c3_comp = ci3("合作公司", contains=["合作公司"])
    c3_wh = ci3("合作仓", contains=["合作仓", "仓库"])
    c3_ben = ci3("本公司商品编码", contains=["本公司商品编码"])
    c3_store = ci3("门店名称", contains=["门店名称"])
    c3_last = ci3("上次补货价格", contains=["上次补货价格"])
    c3_amt = ci3("库存金额", contains=["库存金额"])

    # 外部导出没有「门店名称」列时：按底本「摇钱树库存」表的「合作仓 → 门店名称」对应关系补齐（合作仓对 10 家药房唯一）
    yq_store_by_wh = {}
    if yq_path and c3_store < 0 and c3_wh >= 0 and "摇钱树库存" in wb.sheetnames:
        _brow = wb["摇钱树库存"].iter_rows(values_only=True)
        try:
            _bhdr = [str(x or "").strip() for x in next(_brow)]
        except StopIteration:
            _bhdr = []
        if "合作仓" in _bhdr and "门店名称" in _bhdr:
            _bi_c, _bi_s = _bhdr.index("合作仓"), _bhdr.index("门店名称")
            for _br in _brow:
                _bc = str(_br[_bi_c] or "").strip()
                _bs = str(_br[_bi_s] or "").strip()
                if _bc and _bs and _bc not in yq_store_by_wh:
                    yq_store_by_wh[_bc] = _bs

    ys = collections.defaultdict(lambda: {
        "stock": 0.0, "s7": 0.0, "s30": 0.0, "name": "", "spec": "", "fac": "",
        "ben": "", "companies": set(),
    })
    yq_store_rows = collections.defaultdict(float)   # (乐药编码, 药房门店) -> 可售库存（按摇钱树表「门店名称」归属）
    yq_other_stock = 0.0                              # 可售库存 > 0 但门店名称不属于 10 家药房（或缺失）
    yq_store_seen = set()
    yq_price_ly = {}                                  # 乐药编码 -> 成本价（上次补货价格，其次 库存金额 ÷ 可售库存）
    yq_price_ben = {}                                 # 本公司商品编码 -> 成本价
    for r in yq_rows:
        k = str(r[c3_ly] or "").strip()
        if not k:
            continue
        d = ys[k]
        st = max(0.0, num(r[c3_stock]))
        d["stock"] += st
        d["s7"] += num(r[c3_s7])
        d["s30"] += num(r[c3_s30])
        if c3_name >= 0:
            d["name"] = str(r[c3_name] or "").strip()
        if c3_spec >= 0:
            d["spec"] = str(r[c3_spec] or "").strip()
        if c3_fac >= 0:
            d["fac"] = str(r[c3_fac] or "").strip()
        if c3_comp >= 0:
            d["companies"].add(str(r[c3_comp] or "").strip())
        ben = str(r[c3_ben] or "").strip() if c3_ben >= 0 else ""
        if ben and not d["ben"]:
            d["ben"] = ben
        price_row = 0.0
        if c3_last >= 0:
            lp = num(r[c3_last])
            if lp > 0:
                price_row = lp
        if price_row <= 0 and c3_amt >= 0:
            amt_v = num(r[c3_amt])
            if amt_v > 0 and st > 0:
                price_row = amt_v / st
        if price_row > 0:
            if k not in yq_price_ly:
                yq_price_ly[k] = price_row
            if ben and ben not in yq_price_ben:
                yq_price_ben[ben] = price_row
        store = ""
        if c3_store >= 0:
            store = str(r[c3_store] or "").strip()
        elif c3_wh >= 0:
            store = yq_store_by_wh.get(str(r[c3_wh] or "").strip(), "")
        if store in STORE_NAMES:
            yq_store_seen.add(store)
            if st > 0:
                yq_store_rows[(k, store)] += st
        elif st > 0:
            yq_other_stock += st

    # ---------------- 5. 编码匹配与商品实体组装 ----------------
    def primary_rui(codes):
        """同一中宝/乐药编码对应多个睿择编码时选主商品：10 家门店 30 天销量优先，其次库存，最后编码。"""
        return sorted(codes, key=lambda c: (
            -(md_totals[c]["sales30"] if c in md_totals else 0.0),
            -(md_totals[c]["stock"] if c in md_totals else 0.0),
            c,
        ))[0]

    # 中宝：中宝编码 -> 日销售商品；未匹配日销售的进入独立商品
    zb_by_rui = {}
    zb_standalone = {}
    zb_shared = 0
    for zc, d in zb_stock.items():
        cands = zb_to_rui.get(zc)
        if cands:
            if len(cands) > 1:
                zb_shared += 1
            main = primary_rui(cands)
            zb_by_rui[main] = zb_by_rui.get(main, 0.0) + d["stock"]
        else:
            zb_standalone[zc] = d["stock"]

    # 摇钱树：乐药编码 -> 日销售商品（按乐药编码，其次本公司商品编码=中宝编码）
    #        -> 未匹配日销售的中宝独立商品（按本公司商品编码）
    #        -> 摇钱树独立商品（仅保留可售库存 > 0）
    yq_by_rui = {}
    yq_by_zb = {}
    yq_standalone = {}
    yq_kind = collections.Counter()
    yq_nomatch_zero = 0
    yq_target = {}          # 乐药编码 -> ("rui"|"zb"|"yq", 商品键)，用于把门店维度的可售库存归属到对应商品
    for ly_code, d in ys.items():
        rui = None
        kind = ""
        if ly_code in ly_to_rui:
            rui = primary_rui(ly_to_rui[ly_code])
            kind = "ly"
        elif d["ben"] and d["ben"] in zb_to_rui:
            rui = primary_rui(zb_to_rui[d["ben"]])
            kind = "zb"
        if rui is not None:
            yq_by_rui[rui] = yq_by_rui.get(rui, 0.0) + d["stock"]
            yq_target[ly_code] = ("rui", rui)
            yq_kind[kind] += 1
        elif d["ben"] and d["ben"] in zb_standalone:
            yq_by_zb[d["ben"]] = yq_by_zb.get(d["ben"], 0.0) + d["stock"]
            yq_target[ly_code] = ("zb", d["ben"])
            yq_kind["zb_standalone"] += 1
        elif d["stock"] > 0:
            yq_standalone[ly_code] = d
            yq_target[ly_code] = ("yq", ly_code)
            yq_kind["standalone"] += 1
        else:
            yq_nomatch_zero += 1

    # 摇钱树可售库存按「门店名称」归属到门店：商品键 -> {门店: 可售库存}
    yq_rui_store = collections.defaultdict(lambda: collections.defaultdict(float))
    yq_zb_store = collections.defaultdict(lambda: collections.defaultdict(float))
    yq_standalone_store = collections.defaultdict(lambda: collections.defaultdict(float))
    yq_store_matched = 0.0
    for (ly_code, store), st in yq_store_rows.items():
        tgt = yq_target.get(ly_code)
        if not tgt:
            yq_other_stock += st
            continue
        yq_store_matched += st
        if tgt[0] == "rui":
            yq_rui_store[tgt[1]][store] += st
        elif tgt[0] == "zb":
            yq_zb_store[tgt[1]][store] += st
        else:
            yq_standalone_store[tgt[1]][store] += st

    def arrival_for(zb_code, name, spec, gen=None):
        """报货在途天数：优先商品编码（与中宝编码同体系），其次归一化「通用名/品名 + 规格」。"""
        if zb_code and zb_code in code_arrival:
            return round1(code_arrival[zb_code])
        key = norm((gen or name) + spec)
        if key in name_arrival:
            return round1(name_arrival[key])
        return None

    # ---------- 成本价（进价）与金额口径周转 ----------
    def price_for(zb_code, ly_code=None, ben_code=None):
        """成本价（进价）：中宝最近进价 → 采购最近一笔购进含税单价 → 摇钱树上次补货价格 → 摇钱树 库存金额 ÷ 可售库存。"""
        if zb_code:
            d = zb_stock.get(zb_code)
            if d and d.get("price", 0) > 0:
                return d["price"]
            if zb_code in prod_price_map:
                return prod_price_map[zb_code]
        if ly_code and ly_code in yq_price_ly:
            return yq_price_ly[ly_code]
        if ben_code and ben_code in yq_price_ben:
            return yq_price_ben[ben_code]
        return None

    def amt_from_table(bucket):
        if not bucket:
            return None
        b = bucket["b"]
        e = bucket["e"]
        s = bucket["s"]
        if b <= 0 and e <= 0 and s <= 0:
            return None
        if b <= 0:
            b = e
        if e <= 0:
            e = b
        c = 30
        if bucket["cs"]:
            c = max(bucket["cs"].items(), key=lambda kv: (kv[1], kv[0]))[0]
            if c <= 0:
                c = 30
        return {"b": round2(b), "e": round2(e), "s": round2(s), "c": int(c)}

    def amt_from_cost(stock, sales30, price):
        if not price or price <= 0:
            return None
        end = round2(stock * price)
        return {"b": end, "e": end, "s": round2(sales30 * price), "c": 30}

    def amt_for_item(code, stock, sales30, price):
        if amt_mode and code in item_amt:
            a = amt_from_table(item_amt[code])
            if a is not None:
                return a
        return amt_from_cost(stock, sales30, price)

    def amt_for_detail(code, store, stock, sales30, price):
        if amt_mode and code is not None and (code, store) in md_amt:
            a = amt_from_table(md_amt[(code, store)])
            if a is not None:
                return a
        return amt_from_cost(stock, sales30, price)

    md_by_code = collections.defaultdict(dict)
    for (code, store), v in md_store.items():
        md_by_code[code][store] = v

    def store_details_for(code, yq_by_store=None, price=None):
        """分门店明细：门店库存 = 该门店「发货渠道 = 门店」剩余可用库存 + 摇钱树表「门店名称」归属到该门店的可售库存。
        storeStock 记录其中日销售门店剩余可用部分，yqStock 记录其中摇钱树可售部分（两者之和 = stock）。
        amt 为门店级金额口径：{b: 期初库存金额, e: 期末库存金额, s: 周期销售金额, c: 销售周期天数}。"""
        out = []
        by_store = md_by_code.get(code) or {}
        yq_map = yq_by_store or {}
        for s in STORE_NAMES:
            v = by_store.get(s)
            yq = yq_map.get(s, 0.0)
            base_stock = v["stock"] if v else 0.0
            s7 = v["sales7"] if v else 0.0
            s30 = v["sales30"] if v else 0.0
            total = base_stock + yq
            if total <= 0 and s7 <= 0 and s30 <= 0:
                continue
            out.append({
                "store": s,
                "stock": round2(total),
                "storeStock": round2(base_stock),
                "yqStock": round2(yq),
                "sales7": round2(s7),
                "sales30": round2(s30),
                "eff7": sum(1 for x in v["days7"] if x > 0) if v else 0,
                "amt": amt_for_detail(code, s, total, s30, price),
            })
        return out

    EMPTY_MD = {"stock": 0.0, "sales7": 0.0, "sales30": 0.0}

    def pack_item(key, code, src, name, spec, fac, zb_val, yq_val, md, details, arr, eff7=0, amt=None, owner=""):
        return {
            "id": "kb_t_" + key,
            "code": code,
            "src": src,
            "name": (name or "")[:60],
            "spec": (spec or "")[:50],
            "fac": (fac or "")[:40],
            "owner": owner or "",
            "eff7": int(eff7),
            "channels": {
                "zhongbao": {"stock": round2(zb_val)},
                "yaoqianshu": {"stock": round2(yq_val)},
                "store": {
                    "stock": round2(md["stock"]),
                    "sales7": round2(md["sales7"]),
                    "sales30": round2(md["sales30"]),
                },
            },
            "storeDetails": details,
            "arrivalDays": arr,
            "amt": amt,
        }

    turn_items = []

    # A. 日销售数据中的商品（睿择编码）——三渠道任一有库存或 10 家门店有销量
    for c, p in prod.items():
        md = md_totals.get(c, EMPTY_MD)
        zb_val = zb_by_rui.get(c, 0.0)
        yq_val = yq_by_rui.get(c, 0.0)
        if zb_val <= 0 and yq_val <= 0 and md["stock"] <= 0 and md["sales7"] <= 0 and md["sales30"] <= 0:
            continue
        arr = arrival_for(p["zb"], p["name"], p["spec"], p.get("gen"))
        eff7 = sum(1 for x in item_days7.get(c, []) if x > 0)
        price = price_for(p["zb"], p["ly"], p["zb"])
        total_stock = zb_val + yq_val + md["stock"]
        amt = amt_for_item(c, total_stock, md["sales30"], price)
        owner = item_owner(c, p["zb"], p["ly"])
        turn_items.append(pack_item(
            c, c, "rz", p["name"], p["spec"], p["fac"],
            zb_val, yq_val, md, store_details_for(c, yq_rui_store.get(c), price), arr, eff7, amt, owner,
        ))

    # B. 未匹配日销售的中宝库存商品（可合并摇钱树按本公司商品编码匹配的库存）
    for zc, zb_val in zb_standalone.items():
        yq_val = yq_by_zb.get(zc, 0.0)
        if zb_val <= 0 and yq_val <= 0:
            continue
        d = zb_stock[zc]
        arr = arrival_for(zc, d["name"], d["spec"])
        price = price_for(zc, None, zc)
        amt = amt_for_item(zc, zb_val + yq_val, 0.0, price)
        owner = item_owner(None, zc, None)
        turn_items.append(pack_item(
            "zb_" + zc, zc, "zb", d["name"], d["spec"], d["fac"],
            zb_val, yq_val, EMPTY_MD, store_details_for(None, yq_zb_store.get(zc), price), arr, 0, amt, owner,
        ))

    # C. 未匹配日销售与中宝的摇钱树品种（可售库存 > 0 才保留）
    for ly_code, d in yq_standalone.items():
        arr = arrival_for(None, d["name"], d["spec"])
        price = price_for(None, ly_code, d["ben"])
        amt = amt_from_cost(d["stock"], 0.0, price)
        owner = ly_owner.get(ly_code) or (zb_owner.get(d["ben"], "") if d["ben"] else "")
        turn_items.append(pack_item(
            "yq_" + ly_code, ly_code, "yq", d["name"], d["spec"], d["fac"],
            0.0, d["stock"], EMPTY_MD, store_details_for(None, yq_standalone_store.get(ly_code), price), arr, 0, amt, owner,
        ))

    def total_stock_of(t):
        ch = t["channels"]
        return ch["zhongbao"]["stock"] + ch["yaoqianshu"]["stock"] + ch["store"]["stock"]

    turn_items.sort(key=lambda t: (
        -t["channels"]["store"]["sales30"],
        -t["channels"]["store"]["sales7"],
        -total_stock_of(t),
        t["name"],
    ))

    # ---------------- 6. 统计摘要 ----------------
    def eff_days(e):
        return e if e and e > 0 else 7

    def daily7_of(t):
        s7 = t["channels"]["store"]["sales7"]
        return (s7 / eff_days(t.get("eff7"))) if s7 > 0 else 0.0

    def daily30_of(t):
        s30 = t["channels"]["store"]["sales30"]
        return (s30 / 30.0) if s30 > 0 else 0.0

    def suggest_daily(stock, daily):
        if daily <= 0:
            return 0
        need = TARGET_DAYS * daily - stock
        return int(math.ceil(need - 1e-9)) if need > 0 else 0

    turn_zb = sum(t["channels"]["zhongbao"]["stock"] for t in turn_items)
    turn_yq = sum(t["channels"]["yaoqianshu"]["stock"] for t in turn_items)
    turn_md = sum(t["channels"]["store"]["stock"] for t in turn_items)
    turn_s7 = sum(t["channels"]["store"]["sales7"] for t in turn_items)
    turn_s30 = sum(t["channels"]["store"]["sales30"] for t in turn_items)
    turn_daily7 = sum(daily7_of(t) for t in turn_items)
    sug7 = sum(suggest_daily(total_stock_of(t), daily7_of(t)) for t in turn_items)
    sug30 = sum(suggest_daily(total_stock_of(t), daily30_of(t)) for t in turn_items)
    sug7_n = sum(1 for t in turn_items if suggest_daily(total_stock_of(t), daily7_of(t)) > 0)
    sug30_n = sum(1 for t in turn_items if suggest_daily(total_stock_of(t), daily30_of(t)) > 0)

    # 金额口径汇总（周转天数 =（期初 + 期末）÷ 2 ÷ 周期销售金额 × 销售周期天数；合计按销售金额日均加权）
    def amt_daily(a):
        return (a["s"] / a["c"]) if (a and a.get("s", 0) > 0 and a.get("c", 0) > 0) else 0.0

    def amt_avg(a):
        return ((a["b"] + a["e"]) / 2.0) if a else 0.0

    has_table_amt = amt_mode and any(amt_from_table(b) is not None for b in item_amt.values())
    amt_items = [t for t in turn_items if t.get("amt")]
    turn_inv_b = sum(t["amt"]["b"] for t in amt_items)
    turn_inv_e = sum(t["amt"]["e"] for t in amt_items)
    turn_avg_amt = sum(amt_avg(t["amt"]) for t in amt_items)
    turn_sales_amt = sum(t["amt"]["s"] for t in amt_items)
    turn_daily_sales_amt = sum(amt_daily(t["amt"]) for t in amt_items)
    turn_days_amt = round1(turn_avg_amt / turn_daily_sales_amt) if turn_daily_sales_amt > 0 else None

    store_stats = []
    detail_stock_sum = 0.0
    detail_yq_sum = 0.0
    for s in STORE_NAMES:
        st_stock = 0.0
        st_yq = 0.0
        st_s7 = 0.0
        st_s30 = 0.0
        st_daily7 = 0.0
        st_avg_amt = 0.0
        st_sales_amt = 0.0
        st_daily_sales_amt = 0.0
        st_amt_n = 0
        skus = 0
        for t in turn_items:
            for d in t["storeDetails"]:
                if d["store"] != s:
                    continue
                if d["stock"] <= 0 and d["sales7"] <= 0 and d["sales30"] <= 0:
                    continue
                skus += 1
                st_stock += d["stock"]
                st_yq += d.get("yqStock", 0.0)
                st_s7 += d["sales7"]
                st_s30 += d["sales30"]
                if d["sales7"] > 0:
                    st_daily7 += d["sales7"] / eff_days(d["eff7"])
                da = d.get("amt")
                if da:
                    st_amt_n += 1
                    st_avg_amt += amt_avg(da)
                    st_sales_amt += da["s"]
                    st_daily_sales_amt += amt_daily(da)
                detail_stock_sum += d["stock"]
                detail_yq_sum += d.get("yqStock", 0.0)
        store_stats.append({
            "store": s,
            "skus": skus,
            "stock": round2(st_stock),
            "yqStock": round2(st_yq),
            "sales7": round2(st_s7),
            "sales30": round2(st_s30),
            "daily7": round2(st_daily7),
            "avgAmt": round2(st_avg_amt),
            "salesAmt": round2(st_sales_amt),
            "withAmt": st_amt_n,
            "days": round1(st_avg_amt / st_daily_sales_amt) if st_daily_sales_amt > 0 else None,
        })

    def _avg_vals(vals):
        vals = [v for v in vals if v is not None]
        return round1(sum(vals) / len(vals)) if vals else None
    summary = {
        "suppliers": len(suppliers),
        "ownerSkippedRows": skipped_owner_rows,
        "sup_withPos": sum(1 for s in suppliers if s.get("positions")),
        "sup_pos": dict(collections.Counter(p for s in suppliers for p in s.get("positions") or [])),
        "sup_payMethod": dict(collections.Counter(s.get("payMethod") for s in suppliers if s.get("payMethod"))),
        "sup_nextPayMethod": dict(collections.Counter(s.get("nextPayMethod") for s in suppliers if s.get("nextPayMethod"))),
        "sup_withPayMethod": sum(1 for s in suppliers if s.get("payMethod")),
        "sup_withCreditLimit": sum(1 for s in suppliers if s.get("creditLimit") is not None),
        "sup_withPaymentDays": sum(1 for s in suppliers if s.get("paymentDays") is not None),
        "sup_creditLimitSum": round2(sum(s.get("creditLimit") or 0 for s in suppliers)),
        "sup_nextCreditLimitSum": round2(sum(s.get("nextCreditLimit") or 0 for s in suppliers)),
        "sup_paymentDaysAvg": _avg_vals([s.get("paymentDays") for s in suppliers]),
        "sup_nextPaymentDaysAvg": _avg_vals([s.get("nextPaymentDays") for s in suppliers]),
        "sup_amountSum": round2(sum(s.get("amount") or 0 for s in suppliers)),
        "sup_varietySum": sum(s.get("varietyCount") or 0 for s in suppliers),
        "sup_ledgerRows": ledger_info.get("rows", 0),
        "sup_ledgerMatched": ledger_info.get("matched", 0),
        "sup_ledgerUnmatched": ledger_info.get("unmatched", 0),
        # 品种周转（新口径）
        "turnItems": len(turn_items),
        "turn_withZb": sum(1 for t in turn_items if t["channels"]["zhongbao"]["stock"] > 0),
        "turn_withYqs": sum(1 for t in turn_items if t["channels"]["yaoqianshu"]["stock"] > 0),
        "turn_withStore": sum(1 for t in turn_items if t["channels"]["store"]["stock"] > 0 or t["channels"]["store"]["sales30"] > 0),
        "turn_withArrival": sum(1 for t in turn_items if t["arrivalDays"] is not None),
        "turn_withOwner": sum(1 for t in turn_items if t.get("owner")),
        "turn_srcRz": sum(1 for t in turn_items if t["src"] == "rz"),
        "turn_srcZb": sum(1 for t in turn_items if t["src"] == "zb"),
        "turn_srcYq": sum(1 for t in turn_items if t["src"] == "yq"),
        "turn_zbStock": round2(turn_zb),
        "turn_yqStock": round2(turn_yq),
        "turn_storeStock": round2(turn_md),
        "turn_totalStock": round2(turn_zb + turn_yq + turn_md),
        "turn_sales7": round2(turn_s7),
        "turn_sales30": round2(turn_s30),
        "turn_daily7": round2(turn_daily7),
        "turn_eff7Items": sum(1 for t in turn_items if t.get("eff7", 0) > 0),
        "turn_withAmt": len(amt_items),
        "turn_amtSource": "table" if has_table_amt else "cost",
        "turn_invBegin": round2(turn_inv_b),
        "turn_invEnd": round2(turn_inv_e),
        "turn_avgAmt": round2(turn_avg_amt),
        "turn_salesAmt": round2(turn_sales_amt),
        "turn_dailySalesAmt": round2(turn_daily_sales_amt),
        "turn_daysAmt": turn_days_amt,
        "turn_targetDays": TARGET_DAYS,
        "turn_suggest7": sug7,
        "turn_suggest30": sug30,
        "turn_suggest7Count": sug7_n,
        "turn_suggest30Count": sug30_n,
        "turn_storeSkuRows": sum(len(t["storeDetails"]) for t in turn_items),
        "turn_storeDetailStock": round2(detail_stock_sum),
        "turn_yqInStore": round2(detail_yq_sum),
        "turn_yqStoreMatched": round2(yq_store_matched),
        "turn_yqOtherStock": round2(yq_other_stock),
        "turn_yqStoreSeen": len(yq_store_seen),
        "turn_yqKind": dict(yq_kind),
        "turn_yqNoMatchZero": yq_nomatch_zero,
        "turn_zbShared": zb_shared,
        "stores": store_stats,
        "purchaseRange": [
            min(purchase_dates).strftime("%Y-%m-%d") if purchase_dates else "",
            max(purchase_dates).strftime("%Y-%m-%d") if purchase_dates else "",
        ],
        "salesRange": sales_range,
        "sales7Range": sales7_range,
        "zbSheet": zb_sheet or "",
        "matchedStores": len(store_seen),
    }

    seed = {
        "meta": {
            "source": "看板数据.xlsx",
            "generatedAt": datetime.date.today().isoformat(),
            "sheets": ["采购 入库日期", "日销售数据", "摇钱树库存", "供应商情况", zb_sheet or "中宝库存1229"],
            "sellingCols": {"sales7": "安全库存(近7天销量)", "sales30": "安全库存(近30天销量)"},
            "salesChannel": "汇总（= 仓库 + 门店，每个门店的销量汇总）",
            "salesSource": SALES_SOURCE_NAME,
            "salesSourceUrl": SALES_SOURCE_URL,
            "yqSourceName": YQ_SOURCE_NAME,
            "yqSourceUrl": YQ_SOURCE_URL,
            "yqSheet": yq_override_sheet,
            "zbSourceName": ZB_SOURCE_NAME,
            "inboundSource": INBOUND_SOURCE_NAME,
            "purchaseSheet": purchase_override_sheet,
            "zbOverrideSheet": zb_override_sheet,
            "purchaseRange": " ~ ".join(summary["purchaseRange"]) if summary["purchaseRange"] and summary["purchaseRange"][0] else "",
            "salesRange": " ~ ".join(sales_range),
            "sales7Range": " ~ ".join(sales7_range),
            "turnVersion": 8,
            "amountSource": "table" if has_table_amt else "cost",
            "ownerSheet": owner_sheet or "",
            "ownerSkippedRows": skipped_owner_rows,
            "supplierSchema": 2,
            "supplierLedger": {
                "source": ledger_info.get("source", ""),
                "sheet": ledger_info.get("sheet", ""),
                "rows": ledger_info.get("rows", 0),
                "matched": ledger_info.get("matched", 0),
                "unmatched": ledger_info.get("unmatched", 0),
                "amountsFromLedger": bool(ledger_amounts),
            },
            "amountCols": {k: (hdr2[i] if i is not None else "") for k, i in amt_cols.items()},
            "targetDays": TARGET_DAYS,
            "stores": STORE_NAMES,
            "summary": summary,
        },
        "suppliers": suppliers,
        "turnItems": turn_items,
    }
    return seed, summary


def main():
    flags = set(a for a in sys.argv[1:] if a.startswith("--"))
    pos = [a for a in sys.argv[1:] if not a.startswith("--")]
    xlsx = pos[0] if len(pos) > 0 else DEFAULT_XLSX
    payments = pos[1] if len(pos) > 1 else PAYMENTS_XLSX
    sales = pos[2] if len(pos) > 2 else None
    yq = pos[3] if len(pos) > 3 else None
    inbound = pos[4] if len(pos) > 4 else None
    zb = pos[5] if len(pos) > 5 else None
    ledger = pos[6] if len(pos) > 6 else None
    seed, summary = build(xlsx, payments, sales, yq, inbound, zb, ledger, ledger_amounts=("--ledger-amounts" in flags))
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = json.dumps(seed, ensure_ascii=False, separators=(",", ":"))
    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write("/* 由 tools/build_kanban_seed.py 根据《看板数据.xlsx》生成，请勿手工修改。 */\n")
        f.write("window.KANBAN_SEED = ")
        f.write(payload)
        f.write(";\n")
    print("written:", OUT_PATH, "%.1f KB" % (os.path.getsize(OUT_PATH) / 1024.0))
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
