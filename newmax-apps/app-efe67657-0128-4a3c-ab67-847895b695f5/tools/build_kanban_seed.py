# -*- coding: utf-8 -*-
"""
把《看板数据.xlsx》聚合为应用可载入的种子数据 src/data/kanban-seed.js。

用法：
    python tools/build_kanban_seed.py "C:/Users/EDY/Desktop/看板数据.xlsx"

工作表与口径：
  1. 采购 入库日期   -> 供应商到货周期（采购订单日期 -> 制单日期=品种入库日期）、品种数量、含税金额；
                        另按商品汇总到货周期，用于品种周转的「门店到货周期」。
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
  - 周转天数（表格口径 / 用户确认）：7 天 = 库存 ÷（7 天销量 ÷ 7 天有效天数），有效天数 = 最近 7 天中该商品有销量的天数
    （0 天按 7 天）；30 天 = 库存 ÷ 30 天销量 × 30（按 30 天折算日均）。
  - 补货建议由前端按 7 天 / 30 天两个销量口径计算（7 天日均 = 7 天销量 ÷ 有效天数，30 天日均 = 30 天销量 ÷ 30；
    目标库存天数可调，默认 30 天）。
"""
import sys
import os
import re
import json
import math
import datetime
import collections

import openpyxl

DEFAULT_XLSX = r"C:/Users/EDY/Desktop/看板数据.xlsx"
OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "data", "kanban-seed.js")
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


def build(xlsx_path):
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)

    # ---------------- 1. 采购 入库日期 ----------------
    ws = wb["采购 入库日期"]
    rows = list(ws.iter_rows(values_only=True))
    hdr = list(rows[0])
    buy = rows[1:]

    def ci(name):
        return hdr.index(name)

    sup = {}  # name -> dict

    def sup_entry(name):
        name = str(name or "").strip()
        if name not in sup:
            sup[name] = {
                "arrival": [], "amount": 0.0, "varieties": set(),
                "fac_self": 0, "fac_total": 0, "docs": set(),
            }
        return sup[name]

    prod_arrival = collections.defaultdict(list)       # 采购商品编码 -> [到货天数]
    prod_name_arrival = collections.defaultdict(list)  # 归一化品名 -> [到货天数]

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
            se["varieties"].add(str(r[ci("商品编码")] or "").strip())
            se["docs"].add(str(r[ci("采购单号")] or "").strip())
            if o and m:
                days = (m - o).total_seconds() / 86400.0
                if days >= 0:
                    se["arrival"].append(days)
                    code = str(r[ci("商品编码")] or "").strip()
                    prod_arrival[code].append(days)
                    prod_name_arrival[norm(r[ci("品名")])].append(days)

    # 品种到货周期（按商品编码、按归一化品名）
    code_arrival = {k: sum(v) / len(v) for k, v in prod_arrival.items() if v}
    name_arrival = {k: sum(v) / len(v) for k, v in prod_name_arrival.items() if v}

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
    for i, name in enumerate(sup_names):
        se = sup.get(name)
        st = settle.get(name, {})
        sheet_settlement = st.get("settlement", "")
        settlement = sheet_settlement
        pdays = payment_days(sheet_settlement)
        contract_terms = ""
        contract_file = ""
        basis = "estimate"
        note_parts = []
        term = terms.get(name)
        if term:
            settlement = (term.get("settlement") or sheet_settlement).strip()
            cdays = term.get("paymentDays")
            if cdays is not None:
                pdays = round1(cdays) if float(cdays) != int(cdays) else int(cdays)
                basis = "contract"
            else:
                # 合同未明确账期（如仅约定承兑期限）：沿用《供应商情况》表估算
                pdays = payment_days(sheet_settlement)
                basis = "estimate"
            contract_terms = (term.get("contract") or "").strip()
            contract_file = "；".join(term.get("files") or [])
            if basis == "contract":
                note_parts.append("合同：" + short_contract_label(term.get("files") or []))
            else:
                note_parts.append("合同未明确账期，付款周期沿用估算")
        else:
            if settlement:
                note_parts.append("无对应上游合同，按结算方式估算")
            else:
                note_parts.append("无对应上游合同；情况表未收录结算方式")
        arrival = (sum(se["arrival"]) / len(se["arrival"])) if se and se["arrival"] else None
        variety = len(se["varieties"]) if se else None
        amount = round2(se["amount"] / 10000.0) if se else None
        if se is None:
            arrival = None
            variety = None
            amount = None
        positions = infer_positions(name, se)
        suppliers.append({
            "id": "kb_s_%02d" % (i + 1),
            "name": name,
            "arrivalDays": round1(arrival) if arrival is not None else None,
            "paymentDays": pdays,
            "settlement": settlement,
            "varietyCount": variety,
            "amount": amount,
            "positions": positions,
            "note": "；".join(note_parts)[:80],
            "contractTerms": contract_terms,
            "contractFile": contract_file,
            "paymentBasis": basis,
        })

    # ---------------- 2. 日销售数据（门店 = 10 家药房） ----------------
    ws2 = wb["日销售数据"]
    rows2 = list(ws2.iter_rows(values_only=True))
    hdr2 = list(rows2[0])
    ds = rows2[1:]

    def ci2(name):
        return hdr2.index(name)

    date_cols = [i for i, h in enumerate(hdr2) if isinstance(h, str) and re.match(r"^\d{4}-\d{2}-\d{2}$", h)]
    d7 = date_cols[-7:]     # 最近 7 天（用于计算 7 天有效天数：有销量的天数）
    sales_range = [hdr2[date_cols[0]], hdr2[date_cols[-1]]] if date_cols else []
    sales7_range = [hdr2[d7[0]], hdr2[d7[-1]]] if d7 else []
    col_s7 = ci2("安全库存(近7天销量)")
    col_s30 = ci2("安全库存(近30天销量)")

    prod = {}                                  # 睿择编码 -> 商品主数据
    zb_to_rui = collections.defaultdict(set)   # 中宝编码 -> {睿择编码}
    ly_to_rui = collections.defaultdict(set)   # 有效乐药编码（SP+数字）-> {睿择编码}
    md_store = {}                              # (睿择编码, 门店) -> {stock, sales7, sales30, days7}
    md_totals = collections.defaultdict(lambda: {"stock": 0.0, "sales7": 0.0, "sales30": 0.0})
    item_days7 = collections.defaultdict(lambda: [0.0] * len(d7))  # 商品级最近 7 天逐日销量（10 家药房门店合计）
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
        if chan not in ("门店", "汇总"):
            continue   # 忽略「仓库」行：「汇总」= 仓库 + 门店，即每个门店的销量汇总
        store = str(r[ci2("门店名称")] or "").strip()
        if store not in STORE_NAMES:
            continue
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

    # ---------------- 3. 中宝库存（业务库存） ----------------
    zb_sheet = None
    for nm in wb.sheetnames:
        if str(nm).startswith("中宝库存"):
            zb_sheet = nm
            break
    zb_stock = {}  # 中宝编码 -> {stock, name, spec, fac}
    if zb_sheet:
        ws_zb = wb[zb_sheet]
        rows_zb = list(ws_zb.iter_rows(values_only=True))
        hdr_zb = list(rows_zb[0])

        def ci_zb(name):
            return hdr_zb.index(name)

        for r in rows_zb[1:]:
            zc = str(r[ci_zb("商品编码")] or "").strip()
            if not zc:
                continue   # 剔除表尾无编码的合计行
            nm, sp = split_zb_name(r[ci_zb("品名规格")])
            zb_stock[zc] = {
                "stock": max(0.0, num(r[ci_zb("业务库存")])),
                "name": nm,
                "spec": sp,
                "fac": str(r[ci_zb("生产企业")] or "").strip(),
            }

    # ---------------- 4. 摇钱树库存（可售库存） ----------------
    ws3 = wb["摇钱树库存"]
    rows3 = list(ws3.iter_rows(values_only=True))
    hdr3 = list(rows3[0])
    yq_rows = rows3[1:]

    def ci3(name):
        return hdr3.index(name)

    col_store3 = ci3("门店名称") if "门店名称" in hdr3 else None
    ys = collections.defaultdict(lambda: {
        "stock": 0.0, "s7": 0.0, "s30": 0.0, "name": "", "spec": "", "fac": "",
        "ben": "", "companies": set(),
    })
    yq_store_rows = collections.defaultdict(float)   # (乐药编码, 药房门店) -> 可售库存（按摇钱树表「门店名称」归属）
    yq_other_stock = 0.0                              # 可售库存 > 0 但门店名称不属于 10 家药房（或缺失）
    yq_store_seen = set()
    for r in yq_rows:
        k = str(r[ci3("乐药编码")] or "").strip()
        if not k:
            continue
        d = ys[k]
        st = max(0.0, num(r[ci3("可售库存")]))
        d["stock"] += st
        d["s7"] += num(r[ci3("近7天销量")])
        d["s30"] += num(r[ci3("近30天销量")])
        d["name"] = str(r[ci3("商品名称")] or "").strip()
        d["spec"] = str(r[ci3("规格")] or "").strip()
        d["fac"] = str(r[ci3("生产厂家")] or "").strip()
        d["companies"].add(str(r[ci3("合作公司")] or "").strip())
        ben = str(r[ci3("本公司商品编码")] or "").strip()
        if ben and not d["ben"]:
            d["ben"] = ben
        store = str(r[col_store3] or "").strip() if col_store3 is not None else ""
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
        """门店到货周期：优先商品编码（与中宝编码同体系），其次归一化「通用名/品名 + 规格」。"""
        if zb_code and zb_code in code_arrival:
            return round1(code_arrival[zb_code])
        key = norm((gen or name) + spec)
        if key in name_arrival:
            return round1(name_arrival[key])
        return None

    md_by_code = collections.defaultdict(dict)
    for (code, store), v in md_store.items():
        md_by_code[code][store] = v

    def store_details_for(code, yq_by_store=None):
        """分门店明细：门店库存 = 该门店「发货渠道 = 门店」剩余可用库存 + 摇钱树表「门店名称」归属到该门店的可售库存。
        storeStock 记录其中日销售门店剩余可用部分，yqStock 记录其中摇钱树可售部分（两者之和 = stock）。"""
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
            })
        return out

    EMPTY_MD = {"stock": 0.0, "sales7": 0.0, "sales30": 0.0}

    def pack_item(key, code, src, name, spec, fac, zb_val, yq_val, md, details, arr, eff7=0):
        return {
            "id": "kb_t_" + key,
            "code": code,
            "src": src,
            "name": (name or "")[:60],
            "spec": (spec or "")[:50],
            "fac": (fac or "")[:40],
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
        turn_items.append(pack_item(
            c, c, "rz", p["name"], p["spec"], p["fac"],
            zb_val, yq_val, md, store_details_for(c, yq_rui_store.get(c)), arr, eff7,
        ))

    # B. 未匹配日销售的中宝库存商品（可合并摇钱树按本公司商品编码匹配的库存）
    for zc, zb_val in zb_standalone.items():
        yq_val = yq_by_zb.get(zc, 0.0)
        if zb_val <= 0 and yq_val <= 0:
            continue
        d = zb_stock[zc]
        arr = arrival_for(zc, d["name"], d["spec"])
        turn_items.append(pack_item(
            "zb_" + zc, zc, "zb", d["name"], d["spec"], d["fac"],
            zb_val, yq_val, EMPTY_MD, store_details_for(None, yq_zb_store.get(zc)), arr,
        ))

    # C. 未匹配日销售与中宝的摇钱树品种（可售库存 > 0 才保留）
    for ly_code, d in yq_standalone.items():
        arr = arrival_for(None, d["name"], d["spec"])
        turn_items.append(pack_item(
            "yq_" + ly_code, ly_code, "yq", d["name"], d["spec"], d["fac"],
            0.0, d["stock"], EMPTY_MD, store_details_for(None, yq_standalone_store.get(ly_code)), arr,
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

    store_stats = []
    detail_stock_sum = 0.0
    detail_yq_sum = 0.0
    for s in STORE_NAMES:
        st_stock = 0.0
        st_yq = 0.0
        st_s7 = 0.0
        st_s30 = 0.0
        st_daily7 = 0.0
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
            "days7": round1(st_stock / st_daily7) if st_daily7 > 0 else None,
            "days30": round1(st_stock / st_s30 * 30) if st_s30 > 0 else None,
        })

    sup_contract = sum(1 for s in suppliers if s.get("paymentBasis") == "contract")
    sup_contract_file = sum(1 for s in suppliers if s.get("contractFile"))
    summary = {
        "suppliers": len(suppliers),
        "sup_withArrival": sum(1 for s in suppliers if s["arrivalDays"] is not None),
        "sup_withSettlement": sum(1 for s in suppliers if s["settlement"]),
        "sup_withContract": sup_contract,
        "sup_contractFile": sup_contract_file,
        "sup_pos": dict(collections.Counter(p for s in suppliers for p in s["positions"])),
        # 品种周转（新口径）
        "turnItems": len(turn_items),
        "turn_withZb": sum(1 for t in turn_items if t["channels"]["zhongbao"]["stock"] > 0),
        "turn_withYqs": sum(1 for t in turn_items if t["channels"]["yaoqianshu"]["stock"] > 0),
        "turn_withStore": sum(1 for t in turn_items if t["channels"]["store"]["stock"] > 0 or t["channels"]["store"]["sales30"] > 0),
        "turn_withArrival": sum(1 for t in turn_items if t["arrivalDays"] is not None),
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
        "turn_days7": round1((turn_zb + turn_yq + turn_md) / turn_daily7) if turn_daily7 > 0 else None,
        "turn_days30": round1((turn_zb + turn_yq + turn_md) / turn_s30 * 30) if turn_s30 > 0 else None,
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
            "purchaseRange": " ~ ".join(summary["purchaseRange"]),
            "salesRange": " ~ ".join(sales_range),
            "sales7Range": " ~ ".join(sales7_range),
            "turnVersion": 5,
            "targetDays": TARGET_DAYS,
            "stores": STORE_NAMES,
            "summary": summary,
            "contracts": {
                "source": terms_meta.get("source", ""),
                "updatedAt": terms_meta.get("updatedAt", ""),
                "contractCount": terms_meta.get("contractCount", 0),
                "matchedSuppliers": sup_contract_file,
                "byContract": sup_contract,
                "rules": terms_meta.get("rules", []),
            },
        },
        "suppliers": suppliers,
        "turnItems": turn_items,
    }
    return seed, summary


def main():
    xlsx = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_XLSX
    seed, summary = build(xlsx)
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
