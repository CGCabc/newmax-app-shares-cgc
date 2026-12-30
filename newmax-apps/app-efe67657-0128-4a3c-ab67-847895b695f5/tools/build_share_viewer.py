# -*- coding: utf-8 -*-
"""生成只读分享观看页 share/index.html（单文件、自包含数据，可上传静态托管供他人直接查看）。

用法：
    python tools/build_share_viewer.py
数据来源：src/kanban-seed.js（内置看板数据种子：85 家供应商、4,450 个商品、13,154 条分门店明细）。
输出：share/index.html（约 3.5 MB，内嵌 JSON 数据与计算脚本，离线也能直接打开）。
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_PATH = os.path.join(ROOT, "src", "kanban-seed.js")
OUT_DIR = os.path.join(ROOT, "share")
OUT_PATH = os.path.join(OUT_DIR, "index.html")


def load_seed():
    raw = open(SEED_PATH, encoding="utf-8").read()
    i = raw.index("{")
    j = raw.rindex("}")
    return json.loads(raw[i:j + 1])


TEMPLATE = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>医药商业公司指标看板 · 只读分享页</title>
<style>
:root{--bg:#f2f3ef;--surface:#fff;--surface-2:#f7f8f5;--ink:#15211e;--ink-2:#46534f;--ink-3:#6c7974;--line:#dde2da;--line-strong:#bfc8be;--accent:#0e6b5a;--accent-ink:#0a4e41;--accent-soft:#e2f0eb;--warn:#8a5a10;--radius:10px;--font:"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;--serif:"Songti SC","STSong","SimSun",Georgia,serif}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:14px/1.55 var(--font);-webkit-font-smoothing:antialiased}
.wrap{max-width:1320px;margin:0 auto;padding:0 20px}
.top{background:linear-gradient(180deg,#0e6b5a,#0a5749);color:#fff;padding:20px 0 16px}
.top-inner{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.brand{display:flex;gap:12px;align-items:center;min-width:0}
.brand-mark{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;flex:0 0 40px;border-radius:10px;background:rgba(255,255,255,.16);font-size:20px;font-weight:700;font-family:var(--serif)}
h1{font-size:21px;margin:0;letter-spacing:.5px;font-weight:700}
.sub{margin:2px 0 0;font-size:12.5px;color:rgba(255,255,255,.82)}
.readonly{display:inline-block;margin-left:6px;padding:1px 7px;border:1px solid rgba(255,255,255,.5);border-radius:99px;font-size:11px;vertical-align:2px}
.target{display:inline-flex;align-items:center;gap:6px;font-size:13px;background:rgba(255,255,255,.12);padding:6px 10px;border-radius:8px;white-space:nowrap}
.target input{width:58px;height:30px;border:1px solid rgba(255,255,255,.35);border-radius:6px;background:#fff;color:var(--ink);font:inherit;text-align:center;padding:0 4px}
.target input:focus{outline:2px solid #fff;outline-offset:1px}
main.wrap{padding-top:2px;padding-bottom:10px}
.kpi-grid{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr 1fr;gap:12px;margin:16px 0 10px}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:13px 15px;min-width:0}
.kpi-main{background:var(--accent-soft);border-color:#bfdccf}
.kpi-label{font-size:12.5px;color:var(--ink-2)}
.kpi-val{display:flex;align-items:baseline;gap:6px;margin:3px 0 2px;flex-wrap:wrap}
.kpi-num{font-size:24px;font-weight:700;letter-spacing:.2px;font-variant-numeric:tabular-nums}
.kpi-unit{font-size:12px;color:var(--ink-3)}
.kpi-foot{font-size:11.5px;color:var(--ink-3);line-height:1.45}
.sup-strip{background:var(--surface);border:1px dashed var(--line-strong);border-radius:8px;padding:8px 12px;font-size:12.5px;color:var(--ink-2);margin-bottom:12px}
.sup-strip b{color:var(--accent-ink)}
details.method{background:var(--surface);border:1px solid var(--line);border-radius:8px;margin-bottom:12px;font-size:12.5px}
details.method summary{cursor:pointer;padding:9px 12px;font-weight:600;color:var(--accent-ink);list-style-position:inside}
.method-list{margin:0;padding:0 16px 12px 30px;color:var(--ink-2)}
.method-list li{margin:4px 0}
.tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:2px solid var(--line);margin:6px 0 0}
.tabs button{appearance:none;border:0;background:transparent;font:inherit;font-weight:600;color:var(--ink-2);padding:9px 14px;border-radius:8px 8px 0 0;cursor:pointer;position:relative;top:2px;border-bottom:3px solid transparent}
.tabs button .cnt{font-weight:400;font-size:11.5px;color:var(--ink-3);margin-left:4px}
.tabs button[aria-selected="true"]{color:var(--accent-ink);background:var(--surface);border-bottom-color:var(--accent);box-shadow:0 -1px 0 var(--line)}
.tabs button:hover{color:var(--accent-ink)}
.tabs button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.panel{background:var(--surface);border:1px solid var(--line);border-top:0;border-radius:0 0 10px 10px;padding:12px 14px 14px;min-height:240px}
.hidden{display:none !important}
.toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:2px 0 8px}
.input{height:34px;border:1px solid var(--line-strong);border-radius:8px;background:#fff;color:var(--ink);font:inherit;font-size:13px;padding:0 10px;min-width:0}
input.input[type="search"]{flex:1 1 260px;max-width:440px}
select.input{max-width:250px}
.input:focus{outline:2px solid var(--accent);outline-offset:0;border-color:var(--accent)}
.count{font-size:12.5px;color:var(--ink-3)}
.pager{display:flex;gap:8px;align-items:center;justify-content:flex-end;font-size:12.5px;color:var(--ink-2);margin:6px 0;flex-wrap:wrap}
.pager button{height:28px;padding:0 10px;border:1px solid var(--line-strong);border-radius:6px;background:#fff;color:var(--ink);font:inherit;font-size:12.5px;cursor:pointer}
.pager button:disabled{opacity:.45;cursor:default}
.pager .pinfo{margin-right:auto}
.table-scroll{overflow:auto;border:1px solid var(--line);border-radius:8px;max-height:72vh}
table.tbl{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}
table.tbl th,table.tbl td{padding:7px 9px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;white-space:nowrap}
table.tbl thead th{position:sticky;top:0;z-index:2;background:var(--surface-2);font-size:12px;color:var(--ink-2);font-weight:600;border-bottom:1px solid var(--line-strong)}
table.tbl td.num,table.tbl th.num{text-align:right;font-variant-numeric:tabular-nums}
table.tbl td.strong{font-weight:700}
table.tbl tbody tr:nth-child(even){background:#fafbf8}
table.tbl tbody tr:hover{background:var(--accent-soft)}
table.tbl tfoot td{position:sticky;bottom:0;background:var(--accent-soft);font-weight:700;border-top:1px solid #bfdccf;border-bottom:0}
.pname{font-weight:600;white-space:normal;min-width:170px;max-width:290px}
.pmeta{font-size:11.5px;color:var(--ink-3);white-space:normal;font-weight:400;line-height:1.35;margin-top:1px}
.owner{color:var(--ink-2)}
.tag{display:inline-block;font-size:11px;line-height:1;padding:3px 6px;border-radius:4px;background:var(--surface-2);border:1px solid var(--line);color:var(--ink-2);margin:1px 3px 1px 0}
.tag-contract{background:#e6f2ec;border-color:#bfdccf;color:#0a4e41}
.tag-estimate{background:#fbf1d9;border-color:#e8d4a2;color:#8a5a10}
.sug-pos{color:var(--warn);font-weight:700}
td.wrapcell{white-space:normal;min-width:180px;max-width:340px}
.foot{font-size:11.5px;color:var(--ink-3);margin:8px 2px 0;line-height:1.6}
.foot-main{font-size:12px;color:var(--ink-3);padding:12px 20px 26px;text-align:center;line-height:1.7}
.empty{padding:26px 10px;text-align:center;color:var(--ink-2)}
@media(max-width:1040px){.kpi-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:640px){.kpi-num{font-size:20px}.tabs button{padding:8px 9px;font-size:13px}.wrap{padding:0 12px}}
</style>
</head>
<body>
<header class="top">
  <div class="wrap top-inner">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">睿</span>
      <div>
        <h1>医药商业公司指标看板<span class="readonly">只读分享页</span></h1>
        <p class="sub">看板数据 · 数据来源《%%SOURCE%%》· 生成于 %%GEN_DATE%% · 数据为生成时的快照，供直接查看，不含录入与导入功能</p>
      </div>
    </div>
    <label class="target" for="targetDays">补货目标库存天数
      <input id="targetDays" type="number" min="1" max="365" step="1" inputmode="numeric" value="30" aria-label="补货目标库存天数（天）"> 天
    </label>
  </div>
</header>
<main class="wrap">
  <section class="kpi-grid" id="kpiGrid" aria-label="关键指标"></section>
  <section class="sup-strip" id="supStrip" aria-label="供应商概览"></section>
  <details class="method" id="methodNote">
    <summary>数据来源与统计口径</summary>
    <ul class="method-list">
      <li><strong>数据来源：</strong>《%%SOURCE%%》看板数据的聚合结果（生成于 %%GEN_DATE%%）：%%SUP_COUNT%% 家供应商、%%TI_COUNT%% 个商品、%%DETAIL_COUNT%% 条分门店明细；只统计 10 家指定药房（山东定惠、沈阳定惠、广州佑安、重庆定惠、厦门定惠、金华定惠、苏州定惠、北京定惠、长沙定惠、遵义定惠）。</li>
      <li><strong>库存：</strong>总库存 = 中宝业务库存 + 摇钱树可售库存 + 10 家药房门店剩余可用库存（商品维度三渠道分列，不重复计）。分门店品种明细与门店汇总的<strong>门店库存</strong> = 该门店「日销售数据 · 发货渠道 = 门店」的剩余可用库存 +「摇钱树库存」表按「门店名称」归属到该门店的可售库存。</li>
      <li><strong>销量：</strong>取 10 家药房「日销售数据」「发货渠道 = 汇总」（= 仓库 + 门店）的「安全库存(近7天销量)」（最近 7 天每日销量之和，%%SALES7_RANGE%%）与「安全库存(近30天销量)」（近 30 天窗口）两列。</li>
      <li><strong>周转天数（金额口径）：</strong>（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数；合计 / 门店汇总按销售金额日均加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）；无金额或无销售时显示「—」。内置数据未含表格金额列，按成本价（进价）折算（期末 = 期初 = 库存 × 进价、周期销售金额 = 30 天销量 × 进价、销售周期天数 = 30）。</li>
      <li><strong>补货建议：</strong>max(0, ⌈目标库存天数 × 日均销量 − 库存⌉)。按 7 天口径的日均 = 7 天销量 ÷ 有效天数（最近 7 天有销量的天数，0 按 7 天）；按 30 天口径的日均 = 30 天销量 ÷ 30。商品维度用总库存与 10 家门店合计销量；分门店明细用该门店库存与该门店销量；门店汇总为门店内各商品补货建议之和。目标库存天数可在页面右上角调整（默认 30 天）。</li>
      <li><strong>负责人（采购负责人）：</strong>取自对码表「采购负责人」；对码表中「睿择编码」（B 列）为空的行不计负责人（共 %%OWNER_SKIPPED%% 行）。供应商按「供货单位」匹配（%%SUP_OWNER%% / %%SUP_COUNT%% 家有负责人），商品按 睿择编码 → 中宝编码 → 乐药编码 匹配（%%TI_OWNER%% / %%TI_COUNT%% 个有负责人），未收录显示「—」。</li>
      <li><strong>单据类型 / 供应商付款时长：</strong>取自「%%PAY_SOURCE%%」的「付款时长」表（%%PAY_ROWS%% 条单据，其中已支付 %%PAY_PAID%% 条），按「收款方」匹配供应商（%%PAY_MATCHED%% / %%SUP_COUNT%% 家有单据）。<strong>单据类型</strong>取该供应商最新一张单据（按「首次提单日期」，同日按单据编号）的「单据类型」；<strong>供应商付款时长</strong> = 已支付单据（「支付日期」有值）的（支付日期 − 首次提单日期）时间差换算为天的平均值，保留 1 位小数；无单据或只有未支付单据显示「—」。</li>
      <li><strong>报货在途天数：</strong>「购进 · 正式」单据的 制单日期 − 采购订单日期 的平均天数；付款周期优先取上游合同明确账期（标「合同」），其余按结算方式估算（标「估算」）。</li>
      <li><strong>说明：</strong>本页面是只读分享快照，数据与主应用「载入看板原始数据」后的内置看板数据一致；公司经营指标（月度录入）数据未包含在快照中。</li>
    </ul>
  </details>

  <nav class="tabs" role="tablist" aria-label="数据视图">
    <button type="button" role="tab" data-tab="suppliers" id="tab-suppliers" aria-selected="true" aria-controls="panel-suppliers">供应商台账<span class="cnt" id="cnt-suppliers"></span></button>
    <button type="button" role="tab" data-tab="items" id="tab-items" aria-selected="false" aria-controls="panel-items" tabindex="-1">商品维度汇总<span class="cnt" id="cnt-items"></span></button>
    <button type="button" role="tab" data-tab="details" id="tab-details" aria-selected="false" aria-controls="panel-details" tabindex="-1">分门店品种明细<span class="cnt" id="cnt-details"></span></button>
    <button type="button" role="tab" data-tab="stores" id="tab-stores" aria-selected="false" aria-controls="panel-stores" tabindex="-1">门店汇总<span class="cnt" id="cnt-stores"></span></button>
  </nav>

  <section id="panel-suppliers" class="panel" role="tabpanel" aria-labelledby="tab-suppliers">
    <div class="toolbar">
      <input type="search" id="supQ" class="input" placeholder="搜索供应商、负责人、结算方式、合同条款…" aria-label="搜索供应商">
      <select id="supPos" class="input" aria-label="按定位筛选">
        <option value="all">全部定位</option>
        <option value="大流通">大流通</option>
        <option value="药企">药企</option>
        <option value="批发">批发</option>
        <option value="贴牌">贴牌</option>
        <option value="乐药">乐药</option>
        <option value="__none__">未标注定位</option>
      </select>
      <span class="count" id="supCount"></span>
    </div>
    <div class="table-scroll" role="region" aria-label="供应商台账表" tabindex="0">
      <table class="tbl" id="supTable" aria-label="供应商台账">
        <thead><tr>
          <th scope="col">供应商</th><th scope="col">负责人</th><th scope="col">定位</th><th scope="col" class="num">品种数量</th><th scope="col" class="num">规模金额（万元）</th><th scope="col" class="num">报货在途天数</th><th scope="col" class="num">付款周期（天）</th><th scope="col">单据类型</th><th scope="col" class="num">供应商付款时长（天）</th><th scope="col">结算方式（合同摘要）</th><th scope="col">付款依据 / 备注</th>
        </tr></thead>
        <tbody id="supBody"></tbody>
        <tfoot id="supFoot"></tfoot>
      </table>
    </div>
    <p class="foot">规模金额为「购进 · 正式」单据含税金额合计（万元，静态档案）；报货在途天数、付款周期、供应商付款时长为已填值供应商的简单平均；付款周期中「合同」为上游合同明确账期，其余按结算方式估算；单据类型取「付款时长」表最新一张单据（按首次提单日期）的「单据类型」，供应商付款时长 = 已支付单据的（支付日期 − 首次提单日期）平均天数（按日期时间差换算为天，保留 1 位小数），无单据显示「—」。</p>
  </section>

  <section id="panel-items" class="panel hidden" role="tabpanel" aria-labelledby="tab-items">
    <div class="toolbar">
      <input type="search" id="itemQ" class="input" placeholder="搜索商品名称、规格、厂家、负责人或编码…" aria-label="搜索商品">
      <select id="itemSort" class="input" aria-label="排序方式">
        <option value="s30" selected>30 天销量从高到低</option>
        <option value="s7">7 天销量从高到低</option>
        <option value="turnAsc">周转天数从快到慢</option>
        <option value="turnDesc">周转天数从慢到快</option>
        <option value="stockDesc">总库存从高到低</option>
        <option value="sug30">补货建议（30 天）从高到低</option>
        <option value="sug7">补货建议（7 天）从高到低</option>
        <option value="name">商品名称</option>
      </select>
      <span class="count" id="itemCount"></span>
    </div>
    <div class="pager" id="itemPagerTop"></div>
    <div class="table-scroll" role="region" aria-label="商品维度汇总表" tabindex="0">
      <table class="tbl" id="itemTable" aria-label="商品维度汇总表">
        <thead><tr>
          <th scope="col">商品</th><th scope="col">负责人</th><th scope="col" class="num">中宝业务库存</th><th scope="col" class="num">摇钱树可售库存</th><th scope="col" class="num">门店剩余可用</th><th scope="col" class="num">总库存</th><th scope="col" class="num">7 天销量</th><th scope="col" class="num">30 天销量</th><th scope="col" class="num">平均库存金额（万元）</th><th scope="col" class="num">周期销售金额（万元）</th><th scope="col" class="num">周转天数（天）</th><th scope="col" class="num">补货 7 天</th><th scope="col" class="num">补货 30 天</th>
        </tr></thead>
        <tbody id="itemBody"></tbody>
        <tfoot id="itemFoot"></tfoot>
      </table>
    </div>
    <div class="pager" id="itemPager"></div>
    <p class="foot">合计行基于当前搜索结果的商品：库存与销量求和；周转天数按销售金额日均加权（Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数））；补货建议按目标库存天数逐商品计算后求和（按 7 天的日均 = 7 天销量 ÷ 有效天数，按 30 天的日均 = 30 天销量 ÷ 30）；悬停「周转天数」可看期初 / 期末 / 周期销售金额。</p>
  </section>

  <section id="panel-details" class="panel hidden" role="tabpanel" aria-labelledby="tab-details">
    <div class="toolbar">
      <select id="storeSel" class="input" aria-label="按门店筛选"><option value="all">全部门店</option></select>
      <input type="search" id="detailQ" class="input" placeholder="搜索商品名称、规格、厂家、负责人或编码…" aria-label="搜索商品">
      <select id="detailSort" class="input" aria-label="排序方式">
        <option value="s30" selected>30 天销量从高到低</option>
        <option value="s7">7 天销量从高到低</option>
        <option value="turnAsc">周转天数从快到慢</option>
        <option value="turnDesc">周转天数从慢到快</option>
        <option value="stockDesc">门店库存从高到低</option>
        <option value="sug30">补货建议（30 天）从高到低</option>
        <option value="sug7">补货建议（7 天）从高到低</option>
        <option value="name">商品名称</option>
      </select>
      <span class="count" id="detailCount"></span>
    </div>
    <div class="pager" id="detailPagerTop"></div>
    <div class="table-scroll" role="region" aria-label="分门店品种明细表" tabindex="0">
      <table class="tbl" id="detailTable" aria-label="分门店品种明细表">
        <thead><tr>
          <th scope="col">门店</th><th scope="col">商品</th><th scope="col">负责人</th><th scope="col" class="num">门店库存</th><th scope="col" class="num">7 天销量</th><th scope="col" class="num">30 天销量</th><th scope="col" class="num">周转天数（天）</th><th scope="col" class="num">补货 7 天</th><th scope="col" class="num">补货 30 天</th>
        </tr></thead>
        <tbody id="detailBody"></tbody>
        <tfoot id="detailFoot"></tfoot>
      </table>
    </div>
    <div class="pager" id="detailPager"></div>
    <p class="foot">每家药房 × 商品一行：门店库存 = 该门店剩余可用库存 + 摇钱树表按「门店名称」归属到该门店的可售库存；销量取该门店「发货渠道 = 汇总」的 7 天 / 30 天销量；补货建议按该门店库存与门店销量逐行计算（7 天口径的有效天数为该门店该商品最近 7 天有销量的天数）。</p>
  </section>

  <section id="panel-stores" class="panel hidden" role="tabpanel" aria-labelledby="tab-stores">
    <div class="table-scroll" role="region" aria-label="门店汇总表" tabindex="0">
      <table class="tbl" id="storeTable" aria-label="门店汇总表">
        <thead><tr>
          <th scope="col">门店</th><th scope="col" class="num">品种数</th><th scope="col" class="num">门店库存</th><th scope="col" class="num">7 天销量</th><th scope="col" class="num">30 天销量</th><th scope="col" class="num">周转天数（天）</th><th scope="col" class="num">补货 7 天</th><th scope="col" class="num">补货 30 天</th>
        </tr></thead>
        <tbody id="storeBody"></tbody>
        <tfoot id="storeFoot"></tfoot>
      </table>
    </div>
    <p class="foot">10 家指定药房门店各一行：门店库存 = 该门店剩余可用库存合计 + 摇钱树归属到该门店的可售库存合计；补货建议为门店内各「门店 × 商品」补货建议之和；周转天数为门店级金额口径加权（Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数））。</p>
  </section>
</main>
<footer class="foot-main wrap">医药商业公司指标看板 · 只读分享页 · 数据快照生成于 %%GEN_DATE%% · 数据来源《%%SOURCE%%》<br>如需更新数据，请联系分享者重新生成分享页。</footer>

<script id="seedData" type="application/json">%%SEED_JSON%%</script>
<script>
(function () {
  'use strict';
  var SEED = JSON.parse(document.getElementById('seedData').textContent);
  var META = SEED.meta || {};
  var SUP = Array.isArray(SEED.suppliers) ? SEED.suppliers : [];
  var ITEMS = Array.isArray(SEED.turnItems) ? SEED.turnItems : [];
  var STORES = Array.isArray(META.stores) && META.stores.length ? META.stores.slice() : [];
  var PAGE = 50;
  var T = 30; // 补货目标库存天数

  function n(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; }
  function round1(v) { return Math.round(v * 10) / 10; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, d) { if (v == null || !isFinite(v)) return '—'; d = (d == null ? 0 : d); return Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function f0(v) { return (v == null || !isFinite(v)) ? '—' : fmt(v, 0); }
  function f1(v) { return (v == null || !isFinite(v)) ? '—' : fmt(v, 1); }
  function f2(v) { return (v == null || !isFinite(v)) ? '—' : fmt(v, 2); }
  function wan(v) { return (v == null || !isFinite(v)) ? '—' : fmt(v / 10000, 2); }
  function effOf(v) { return (typeof v === 'number' && v > 0 && v <= 7) ? v : 7; }
  function amtOf(a) { if (!a || typeof a !== 'object') return null; return { avg: (n(a.b) + n(a.e)) / 2, s: n(a.s), c: n(a.c), b: n(a.b), e: n(a.e) }; }
  function daysOf(am) { if (!am) return null; var d = am.c > 0 ? am.s / am.c : 0; return d > 0 ? round1(am.avg / d) : null; }
  function sugOf(stock, daily) { if (!(daily > 0)) return 0; var need = T * daily - stock; return need > 0 ? Math.ceil(need - 1e-9) : 0; }
  function amtTitle(am, days) {
    if (!am) return '无金额数据，无法计算周转天数';
    return '（期初库存金额 ' + f2(am.b) + ' + 期末库存金额 ' + f2(am.e) + '）÷ 2 = 平均库存金额 ' + f2(am.avg) + '；周期销售金额 ' + f2(am.s) + ' 元，销售周期天数 ' + f0(am.c) + ' 天；周转天数 ' + (days == null ? '—' : f1(days));
  }

  // ---------- 预计算：商品维度、门店明细、门店汇总 ----------
  var itemRows = ITEMS.map(function (t) {
    var ch = t.channels || {};
    var zb = n(ch.zhongbao && ch.zhongbao.stock), yq = n(ch.yaoqianshu && ch.yaoqianshu.stock), md = n(ch.store && ch.store.stock);
    var s7 = n(ch.store && ch.store.sales7), s30 = n(ch.store && ch.store.sales30);
    var eff = effOf(t.eff7), am = amtOf(t.amt);
    return { code: t.code || '', name: t.name || '', spec: t.spec || '', fac: t.fac || '', owner: t.owner || '', zb: zb, yq: yq, md: md, stock: zb + yq + md, s7: s7, s30: s30, eff: eff, d7: s7 > 0 ? s7 / eff : 0, d30: s30 > 0 ? s30 / 30 : 0, am: am, days: daysOf(am) };
  });

  var detailRows = [];
  ITEMS.forEach(function (t) {
    (t.storeDetails || []).forEach(function (d) {
      if (!(n(d.stock) > 0) && !(n(d.sales7) > 0) && !(n(d.sales30) > 0)) return;
      var s7 = n(d.sales7), s30 = n(d.sales30), eff = effOf(d.eff7), am = amtOf(d.amt);
      detailRows.push({ store: d.store, code: t.code || '', name: t.name || '', spec: t.spec || '', fac: t.fac || '', owner: t.owner || '', stock: n(d.stock), yq: n(d.yqStock), s7: s7, s30: s30, eff: eff, d7: s7 > 0 ? s7 / eff : 0, d30: s30 > 0 ? s30 / 30 : 0, am: am, days: daysOf(am) });
    });
  });

  var storeNames = STORES.slice();
  detailRows.forEach(function (r) { if (r.store && storeNames.indexOf(r.store) < 0) storeNames.push(r.store); });

  function storeAgg(store) {
    var o = { store: store, skus: 0, stock: 0, yq: 0, s7: 0, s30: 0, sug7: 0, sug30: 0, avgAmt: 0, salesAmt: 0, daily: 0, withAmt: 0 };
    detailRows.forEach(function (r) {
      if (r.store !== store) return;
      o.skus++; o.stock += r.stock; o.yq += r.yq; o.s7 += r.s7; o.s30 += r.s30;
      o.sug7 += sugOf(r.stock, r.d7); o.sug30 += sugOf(r.stock, r.d30);
      if (r.am) { o.withAmt++; o.avgAmt += r.am.avg; o.salesAmt += r.am.s; o.daily += r.am.c > 0 ? r.am.s / r.am.c : 0; }
    });
    o.days = o.daily > 0 ? round1(o.avgAmt / o.daily) : null;
    return o;
  }

  // ---------- 概览 KPI ----------
  function totals() {
    var o = { count: 0, zb: 0, yq: 0, md: 0, stock: 0, s7: 0, s30: 0, avgAmt: 0, invB: 0, invE: 0, salesAmt: 0, daily: 0, withAmt: 0, sug7: 0, sug30: 0, sug7n: 0, sug30n: 0, days: null };
    itemRows.forEach(function (r) {
      o.count++; o.zb += r.zb; o.yq += r.yq; o.md += r.md; o.stock += r.stock; o.s7 += r.s7; o.s30 += r.s30;
      var a = sugOf(r.stock, r.d7), b = sugOf(r.stock, r.d30);
      o.sug7 += a; o.sug30 += b; if (a > 0) o.sug7n++; if (b > 0) o.sug30n++;
      if (r.am) { o.withAmt++; o.invB += r.am.b; o.invE += r.am.e; o.avgAmt += r.am.avg; o.salesAmt += r.am.s; o.daily += r.am.c > 0 ? r.am.s / r.am.c : 0; }
    });
    o.days = o.daily > 0 ? round1(o.avgAmt / o.daily) : null;
    return o;
  }
  function supTotals() {
    var o = { count: SUP.length, varieties: 0, amount: 0, arrSum: 0, arrN: 0, paySum: 0, payN: 0, contract: 0, arrAvg: null, payAvg: null };
    SUP.forEach(function (s) {
      o.varieties += n(s.varietyCount); o.amount += n(s.amount);
      if (typeof s.arrivalDays === 'number' && isFinite(s.arrivalDays)) { o.arrSum += s.arrivalDays; o.arrN++; }
      if (typeof s.paymentDays === 'number' && isFinite(s.paymentDays)) { o.paySum += s.paymentDays; o.payN++; }
      if (s.paymentBasis === 'contract') o.contract++;
    });
    o.arrAvg = o.arrN ? o.arrSum / o.arrN : null;
    o.payAvg = o.payN ? o.paySum / o.payN : null;
    return o;
  }
  function card(label, unit, value, main, foot) {
    return '<div class="kpi' + (main ? ' kpi-main' : '') + '"><div class="kpi-label">' + esc(label) + '</div><div class="kpi-val"><span class="kpi-num">' + esc(value) + '</span><span class="kpi-unit">' + esc(unit) + '</span></div><div class="kpi-foot">' + foot + '</div></div>';
  }
  function renderKpi() {
    var t = totals(), st = supTotals();
    document.getElementById('kpiGrid').innerHTML =
      card('总库存', '件', f0(t.stock), true, '中宝 ' + f1(t.zb / 10000) + ' 万 · 摇钱树 ' + f1(t.yq / 10000) + ' 万<br>门店 ' + f1(t.md / 10000) + ' 万') +
      card('平均库存金额', '万元', wan(t.avgAmt), false, '期初 ' + wan(t.invB) + ' 万 · 期末 ' + wan(t.invE) + ' 万') +
      card('周转天数', '天', t.days == null ? '—' : f1(t.days), false, '周期销售 ' + wan(t.salesAmt) + ' 万 · ' + f0(t.withAmt) + '/' + f0(t.count) + ' 个商品有金额') +
      card('补货建议 · 按 7 天销量', '件', f0(t.sug7), false, '需补货 ' + f0(t.sug7n) + ' 个 · 目标 ' + T + ' 天') +
      card('补货建议 · 按 30 天销量', '件', f0(t.sug30), false, '需补货 ' + f0(t.sug30n) + ' 个 · 目标 ' + T + ' 天');
    document.getElementById('supStrip').innerHTML = '<b>供应商概览：</b>' + f0(st.count) + ' 家 · 合作品种 ' + f0(st.varieties) + ' 个 · 规模金额 ' + f2(st.amount) + ' 万元 · 平均报货在途 ' + (st.arrAvg == null ? '—' : f1(st.arrAvg)) + ' 天 · 平均付款周期 ' + (st.payAvg == null ? '—' : f1(st.payAvg)) + ' 天（其中 ' + f0(st.contract) + ' 家付款周期按上游合同明确账期，标「合同」）';
  }

  // ---------- 供应商台账 ----------
  var supState = { q: '', pos: 'all' };
  function supFiltered() {
    var q = supState.q.trim().toLowerCase();
    return SUP.filter(function (s) {
      if (supState.pos !== 'all') {
        var ps = s.positions || [];
        if (supState.pos === '__none__') { if (ps.length) return false; }
        else if (ps.indexOf(supState.pos) < 0) return false;
      }
      if (!q) return true;
      var hay = [s.name, s.owner, s.docType, s.settlement, s.contractTerms, s.contractFile, s.note, (s.positions || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function renderSuppliers() {
    var list = supFiltered();
    var body = '', o = { varieties: 0, amount: 0, arrSum: 0, arrN: 0, paySum: 0, payN: 0, durSum: 0, durN: 0 };
    list.forEach(function (s) {
      o.varieties += n(s.varietyCount); o.amount += n(s.amount);
      if (typeof s.arrivalDays === 'number' && isFinite(s.arrivalDays)) { o.arrSum += s.arrivalDays; o.arrN++; }
      if (typeof s.paymentDays === 'number' && isFinite(s.paymentDays)) { o.paySum += s.paymentDays; o.payN++; }
      if (typeof s.payDurationDays === 'number' && isFinite(s.payDurationDays)) { o.durSum += s.payDurationDays; o.durN++; }
      var tags = (s.positions || []).map(function (p) { return '<span class="tag">' + esc(p) + '</span>'; }).join('') || '<span class="tag">未标注</span>';
      var basis = s.paymentBasis === 'contract' ? '<span class="tag tag-contract">合同</span>' : (s.paymentBasis === 'estimate' ? '<span class="tag tag-estimate">估算</span>' : '');
      var pay = (s.paymentDays == null || s.paymentDays === '') ? '—' : f0(n(s.paymentDays));
      var note = s.contractFile ? ('合同：' + s.contractFile) : (s.note || '—');
      var noteTitle = s.contractTerms ? (' title="' + esc(s.contractTerms) + '"') : '';
      body += '<tr>' +
        '<td class="wrapcell"><div class="pname">' + esc(s.name) + '</div></td>' +
        '<td class="owner">' + (s.owner ? esc(s.owner) : '—') + '</td>' +
        '<td>' + tags + '</td>' +
        '<td class="num">' + (s.varietyCount == null ? '—' : f0(n(s.varietyCount))) + '</td>' +
        '<td class="num">' + f2(n(s.amount)) + '</td>' +
        '<td class="num">' + (s.arrivalDays == null ? '—' : f1(n(s.arrivalDays))) + '</td>' +
        '<td class="num">' + pay + ' ' + basis + '</td>' +
        '<td>' + (s.docType ? esc(s.docType) : '—') + '</td>' +
        '<td class="num">' + (typeof s.payDurationDays === 'number' && isFinite(s.payDurationDays) ? f1(s.payDurationDays) : '—') + '</td>' +
        '<td class="wrapcell">' + esc(s.settlement || '—') + '</td>' +
        '<td class="wrapcell"' + noteTitle + '>' + esc(note) + '</td>' +
        '</tr>';
    });
    if (!body) body = '<tr><td colspan="11" class="empty">没有符合条件的供应商</td></tr>';
    document.getElementById('supBody').innerHTML = body;
    var avgA = o.arrN ? o.arrSum / o.arrN : null, avgP = o.payN ? o.paySum / o.payN : null, avgD = o.durN ? round1(o.durSum / o.durN) : null;
    document.getElementById('supFoot').innerHTML = '<tr><td>合计 / 平均</td><td></td><td></td><td class="num">' + f0(o.varieties) + '</td><td class="num">' + f2(o.amount) + '</td><td class="num">' + (avgA == null ? '—' : f1(avgA)) + '</td><td class="num">' + (avgP == null ? '—' : f1(avgP)) + '</td><td>—</td><td class="num">' + (avgD == null ? '—' : f1(avgD)) + '</td><td></td><td></td></tr>';
    document.getElementById('supCount').textContent = '显示 ' + list.length + ' / ' + SUP.length + ' 家';
    document.getElementById('cnt-suppliers').textContent = SUP.length + ' 家';
  }

  // ---------- 商品维度汇总 ----------
  var itemState = { q: '', sort: 's30', page: 1 };
  function sortRows(arr, sort) {
    if (sort === 'name') arr.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh-CN') || String(a.code).localeCompare(String(b.code)); });
    else if (sort === 's7') arr.sort(function (a, b) { return b.s7 - a.s7 || b.s30 - a.s30; });
    else if (sort === 'turnAsc' || sort === 'turnDesc') {
      var dir = sort === 'turnDesc' ? -1 : 1;
      arr.sort(function (a, b) { if (a.days == null && b.days == null) return b.s30 - a.s30; if (a.days == null) return 1; if (b.days == null) return -1; return dir * (a.days - b.days) || b.s30 - a.s30; });
    } else if (sort === 'stockDesc') arr.sort(function (a, b) { return b.stock - a.stock || b.s30 - a.s30; });
    else if (sort === 'sug30') arr.sort(function (a, b) { return sugOf(b.stock, b.d30) - sugOf(a.stock, a.d30) || b.s30 - a.s30; });
    else if (sort === 'sug7') arr.sort(function (a, b) { return sugOf(b.stock, b.d7) - sugOf(a.stock, a.d7) || b.s7 - a.s7; });
    else arr.sort(function (a, b) { return b.s30 - a.s30 || b.s7 - a.s7 || b.stock - a.stock; });
    return arr;
  }
  function itemFiltered() {
    var q = itemState.q.trim().toLowerCase();
    var arr = itemRows.filter(function (r) { if (!q) return true; return (r.name + ' ' + r.spec + ' ' + r.fac + ' ' + r.owner + ' ' + r.code).toLowerCase().indexOf(q) >= 0; });
    return sortRows(arr, itemState.sort);
  }
  function pagerHtml(total, page, pages, start, key) {
    return '<span class="pinfo">第 ' + (total ? (start + 1) : 0) + '–' + Math.min(start + PAGE, total) + ' 条，共 ' + f0(total) + ' 条</span>' +
      '<button type="button" data-pager="' + key + '" data-act="prev"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>' +
      '<span>' + page + ' / ' + pages + ' 页</span>' +
      '<button type="button" data-pager="' + key + '" data-act="next"' + (page >= pages ? ' disabled' : '') + '>下一页</button>';
  }
  function renderItems() {
    var list = itemFiltered();
    var total = list.length, pages = Math.max(1, Math.ceil(total / PAGE));
    if (itemState.page > pages) itemState.page = pages;
    if (itemState.page < 1) itemState.page = 1;
    var start = (itemState.page - 1) * PAGE, slice = list.slice(start, start + PAGE);
    var body = '';
    slice.forEach(function (r) {
      var s7 = sugOf(r.stock, r.d7), s30 = sugOf(r.stock, r.d30);
      body += '<tr>' +
        '<td><div class="pname">' + esc(r.name) + '</div><div class="pmeta">' + esc([r.code, r.spec, r.fac].filter(Boolean).join(' · ')) + '</div></td>' +
        '<td class="owner">' + (r.owner ? esc(r.owner) : '—') + '</td>' +
        '<td class="num">' + f0(r.zb) + '</td><td class="num">' + f0(r.yq) + '</td><td class="num">' + f0(r.md) + '</td><td class="num strong">' + f0(r.stock) + '</td>' +
        '<td class="num">' + f0(r.s7) + '</td><td class="num">' + f0(r.s30) + '</td>' +
        '<td class="num">' + (r.am ? wan(r.am.avg) : '—') + '</td><td class="num">' + (r.am ? wan(r.am.s) : '—') + '</td>' +
        '<td class="num"' + (r.am ? ' title="' + esc(amtTitle(r.am, r.days)) + '"' : '') + '>' + (r.days == null ? '—' : f1(r.days)) + '</td>' +
        '<td class="num' + (s7 > 0 ? ' sug-pos' : '') + '">' + f0(s7) + '</td><td class="num' + (s30 > 0 ? ' sug-pos' : '') + '">' + f0(s30) + '</td>' +
        '</tr>';
    });
    if (!body) body = '<tr><td colspan="13" class="empty">没有符合条件的商品</td></tr>';
    document.getElementById('itemBody').innerHTML = body;
    // 合计行（当前筛选结果）
    var o = { zb: 0, yq: 0, md: 0, stock: 0, s7: 0, s30: 0, avgAmt: 0, salesAmt: 0, daily: 0, sug7: 0, sug30: 0, days: null };
    list.forEach(function (r) {
      o.zb += r.zb; o.yq += r.yq; o.md += r.md; o.stock += r.stock; o.s7 += r.s7; o.s30 += r.s30;
      o.sug7 += sugOf(r.stock, r.d7); o.sug30 += sugOf(r.stock, r.d30);
      if (r.am) { o.avgAmt += r.am.avg; o.salesAmt += r.am.s; o.daily += r.am.c > 0 ? r.am.s / r.am.c : 0; }
    });
    o.days = o.daily > 0 ? round1(o.avgAmt / o.daily) : null;
    document.getElementById('itemFoot').innerHTML = total ? ('<tr><td>合计</td><td></td><td class="num">' + f0(o.zb) + '</td><td class="num">' + f0(o.yq) + '</td><td class="num">' + f0(o.md) + '</td><td class="num">' + f0(o.stock) + '</td><td class="num">' + f0(o.s7) + '</td><td class="num">' + f0(o.s30) + '</td><td class="num">' + wan(o.avgAmt) + '</td><td class="num">' + wan(o.salesAmt) + '</td><td class="num">' + (o.days == null ? '—' : f1(o.days)) + '</td><td class="num">' + f0(o.sug7) + '</td><td class="num">' + f0(o.sug30) + '</td></tr>') : '';
    var pg = pagerHtml(total, itemState.page, pages, start, 'items');
    document.getElementById('itemPager').innerHTML = pg;
    document.getElementById('itemPagerTop').innerHTML = pg;
    document.getElementById('itemCount').textContent = '显示 ' + total + ' / ' + itemRows.length + ' 个商品';
    document.getElementById('cnt-items').textContent = f0(itemRows.length) + ' 个';
  }

  // ---------- 分门店品种明细 ----------
  var detailState = { store: 'all', q: '', sort: 's30', page: 1 };
  function detailFiltered() {
    var q = detailState.q.trim().toLowerCase();
    var arr = detailRows.filter(function (r) {
      if (detailState.store !== 'all' && r.store !== detailState.store) return false;
      if (!q) return true;
      return (r.name + ' ' + r.spec + ' ' + r.fac + ' ' + r.owner + ' ' + r.code).toLowerCase().indexOf(q) >= 0;
    });
    return sortRows(arr, detailState.sort);
  }
  function renderDetails() {
    var list = detailFiltered();
    var total = list.length, pages = Math.max(1, Math.ceil(total / PAGE));
    if (detailState.page > pages) detailState.page = pages;
    if (detailState.page < 1) detailState.page = 1;
    var start = (detailState.page - 1) * PAGE, slice = list.slice(start, start + PAGE);
    var body = '';
    slice.forEach(function (r) {
      var s7 = sugOf(r.stock, r.d7), s30 = sugOf(r.stock, r.d30);
      body += '<tr>' +
        '<td>' + esc(r.store) + '</td>' +
        '<td><div class="pname">' + esc(r.name) + '</div><div class="pmeta">' + esc([r.code, r.spec].filter(Boolean).join(' · ')) + '</div></td>' +
        '<td class="owner">' + (r.owner ? esc(r.owner) : '—') + '</td>' +
        '<td class="num strong">' + f0(r.stock) + '</td>' +
        '<td class="num">' + f0(r.s7) + '</td><td class="num">' + f0(r.s30) + '</td>' +
        '<td class="num"' + (r.am ? ' title="' + esc(amtTitle(r.am, r.days)) + '"' : '') + '>' + (r.days == null ? '—' : f1(r.days)) + '</td>' +
        '<td class="num' + (s7 > 0 ? ' sug-pos' : '') + '">' + f0(s7) + '</td><td class="num' + (s30 > 0 ? ' sug-pos' : '') + '">' + f0(s30) + '</td>' +
        '</tr>';
    });
    if (!body) body = '<tr><td colspan="9" class="empty">没有符合条件的门店品种明细</td></tr>';
    document.getElementById('detailBody').innerHTML = body;
    var o = { stock: 0, s7: 0, s30: 0, avgAmt: 0, daily: 0, sug7: 0, sug30: 0, days: null };
    list.forEach(function (r) {
      o.stock += r.stock; o.s7 += r.s7; o.s30 += r.s30; o.sug7 += sugOf(r.stock, r.d7); o.sug30 += sugOf(r.stock, r.d30);
      if (r.am) { o.avgAmt += r.am.avg; o.daily += r.am.c > 0 ? r.am.s / r.am.c : 0; }
    });
    o.days = o.daily > 0 ? round1(o.avgAmt / o.daily) : null;
    document.getElementById('detailFoot').innerHTML = total ? ('<tr><td>合计</td><td></td><td></td><td class="num">' + f0(o.stock) + '</td><td class="num">' + f0(o.s7) + '</td><td class="num">' + f0(o.s30) + '</td><td class="num">' + (o.days == null ? '—' : f1(o.days)) + '</td><td class="num">' + f0(o.sug7) + '</td><td class="num">' + f0(o.sug30) + '</td></tr>') : '';
    var pg = pagerHtml(total, detailState.page, pages, start, 'details');
    document.getElementById('detailPager').innerHTML = pg;
    document.getElementById('detailPagerTop').innerHTML = pg;
    document.getElementById('detailCount').textContent = '显示 ' + total + ' / ' + detailRows.length + ' 条门店品种明细';
    document.getElementById('cnt-details').textContent = f0(detailRows.length) + ' 条';
  }

  // ---------- 门店汇总 ----------
  function renderStores() {
    var rows = storeNames.map(storeAgg);
    var body = '', tot = { skus: 0, stock: 0, s7: 0, s30: 0, sug7: 0, sug30: 0, avgAmt: 0, daily: 0, days: null };
    rows.forEach(function (r) {
      tot.skus += r.skus; tot.stock += r.stock; tot.s7 += r.s7; tot.s30 += r.s30; tot.sug7 += r.sug7; tot.sug30 += r.sug30; tot.avgAmt += r.avgAmt; tot.daily += r.daily;
      body += '<tr>' +
        '<td>' + esc(r.store) + '</td>' +
        '<td class="num">' + f0(r.skus) + '</td>' +
        '<td class="num strong"' + (r.yq > 0 ? ' title="其中摇钱树可售 ' + esc(f2(r.yq)) + '"' : '') + '>' + f0(r.stock) + '</td>' +
        '<td class="num">' + f0(r.s7) + '</td><td class="num">' + f0(r.s30) + '</td>' +
        '<td class="num">' + (r.days == null ? '—' : f1(r.days)) + '</td>' +
        '<td class="num' + (r.sug7 > 0 ? ' sug-pos' : '') + '">' + f0(r.sug7) + '</td><td class="num' + (r.sug30 > 0 ? ' sug-pos' : '') + '">' + f0(r.sug30) + '</td>' +
        '</tr>';
    });
    if (!body) body = '<tr><td colspan="8" class="empty">没有门店数据</td></tr>';
    document.getElementById('storeBody').innerHTML = body;
    tot.days = tot.daily > 0 ? round1(tot.avgAmt / tot.daily) : null;
    document.getElementById('storeFoot').innerHTML = rows.length ? ('<tr><td>合计</td><td class="num">' + f0(tot.skus) + '</td><td class="num">' + f0(tot.stock) + '</td><td class="num">' + f0(tot.s7) + '</td><td class="num">' + f0(tot.s30) + '</td><td class="num">' + (tot.days == null ? '—' : f1(tot.days)) + '</td><td class="num">' + f0(tot.sug7) + '</td><td class="num">' + f0(tot.sug30) + '</td></tr>') : '';
    document.getElementById('cnt-stores').textContent = rows.length + ' 家';
  }

  // ---------- 标签切换与事件 ----------
  function activateTab(key) {
    var tabs = document.querySelectorAll('.tabs button[data-tab]');
    Array.prototype.forEach.call(tabs, function (b) {
      var on = b.getAttribute('data-tab') === key;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    ['suppliers', 'items', 'details', 'stores'].forEach(function (k) {
      var p = document.getElementById('panel-' + k);
      if (p) p.classList.toggle('hidden', k !== key);
    });
  }
  document.querySelector('.tabs').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-tab]') : null;
    if (b) activateTab(b.getAttribute('data-tab'));
  });
  document.querySelector('.tabs').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.tabs button[data-tab]'));
    var cur = tabs.indexOf(document.activeElement);
    if (cur < 0) return;
    var next = tabs[(cur + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    next.focus(); activateTab(next.getAttribute('data-tab')); e.preventDefault();
  });

  function renderAll() {
    renderKpi(); renderSuppliers(); renderItems(); renderDetails(); renderStores();
  }

  document.getElementById('targetDays').addEventListener('input', function () {
    var v = Math.round(Number(this.value));
    if (isFinite(v) && v > 0) { T = Math.min(365, Math.max(1, v)); renderAll(); }
  });

  document.getElementById('supQ').addEventListener('input', function () { supState.q = this.value; renderSuppliers(); });
  document.getElementById('supPos').addEventListener('change', function () { supState.pos = this.value || 'all'; renderSuppliers(); });

  document.getElementById('itemQ').addEventListener('input', function () { itemState.q = this.value; itemState.page = 1; renderItems(); });
  document.getElementById('itemSort').addEventListener('change', function () { itemState.sort = this.value; itemState.page = 1; renderItems(); });
  document.getElementById('detailQ').addEventListener('input', function () { detailState.q = this.value; detailState.page = 1; renderDetails(); });
  document.getElementById('detailSort').addEventListener('change', function () { detailState.sort = this.value; detailState.page = 1; renderDetails(); });
  document.getElementById('storeSel').addEventListener('change', function () { detailState.store = this.value || 'all'; detailState.page = 1; renderDetails(); });

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-pager]') : null;
    if (!b || b.disabled) return;
    var key = b.getAttribute('data-pager'), act = b.getAttribute('data-act');
    if (key === 'items') { itemState.page += (act === 'next' ? 1 : -1); renderItems(); }
    else if (key === 'details') { detailState.page += (act === 'next' ? 1 : -1); renderDetails(); }
  });

  // 门店下拉选项
  (function () {
    var sel = document.getElementById('storeSel');
    storeNames.forEach(function (s) {
      var o = document.createElement('option');
      o.value = s; o.textContent = s; sel.appendChild(o);
    });
  })();

  renderAll();
})();
</script>
</body>
</html>
'''


def main():
    seed = load_seed()
    meta = seed.get("meta") or {}
    summary = meta.get("summary") or {}
    suppliers = seed.get("suppliers") or []
    items = seed.get("turnItems") or []
    detail_count = sum(len(t.get("storeDetails") or []) for t in items)
    seed_json = json.dumps(seed, ensure_ascii=False, separators=(",", ":"))
    seed_json = seed_json.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    reps = {
        "%%SEED_JSON%%": seed_json,
        "%%SOURCE%%": str(meta.get("source") or "看板数据.xlsx"),
        "%%GEN_DATE%%": str(meta.get("generatedAt") or ""),
        "%%SALES7_RANGE%%": str(meta.get("sales7Range") or ""),
        "%%OWNER_SKIPPED%%": str(meta.get("ownerSkippedRows") or 0),
        "%%SUP_OWNER%%": str(summary.get("sup_withOwner") or sum(1 for s in suppliers if s.get("owner"))),
        "%%SUP_COUNT%%": str(len(suppliers)),
        "%%TI_OWNER%%": str(summary.get("turn_withOwner") or sum(1 for t in items if t.get("owner"))),
        "%%TI_COUNT%%": str(len(items)),
        "%%DETAIL_COUNT%%": str(detail_count),
        "%%PAY_SOURCE%%": str(meta.get("paymentSource") or "妙答原始数据.xlsx"),
        "%%PAY_ROWS%%": str(summary.get("pay_duration_rows") or 0),
        "%%PAY_PAID%%": str(summary.get("pay_duration_paidRows") or 0),
        "%%PAY_MATCHED%%": str(summary.get("sup_withDocType") or 0),
    }
    html = TEMPLATE
    for k, v in reps.items():
        if k != "%%SEED_JSON%%":
            assert k in html, "placeholder missing: " + k
        html = html.replace(k, v)
    for k in reps:
        assert k not in html, "placeholder not replaced: " + k
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("written:", OUT_PATH, os.path.getsize(OUT_PATH), "bytes")
    print("suppliers:", len(suppliers), "| items:", len(items), "| storeDetails:", detail_count)
    print("seed summary: turn_suggest7", summary.get("turn_suggest7"), "| turn_suggest30", summary.get("turn_suggest30"),
          "| turn_daysAmt", summary.get("turn_daysAmt"), "| turn_avgAmt", summary.get("turn_avgAmt"), "| turn_withAmt", summary.get("turn_withAmt"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
