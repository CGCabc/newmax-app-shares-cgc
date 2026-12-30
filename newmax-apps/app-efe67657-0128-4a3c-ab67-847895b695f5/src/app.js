/* =========================================================
   医药商业公司指标汇总 · 应用逻辑
   纯本地静态应用：数据保存在 sdk.data（pharma-metrics-v1）
   ========================================================= */
(function () {
  'use strict';

  // ---------------- 常量 ----------------
  var STORE_KEY = 'pharma-metrics-v1';
  var SHARE_VIEW_URL = 'https://cgcabc.github.io/pharma-metrics-view/';
  var SAMPLE_PREFIX = '示例·';
  var COLORS = ['#0e6b5a', '#2f6fb0', '#b06a1f', '#7a4fa3', '#b0453a', '#3d7f8c', '#6b7d2f', '#9a5a7a'];

  var BUILTIN_METRICS = [
    { id: 'revenue', name: '销售收入', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'cost', name: '销售成本', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'grossProfit', name: '毛利额', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'grossMargin', name: '毛利率', unit: '%', agg: 'ratio', kind: 'derived', builtin: true, formula: { num: 'grossProfit', den: 'revenue' } },
    { id: 'collection', name: '销售回款', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'receivable', name: '应收账款', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'inventory', name: '库存金额', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'expense', name: '期间费用', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'netProfit', name: '净利润', unit: '万元', agg: 'sum', kind: 'input', builtin: true },
    { id: 'netMargin', name: '净利率', unit: '%', agg: 'ratio', kind: 'derived', builtin: true, formula: { num: 'netProfit', den: 'revenue' } }
  ];

  var KPI_IDS = ['revenue', 'grossProfit', 'grossMargin', 'netProfit', 'collection'];

  var SUPPLIER_POSITIONS = ['大流通', '药企', '批发', '贴牌', '乐药'];
  var TURN_CHANNELS = [
    { key: 'zhongbao', name: '中宝' },
    { key: 'yaoqianshu', name: '摇钱树' },
    { key: 'store', name: '门店' }
  ];
  var TURN_PAGE_SIZE = 50;
  var TURN_DEFAULT_TARGET = 30;
  var TURN_SUBS = [
    { key: 'items', name: '商品维度汇总' },
    { key: 'storeDetails', name: '分门店品种明细' },
    { key: 'stores', name: '门店汇总' }
  ];
  var TURN_SORTS = [
    { key: 'sales30', name: '30天销量从高到低' },
    { key: 'sales7', name: '7天销量从高到低' },
    { key: 'turnAsc', name: '周转天数从快到慢' },
    { key: 'turnDesc', name: '周转天数从慢到快' },
    { key: 'stockDesc', name: '总库存从高到低' },
    { key: 'sug30Desc', name: '补货建议（30天）从高到低' },
    { key: 'sug7Desc', name: '补货建议（7天）从高到低' },
    { key: 'name', name: '商品名称' }
  ];

  function defaultTurnUi() {
    var seed = kanbanSeed();
    var target = (seed && seed.meta && typeof seed.meta.targetDays === 'number' && seed.meta.targetDays > 0) ? seed.meta.targetDays : TURN_DEFAULT_TARGET;
    return {
      q: '', sub: 'items', store: 'all', sort: 'sales30', page: 1, targetDays: target, formOpen: false, editingId: null,
      colFilters: { items: defaultTurnCols('items'), storeDetails: defaultTurnCols('storeDetails'), stores: defaultTurnCols('stores') }
    };
  }

  // ---------------- 表格列筛选（供应商管理 / 品种周转）：每列表头下方一个筛选控件 ----------------
  //   文本列：包含匹配；枚举列（负责人 / 定位 / 门店）：下拉；数值列：数字（精确）、最小-最大、>=n、>n、<=n、<n。
  function defaultSupplierCols() {
    return { name: '', owner: 'all', varietyCount: '', amount: '', arrivalDays: '', paymentDays: '', docType: 'all', payDuration: '', settlement: '', note: '' };
  }
  function defaultSupplierUi() {
    return { q: '', pos: 'all', cols: defaultSupplierCols(), formOpen: false, editingId: null };
  }
  function supCols() {
    if (!ui.suppliers.cols) ui.suppliers.cols = defaultSupplierCols();
    return ui.suppliers.cols;
  }
  function defaultTurnCols(sub) {
    if (sub === 'storeDetails') return { name: '', owner: 'all', stock: '', sales7: '', sales30: '', days: '', sug7: '', sug30: '' };
    if (sub === 'stores') return { store: 'all', skus: '', stock: '', s7: '', s30: '', days: '', sug7: '', sug30: '' };
    return { name: '', owner: 'all', stockZb: '', stockYq: '', stockMd: '', totalStock: '', sales7: '', sales30: '', avgAmt: '', salesAmt: '', days: '', sug7: '', sug30: '' };
  }
  function turnCols(sub) {
    if (!ui.turnover.colFilters) ui.turnover.colFilters = {};
    if (!ui.turnover.colFilters[sub]) ui.turnover.colFilters[sub] = defaultTurnCols(sub);
    return ui.turnover.colFilters[sub];
  }
  function resetTurnCols(sub) {
    if (!ui.turnover.colFilters) ui.turnover.colFilters = {};
    ui.turnover.colFilters[sub] = defaultTurnCols(sub);
    if (sub === 'storeDetails') ui.turnover.store = 'all';
  }
  function resetSupplierCols() {
    ui.suppliers.cols = defaultSupplierCols();
    ui.suppliers.pos = 'all';
  }
  function colFilterActive(v) { return v != null && String(v) !== '' && String(v) !== 'all'; }
  function turnColsActiveCount(sub) {
    var f = turnCols(sub), n = 0;
    Object.keys(f).forEach(function (k) { if (colFilterActive(f[k])) n++; });
    if (sub === 'storeDetails' && ui.turnover.store && ui.turnover.store !== 'all') n++;
    return n;
  }
  function supColsActiveCount() {
    var f = supCols(), n = 0;
    Object.keys(f).forEach(function (k) { if (colFilterActive(f[k])) n++; });
    if (ui.suppliers.pos && ui.suppliers.pos !== 'all') n++;
    return n;
  }
  function textIncludes(hay, needle) {
    var q = String(needle == null ? '' : needle).trim().toLowerCase();
    if (!q) return true;
    return String(hay == null ? '' : hay).toLowerCase().indexOf(q) >= 0;
  }
  function parseNumFilter(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    s = s.replace(/\s+/g, '').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/～/g, '~').replace(/[－—]/g, '-');
    s = s.replace(/(\d),(?=\d)/g, '$1');
    var m;
    if (/^-?\d+(\.\d+)?$/.test(s)) { var a0 = parseFloat(s); return { op: 'eq', a: a0, b: a0 }; }
    m = /^(>=|<=|>|<|=)(-?\d+(?:\.\d+)?)$/.exec(s);
    if (m) return { op: m[1], a: parseFloat(m[2]) };
    m = /^(-?\d+(?:\.\d+)?)[-~](-?\d+(?:\.\d+)?)$/.exec(s);
    if (m) {
      var x = parseFloat(m[1]), y = parseFloat(m[2]);
      if (y < x) { var tmp = x; x = y; y = tmp; }
      return { op: 'range', a: x, b: y };
    }
    return { invalid: true };
  }
  function matchNumFilter(value, raw) {
    var pf = parseNumFilter(raw);
    if (!pf) return true;
    if (pf.invalid) return false;
    if (value == null || !isFinite(value)) return false;
    var v = Number(value);
    switch (pf.op) {
      case 'eq': case '=': return Math.abs(v - pf.a) <= 1e-6;
      case '>': return v > pf.a + 1e-9;
      case '>=': return v >= pf.a - 1e-9;
      case '<': return v < pf.a - 1e-9;
      case '<=': return v <= pf.a + 1e-9;
      case 'range': return v >= pf.a - 1e-9 && v <= pf.b + 1e-9;
    }
    return false;
  }
  function matchOwnerFilter(owner, sel) {
    if (!sel || sel === 'all') return true;
    var o = String(owner == null ? '' : owner).trim();
    if (sel === '__none__') return !o;
    return o === sel;
  }
  function colFilterInputHtml(scope, field, value, numeric, label) {
    var raw = String(value == null ? '' : value);
    var active = false, invalid = false;
    if (raw.trim()) {
      if (numeric) { var pf = parseNumFilter(raw); invalid = !!(pf && pf.invalid); active = !invalid; }
      else active = true;
    }
    var cls = 'col-filter-input' + (numeric ? ' col-filter-num' : '') + (invalid ? ' filter-invalid' : (active ? ' filter-active' : ''));
    var tip = invalid ? '格式无效：请输入数字、最小-最大（如 100-500）或 >=n / <=n / >n / <n'
      : (numeric ? (label + '：数字精确匹配；区间 输入 最小-最大（如 100-500）；或 >=n、>n、<=n、<n') : (label + '：包含匹配'));
    return '<input type="text" class="' + cls + '" data-col-filter="' + scope + '.' + field + '" value="' + escapeHtml(raw) + '" placeholder="' + (numeric ? '范围' : '筛选') + '" title="' + escapeHtml(tip) + '" aria-label="' + escapeHtml('筛选 ' + label) + '" autocomplete="off" spellcheck="false" inputmode="' + (numeric ? 'decimal' : 'text') + '">';
  }
  function colFilterSelectHtml(scope, field, value, options, label) {
    var cur = (value == null || value === '') ? 'all' : String(value);
    return '<select class="col-filter-select' + (cur !== 'all' ? ' filter-active' : '') + '" data-col-filter-select="' + scope + '.' + field + '" aria-label="' + escapeHtml('筛选 ' + label) + '" title="' + escapeHtml('筛选 ' + label) + '">' +
      options.map(function (o) { return '<option value="' + escapeHtml(o[0]) + '"' + (o[0] === cur ? ' selected' : '') + '>' + escapeHtml(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function ownerFilterOptions(scope) {
    var src = scope === 'sup' ? state.suppliers : state.turnItems;
    var counts = {};
    (src || []).forEach(function (x) { var o = String(x.owner || '').trim(); if (o) counts[o] = (counts[o] || 0) + 1; });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b, 'zh-CN'); });
    var opts = [['all', '全部']];
    names.forEach(function (n) { opts.push([n, n]); });
    opts.push(['__none__', '未填']);
    return opts;
  }
  function storeFilterOptions() {
    var opts = [['all', '全部门店']];
    allStoreNames().forEach(function (s) { opts.push([s, s]); });
    return opts;
  }
  function posFilterOptions() {
    var opts = [['all', '全部']];
    for (var i = 0; i < SUPPLIER_POSITIONS.length; i++) opts.push([SUPPLIER_POSITIONS[i], SUPPLIER_POSITIONS[i]]);
    opts.push(['none', '未标注']);
    return opts;
  }
  function docTypeFilterOptions() {
    var counts = {};
    (state.suppliers || []).forEach(function (s) { var t = String(s.docType || '').trim(); if (t) counts[t] = (counts[t] || 0) + 1; });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b, 'zh-CN'); });
    var opts = [['all', '全部']];
    names.forEach(function (n) { opts.push([n, n]); });
    opts.push(['__none__', '未填']);
    return opts;
  }
  function restoreColFilterFocus(key, s, en) {
    var el = document.querySelector('[data-col-filter="' + key + '"]');
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      if (s != null && el.setSelectionRange) el.setSelectionRange(s, en == null ? s : en);
    } catch (e) { /* ignore */ }
  }
  function applyColFilterInput(t) {
    var key = t.getAttribute('data-col-filter') || '';
    var dot = key.indexOf('.');
    if (dot < 0) return;
    var scope = key.slice(0, dot), field = key.slice(dot + 1);
    var s = null, en = null;
    try { s = t.selectionStart; en = t.selectionEnd; } catch (e) { /* ignore */ }
    if (scope === 'sup') {
      supCols()[field] = t.value;
      refreshSupplierRows();
      restoreColFilterFocus(key, s, en);
    } else {
      turnCols(scope)[field] = t.value;
      ui.turnover.page = 1;
      refreshTurnRows();
      restoreColFilterFocus(key, s, en);
    }
  }
  function applyColFilterSelect(t) {
    var key = t.getAttribute('data-col-filter-select') || '';
    var dot = key.indexOf('.');
    if (dot < 0) return;
    var scope = key.slice(0, dot), field = key.slice(dot + 1);
    var val = t.value || 'all';
    if (scope === 'sup') {
      if (field === 'pos') ui.suppliers.pos = val;
      else supCols()[field] = val;
      refreshSupplierRows();
    } else {
      if (scope === 'storeDetails' && field === 'store') ui.turnover.store = val;
      else turnCols(scope)[field] = val;
      ui.turnover.page = 1;
      refreshTurnRows();
    }
  }
  // 供应商列筛选匹配
  function supplierColsMatch(s) {
    var f = supCols();
    if (!textIncludes(s.name, f.name)) return false;
    if (!matchOwnerFilter(s.owner, f.owner)) return false;
    if (!textIncludes(s.settlement, f.settlement)) return false;
    if (!textIncludes(s.note, f.note)) return false;
    if (!matchNumFilter(s.varietyCount, f.varietyCount)) return false;
    if (!matchNumFilter(s.amount, f.amount)) return false;
    if (!matchNumFilter(s.arrivalDays, f.arrivalDays)) return false;
    if (!matchNumFilter(s.paymentDays, f.paymentDays)) return false;
    if (!matchOwnerFilter(s.docType, f.docType)) return false;
    if (!matchNumFilter(s.payDurationDays, f.payDuration)) return false;
    return true;
  }
  // 品种周转（商品维度）列筛选匹配
  function itemNameText(t) { return (t.name + ' ' + (t.code || '') + ' ' + (t.spec || '') + ' ' + (t.fac || '')).toLowerCase(); }
  function itemMetricFilterActive(f) {
    return !!(String(f.stockZb || '').trim() || String(f.stockYq || '').trim() || String(f.stockMd || '').trim() || String(f.totalStock || '').trim() || String(f.sales7 || '').trim() || String(f.sales30 || '').trim() || String(f.avgAmt || '').trim() || String(f.salesAmt || '').trim() || String(f.days || '').trim() || String(f.sug7 || '').trim() || String(f.sug30 || '').trim());
  }
  function itemColsActive(f) {
    return !!(String(f.name || '').trim() || (f.owner && f.owner !== 'all') || itemMetricFilterActive(f));
  }
  function itemColsMatch(t, target, f) {
    if (String(f.name || '').trim() && !textIncludes(itemNameText(t), f.name)) return false;
    if (!matchOwnerFilter(t.owner, f.owner)) return false;
    if (!itemMetricFilterActive(f)) return true;
    var m = itemTurnMetrics(t, target);
    if (!matchNumFilter(m.stockZb, f.stockZb)) return false;
    if (!matchNumFilter(m.stockYq, f.stockYq)) return false;
    if (!matchNumFilter(m.stockMd, f.stockMd)) return false;
    if (!matchNumFilter(m.stock, f.totalStock)) return false;
    if (!matchNumFilter(m.s7, f.sales7)) return false;
    if (!matchNumFilter(m.s30, f.sales30)) return false;
    if (!matchNumFilter(m.amt ? round2(m.avgAmt / 10000) : null, f.avgAmt)) return false;
    if (!matchNumFilter(m.amt ? round2((m.amt.s || 0) / 10000) : null, f.salesAmt)) return false;
    if (!matchNumFilter(m.days, f.days)) return false;
    if (!matchNumFilter(m.sug7, f.sug7)) return false;
    if (!matchNumFilter(m.sug30, f.sug30)) return false;
    return true;
  }
  // 分门店品种明细列筛选匹配
  function storeDetailColsActive(f) {
    return !!(String(f.name || '').trim() || (f.owner && f.owner !== 'all') || String(f.stock || '').trim() || String(f.sales7 || '').trim() || String(f.sales30 || '').trim() || String(f.days || '').trim() || String(f.sug7 || '').trim() || String(f.sug30 || '').trim());
  }
  function storeRowColsMatch(r, target, f) {
    if (String(f.name || '').trim() && !textIncludes(r.name + ' ' + (r.code || '') + ' ' + (r.spec || '') + ' ' + (r.fac || ''), f.name)) return false;
    if (!matchOwnerFilter(r.owner, f.owner)) return false;
    var needM = !!(String(f.days || '').trim() || String(f.sug7 || '').trim() || String(f.sug30 || '').trim());
    var m = needM ? storeRowTurn(r, target) : null;
    if (!matchNumFilter(r.stock, f.stock)) return false;
    if (!matchNumFilter(r.sales7, f.sales7)) return false;
    if (!matchNumFilter(r.sales30, f.sales30)) return false;
    if (needM) {
      if (!matchNumFilter(m.days, f.days)) return false;
      if (!matchNumFilter(m.sug7, f.sug7)) return false;
      if (!matchNumFilter(m.sug30, f.sug30)) return false;
    }
    return true;
  }
  // 门店汇总列筛选匹配
  function storeSummaryColsMatch(r, f) {
    if (f.store && f.store !== 'all' && r.store !== f.store) return false;
    if (!matchNumFilter(r.skus, f.skus)) return false;
    if (!matchNumFilter(r.stock, f.stock)) return false;
    if (!matchNumFilter(r.s7, f.s7)) return false;
    if (!matchNumFilter(r.s30, f.s30)) return false;
    if (!matchNumFilter(r.days, f.days)) return false;
    if (!matchNumFilter(r.sug7, f.sug7)) return false;
    if (!matchNumFilter(r.sug30, f.sug30)) return false;
    return true;
  }

  var AI_SYSTEM_PROMPT = '你是一名服务医药商业公司（医药流通企业）的经营分析助理，擅长财务与经营指标解读。回答只基于用户提供的数据，不编造数字或外部信息，语言专业、简洁、可执行。使用简体中文输出。';

  var ICON_EMPTY = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20v-6"></path><path d="M10 20V8"></path><path d="M16 20v-9"></path><path d="M3 20h18"></path><path d="M5 7l5-4 4 3 5-4"></path></svg>';

  // ---------------- 运行时状态 ----------------
  var state = null;            // 业务数据
  var storage = { mode: 'memory', error: null };
  var ui = {
    view: 'dashboard',
    period: '',
    compare: 'mom',            // none | mom | yoy
    chartMetric: 'revenue',
    import: { text: '', plan: null, error: null, issues: [], result: null },
    suppliers: defaultSupplierUi(),
    turnover: defaultTurnUi(),
    ai: emptyAi(),
    saveStatus: { mode: 'idle', at: null, err: '' },
    capabilities: null,
    booted: false
  };
  var saveTimer = null;
  var importTimer = null;
  var toastTimer = null;

  function emptyAi() {
    return { loading: false, error: null, text: '', period: null, model: null, at: null, termination: null, truncated: null, usage: null };
  }

  // ---------------- 基础工具 ----------------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function getSdk() { return (typeof window !== 'undefined' && window.newmaxApp) ? window.newmaxApp : null; }
  function uid(prefix) { return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function normName(s) { return String(s == null ? '' : s).replace(/\s+/g, '').trim(); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function errMsg(e) {
    if (!e) return '未知错误';
    if (typeof e === 'string') return e;
    return e.message || String(e);
  }
  function formatTime(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function round2(v) { return Math.round(v * 100) / 100; }
  function round1(v) { return Math.round(v * 10) / 10; }
  function nonNegValue(v) { return (typeof v === 'number' && isFinite(v) && v >= 0) ? v : null; }
  function cloneMetric(m) {
    var o = { id: m.id, name: m.name, unit: m.unit, agg: m.agg, kind: m.kind, builtin: !!m.builtin };
    if (m.formula) o.formula = { num: m.formula.num, den: m.formula.den };
    return o;
  }

  // ---------------- 期间工具 ----------------
  function currentPeriod() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }
  function periodParts(p) {
    var a = String(p).split('-');
    return { y: Number(a[0]), m: Number(a[1]) };
  }
  function addMonths(p, delta) {
    var pp = periodParts(p);
    var d = new Date(pp.y, pp.m - 1 + delta, 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }
  function periodLabel(p) {
    if (!p) return '';
    var pp = periodParts(p);
    return pp.y + '年' + pp.m + '月';
  }
  function normalizePeriod(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(/\s+/g, '');
    if (!s) return null;
    s = s.replace(/月份?$/, '');
    var y, m, r;
    if ((r = s.match(/^(\d{4})[-/.年](\d{1,2})(?:[-/.]\d{1,2}日?)?$/))) {
      y = Number(r[1]); m = Number(r[2]);
    } else if ((r = s.match(/^(\d{4})(\d{2})$/))) {
      y = Number(r[1]); m = Number(r[2]);
    } else {
      return null;
    }
    if (!(y >= 1990 && y <= 2100) || !(m >= 1 && m <= 12)) return null;
    return y + '-' + pad2(m);
  }

  // ---------------- 数值解析与格式化 ----------------
  function parseImportNumber(raw) {
    if (raw == null) return { empty: true };
    var s = String(raw).trim();
    if (s === '' || s === '-' || s === '—' || s === '–' || s === '/' || s === 'N/A' || s === 'n/a' || s === 'null' || s === '无') return { empty: true };
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
    s = s.replace(/−/g, '-').replace(/[¥￥$,，\s]/g, '');
    if (s === '') return { empty: true };
    if (s.charAt(s.length - 1) === '%' || s.charAt(s.length - 1) === '％') s = s.slice(0, -1);
    if (!/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) return { error: true };
    var n = Number(s);
    if (!isFinite(n)) return { error: true };
    if (neg) n = -n;
    return { value: n };
  }
  function fmtNum(v, digits, minDigits) {
    if (v == null || !isFinite(v)) return '—';
    var d = (digits == null) ? 2 : digits;
    var m = (minDigits == null) ? 0 : Math.min(minDigits, d);
    return Number(v).toLocaleString('zh-CN', { minimumFractionDigits: m, maximumFractionDigits: d });
  }
  function fmtValue(v, metric) {
    if (v == null || !isFinite(v)) return '—';
    var fixed = !!(metric && (metric.unit === '%' || metric.unit === '万元'));
    var s = fixed ? fmtNum(v, 2, 2) : fmtNum(v, 2, 0);
    return (metric && metric.unit === '%') ? s + '%' : s;
  }
  function formatEditable(v) {
    if (v == null || !isFinite(v)) return '';
    return String(Math.round(v * 10000) / 10000);
  }
  function axisFmt(v, metric) {
    if (v == null || !isFinite(v)) return '—';
    if (metric && metric.unit === '%') return fmtNum(v, 1) + '%';
    if (metric && metric.unit === '万元' && Math.abs(v) >= 10000) return (v / 10000).toFixed(1) + '亿';
    return fmtNum(v, 0);
  }

  // ---------------- 数据模型 ----------------
  function defaultState() {
    var now = new Date().toISOString();
    return {
      version: 1,
      companies: [],
      metrics: BUILTIN_METRICS.map(cloneMetric),
      records: {},
      suppliers: [],
      turnItems: [],
      meta: { createdAt: now, updatedAt: now }
    };
  }
  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object') return defaultState();
    var companies = [];
    var seenC = {};
    (Array.isArray(raw.companies) ? raw.companies : []).forEach(function (c, i) {
      if (!c || c.id == null || !String(c.name || '').trim()) return;
      var id = String(c.id);
      if (seenC[id]) return;
      seenC[id] = true;
      var color = String(c.color || '');
      companies.push({
        id: id,
        name: String(c.name).trim(),
        color: /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : COLORS[i % COLORS.length]
      });
    });
    var metrics = BUILTIN_METRICS.map(cloneMetric);
    var seenM = {};
    metrics.forEach(function (m) { seenM[m.id] = true; });
    (Array.isArray(raw.metrics) ? raw.metrics : []).forEach(function (m) {
      if (!m || m.id == null || m.kind === 'derived') return;
      var id = String(m.id);
      if (seenM[id]) return;
      seenM[id] = true;
      metrics.push({
        id: id,
        name: String(m.name || '未命名指标').trim() || '未命名指标',
        unit: String(m.unit || ''),
        agg: m.agg === 'avg' ? 'avg' : 'sum',
        kind: 'input',
        builtin: false
      });
    });
    var inputIds = {};
    metrics.forEach(function (m) { if (m.kind === 'input') inputIds[m.id] = true; });
    var records = {};
    var rawRecs = (raw.records && typeof raw.records === 'object') ? raw.records : {};
    companies.forEach(function (c) {
      var cr = rawRecs[c.id];
      if (!cr || typeof cr !== 'object') return;
      var outC = {};
      Object.keys(cr).forEach(function (p) {
        if (!/^\d{4}-\d{2}$/.test(p)) return;
        var cell = cr[p];
        if (!cell || typeof cell !== 'object') return;
        var outP = {};
        Object.keys(cell).forEach(function (mid) {
          if (!inputIds[mid]) return;
          var v = cell[mid];
          if (typeof v === 'number' && isFinite(v)) outP[mid] = v;
        });
        if (Object.keys(outP).length) outC[p] = outP;
      });
      if (Object.keys(outC).length) records[c.id] = outC;
    });
    var meta = {
      createdAt: (raw.meta && raw.meta.createdAt) || new Date().toISOString(),
      updatedAt: (raw.meta && raw.meta.updatedAt) || new Date().toISOString()
    };
    if (raw.meta && typeof raw.meta.turnVersion === 'number') meta.turnVersion = raw.meta.turnVersion;
    if (raw.meta && raw.meta.importMeta && typeof raw.meta.importMeta === 'object' && raw.meta.importMeta.summary && Array.isArray(raw.meta.importMeta.stores)) {
      meta.importMeta = raw.meta.importMeta;
    }
    return {
      version: 1, companies: companies, metrics: metrics, records: records,
      suppliers: sanitizeSupplierList(raw.suppliers),
      turnItems: sanitizeTurnList(raw.turnItems),
      meta: meta
    };
  }
  function sanitizeSupplierList(raw) {
    var list = [];
    var seen = {};
    (Array.isArray(raw) ? raw : []).forEach(function (s) {
      if (!s || s.id == null || !String(s.name || '').trim()) return;
      var id = String(s.id);
      if (seen[id]) return;
      seen[id] = true;
      var pos = [];
      (Array.isArray(s.positions) ? s.positions : []).forEach(function (p) {
        var name = String(p || '').trim();
        if (SUPPLIER_POSITIONS.indexOf(name) >= 0 && pos.indexOf(name) < 0) pos.push(name);
      });
      list.push({
        id: id,
        name: String(s.name).trim(),
        owner: String(s.owner || '').trim(),
        arrivalDays: nonNegValue(s.arrivalDays),
        paymentDays: nonNegValue(s.paymentDays),
        docType: s.docType === undefined ? undefined : String(s.docType || '').trim(),
        payDurationDays: s.payDurationDays === undefined ? undefined : nonNegValue(s.payDurationDays),
        settlement: String(s.settlement || '').trim(),
        varietyCount: nonNegValue(s.varietyCount),
        amount: nonNegValue(s.amount),
        positions: pos,
        note: String(s.note || '').trim(),
        contractTerms: String(s.contractTerms || '').trim(),
        contractFile: String(s.contractFile || '').trim(),
        paymentBasis: s.paymentBasis === 'contract' ? 'contract' : (s.paymentBasis === 'estimate' ? 'estimate' : '')
      });
    });
    return list;
  }
  function sanitizeChannel(raw) {
    var c = (raw && typeof raw === 'object') ? raw : {};
    var s30 = nonNegValue(c.sales30);
    if (s30 == null) s30 = nonNegValue(c.sales);
    return {
      stock: nonNegValue(c.stock),
      sales7: nonNegValue(c.sales7),
      sales30: s30,
      days: nonNegValue(c.days)   // 旧版手填周转天数，仅兼容保留，不再参与计算
    };
  }
  // 金额口径：{ b: 期初库存金额, e: 期末库存金额, s: 周期销售金额, c: 销售周期天数 }
  function sanitizeAmt(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var b = nonNegValue(raw.b), e = nonNegValue(raw.e), s = nonNegValue(raw.s), c = nonNegValue(raw.c);
    if (b == null && e == null && s == null && c == null) return null;
    var cb = c != null && c > 0 ? c : 30;
    return { b: b || 0, e: e || 0, s: s || 0, c: cb };
  }
  function sanitizeTurnList(raw) {
    var list = [];
    var seen = {};
    (Array.isArray(raw) ? raw : []).forEach(function (t) {
      if (!t || t.id == null || !String(t.name || '').trim()) return;
      var id = String(t.id);
      if (seen[id]) return;
      seen[id] = true;
      var ch = (t.channels && typeof t.channels === 'object') ? t.channels : {};
      var details = [];
      (Array.isArray(t.storeDetails) ? t.storeDetails : []).forEach(function (d) {
        if (!d || !String(d.store || '').trim()) return;
        details.push({
          store: String(d.store).trim(),
          stock: nonNegValue(d.stock) || 0,
          // 门店库存 = 门店剩余可用（storeStock）+ 摇钱树表按「门店名称」归属到该门店的可售库存（yqStock）
          storeStock: (d.storeStock == null ? nonNegValue(d.stock) : nonNegValue(d.storeStock)) || 0,
          yqStock: nonNegValue(d.yqStock) || 0,
          sales7: nonNegValue(d.sales7) || 0,
          sales30: nonNegValue(d.sales30) || 0,
          eff7: nonNegValue(d.eff7),
          amt: sanitizeAmt(d.amt)
        });
      });
      list.push({
        id: id,
        code: String(t.code || '').trim(),
        src: String(t.src || 'manual').trim(),
        name: String(t.name).trim(),
        spec: String(t.spec || '').trim(),
        fac: String(t.fac || '').trim(),
        owner: String(t.owner || '').trim(),
        eff7: nonNegValue(t.eff7),
        channels: {
          zhongbao: sanitizeChannel(ch.zhongbao),
          yaoqianshu: sanitizeChannel(ch.yaoqianshu),
          store: sanitizeChannel(ch.store)
        },
        storeDetails: details,
        arrivalDays: nonNegValue(t.arrivalDays),
        amt: sanitizeAmt(t.amt)
      });
    });
    return list;
  }

  function getMetric(id) {
    if (!state) return null;
    for (var i = 0; i < state.metrics.length; i++) if (state.metrics[i].id === id) return state.metrics[i];
    return null;
  }
  function inputMetrics() { return state.metrics.filter(function (m) { return m.kind !== 'derived'; }); }
  function derivedMetrics() { return state.metrics.filter(function (m) { return m.kind === 'derived'; }); }
  function isSampleCompany(c) { return String(c.name || '').indexOf(SAMPLE_PREFIX) === 0; }
  function nextColor() {
    var counts = {};
    COLORS.forEach(function (c) { counts[c] = 0; });
    state.companies.forEach(function (c) { if (counts[c.color] != null) counts[c.color]++; });
    var best = COLORS[0];
    COLORS.forEach(function (c) { if (counts[c] < counts[best]) best = c; });
    return best;
  }
  function rawVal(companyId, period, metricId) {
    var cell = state.records[companyId] && state.records[companyId][period];
    if (!cell) return null;
    var v = cell[metricId];
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }
  function setRecord(companyId, period, metricId, value) {
    if (!state.records[companyId]) state.records[companyId] = {};
    if (value == null) {
      var cell = state.records[companyId][period];
      if (cell) {
        delete cell[metricId];
        if (!Object.keys(cell).length) delete state.records[companyId][period];
      }
      if (!Object.keys(state.records[companyId]).length) delete state.records[companyId];
      return;
    }
    if (!state.records[companyId][period]) state.records[companyId][period] = {};
    state.records[companyId][period][metricId] = value;
  }

  // ---------------- 汇总计算 ----------------
  function companyMetricValue(companyId, period, metric) {
    if (!metric) return null;
    if (metric.kind === 'derived') {
      if (!metric.formula) return null;
      var numM = getMetric(metric.formula.num);
      var denM = getMetric(metric.formula.den);
      if (!numM || !denM) return null;
      var a = rawVal(companyId, period, numM.id);
      var b = rawVal(companyId, period, denM.id);
      if (a == null || b == null || b === 0) return null;
      return (a / b) * 100;
    }
    return rawVal(companyId, period, metric.id);
  }
  function totalMetricValue(period, metric) {
    if (!metric) return null;
    if (metric.kind === 'derived') {
      if (!metric.formula) return null;
      var numM = getMetric(metric.formula.num);
      var denM = getMetric(metric.formula.den);
      if (!numM || !denM) return null;
      var num = 0, den = 0, hasNum = false, hasDen = false;
      state.companies.forEach(function (c) {
        var a = rawVal(c.id, period, numM.id);
        if (a != null) { num += a; hasNum = true; }
        var b = rawVal(c.id, period, denM.id);
        if (b != null) { den += b; hasDen = true; }
      });
      if (!hasNum || !hasDen || den === 0) return null;
      return (num / den) * 100;
    }
    var sum = 0, count = 0;
    state.companies.forEach(function (c) {
      var v = rawVal(c.id, period, metric.id);
      if (v != null) { sum += v; count++; }
    });
    if (!count) return null;
    return metric.agg === 'avg' ? sum / count : sum;
  }
  function compareValues(cur, base, metric) {
    if (cur == null || base == null) return null;
    var isRate = metric.kind === 'derived' || metric.unit === '%';
    if (isRate) return { kind: 'pp', delta: cur - base };
    if (base === 0) return { kind: 'na' };
    return { kind: 'pct', delta: ((cur - base) / Math.abs(base)) * 100 };
  }
  function deltaParts(cmp) {
    if (!cmp) return null;
    if (cmp.kind === 'na') return null;
    var d = cmp.delta;
    var abs = Math.abs(d);
    var rounded = Number(cmp.kind === 'pp' ? abs.toFixed(2) : abs.toFixed(1));
    var dir, sign;
    if (rounded === 0) { dir = 'flat'; sign = ''; }
    else { dir = d > 0 ? 'up' : 'down'; sign = d > 0 ? '+' : '-'; }
    var txt = cmp.kind === 'pp' ? sign + abs.toFixed(2) + 'pp' : sign + abs.toFixed(1) + '%';
    return { dir: dir, txt: txt, word: dir === 'up' ? '增长' : (dir === 'down' ? '下降' : '持平') };
  }
  function deltaHtml(cmp, longNa) {
    var p = deltaParts(cmp);
    if (!p) return '<span class="delta delta-na" title="无基期数据">—' + (longNa ? ' 无基期数据' : '') + '</span>';
    var arrow = p.dir === 'up' ? '▲' : (p.dir === 'down' ? '▼' : '–');
    return '<span class="delta delta-' + p.dir + '" title="' + escapeHtml(p.word + ' ' + p.txt) + '"><span class="delta-arrow" aria-hidden="true">' + arrow + '</span>' + escapeHtml(p.txt) + '</span>';
  }
  function cmpText(cmp) {
    var p = deltaParts(cmp);
    if (!p) return '—';
    return p.txt;
  }
  function aggLabel(m) {
    if (m.kind === 'derived') return '自动计算';
    return m.agg === 'avg' ? '简单平均' : '合计求和';
  }

  // ---------------- 数据概况 ----------------
  function hasAnyData() {
    for (var i = 0; i < state.companies.length; i++) {
      var recs = state.records[state.companies[i].id];
      if (!recs) continue;
      var keys = Object.keys(recs);
      for (var k = 0; k < keys.length; k++) {
        if (recs[keys[k]] && Object.keys(recs[keys[k]]).length) return true;
      }
    }
    return false;
  }
  function periodHasData(p) {
    if (!p) return false;
    for (var i = 0; i < state.companies.length; i++) {
      var rec = state.records[state.companies[i].id] && state.records[state.companies[i].id][p];
      if (rec && Object.keys(rec).length) return true;
    }
    return false;
  }
  function allPeriods() {
    var set = {};
    state.companies.forEach(function (c) {
      var recs = state.records[c.id];
      if (!recs) return;
      Object.keys(recs).forEach(function (p) { set[p] = true; });
    });
    return Object.keys(set).sort();
  }
  function latestDataPeriod() {
    var list = allPeriods();
    return list.length ? list[list.length - 1] : null;
  }
  function countCompanyValues(companyId) {
    var recs = state.records[companyId] || {};
    var n = 0;
    Object.keys(recs).forEach(function (p) { n += Object.keys(recs[p] || {}).length; });
    return n;
  }
  function countValues() {
    var n = 0;
    state.companies.forEach(function (c) { n += countCompanyValues(c.id); });
    return n;
  }
  function countMetricValues(metricId) {
    var n = 0;
    state.companies.forEach(function (c) {
      var recs = state.records[c.id] || {};
      Object.keys(recs).forEach(function (p) {
        if (recs[p] && typeof recs[p][metricId] === 'number') n++;
      });
    });
    return n;
  }

  // ---------------- 持久化 ----------------
  async function loadState() {
    var sdk = getSdk();
    var raw = null;
    var loadError = null;
    storage = { mode: 'memory', error: null };
    if (sdk && sdk.data && typeof sdk.data.get === 'function') {
      try {
        raw = await sdk.data.get(STORE_KEY);
        storage = { mode: 'sdk', error: null };
      } catch (e) {
        storage = { mode: 'memory', error: '读取本地数据失败：' + errMsg(e) };
        loadError = storage.error;
      }
    } else {
      try {
        var txt = window.localStorage ? window.localStorage.getItem(STORE_KEY) : null;
        if (txt) raw = JSON.parse(txt);
        storage = { mode: 'local', error: null };
      } catch (e) {
        storage = { mode: 'memory', error: '读取浏览器本地存储失败：' + errMsg(e) };
        loadError = storage.error;
      }
    }
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e2) { raw = null; loadError = '本地数据格式异常，已按空数据启动'; }
    }
    state = sanitizeState(raw);
    if (loadError) ui.saveStatus = { mode: 'error', at: null, err: loadError };
  }

  function setSaveStatus(mode, err) {
    ui.saveStatus = { mode: mode, at: Date.now(), err: err || '' };
    var badge = document.getElementById('saveBadge');
    if (badge) {
      badge.classList.toggle('saving', mode === 'saving');
      badge.classList.toggle('error', mode === 'error');
      if (mode === 'saved') { badge.textContent = '已保存到本机 · ' + formatTime(Date.now()); badge.title = ''; }
      else if (mode === 'saving') { badge.textContent = '正在保存…'; badge.title = ''; }
      else if (mode === 'error') { badge.textContent = '保存失败'; badge.title = err || ''; }
      else { badge.textContent = '本地存储 · 自动保存'; badge.title = ''; }
    }
    var es = document.getElementById('entrySaveState');
    if (es) {
      es.classList.toggle('error', mode === 'error');
      es.textContent = saveStateText();
    }
  }
  function saveStateText() {
    var s = ui.saveStatus;
    if (s.mode === 'error') return '保存失败：' + s.err + '（数据仍在当前页面，修改任意值可重试保存）';
    if (s.mode === 'saving') return '正在保存…';
    if (s.mode === 'saved') return '已自动保存到本机 · ' + formatTime(s.at);
    return '修改后自动保存到本机';
  }
  function scheduleSave() {
    state.meta.updatedAt = new Date().toISOString();
    setSaveStatus('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { flushSave(); }, 400);
  }
  async function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      if (storage.mode === 'sdk') {
        await getSdk().data.set(STORE_KEY, state);
      } else if (storage.mode === 'local') {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
      } else {
        throw new Error(storage.error || '本地存储不可用');
      }
      storage.error = null;
      setSaveStatus('saved');
      return true;
    } catch (e) {
      storage.error = errMsg(e);
      setSaveStatus('error', errMsg(e));
      return false;
    }
  }

  // ---------------- 顶栏 / 品牌 / 能力 ----------------
  async function initBrand() {
    var sdk = getSdk();
    var apply = function (b) {
      if (!b) return;
      var name = (b.name && String(b.name).trim()) ? String(b.name).trim() : '医药商业公司指标汇总';
      var bn = document.getElementById('brandName');
      if (bn) bn.textContent = name;
      document.title = name;
      var img = document.getElementById('brandIcon');
      var mark = document.getElementById('brandMark');
      if (b.iconUrl && img && mark) {
        img.src = b.iconUrl;
        img.hidden = false;
        mark.hidden = true;
        img.alt = name;
      }
    };
    if (sdk && sdk.app && typeof sdk.app.getBootstrap === 'function') {
      try { apply(await sdk.app.getBootstrap()); } catch (e) { /* 使用默认品牌 */ }
      if (typeof sdk.app.onChanged === 'function') {
        try { sdk.app.onChanged(function (b) { apply(b); }); } catch (e) { /* ignore */ }
      }
    }
  }
  async function refreshCapabilities() {
    var sdk = getSdk();
    ui.capabilities = null;
    try {
      if (sdk && sdk.capabilities && typeof sdk.capabilities.inspect === 'function') {
        var rep = await sdk.capabilities.inspect();
        if (rep && rep.version === 'host-capabilities-v1' && Array.isArray(rep.capabilities)) {
          ui.capabilities = rep.capabilities;
        }
      }
    } catch (e) {
      ui.capabilities = null;
    }
  }
  function capabilityOf(id) {
    if (!ui.capabilities) return null;
    for (var i = 0; i < ui.capabilities.length; i++) if (ui.capabilities[i].id === id) return ui.capabilities[i];
    return null;
  }

  // ---------------- Toast / 确认框 ----------------
  function toast(msg, kind) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.dataset.kind = kind || 'info';
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3400);
  }
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var dlg = document.getElementById('confirmDialog');
      if (!dlg || typeof dlg.showModal !== 'function') {
        resolve(window.confirm(opts.message || opts.title || '确认？'));
        return;
      }
      var titleEl = document.getElementById('confirmTitle');
      var msgEl = document.getElementById('confirmMessage');
      var okBtn = document.getElementById('confirmOk');
      var cancelBtn = document.getElementById('confirmCancel');
      titleEl.textContent = opts.title || '确认';
      msgEl.textContent = opts.message || '';
      okBtn.textContent = opts.confirmLabel || '确认';
      okBtn.className = 'btn ' + (opts.danger ? 'btn-danger-solid' : 'btn-primary');
      cancelBtn.textContent = opts.cancelLabel || '取消';
      var done = function (val) {
        dlg.removeEventListener('close', onClose);
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        dlg.oncancel = null;
        resolve(val);
      };
      var onClose = function () { done(dlg.returnValue === 'ok'); };
      okBtn.onclick = function () { dlg.returnValue = 'ok'; dlg.close('ok'); };
      cancelBtn.onclick = function () { dlg.returnValue = 'cancel'; dlg.close('cancel'); };
      dlg.oncancel = function () { dlg.returnValue = 'cancel'; };
      dlg.addEventListener('close', onClose);
      dlg.returnValue = 'cancel';
      dlg.showModal();
      cancelBtn.focus();
    });
  }

  // ---------------- 看板原始数据（《看板数据.xlsx》聚合种子） ----------------
  function kanbanSeed() {
    var s = (typeof window !== 'undefined') ? window.KANBAN_SEED : null;
    if (!s || typeof s !== 'object' || !Array.isArray(s.suppliers) || !Array.isArray(s.turnItems)) return null;
    return s;
  }
  // 当前生效的看板数据元信息：优先使用用户导入的表格元信息，其次内置种子
  function activeSeedMeta() {
    if (state && state.meta && state.meta.importMeta && typeof state.meta.importMeta === 'object' && state.meta.importMeta.summary) return state.meta.importMeta;
    var seed = kanbanSeed();
    return (seed && seed.meta && typeof seed.meta === 'object') ? seed.meta : null;
  }
  function seedNoteHtml(kind) {
    var m = activeSeedMeta();
    if (!m) return '';
    var sm = m.summary || {};
    var ct = (m.contracts && typeof m.contracts === 'object') ? m.contracts : {};
    var ownerSkipRows = (typeof m.ownerSkippedRows === 'number') ? m.ownerSkippedRows : (typeof sm.ownerSkippedRows === 'number' ? sm.ownerSkippedRows : 0);
    var ownerSkipNote = '对码表中睿择编码（B 列）为空的行不计负责人' + (ownerSkipRows > 0 ? '（当前 ' + fmtNum(ownerSkipRows, 0, 0) + ' 行）' : '');
    var payNote = (kind === 'suppliers' && (m.paymentSheet || sm.sup_withDocType))
      ? '<li><strong>单据类型 / 供应商付款时长：</strong>取自「' + escapeHtml(m.paymentSource || '妙答原始数据.xlsx') + '」的「付款时长」表（' + fmtNum(sm.pay_duration_rows || 0, 0, 0) + ' 条单据，其中已支付 ' + fmtNum(sm.pay_duration_paidRows || 0, 0, 0) + ' 条），按「收款方」匹配供应商（' + fmtNum(sm.sup_withDocType || 0, 0, 0) + ' / ' + fmtNum(sm.suppliers || 0, 0, 0) + ' 家有单据）：<strong>单据类型</strong>取该供应商最新一张单据（按「首次提单日期」，同日按单据编号）的「单据类型」；<strong>供应商付款时长</strong> = 该供应商所有已支付单据（「支付日期」有值）的（支付日期 − 首次提单日期）时间差换算为天的平均值，保留 1 位小数；无单据或只有未支付单据时显示「—」，可在「编辑」中维护。</li>'
      : '';
    var items;
    if (kind === 'suppliers') {
      items =
        '<li><strong>数据来源：</strong>《' + escapeHtml(m.source || '看板数据.xlsx') + '》的「采购 入库日期」（' + escapeHtml(m.purchaseRange || '') + '）与「供应商情况」工作表，按采购入库表的「供货单位」汇总为 ' + fmtNum(sm.suppliers || 0, 0, 0) + ' 家（其中 ' + fmtNum((sm.suppliers || 0) - (sm.sup_withArrival || 0), 0, 0) + ' 家仅见于供应商情况表、未发生购进）。</li>' +
        '<li><strong>负责人（采购负责人）：</strong>取自对码表「' + escapeHtml(m.ownerSheet || '对码关系 / 中宝睿择对码表和负责人') + '」的「采购负责人」，按「供货单位」匹配供应商名称（' + ownerSkipNote + '）：' + fmtNum(sm.sup_withOwner || 0, 0, 0) + ' / ' + fmtNum(sm.suppliers || 0, 0, 0) + ' 家供应商有负责人（同一供应商对应多个负责人时合并显示），其余留空，可在「编辑」中维护。</li>' +
        payNote +
        '<li><strong>报货在途天数：</strong>「购进 · 正式」单据的 制单日期（视为品种入库日期）− 采购订单日期 的平均天数，保留 1 位小数；没有购进单据时留空。</li>' +
        '<li><strong>规模：</strong>「购进 · 正式」单据的品种数量（按商品编码去重）与含税金额合计（万元）。</li>' +
        (ct.matchedSuppliers
          ? '<li><strong>付款条款（上游合同）：</strong>逐份识别《' + escapeHtml(ct.source || '上游合同（双方盖章）') + '》' + fmtNum(ct.contractCount || 0, 0, 0) + ' 份合同并人工核对勾选项与手写天数（' + escapeHtml(ct.updatedAt || '') + ' 更新）：' + fmtNum(ct.matchedSuppliers || 0, 0, 0) + ' 家供应商匹配到合同，其中 ' + fmtNum(ct.byContract || 0, 0, 0) + ' 家由合同明确账期（付款周期标「合同」）；其余沿用「供应商情况」表按结算方式估算（月结、账期30天 → 30 天；电汇承兑 60天 → 60 天；货到付款、预付款 → 0 天），标「估算」。</li>' +
            (ct.rules && ct.rules.length ? '<li><strong>合同折算规则：</strong>' + ct.rules.map(escapeHtml).join(' ') + '</li>' : '') +
            '<li><strong>合同条款 / 文件：</strong>悬停「付款周期」「结算方式」可看合同条款原文要点；「付款依据 / 备注」列显示对应合同文件；完整条款可在「编辑」或导出的 CSV 中查看。</li>'
          : '<li><strong>结算方式 / 付款周期：</strong>取自「供应商情况」表；付款周期按结算方式估算（月结、账期30天 → 30 天；电汇承兑 60天 → 60 天；货到付款、预付款 → 0 天），可在编辑中修正。</li>') +
        '<li><strong>定位：</strong>按名称与供货厂家关系自动初判——供货商品的生产厂家即本供应商 → 药企；名称含九州通、英特、华东医药、阿里健康、华润、国药等 → 大流通；其余 → 批发；贴牌、乐药无数据依据，留待手工标注。</li>';
    } else {
      var storeNames = (Array.isArray(m.stores) ? m.stores : []);
      var storeCount = storeNames.length || 10;
      var amtSourceCur = m.amountSource || sm.turn_amtSource || '';
      var amtColsCur = (m.amountCols && typeof m.amountCols === 'object') ? m.amountCols : {};
      var amtColNames = [];
      [['b', '期初库存金额'], ['e', '期末库存金额'], ['s', '周期销售金额'], ['c', '销售周期天数']].forEach(function (kv) {
        if (amtColsCur[kv[0]]) amtColNames.push('「' + escapeHtml(amtColsCur[kv[0]]) + '」');
      });
      var amtWith = sm.turn_withAmt || 0;
      var amtNote;
      if (amtSourceCur === 'table') {
        amtNote = '当前数据取表格金额列' + (amtColNames.length ? '：' + amtColNames.join('、') : '（「日销售数据」表新增的 期初库存金额、期末库存金额、周期销售金额、销售周期天数）') +
          '，取 10 家药房「发货渠道 = 汇总」行（汇总行缺失时用 仓库 + 门店 行之和）；商品维度为 10 家药房合计，分门店明细 / 门店汇总按对应门店取值。有金额数据的商品 ' + fmtNum(amtWith, 0, 0) + ' 个。';
      } else {
        amtNote = '当前数据未含金额列，已按成本价（进价）折算：期末库存金额 = 库存 × 进价、期初库存金额 = 期末库存金额、周期销售金额 = 30 天销量 × 进价、销售周期天数 = 30；进价依次取中宝库存「最近进价」→ 采购表最近一笔「购进 · 正式」含税单价 → 摇钱树「上次补货价格」（或 库存金额 ÷ 可售库存）。已折算 ' + fmtNum(amtWith, 0, 0) + ' 个商品，其余 ' + fmtNum(Math.max(0, (sm.turnItems || 0) - amtWith), 0, 0) + ' 个商品缺进价，周转显示「—」；导入含「期初库存金额、期末库存金额、周期销售金额、销售周期天数」列的表格后按表格金额计算。';
      }
      items =
        '<li><strong>库存来源：</strong>共 ' + fmtNum(sm.turnItems || 0, 0, 0) + ' 个商品——中宝 = 「' + escapeHtml(sm.zbSheet || '中宝库存') + '」表按商品编码（中宝编码）取的「业务库存」；摇钱树 = 「摇钱树库存」表按乐药编码汇总各合作仓的「可售库存」（合计 ' + fmtNum(sm.turn_yqStock || 0, 0, 0) + '），并按该表「门店名称」列归属到对应药房门店（已归属 ' + fmtNum(sm.turn_yqInStore || 0, 0, 0) + '）；门店 = 「日销售数据」表「发货渠道 = 门店」、且门店属于下列 ' + fmtNum(storeCount, 0, 0) + ' 家药房的「库存（仓库/门店剩余可用库存）」（合计 ' + fmtNum(sm.turn_storeStock || 0, 0, 0) + '）。<strong>总库存 = 中宝业务库存 + 摇钱树可售库存 + 门店剩余可用库存</strong>（商品维度各渠道分列，不重复计）。</li>' +
        '<li><strong>门店库存（分门店品种明细 / 门店汇总）：</strong><strong>门店库存 = 该门店「发货渠道 = 门店」剩余可用库存 + 摇钱树表「门店名称」归属到该门店的「可售库存」</strong>（分门店明细门店库存合计 ' + fmtNum(sm.turn_storeDetailStock || 0, 0, 0) + ' = 门店剩余可用 ' + fmtNum(sm.turn_storeStock || 0, 0, 0) + ' + 摇钱树可售 ' + fmtNum(sm.turn_yqInStore || 0, 0, 0) + '；不含中宝；中宝 + 门店库存合计 = 总库存）。分门店明细与导出中用「其中门店剩余可用」「其中摇钱树可售」分别记录两部分（悬停「门店库存」看拆分）；摇钱树表「门店名称」为 ' + fmtNum(sm.turn_yqStoreSeen || 0, 0, 0) + ' 家药房（其余药房无摇钱树库存），未归属到 10 家药房的摇钱树库存为 ' + fmtNum(sm.turn_yqOtherStock || 0, 0, 0) + '。</li>' +
        '<li><strong>药房范围（' + fmtNum(storeCount, 0, 0) + ' 家）：</strong>' + (storeNames.length ? storeNames.map(escapeHtml).join('、') : '山东、沈阳、广州佑安、重庆、厦门、金华、苏州、北京、长沙、遵义定惠/佑安药房') + '；其它门店（含虚拟门店、外采专用、VIP 店等）不计入。</li>' +
        '<li><strong>销量：</strong>取上述 ' + fmtNum(storeCount, 0, 0) + ' 家药房「发货渠道 = 汇总」行（= 仓库 + 门店，即每个门店的销量汇总；同门店同商品另有 仓库 / 门店 两行）的两列：「安全库存(近7天销量)」= 最近 7 天（' + escapeHtml(m.sales7Range || '') + '）每日销量之和（合计 ' + fmtNum(sm.turn_sales7 || 0, 0, 0) + '）；「安全库存(近30天销量)」= 近 30 天销量（真正的 30 天窗口，合计 ' + fmtNum(sm.turn_sales30 || 0, 0, 0) + '；表内日期列 ' + escapeHtml(m.salesRange || '') + ' 起点晚于 30 天窗口，比 30 天列少数天）。门店剩余可用库存取「发货渠道 = 门店」的「库存（仓库/门店剩余可用库存）」。摇钱树表自带的近 7 天 / 近 30 天销量不计入。</li>' +
        '<li><strong>周转天数（金额口径）：</strong>（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数。' + amtNote + '合计 / KPI / 门店汇总的周转天数按销售金额日均加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）；无周期销售金额或未取得金额数据时不计算（显示「—」）。</li>' +
        '<li><strong>补货建议：</strong>max(0, ⌈目标库存天数 × 日均销量 − 库存⌉)：按 7 天口径的日均 = 7 天有效日均（7 天销量 ÷ 有效天数），按 30 天口径的日均 = 30 天销量 ÷ 30；目标库存天数可在页面调整（默认 ' + fmtNum(m.targetDays || sm.turn_targetDays || 30, 0, 0) + ' 天）。商品维度用总库存与 10 家门店合计销量，分门店明细用该门店库存（= 该门店剩余可用库存 + 摇钱树表「门店名称」归属到该门店的可售库存）与门店销量（门店有效天数 = 该门店该商品最近 7 天有销量的天数）。</li>' +
        '<li><strong>商品匹配：</strong>中宝库存按中宝编码、摇钱树按乐药编码（其次「本公司商品编码」= 中宝编码）匹配日销售商品；匹配不到日销售的中宝/摇钱树商品单独成行；同一编码对应多个商品时归入 10 家门店销量最大的商品，不重复计库存。</li>' +
        '<li><strong>负责人（采购负责人）：</strong>取自对码表（「' + escapeHtml(m.ownerSheet || '对码关系 / 中宝睿择对码表和负责人') + '」）的「采购负责人」，按 睿择编码 → 中宝编码 → 乐药编码 匹配商品，' + ownerSkipNote + '：' + fmtNum(sm.turn_withOwner || 0, 0, 0) + ' / ' + fmtNum(sm.turnItems || 0, 0, 0) + ' 个商品有负责人（含中宝独立品种）；未收录的商品显示「—」，可在商品「编辑」中维护。</li>' +
        '<li><strong>分门店品种明细 / 门店汇总：</strong>由上述 ' + fmtNum(storeCount, 0, 0) + ' 家药房「发货渠道 = 门店」、有库存或销量的门店 × 商品组合展开，并合入「摇钱树库存」表按「门店名称」归属到该门店的可售库存（<strong>门店库存 = 门店剩余可用 + 摇钱树可售</strong>）；摇钱树可售库存归属到对应商品后，若该门店原本没有该商品的日销售记录，则新增一条门店 × 商品明细（门店库存 = 摇钱树可售，销量为 0）；门店剩余可用库存负值按 0 计。</li>';
    }
    if (m.importedAt) {
      items = '<li><strong>表格导入：</strong>本数据由「' + escapeHtml(m.source || '') + '」在本机解析并按看板口径重新计算（不上传网络），覆盖了当时的供应商与品种周转；可在「供应商管理」「品种周转」或「设置」中重新导入更新后的表格。</li>' + items;
    }
    var stamp = '';
    if (m.importedAt) {
      var idt = new Date(m.importedAt);
      if (!isNaN(idt.getTime())) stamp = '导入于 ' + idt.getFullYear() + '-' + pad2(idt.getMonth() + 1) + '-' + pad2(idt.getDate()) + ' ' + pad2(idt.getHours()) + ':' + pad2(idt.getMinutes());
    }
    if (!stamp) stamp = '生成于 ' + (m.generatedAt || '');
    return '<details class="method-note">' +
      '<summary>数据来源与统计口径 · ' + escapeHtml(m.source || '看板数据.xlsx') + '（' + escapeHtml(stamp) + '）</summary>' +
      '<ul class="method-list">' + items + '</ul>' +
    '</details>';
  }
  async function loadKanbanData() {
    var seed = kanbanSeed();
    if (!seed) { toast('未找到看板数据文件（src/kanban-seed.js）', 'error'); return; }
    var hasAny = state.suppliers.length > 0 || state.turnItems.length > 0;
    var ct = (seed.meta && seed.meta.contracts) || {};
    var msg = '将载入《' + (seed.meta && seed.meta.source ? seed.meta.source : '看板数据.xlsx') + '》的聚合结果：' + seed.suppliers.length + ' 家供应商（其中 ' + (ct.matchedSuppliers || 0) + ' 家含上游合同付款条款）、' + seed.turnItems.length + ' 个商品周转记录（10 家药房门店口径：中宝业务库存 + 摇钱树可售库存 + 门店剩余可用库存；摇钱树可售库存按门店名称并入分门店明细与门店汇总的门店库存，含 7 天/30 天销量与分门店明细）。';
    if (hasAny) msg += '\n当前已有的 ' + state.suppliers.length + ' 家供应商与 ' + state.turnItems.length + ' 个品种周转记录（含手工修改与示例）将被覆盖；公司指标数据不受影响。';
    if (state.meta && state.meta.importMeta) msg += '\n当前正在使用导入的表格「' + (state.meta.importMeta.source || '') + '」，载入后将恢复为内置的《' + (seed.meta && seed.meta.source ? seed.meta.source : '看板数据.xlsx') + '》聚合结果。';
    var ok = await confirmDialog({
      title: '载入看板原始数据',
      message: msg,
      confirmLabel: hasAny ? '覆盖并载入' : '载入看板数据',
      danger: hasAny
    });
    if (!ok) return;
    state.suppliers = sanitizeSupplierList(JSON.parse(JSON.stringify(seed.suppliers)));
    state.turnItems = sanitizeTurnList(JSON.parse(JSON.stringify(seed.turnItems)));
    if (seed.meta && typeof seed.meta.turnVersion === 'number') {
      state.meta = state.meta || {};
      state.meta.turnVersion = seed.meta.turnVersion;
    }
    if (state.meta) delete state.meta.importMeta;
    ui.suppliers = defaultSupplierUi();
    ui.turnover = defaultTurnUi();
    await flushSave();
    toast('已载入看板原始数据：' + state.suppliers.length + ' 家供应商、' + state.turnItems.length + ' 个商品');
    renderCurrentView();
    updateSampleBanner();
  }

  // ---------------- 导入看板表格（.xlsx，本机解析；与内置种子同口径） ----------------
  var kanbanImportBusy = false;
  function contractTermsFromSeed() {
    var seed = kanbanSeed();
    var terms = {};
    if (seed && seed.meta && Array.isArray(seed.suppliers)) {
      seed.suppliers.forEach(function (s) {
        if (!s || !s.name) return;
        if (!s.contractFile && !s.contractTerms && s.paymentBasis !== 'contract') return;
        terms[s.name] = {
          settlement: s.settlement || '',
          paymentDays: (s.paymentBasis === 'contract' && typeof s.paymentDays === 'number') ? s.paymentDays : null,
          contract: s.contractTerms || '',
          files: s.contractFile ? String(s.contractFile).split('；').filter(function (x) { return !!x; }) : []
        };
      });
    }
    return { terms: terms, meta: (seed && seed.meta && seed.meta.contracts) || {} };
  }
  function openKanbanXlsxPicker() {
    if (kanbanImportBusy) { toast('正在解析表格，请稍候…'); return; }
    var inp = document.getElementById('kanbanXlsxInput');
    if (!inp) { toast('未找到文件选择控件，请刷新应用后重试', 'error'); return; }
    inp.value = '';
    inp.click();
  }
  function kanbanImportSummaryText(res) {
    var sm = res.meta.summary || {};
    var lines = [];
    if (res.meta.suppliersCarried) {
      lines.push('已解析「' + (res.meta.source || '表格') + '」：表格未含「采购 入库日期」「供应商情况」工作表（如《妙答原始数据.xlsx》），沿用当前 ' + res.suppliers.length + ' 家供应商档案（负责人按对码表更新）；' + res.turnItems.length + ' 个商品周转记录。');
    } else {
      lines.push('已解析「' + (res.meta.source || '表格') + '」：' + res.suppliers.length + ' 家供应商（其中 ' + fmtNum(sm.sup_withContract || 0, 0, 0) + ' 家由上游合同明确账期）、' + res.turnItems.length + ' 个商品周转记录。');
    }
    lines.push('库存：中宝 ' + fmtNum(sm.turn_zbStock || 0, 0, 0) + ' + 摇钱树 ' + fmtNum(sm.turn_yqStock || 0, 0, 0) + ' + 门店剩余可用 ' + fmtNum(sm.turn_storeStock || 0, 0, 0) + ' = 总库存 ' + fmtNum(sm.turn_totalStock || 0, 0, 0) + '；分门店明细 ' + fmtNum(sm.turn_storeSkuRows || 0, 0, 0) + ' 条（门店库存 ' + fmtNum(sm.turn_storeDetailStock || 0, 0, 0) + '，其中摇钱树 ' + fmtNum(sm.turn_yqInStore || 0, 0, 0) + '）。');
    var prTxt = String(res.meta.purchaseRange || '').trim();
    lines.push('销量：7 天 ' + fmtNum(sm.turn_sales7 || 0, 0, 0) + '（' + (res.meta.sales7Range || '—') + '），30 天 ' + fmtNum(sm.turn_sales30 || 0, 0, 0) + (prTxt && prTxt !== '~' ? '；采购期间 ' + prTxt : '；未含采购入库表') + '；识别到 ' + fmtNum(sm.matchedStores || 0, 0, 0) + ' 家指定药房。');
    var skipRows = (typeof res.meta.ownerSkippedRows === 'number') ? res.meta.ownerSkippedRows : (sm.ownerSkippedRows || 0);
    lines.push('负责人：供应商 ' + fmtNum(sm.sup_withOwner || 0, 0, 0) + ' / ' + res.suppliers.length + ' 家有负责人，商品 ' + fmtNum(sm.turn_withOwner || 0, 0, 0) + ' / ' + res.turnItems.length + ' 个有负责人（来自对码表「采购负责人」' + (skipRows > 0 ? '；对码表中睿择编码（B 列）为空的行不计负责人，共 ' + fmtNum(skipRows, 0, 0) + ' 行' : '') + '）。');
    if (res.meta.paymentSheet || sm.sup_withDocType) {
      lines.push('单据类型 / 供应商付款时长：取自「付款时长」表（' + fmtNum(sm.pay_duration_rows || 0, 0, 0) + ' 条单据，已支付 ' + fmtNum(sm.pay_duration_paidRows || 0, 0, 0) + ' 条），' + fmtNum(sm.sup_withDocType || 0, 0, 0) + ' / ' + res.suppliers.length + ' 家有单据类型，' + fmtNum(sm.sup_withPayDuration || 0, 0, 0) + ' 家有付款时长（已支付单据的 支付日期 − 首次提单日期 平均天数）。');
    } else {
      var payKept = res.suppliers.filter(function (s) { return s.docType || s.payDurationDays != null; }).length;
      lines.push('单据类型 / 供应商付款时长：表格未含「付款时长」工作表，沿用当前 ' + payKept + ' 家供应商已有的值。');
    }
    var amtSrc = res.meta.amountSource || sm.turn_amtSource || 'cost';
    if (amtSrc === 'table') {
      var ac = res.meta.amountCols || {};
      var cn = [ac.b, ac.e, ac.s, ac.c].filter(function (x) { return !!x; });
      lines.push('周转（金额口径）：识别到金额列' + (cn.length ? '「' + cn.join('」「') + '」' : '') + '，' + fmtNum(sm.turn_withAmt || 0, 0, 0) + ' 个商品有金额数据；周转天数（按销售金额日均加权）' + fmtDays(sm.turn_daysAmt) + ' 天。');
    } else {
      lines.push('周转（金额口径）：表格未含金额列（期初库存金额、期末库存金额、周期销售金额、销售周期天数），已按成本价（进价）折算 ' + fmtNum(sm.turn_withAmt || 0, 0, 0) + ' / ' + fmtNum(sm.turnItems || 0, 0, 0) + ' 个商品（其余缺进价显示「—」）；周转天数（按销售金额日均加权）' + fmtDays(sm.turn_daysAmt) + ' 天。');
    }
    if (sm.turn_yqOtherStock > 0) lines.push('注意：有 ' + fmtNum(sm.turn_yqOtherStock, 0, 0) + ' 件摇钱树可售库存的门店名称不属于 10 家药房，未归入分门店明细（仍计入摇钱树库存合计）。');
    return lines.join('\n');
  }
  async function handleKanbanXlsxFile(file) {
    if (!file) return;
    if (kanbanImportBusy) { toast('正在解析表格，请稍候…'); return; }
    if (!/\.xlsx$/i.test(file.name || '')) { toast('请选择 .xlsx 格式的看板表格（如《看板数据.xlsx》）', 'error'); return; }
    if (typeof window.KanbanImport === 'undefined' || typeof window.KanbanImport.build !== 'function') { toast('表格解析模块（kanban-import.js）未加载，请刷新应用后重试', 'error'); return; }
    kanbanImportBusy = true;
    toast('正在本机解析「' + file.name + '」，表格较大时需等待几秒…');
    try {
      await new Promise(function (r) { setTimeout(r, 50); });
      var buf = await file.arrayBuffer();
      var ct = contractTermsFromSeed();
      var res = await window.KanbanImport.build(buf, { fileName: file.name, contracts: ct.terms, contractsMeta: ct.meta, existingSuppliers: state.suppliers });
      var sm = res.meta.summary || {};
      var hasAny = state.suppliers.length > 0 || state.turnItems.length > 0;
      var msg = kanbanImportSummaryText(res);
      if (res.meta.suppliersCarried) {
        msg += '\n当前已有的 ' + state.turnItems.length + ' 个品种周转记录（含手工修改与示例）将被覆盖；供应商档案沿用当前 ' + res.suppliers.length + ' 家（仅按对码表更新负责人）；公司指标数据不受影响。';
      } else if (hasAny) {
        msg += '\n当前已有的 ' + state.suppliers.length + ' 家供应商与 ' + state.turnItems.length + ' 个品种周转记录（含手工修改与示例）将被覆盖；公司指标数据不受影响。';
      }
      var ok = await confirmDialog({
        title: '导入看板表格',
        message: msg,
        confirmLabel: hasAny ? '覆盖并导入' : '确认导入',
        danger: hasAny
      });
      if (!ok) { toast('已取消导入，现有数据未变'); return; }
      state.suppliers = sanitizeSupplierList(JSON.parse(JSON.stringify(res.suppliers)));
      state.turnItems = sanitizeTurnList(JSON.parse(JSON.stringify(res.turnItems)));
      state.meta = state.meta || {};
      state.meta.turnVersion = res.meta.turnVersion;
      state.meta.importMeta = res.meta;
      ui.suppliers = defaultSupplierUi();
      ui.turnover = defaultTurnUi();
      await flushSave();
      toast('已导入「' + file.name + '」：' + state.suppliers.length + ' 家供应商、' + state.turnItems.length + ' 个商品');
      renderCurrentView();
      updateSampleBanner();
    } catch (err) {
      if (window.console && console.error) console.error(err);
      toast('导入失败：' + (err && err.message ? err.message : String(err)), 'error');
    } finally {
      kanbanImportBusy = false;
    }
  }

  // 一次性迁移：旧版种子载入的看板供应商（没有付款依据字段）自动补齐上游合同付款条款；
  // 仅当供应商全部来自看板种子（kb_s_ 开头）且尚未包含付款依据字段时执行，不影响手工新增的数据。
  function migrateContractTerms() {
    var seed = kanbanSeed();
    if (!seed || !state.suppliers.length) return 0;
    var allKb = state.suppliers.every(function (s) { return String(s.id).indexOf('kb_s_') === 0; });
    if (!allKb) return 0;
    if (!state.suppliers.some(function (s) { return !s.paymentBasis; })) return 0;
    var byId = {};
    seed.suppliers.forEach(function (x) { byId[x.id] = x; });
    var changed = 0;
    state.suppliers = state.suppliers.map(function (s) {
      var ss = byId[s.id];
      if (!ss || s.paymentBasis) return s;
      changed++;
      return {
        id: s.id, name: s.name,
        arrivalDays: s.arrivalDays,
        paymentDays: ss.paymentDays,
        settlement: ss.settlement,
        varietyCount: s.varietyCount,
        amount: s.amount,
        positions: s.positions,
        note: ss.note || '',
        contractTerms: ss.contractTerms || '',
        contractFile: ss.contractFile || '',
        paymentBasis: ss.paymentBasis || 'estimate'
      };
    });
    return changed;
  }

  // 一次性迁移：看板供应商（kb_s_ 开头）按种子校准采购负责人。
  // 旧版会把对码表中睿择编码（B 列）为空的行也算负责人；种子 turnVersion 升级（旧数据版本不一致）时按新规则同步校准，含清空失效的负责人。
  // 其余情况仅补齐空负责人，不覆盖已有值；手工新增的供应商（非 kb_s_ 开头）不参与迁移。
  function migrateSupplierOwners() {
    var seed = kanbanSeed();
    if (!seed || !Array.isArray(seed.suppliers) || !state.suppliers.length) return 0;
    var allKb = state.suppliers.every(function (s) { return String(s.id).indexOf('kb_s_') === 0; });
    if (!allKb) return 0;
    var ver = (seed.meta && typeof seed.meta.turnVersion === 'number') ? seed.meta.turnVersion : 0;
    var stale = !!(ver && (!state.meta || state.meta.turnVersion !== ver));
    var byId = {};
    seed.suppliers.forEach(function (x) { byId[x.id] = x; });
    var changed = 0;
    state.suppliers = state.suppliers.map(function (s) {
      var ss = byId[s.id];
      if (!ss) return s;
      var want = ss.owner || '';
      var cur = s.owner || '';
      if (stale) {
        if (cur === want) return s;
        changed++;
        var c0 = {};
        Object.keys(s).forEach(function (k) { c0[k] = s[k]; });
        c0.owner = want;
        return c0;
      }
      if (!want || cur) return s;
      changed++;
      var c = {};
      Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      c.owner = want;
      return c;
    });
    return changed;
  }

  // 一次性迁移：旧版本地数据中的看板供应商（kb_s_ 开头）还没有「单据类型 / 供应商付款时长」字段时，
  // 按 id 从种子补齐（仅补缺，不覆盖已有值；手工新增供应商不参与）。
  function migrateSupplierPayments() {
    var seed = kanbanSeed();
    if (!seed || !Array.isArray(seed.suppliers) || !state.suppliers.length) return 0;
    var allKb = state.suppliers.every(function (s) { return String(s.id).indexOf('kb_s_') === 0; });
    if (!allKb) return 0;
    var byId = {};
    seed.suppliers.forEach(function (x) { byId[x.id] = x; });
    var changed = 0;
    state.suppliers = state.suppliers.map(function (s) {
      if (s.docType !== undefined || s.payDurationDays !== undefined) return s;
      var ss = byId[s.id];
      if (!ss) return s;
      changed++;
      var c = {};
      Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      c.docType = String(ss.docType || '');
      c.payDurationDays = (typeof ss.payDurationDays === 'number' && isFinite(ss.payDurationDays)) ? ss.payDurationDays : null;
      return c;
    });
    return changed;
  }

  // 一次性迁移：按种子 meta.turnVersion 判断，旧版本地种子数据（品种全部为 kb_t_ 开头）自动替换成当前口径种子；
  // 手工新增的品种与示例不受影响。
  function migrateTurnItems() {
    var seed = kanbanSeed();
    if (!seed || !Array.isArray(seed.turnItems) || !seed.turnItems.length || !state.turnItems.length) return 0;
    var ver = (seed.meta && typeof seed.meta.turnVersion === 'number') ? seed.meta.turnVersion : 0;
    if (!ver || (state.meta && state.meta.turnVersion === ver)) return 0;
    var allKb = state.turnItems.every(function (t) { return String(t.id).indexOf('kb_t_') === 0; });
    if (!allKb) return 0;
    state.turnItems = sanitizeTurnList(JSON.parse(JSON.stringify(seed.turnItems)));
    state.meta = state.meta || {};
    state.meta.turnVersion = ver;
    return state.turnItems.length;
  }

  // ---------------- 示例数据 ----------------
  var SAMPLE_SPECS = [
    { name: '示例·华东医药商业', base: 28000, gross: 0.102, phase: 0.4, trend: 0.006 },
    { name: '示例·华南医药商业', base: 20500, gross: 0.094, phase: 1.9, trend: 0.009 },
    { name: '示例·华北医药商业', base: 16200, gross: 0.087, phase: 3.1, trend: 0.002 },
    { name: '示例·西南医药商业', base: 11800, gross: 0.108, phase: 4.6, trend: 0.012 }
  ];
  function generateSampleData() {
    var end = currentPeriod();
    var periods = [];
    for (var i = 12; i >= 0; i--) periods.push(addMonths(end, -i));
    var companies = [];
    var records = {};
    SAMPLE_SPECS.forEach(function (spec, ci) {
      var id = 'sample_c' + (ci + 1);
      companies.push({ id: id, name: spec.name, color: COLORS[ci % COLORS.length] });
      records[id] = {};
      periods.forEach(function (p, mi) {
        var rawNoise = Math.sin((mi + 1) * 12.9898 + ci * 78.233) * 43758.5453;
        var n = (rawNoise - Math.floor(rawNoise)) * 2 - 1;
        var season = 1 + 0.055 * Math.sin((mi / 12) * Math.PI * 2 + spec.phase) + 0.02 * Math.sin((mi / 12) * Math.PI * 4 + spec.phase * 2);
        var growth = 1 + spec.trend * mi;
        var revenue = round2(spec.base * growth * season * (1 + n * 0.022));
        var grossRate = spec.gross + 0.008 * Math.sin(mi * 0.9 + ci * 1.7) + 0.004 * n;
        var grossProfit = round2(revenue * grossRate);
        var cost = round2(revenue - grossProfit);
        var collection = round2(revenue * (0.94 + 0.05 * Math.sin(mi * 0.7 + ci)) + n * 180);
        var receivable = round2(revenue * (1.18 + 0.12 * Math.sin(mi * 0.5 + ci * 0.9 + 1)));
        var inventory = round2(revenue * (0.62 + 0.08 * Math.sin(mi * 0.6 + ci * 1.3)));
        var expense = round2(revenue * (0.058 + 0.005 * Math.sin(mi * 0.8 + ci * 2.1)));
        var netProfit = round2(grossProfit * 0.54 - expense * 0.46 + n * 20);
        records[id][p] = {
          revenue: revenue, cost: cost, grossProfit: grossProfit, collection: collection,
          receivable: receivable, inventory: inventory, expense: expense, netProfit: netProfit
        };
      });
    });
    return { companies: companies, records: records };
  }
  var SAMPLE_SUPPLIERS = [
    { name: '示例·华东大流通医药', owner: '陈国程', positions: ['大流通', '批发'], arrivalDays: 7, paymentDays: 30, docType: '对公付款', payDurationDays: 3.5, settlement: '月结30天', varietyCount: 12, amount: 860, note: '华东区域主配，账期稳定' },
    { name: '示例·康泰药业', owner: '许金亮', positions: ['药企'], arrivalDays: 15, paymentDays: 0, docType: '预付款', payDurationDays: 1.2, settlement: '预付款', varietyCount: 4, amount: 320, note: '厂家直供，需预付' },
    { name: '示例·乐药优选供应链', owner: '', positions: ['乐药', '贴牌'], arrivalDays: 5, paymentDays: 15, docType: '对公付款', payDurationDays: 4.8, settlement: '票到付款', varietyCount: 9, amount: 540, note: '乐药平台比价采购' },
    { name: '示例·北方医药批发', owner: '', positions: ['批发', '大流通'], arrivalDays: 10, paymentDays: 45, docType: '对公付款', payDurationDays: 6.1, settlement: '月结45天', varietyCount: 18, amount: 1120, note: '' },
    { name: '示例·仁和贴牌事业部', owner: '', positions: ['贴牌', '药企'], arrivalDays: 20, paymentDays: 30, docType: '预付款', payDurationDays: 2.0, settlement: '月结30天', varietyCount: 6, amount: 260, note: '贴牌 OEM，起订量较高' }
  ];
  function generateSampleSuppliers() {
    return SAMPLE_SUPPLIERS.map(function (s, i) {
      return {
        id: 'sample_s' + (i + 1), name: s.name, owner: s.owner || '',
        arrivalDays: s.arrivalDays, paymentDays: s.paymentDays,
        docType: s.docType || '', payDurationDays: s.payDurationDays == null ? null : s.payDurationDays,
        settlement: s.settlement,
        varietyCount: s.varietyCount, amount: s.amount, positions: s.positions.slice(), note: s.note
      };
    });
  }
  function generateSampleTurnItems() {
    var rows = [
      { name: '示例·阿莫西林胶囊', spec: '0.25g×24粒', owner: '陈国程', zb: 120, yqs: 300, md: { s: 85, s7: 72, s30: 310 }, sd: [['示例·药房甲', 45, 40, 170], ['示例·药房乙', 40, 32, 140]], arrivalDays: 3, cost: 8.5 },
      { name: '示例·布洛芬缓释胶囊', spec: '0.3g×20粒', owner: '许金亮', zb: 200, yqs: 450, md: { s: 60, s7: 66, s30: 260 }, sd: [['示例·药房甲', 35, 38, 150], ['示例·药房乙', 25, 28, 110]], arrivalDays: 4, cost: 12 },
      { name: '示例·连花清瘟胶囊', spec: '0.35g×24粒', owner: '陈国程', zb: 260, yqs: 510, md: { s: 110, s7: 70, s30: 300 }, sd: [['示例·药房甲', 60, 42, 190], ['示例·药房乙', 50, 28, 110]], arrivalDays: 3, cost: 18 },
      { name: '示例·维生素C片', spec: '100mg×100片', owner: '', zb: 90, yqs: 180, md: { s: 40, s7: 42, s30: 180 }, sd: [['示例·药房甲', 25, 26, 110], ['示例·药房乙', 15, 16, 70]], arrivalDays: 5, cost: 5.5 },
      { name: '示例·蒙脱石散', spec: '3g×10袋', owner: '', zb: 150, yqs: 330, md: { s: 70, s7: 49, s30: 210 }, sd: [['示例·药房甲', 40, 30, 130], ['示例·药房乙', 30, 19, 80]], arrivalDays: 6, cost: 9 }
    ];
    return rows.map(function (r, i) {
      var cost = r.cost;
      var totalStock = r.zb + r.yqs + r.md.s;
      var amt = { b: round2(totalStock * cost * 1.1), e: round2(totalStock * cost), s: round2(r.md.s30 * cost), c: 30 };
      return {
        id: 'sample_t' + (i + 1), code: '', src: 'manual', name: r.name, spec: r.spec, fac: '', owner: r.owner || '', eff7: 7,
        channels: {
          zhongbao: { stock: r.zb },
          yaoqianshu: { stock: r.yqs },
          store: { stock: r.md.s, sales7: r.md.s7, sales30: r.md.s30 }
        },
        storeDetails: r.sd.map(function (d) {
          return {
            store: d[0], stock: d[1], storeStock: d[1], yqStock: 0, sales7: d[2], sales30: d[3], eff7: 7,
            amt: { b: round2(d[1] * cost * 1.1), e: round2(d[1] * cost), s: round2(d[3] * cost), c: 30 }
          };
        }),
        arrivalDays: r.arrivalDays,
        amt: amt
      };
    });
  }
  function isSampleEntityName(name) { return String(name || '').indexOf(SAMPLE_PREFIX) === 0; }
  function removeSampleEntities() {
    var ids = {};
    state.companies.forEach(function (c) { if (isSampleCompany(c)) ids[c.id] = true; });
    state.companies = state.companies.filter(function (c) { return !ids[c.id]; });
    Object.keys(ids).forEach(function (id) { delete state.records[id]; });
    state.suppliers = state.suppliers.filter(function (s) { return !isSampleEntityName(s.name); });
    state.turnItems = state.turnItems.filter(function (t) { return !isSampleEntityName(t.name); });
  }
  function hasSampleEntities() {
    return state.companies.some(isSampleCompany) ||
      state.suppliers.some(function (s) { return isSampleEntityName(s.name); }) ||
      state.turnItems.some(function (t) { return isSampleEntityName(t.name); });
  }
  function updateSampleBanner() {
    var banner = document.getElementById('sampleBanner');
    if (!banner || !state) return;
    banner.hidden = !hasSampleEntities();
  }
  async function loadSampleData() {
    var hasSample = hasSampleEntities();
    var ok = await confirmDialog({
      title: hasSample ? '重新载入示例数据' : '载入示例数据',
      message: hasSample
        ? '将覆盖以「示例·」开头的示例公司、示例供应商与示例品种，不会改动你自己的数据。'
        : '将新增以「示例·」开头的 4 家示例公司（近 13 个月经营数据）、5 家示例供应商与 5 个示例品种周转记录，用于体验汇总、对比、供应商管理与品种周转。\n示例数据不代表真实经营数据，可随时一键清除。',
      confirmLabel: hasSample ? '覆盖示例数据' : '载入示例数据'
    });
    if (!ok) return;
    removeSampleEntities();
    var sample = generateSampleData();
    sample.companies.forEach(function (c) { state.companies.push(c); });
    Object.keys(sample.records).forEach(function (id) { state.records[id] = sample.records[id]; });
    state.suppliers = state.suppliers.concat(generateSampleSuppliers());
    state.turnItems = state.turnItems.concat(generateSampleTurnItems());
    await flushSave();
    ui.period = currentPeriod();
    ui.ai = emptyAi();
    ui.view = 'dashboard';
    syncTabs();
    toast('已载入示例数据（以「示例·」开头）');
    renderCurrentView();
  }
  async function clearSampleData() {
    var cList = state.companies.filter(isSampleCompany);
    var sList = state.suppliers.filter(function (s) { return isSampleEntityName(s.name); });
    var tList = state.turnItems.filter(function (t) { return isSampleEntityName(t.name); });
    if (!cList.length && !sList.length && !tList.length) { toast('当前没有示例数据'); return; }
    var parts = [];
    if (cList.length) parts.push(cList.length + ' 家示例公司及其全部示例记录');
    if (sList.length) parts.push(sList.length + ' 家示例供应商');
    if (tList.length) parts.push(tList.length + ' 个示例品种');
    var ok = await confirmDialog({
      title: '清除示例数据',
      message: '将删除 ' + parts.join('、') + '，你自己的数据不受影响。',
      confirmLabel: '清除示例数据',
      danger: true
    });
    if (!ok) return;
    removeSampleEntities();
    if (!hasAnyData()) {
      ui.period = currentPeriod();
    } else if (!periodHasData(ui.period)) {
      ui.period = latestDataPeriod() || ui.period;
    }
    await flushSave();
    toast('已清除示例数据');
    renderCurrentView();
  }
  async function clearAllData() {
    if (!state.companies.length && countValues() === 0 && !state.suppliers.length && !state.turnItems.length) { toast('当前没有可清空的数据'); return; }
    var ok = await confirmDialog({
      title: '清空全部数据',
      message: '将删除全部 ' + state.companies.length + ' 家公司、' + countValues() + ' 个指标值、' + state.suppliers.length + ' 家供应商、' + state.turnItems.length + ' 个品种周转记录、所有自定义指标及相关设置，恢复为初始状态。此操作无法撤销。',
      confirmLabel: '清空全部数据',
      danger: true
    });
    if (!ok) return;
    state = defaultState();
    ui.period = currentPeriod();
    ui.chartMetric = 'revenue';
    ui.ai = emptyAi();
    ui.suppliers = defaultSupplierUi();
    ui.turnover = defaultTurnUi();
    await flushSave();
    toast('已清空全部数据');
    renderCurrentView();
  }

  // ---------------- 视图切换 ----------------
  function syncTabs() {
    $$('.tab').forEach(function (t) {
      var on = t.dataset.view === ui.view;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach(function (v) { v.hidden = (v.id !== 'view-' + ui.view); });
  }
  function switchView(view) {
    ui.view = view;
    ui.suppliers.formOpen = false;
    ui.suppliers.editingId = null;
    ui.turnover.formOpen = false;
    ui.turnover.editingId = null;
    syncTabs();
    renderCurrentView();
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  }
  function renderCurrentView() {
    if (!state) return;
    if (ui.view === 'dashboard') renderDashboard();
    else if (ui.view === 'entry') renderEntry();
    else if (ui.view === 'import') renderImportPreview();
    else if (ui.view === 'suppliers') renderSuppliers();
    else if (ui.view === 'turnover') renderTurnover();
    else if (ui.view === 'settings') renderSettings();
    updateSampleBanner();
  }

  // =========================================================
  // 汇总分析
  // =========================================================
  function renderDashToolbar(hasData) {
    var dis = hasData ? '' : ' disabled';
    var seg = ['none', 'mom', 'yoy'].map(function (val) {
      var label = val === 'none' ? '不对比' : (val === 'mom' ? '环比' : '同比');
      return '<button type="button" data-action="set-compare" data-value="' + val + '" aria-pressed="' + (ui.compare === val) + '">' + label + '</button>';
    }).join('');
    var note = ui.compare === 'mom' ? '对比上月' : (ui.compare === 'yoy' ? '对比去年同月' : '仅看本期');
    return '<div class="toolbar">' +
      '<div class="period-nav">' +
        '<button type="button" class="icon-btn" data-action="prev-period" aria-label="上一月">‹</button>' +
        '<input type="month" class="month-input" data-period-input value="' + escapeHtml(ui.period) + '" aria-label="选择汇总月份">' +
        '<button type="button" class="icon-btn" data-action="next-period" aria-label="下一月">›</button>' +
      '</div>' +
      '<div class="seg" role="group" aria-label="对比方式">' + seg + '</div>' +
      '<span class="seg-label">' + note + '</span>' +
      '<div class="toolbar-spacer"></div>' +
      '<button type="button" class="btn" data-action="export-csv"' + dis + '>导出 CSV</button>' +
      '<button type="button" class="btn" data-action="copy-table"' + dis + '>复制表格</button>' +
    '</div>';
  }

  function renderDashboard() {
    var root = $('#view-dashboard');
    if (!root || !state) return;

    if (!hasAnyData()) {
      root.innerHTML =
        '<div class="empty-state">' +
          '<span class="empty-icon">' + ICON_EMPTY + '</span>' +
          '<h2 class="empty-title">还没有指标数据</h2>' +
          '<p class="empty-text">按「公司 × 月份」录入医药商业经营指标（销售收入、毛利额、毛利率、回款、应收账款、库存、费用、净利润等），这里会自动生成汇总表、合计、占比、环比与同比。可以先载入示例数据看看效果，或直接开始录入。</p>' +
          '<div class="empty-actions">' +
            '<button type="button" class="btn btn-primary" data-action="goto-entry">前往数据录入</button>' +
            '<button type="button" class="btn" data-action="goto-import">粘贴 Excel 表格</button>' +
            '<button type="button" class="btn" data-action="load-sample">载入示例数据</button>' +
          '</div>' +
          '<p class="hint">示例数据以「示例·」前缀标识，可随时在设置中一键清除，不会影响你自己的数据。</p>' +
        '</div>';
      return;
    }

    var period = ui.period;
    var hasData = periodHasData(period);
    var basePeriod = ui.compare === 'mom' ? addMonths(period, -1) : (ui.compare === 'yoy' ? addMonths(period, -12) : null);
    var compareLabel = ui.compare === 'mom' ? '环比' : (ui.compare === 'yoy' ? '同比' : '');
    var html = renderDashToolbar(hasData);

    if (!hasData) {
      var latest = latestDataPeriod();
      html += '<div class="empty-state">' +
        '<span class="empty-icon">' + ICON_EMPTY + '</span>' +
        '<h2 class="empty-title">' + escapeHtml(periodLabel(period)) + ' 暂无指标数据</h2>' +
        '<p class="empty-text">该月份还没有录入任何指标。可以直接录入本月数据' + (latest ? '，或切换到最近有数据的 ' + escapeHtml(periodLabel(latest)) : '') + '。</p>' +
        '<div class="empty-actions">' +
          '<button type="button" class="btn btn-primary" data-action="goto-entry">去录入 ' + escapeHtml(periodLabel(period)) + ' 数据</button>' +
          (latest ? '<button type="button" class="btn" data-action="goto-period" data-period="' + escapeHtml(latest) + '">查看 ' + escapeHtml(periodLabel(latest)) + '</button>' : '') +
        '</div>' +
      '</div>';
      root.innerHTML = html;
      return;
    }

    var metrics = state.metrics;
    var rev = getMetric('revenue');
    var totalRev = rev ? totalMetricValue(period, rev) : null;
    var showShare = !!(rev && totalRev != null && totalRev !== 0);
    var nSample = state.companies.filter(isSampleCompany).length;

    // 标题行
    var subBits = [];
    subBits.push(state.companies.length + ' 家公司' + (nSample ? '（含示例 ' + nSample + ' 家）' : ''));
    subBits.push(metrics.length + ' 项指标（' + inputMetrics().length + ' 项录入 · ' + derivedMetrics().length + ' 项自动计算）');
    if (ui.compare !== 'none') subBits.push(compareLabel + '基期 ' + periodLabel(basePeriod));
    html += '<div class="head-row"><h2 class="head-title">' + escapeHtml(periodLabel(period)) + ' 经营指标汇总</h2><span class="head-sub">' + escapeHtml(subBits.join(' · ')) + '</span></div>';

    // KPI 卡片
    var kpiMetrics = KPI_IDS.map(getMetric).filter(Boolean);
    html += '<div class="kpi-grid">' + kpiMetrics.map(function (m, idx) {
      var v = totalMetricValue(period, m);
      var foot;
      if (ui.compare === 'none') {
        var note = m.kind === 'derived' ? '加权计算' : (m.agg === 'avg' ? '已录公司平均' : state.companies.length + ' 家公司合计');
        foot = '<span class="kpi-note">' + escapeHtml(note) + '</span>';
      } else {
        var b = totalMetricValue(basePeriod, m);
        var cmp = compareValues(v, b, m);
        foot = deltaHtml(cmp, true) + ' <span class="kpi-note">' + compareLabel + '</span>';
      }
      return '<div class="kpi' + (idx === 0 ? ' kpi-main' : '') + '">' +
        '<div class="kpi-label">' + escapeHtml(m.name) + (m.unit ? '<span class="kpi-unit">' + escapeHtml(m.unit) + '</span>' : '') + '</div>' +
        '<div class="kpi-value">' + escapeHtml(fmtValue(v, m)) + '</div>' +
        '<div class="kpi-foot">' + foot + '</div>' +
      '</div>';
    }).join('') + '</div>';

    // 汇总表
    var headCells = metrics.map(function (m) {
      var unitHtml = m.unit ? '<span class="th-unit">' + escapeHtml(m.unit) + '</span>' : '';
      return '<th scope="col" class="num" title="' + escapeHtml(m.name + (m.unit ? '（' + m.unit + '）' : '') + ' · ' + aggLabel(m)) + '"><span class="th-name">' + escapeHtml(m.name) + '</span>' + unitHtml + '</th>';
    }).join('');
    var bodyRows = state.companies.map(function (c) {
      var cells = metrics.map(function (m) {
        var v = companyMetricValue(c.id, period, m);
        var delta = '';
        if (ui.compare !== 'none') {
          var bv = companyMetricValue(c.id, basePeriod, m);
          delta = '<div class="cell-delta">' + deltaHtml(compareValues(v, bv, m), false) + '</div>';
        }
        return '<td class="' + (v == null ? 'num empty-cell' : 'num') + '"><div class="cell-value">' + escapeHtml(fmtValue(v, m)) + '</div>' + delta + '</td>';
      }).join('');
      var shareCell = '';
      if (showShare) {
        var rv = companyMetricValue(c.id, period, rev);
        shareCell = '<td class="num">' + (rv == null ? '<span class="empty-cell">—</span>' : escapeHtml(fmtNum((rv / totalRev) * 100, 1, 1)) + '%') + '</td>';
      }
      return '<tr data-company-row="' + escapeHtml(c.id) + '">' +
        '<td class="col-company"><span class="company-cell"><span class="color-dot" style="background:' + escapeHtml(c.color) + '"></span>' + escapeHtml(c.name) + '</span></td>' +
        shareCell + cells +
      '</tr>';
    }).join('');

    var totalCells = metrics.map(function (m) {
      var v = totalMetricValue(period, m);
      var delta = '';
      if (ui.compare !== 'none') {
        var bv = totalMetricValue(basePeriod, m);
        delta = '<div class="cell-delta">' + deltaHtml(compareValues(v, bv, m), false) + '</div>';
      }
      return '<td class="num"><div class="cell-value">' + escapeHtml(fmtValue(v, m)) + '</div>' + delta + '</td>';
    }).join('');
    var totalShare = showShare ? '<td class="num">100.0%</td>' : '';
    var totalLabel = inputMetrics().some(function (m) { return m.agg === 'avg'; }) ? '合计 / 平均' : '合计';

    html += '<div class="table-scroll" role="region" aria-label="各公司指标汇总表" tabindex="0">' +
      '<table class="data-table summary-table">' +
        '<thead><tr>' +
          '<th scope="col" class="col-company">公司</th>' +
          (showShare ? '<th scope="col" class="num" title="各公司销售收入占合计的比例">收入占比</th>' : '') +
          headCells +
        '</tr></thead>' +
        '<tbody>' + bodyRows +
          '<tr class="total-row" data-total-row="1"><td class="col-company">' + totalLabel + '</td>' + totalShare + totalCells + '</tr>' +
        '</tbody>' +
      '</table>' +
    '</div>';

    var footBits = [];
    footBits.push('合计口径：金额类指标为各公司求和；简单平均类取已录公司的算术平均；毛利率 = 合计毛利额 ÷ 合计销售收入，净利率 = 合计净利润 ÷ 合计销售收入。');
    if (ui.compare !== 'none') footBits.push('对比：' + compareLabel + '（基期 ' + periodLabel(basePeriod) + '）；金额类显示 % 变化，率值显示百分点（pp）变化，基期缺失或为 0 时显示 —。');
    html += '<div class="table-footnote">' + footBits.map(function (t) { return '<span>' + escapeHtml(t) + '</span>'; }).join('') + '</div>';

    // 图表区
    var chartMetric = getMetric(ui.chartMetric) || metrics[0];
    if (chartMetric) ui.chartMetric = chartMetric.id;
    var metricOptions = metrics.map(function (m) {
      return '<option value="' + escapeHtml(m.id) + '"' + (chartMetric && m.id === chartMetric.id ? ' selected' : '') + '>' + escapeHtml(m.name) + '</option>';
    }).join('');
    html += '<div class="chart-grid">' +
      '<section class="panel chart-card">' +
        '<div class="chart-head"><h3 class="panel-title">各公司指标对比</h3>' +
          '<select class="select-inline" id="chartMetricSelect" aria-label="选择图表指标">' + metricOptions + '</select></div>' +
        buildBarChart(period, chartMetric) +
      '</section>' +
      '<section class="panel chart-card">' +
        '<div class="chart-head"><h3 class="panel-title">近 12 个月合计趋势 · ' + escapeHtml(chartMetric ? chartMetric.name : '') + '</h3>' +
          '<span class="hint">' + escapeHtml(periodLabel(addMonths(period, -11))) + ' – ' + escapeHtml(periodLabel(period)) + '</span></div>' +
        buildTrendChart(period, chartMetric) +
      '</section>' +
    '</div>';

    // AI 分析区
    html += '<section class="panel ai-panel">' +
      '<div class="panel-head">' +
        '<div>' +
          '<h3 class="panel-title">经营分析摘要 <span class="pill pill-muted">可选 · Newmax AI</span></h3>' +
          '<p class="hint">点击后将把当前汇总表与' + (ui.compare === 'none' ? '本期' : compareLabel) + '对比数据发送给当前配置的 AI 模型（云端处理，可能消耗额度），结果仅供参考。</p>' +
        '</div>' +
        '<button type="button" class="btn btn-primary" data-action="ai-analyze"' + (ui.ai.loading ? ' disabled' : '') + '>' + (ui.ai.loading ? '正在生成经营分析…' : (ui.ai.text ? '重新生成分析' : 'AI 生成经营分析')) + '</button>' +
      '</div>' +
      '<div id="aiBody" class="ai-body">' + aiBodyHtml() + '</div>' +
    '</section>';

    root.innerHTML = html;
  }

  function buildBarChart(period, metric) {
    if (!metric) return '<div class="chart-empty">暂无指标</div>';
    var items = state.companies.map(function (c) {
      return { name: c.name, color: c.color, value: companyMetricValue(c.id, period, metric) };
    }).filter(function (it) { return it.value != null; });
    if (!items.length) return '<div class="chart-empty">本期暂无「' + escapeHtml(metric.name) + '」数据</div>';
    items.sort(function (a, b) { return b.value - a.value; });
    var maxAbs = items.reduce(function (m, it) { return Math.max(m, Math.abs(it.value)); }, 0);
    var total = totalMetricValue(period, metric);
    var canShare = metric.kind !== 'derived' && metric.agg === 'sum' && total != null && total > 0;
    return '<div class="bar-list">' + items.map(function (it) {
      var pct = maxAbs > 0 ? Math.max(1.5, (Math.abs(it.value) / maxAbs) * 100) : 0;
      var share = (canShare && it.value >= 0) ? '<small>' + escapeHtml(fmtNum((it.value / total) * 100, 1)) + '%</small>' : '';
      return '<div class="bar-row">' +
        '<span class="bar-name" title="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + '</span>' +
        '<span class="bar-track" role="img" aria-label="' + escapeHtml(it.name + ' ' + metric.name + ' ' + fmtValue(it.value, metric)) + '"><span class="bar-fill' + (it.value < 0 ? ' neg' : '') + '" style="width:' + pct.toFixed(1) + '%"></span></span>' +
        '<span class="bar-val">' + escapeHtml(fmtValue(it.value, metric)) + share + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function buildTrendChart(period, metric) {
    if (!metric) return '<div class="chart-empty">暂无指标</div>';
    var periods = [];
    for (var i = 11; i >= 0; i--) periods.push(addMonths(period, -i));
    var vals = periods.map(function (p) { return totalMetricValue(p, metric); });
    var points = [];
    vals.forEach(function (v, idx) { if (v != null) points.push({ v: v, p: periods[idx], i: idx }); });
    if (!points.length) return '<div class="chart-empty">近 12 个月暂无「' + escapeHtml(metric.name) + '」数据</div>';

    var W = 560, H = 210, padL = 56, padR = 16, padT = 22, padB = 28;
    var yMax = points[0].v, yMin = points[0].v;
    points.forEach(function (pt) { if (pt.v > yMax) yMax = pt.v; if (pt.v < yMin) yMin = pt.v; });
    if (yMin > 0) yMin = 0;
    if (yMax < 0) yMax = 0;
    if (yMax === yMin) { yMax = yMax + (Math.abs(yMax) * 0.1 || 1); }
    var span = yMax - yMin;
    var X = function (idx) { return padL + (W - padL - padR) * (idx / 11); };
    var Y = function (v) { return padT + ((yMax - v) / span) * (H - padT - padB); };

    var svg = '<svg class="trend-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="近 12 个月' + escapeHtml(metric.name) + '合计趋势">';
    [yMax, (yMax + yMin) / 2, yMin].forEach(function (gv) {
      var y = Y(gv);
      svg += '<line class="grid-line" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="axis-text" x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + escapeHtml(axisFmt(gv, metric)) + '</text>';
    });

    var segs = [];
    var cur = [];
    vals.forEach(function (v, idx) {
      if (v == null) { if (cur.length) segs.push(cur); cur = []; }
      else cur.push({ i: idx, v: v });
    });
    if (cur.length) segs.push(cur);
    var lastPt = points[points.length - 1];
    var baseY = Y(yMin).toFixed(1);

    segs.forEach(function (seg) {
      var linePath = seg.map(function (pt, k) { return (k === 0 ? 'M' : 'L') + X(pt.i).toFixed(1) + ',' + Y(pt.v).toFixed(1); }).join(' ');
      if (seg.length > 1) {
        var areaPath = 'M' + X(seg[0].i).toFixed(1) + ',' + baseY + ' ' +
          seg.map(function (pt) { return 'L' + X(pt.i).toFixed(1) + ',' + Y(pt.v).toFixed(1); }).join(' ') +
          ' L' + X(seg[seg.length - 1].i).toFixed(1) + ',' + baseY + ' Z';
        svg += '<path class="trend-area" d="' + areaPath + '"></path>';
        svg += '<path class="trend-line" d="' + linePath + '"></path>';
      }
      seg.forEach(function (pt) {
        var isLast = pt.i === lastPt.i;
        svg += '<circle class="' + (isLast ? 'trend-dot-last' : 'trend-dot') + '" cx="' + X(pt.i).toFixed(1) + '" cy="' + Y(pt.v).toFixed(1) + '" r="' + (isLast ? 4.2 : 3) + '">' +
          '<title>' + escapeHtml(periodLabel(pt.p) + ' ' + metric.name + '：' + fmtValue(pt.v, metric)) + '</title></circle>';
      });
    });

    var lx = X(lastPt.i);
    var ly = Y(lastPt.v);
    var anchor = lx > W - padR - 64 ? 'end' : 'middle';
    var labelY = ly - 9;
    if (labelY < padT + 6) labelY = ly + 17;
    svg += '<text class="trend-label" x="' + lx.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="' + anchor + '">' + escapeHtml(axisFmt(lastPt.v, metric)) + '</text>';

    periods.forEach(function (p, idx) {
      if (idx % 3 === 0 || idx === 11) {
        var anchorX = idx === 0 ? 'start' : (idx === 11 ? 'end' : 'middle');
        svg += '<text class="axis-text" x="' + X(idx).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchorX + '">' + periodParts(p).m + '月</text>';
      }
    });
    svg += '</svg>';
    return svg;
  }

  // ---------------- AI 经营分析 ----------------
  function aiBodyHtml() {
    var ai = ui.ai;
    if (ai.loading) return '<div class="ai-loading"><span class="spinner" aria-hidden="true"></span><span>正在生成经营分析，请稍候…</span></div>';
    var html = '';
    if (ai.error) {
      html += '<div class="inline-error" role="alert"><strong>未能生成经营分析：</strong>' + escapeHtml(ai.error) + '</div>';
    }
    if (ai.text) {
      var bits = ['<span class="ai-tag">Newmax AI 生成</span>'];
      if (ai.model) bits.push('<span>模型：' + escapeHtml(ai.model) + '</span>');
      if (ai.period) bits.push('<span>数据期间：' + escapeHtml(periodLabel(ai.period)) + '</span>');
      if (ai.at) bits.push('<span>生成于 ' + escapeHtml(formatTime(ai.at)) + '</span>');
      if (ai.truncated || (ai.termination && ai.termination !== 'stop')) bits.push('<span>状态：' + escapeHtml(ai.termination || 'unknown') + '，输出可能不完整</span>');
      if (ai.usage && (ai.usage.totalTokens != null || ai.usage.inputTokens != null)) {
        bits.push('<span>用量：' + escapeHtml((ai.usage.inputTokens == null ? '?' : ai.usage.inputTokens) + ' 输入 / ' + (ai.usage.outputTokens == null ? '?' : ai.usage.outputTokens) + ' 输出 tokens') + '</span>');
      }
      html += '<div class="ai-meta">' + bits.join('') + '</div><div class="ai-text">' + escapeHtml(ai.text) + '</div>';
    }
    if (!html) {
      html = '<div class="hint">尚未生成。点击「AI 生成经营分析」，模型会基于本期各公司汇总数据与对比变化，给出整体概况、公司表现和关注事项。</div>';
    }
    return html;
  }
  function updateAiSection() {
    var body = document.getElementById('aiBody');
    if (body) body.innerHTML = aiBodyHtml();
    var btn = document.querySelector('[data-action="ai-analyze"]');
    if (btn) {
      btn.disabled = !!ui.ai.loading;
      btn.textContent = ui.ai.loading ? '正在生成经营分析…' : (ui.ai.text ? '重新生成分析' : 'AI 生成经营分析');
    }
  }
  function buildAiPrompt() {
    var period = ui.period;
    var basePeriod = ui.compare === 'mom' ? addMonths(period, -1) : (ui.compare === 'yoy' ? addMonths(period, -12) : null);
    var compareLabel = ui.compare === 'mom' ? '环比' : (ui.compare === 'yoy' ? '同比' : '不对比');
    var metrics = state.metrics;
    var lines = [];
    lines.push('汇总期间：' + periodLabel(period));
    lines.push(basePeriod ? ('对比口径：' + compareLabel + '（基期 ' + periodLabel(basePeriod) + '）') : '对比口径：不对比');
    lines.push('单位：金额类指标为万元，率值类指标为 %。每格格式为「本期值（变化）」；金额变化为 %，率值变化为百分点 pp；"—" 表示无数据或无基期。');
    lines.push('');
    lines.push(['公司'].concat(metrics.map(function (m) { return m.name + (m.unit ? '(' + m.unit + ')' : ''); })).join(' | '));
    var rowFor = function (label, getter) {
      return [label].concat(metrics.map(function (m) {
        var cur = getter(m, period);
        var s = fmtValue(cur, m);
        if (basePeriod) {
          var b = getter(m, basePeriod);
          var cmp = compareValues(cur, b, m);
          s += ' (' + cmpText(cmp) + ')';
        }
        return s;
      })).join(' | ');
    };
    state.companies.forEach(function (c) {
      lines.push(rowFor(c.name, function (m, p) { return companyMetricValue(c.id, p, m); }));
    });
    lines.push(rowFor('合计/加权', function (m, p) { return totalMetricValue(p, m); }));
    lines.push('');
    lines.push('请基于以上数据用简体中文写一份简明经营分析，分三部分：');
    lines.push('1. 整体概况：合计销售收入、毛利额、毛利率、净利润的规模与' + (basePeriod ? compareLabel : '') + '表现；');
    lines.push('2. 公司表现：对比各公司的增速、毛利率与盈利差异，点出 2–4 个亮点或异常；');
    lines.push('3. 关注事项：指出风险点（如回款与收入不匹配、应收账款或库存偏高、费用或毛利异常、数据缺失），并给出 2–3 条可执行建议。');
    lines.push('要求：只使用给出的数字，不得编造；缺失数据直接说明；关键数字保留 1–2 位小数；总字数控制在 450 字以内，可使用小标题与短列表。');
    return lines.join('\n');
  }
  async function runAiAnalysis() {
    if (ui.ai.loading) return;
    var sdk = getSdk();
    var fail = function (msg, partial) {
      ui.ai = { loading: false, error: msg, text: partial || '', period: ui.period, model: null, at: null, termination: null, truncated: null, usage: null };
      updateAiSection();
    };
    if (!sdk || !sdk.ai || typeof sdk.ai.chat !== 'function' || typeof sdk.ai.listModels !== 'function') {
      fail('当前运行环境不支持 AI 调用（缺少 window.newmaxApp.ai）。请在 Newmax 应用窗口中打开本应用。');
      return;
    }
    ui.ai = { loading: true, error: null, text: '', period: ui.period, model: null, at: null, termination: null, truncated: null, usage: null };
    updateAiSection();

    // 1) 运行时能力检查
    await refreshCapabilities();
    var cap = capabilityOf('ai.chat');
    if (cap && cap.status !== 'configured') {
      if (cap.status === 'permission_denied') {
        fail('AI 权限未开启' + (cap.missingPermissions && cap.missingPermissions.length ? '（缺少：' + cap.missingPermissions.join('、') + '）' : '') + '。请在 App 设置中允许 AI 对话权限后重试。');
      } else if (cap.status === 'not_configured' || cap.status === 'selection_required') {
        fail('尚未在 Newmax 中配置可用的 AI 模型，请先在 Newmax 设置中配置对话模型后再试。');
      } else {
        fail('无法确认 AI 能力状态（' + cap.status + '），请更新或重启 Newmax 后重试。');
      }
      return;
    }

    // 2) 输出预算握手
    var catalog = null;
    try { catalog = await sdk.ai.listModels(); } catch (e) { catalog = null; }
    var handshakeOk = !!(catalog && catalog.capabilities && catalog.capabilities.outputBudget === 'auto-v1' && catalog.capabilities.completionMetadata === true);
    if (!handshakeOk) {
      fail('当前 Newmax 宿主不支持自动输出预算（需要 outputBudget: auto-v1 与 completionMetadata: true）。请更新或重启 Newmax 后再试。');
      return;
    }

    // 3) 调用
    try {
      var res = await sdk.ai.chat({
        prompt: buildAiPrompt(),
        system: AI_SYSTEM_PROMPT,
        maxTokens: 'auto',
        timeoutMs: 120000
      });
      if (res && res.ok && res.text) {
        ui.ai = {
          loading: false, error: null, text: res.text, period: ui.period,
          model: res.model || (catalog.defaultModel && catalog.defaultModel.model) || '',
          at: Date.now(), termination: res.termination || null, truncated: res.truncated == null ? null : res.truncated,
          usage: res.usage || null
        };
      } else {
        var partial = (res && res.text) ? res.text : '';
        var reason = (res && res.error) ? res.error : '模型未返回有效文本';
        if (res && res.termination && res.termination !== 'stop' && res.ok) reason = '输出未正常结束（' + res.termination + '）';
        ui.ai = { loading: false, error: reason, text: partial, period: ui.period, model: (res && res.model) || null, at: Date.now(), termination: (res && res.termination) || null, truncated: (res && res.truncated != null) ? res.truncated : null, usage: (res && res.usage) || null };
      }
    } catch (e) {
      ui.ai = { loading: false, error: errMsg(e) || '调用失败', text: '', period: ui.period, model: null, at: null, termination: null, truncated: null, usage: null };
    }
    updateAiSection();
  }

  // =========================================================
  // 数据录入
  // =========================================================
  function renderEntry() {
    var root = $('#view-entry');
    if (!root || !state) return;
    var period = ui.period;
    var prev = addMonths(period, -1);

    if (!state.companies.length) {
      root.innerHTML =
        '<div class="view-head"><div><h2 class="view-title">数据录入</h2><p class="view-sub">先在设置中添加公司（或载入示例数据），再按月份录入指标。</p></div></div>' +
        '<div class="empty-state">' +
          '<span class="empty-icon">' + ICON_EMPTY + '</span>' +
          '<h2 class="empty-title">还没有公司</h2>' +
          '<p class="empty-text">数据录入表按公司分行。请先在「设置」中添加公司，或载入示例数据快速体验录入与汇总。</p>' +
          '<div class="empty-actions">' +
            '<button type="button" class="btn btn-primary" data-action="goto-settings">前往设置添加公司</button>' +
            '<button type="button" class="btn" data-action="load-sample">载入示例数据</button>' +
          '</div>' +
        '</div>';
      return;
    }

    var inputs = inputMetrics();
    var derived = derivedMetrics();
    var totalCells = state.companies.length * inputs.length;
    var filledCells = 0;
    state.companies.forEach(function (c) {
      inputs.forEach(function (m) { if (rawVal(c.id, period, m.id) != null) filledCells++; });
    });

    var html = '<div class="view-head">' +
      '<div><h2 class="view-title">数据录入 · ' + escapeHtml(periodLabel(period)) + '</h2>' +
      '<p class="view-sub">在表格中直接填写各公司指标（单位：金额为万元，率值自动计算）。输入合法数值后自动保存到本机；毛利率、净利率由毛利额/净利润与销售收入自动计算。</p></div>' +
    '</div>';

    html += '<div class="toolbar entry-toolbar">' +
      '<div class="period-nav">' +
        '<button type="button" class="icon-btn" data-action="prev-period" aria-label="上一月">‹</button>' +
        '<input type="month" class="month-input" data-period-input value="' + escapeHtml(period) + '" aria-label="选择录入月份">' +
        '<button type="button" class="icon-btn" data-action="next-period" aria-label="下一月">›</button>' +
      '</div>' +
      '<button type="button" class="btn" data-action="carry-prev">沿用上月数据（' + escapeHtml(periodLabel(prev)) + '）</button>' +
      '<span class="entry-count" id="entryCount">已录 ' + filledCells + ' / ' + totalCells + ' 格</span>' +
      '<div class="toolbar-spacer"></div>' +
      '<span class="save-state' + (ui.saveStatus.mode === 'error' ? ' error' : '') + '" id="entrySaveState" role="status" aria-live="polite">' + escapeHtml(saveStateText()) + '</span>' +
    '</div>';

    var headCells = inputs.map(function (m) {
      return '<th scope="col" class="num"><span class="th-name">' + escapeHtml(m.name) + '</span>' + (m.unit ? '<span class="th-unit">' + escapeHtml(m.unit) + '</span>' : '') + '</th>';
    }).join('');
    var derivedHead = derived.map(function (m) {
      return '<th scope="col" class="num derived-col" title="自动计算指标，无需录入"><span class="th-name">' + escapeHtml(m.name) + '</span><span class="th-unit">' + escapeHtml(m.unit || '自动') + '</span></th>';
    }).join('');

    var rows = state.companies.map(function (c) {
      var cells = inputs.map(function (m) {
        var v = rawVal(c.id, period, m.id);
        var aria = c.name + ' ' + periodLabel(period) + ' ' + m.name + (m.unit ? '（' + m.unit + '）' : '');
        return '<td><input type="text" class="cell-input" inputmode="decimal" autocomplete="off" spellcheck="false" data-entry-input data-company="' + escapeHtml(c.id) + '" data-metric="' + escapeHtml(m.id) + '" value="' + escapeHtml(formatEditable(v)) + '" placeholder="—" aria-label="' + escapeHtml(aria) + '"></td>';
      }).join('');
      var dCells = derived.map(function (m) {
        var dv = companyMetricValue(c.id, period, m);
        return '<td class="derived-cell' + (dv == null ? ' is-empty' : '') + '" data-derived-cell="' + escapeHtml(c.id + '|' + m.id) + '">' + escapeHtml(fmtValue(dv, m)) + '</td>';
      }).join('');
      return '<tr data-company-row="' + escapeHtml(c.id) + '">' +
        '<th scope="row" class="col-company"><span class="company-cell"><span class="color-dot" style="background:' + escapeHtml(c.color) + '"></span>' + escapeHtml(c.name) + '</span></th>' +
        cells + dCells +
      '</tr>';
    }).join('');

    html += '<div class="table-scroll" role="region" aria-label="数据录入表格" tabindex="0">' +
      '<table class="data-table entry-table">' +
        '<thead><tr><th scope="col" class="col-company">公司</th>' + headCells + derivedHead + '</tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
    '</div>' +
    '<div class="entry-hint" id="entryHint" role="status" aria-live="polite"></div>';

    root.innerHTML = html;
  }

  function updateEntrySummary() {
    var inputs = inputMetrics();
    var totalCells = state.companies.length * inputs.length;
    var filled = 0;
    state.companies.forEach(function (c) {
      inputs.forEach(function (m) { if (rawVal(c.id, ui.period, m.id) != null) filled++; });
    });
    var el = document.getElementById('entryCount');
    if (el) el.textContent = '已录 ' + filled + ' / ' + totalCells + ' 格';
  }
  function setEntryHint(msg, isError) {
    var el = document.getElementById('entryHint');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('error', !!isError);
  }
  function renderRowDerived(companyId) {
    derivedMetrics().forEach(function (m) {
      var cell = document.querySelector('[data-derived-cell="' + companyId + '|' + m.id + '"]');
      if (!cell) return;
      var v = companyMetricValue(companyId, ui.period, m);
      cell.textContent = fmtValue(v, m);
      cell.classList.toggle('is-empty', v == null);
    });
  }
  function handleEntryInput(el) {
    var companyId = el.dataset.company;
    var metricId = el.dataset.metric;
    var raw = el.value.trim();
    var res = parseImportNumber(raw);
    if (res.empty) {
      setRecord(companyId, ui.period, metricId, null);
      el.classList.remove('invalid');
      el.removeAttribute('aria-invalid');
      if (!document.querySelector('[data-entry-input].invalid')) setEntryHint('');
      renderRowDerived(companyId);
      updateEntrySummary();
      scheduleSave();
    } else if (res.error) {
      el.classList.add('invalid');
      el.setAttribute('aria-invalid', 'true');
      var saved = rawVal(companyId, ui.period, metricId);
      setEntryHint('无法识别的数值「' + raw + '」。' + (saved == null ? '该格保持为空' : '该格仍保留上一次的有效值 ' + formatEditable(saved)) + '；移开光标后恢复。', true);
    } else {
      setRecord(companyId, ui.period, metricId, res.value);
      el.classList.remove('invalid');
      el.removeAttribute('aria-invalid');
      if (!document.querySelector('[data-entry-input].invalid')) setEntryHint('');
      renderRowDerived(companyId);
      updateEntrySummary();
      scheduleSave();
    }
  }
  function carryFromPrevMonth() {
    var prev = addMonths(ui.period, -1);
    var filled = 0;
    state.companies.forEach(function (c) {
      inputMetrics().forEach(function (m) {
        if (rawVal(c.id, ui.period, m.id) == null) {
          var pv = rawVal(c.id, prev, m.id);
          if (pv != null) { setRecord(c.id, ui.period, m.id, pv); filled++; }
        }
      });
    });
    if (filled) {
      scheduleSave();
      renderEntry();
      toast('已从 ' + periodLabel(prev) + ' 沿用 ' + filled + ' 个指标值');
    } else {
      toast('没有可沿用的 ' + periodLabel(prev) + ' 数据（或本期已填满）');
    }
  }

  // =========================================================
  // 粘贴导入
  // =========================================================
  function splitTableLines(text) {
    return String(text).replace(/\r\n?/g, '\n').replace(/[​-‍﻿]/g, '').split('\n').filter(function (l) { return l.trim() !== ''; });
  }
  function detectDelimiter(lines) {
    var first = lines[0] || '';
    if (first.indexOf('\t') >= 0) return '\t';
    if (first.indexOf(',') >= 0) return ',';
    if (first.indexOf('，') >= 0) return '，';
    return '\t';
  }
  function splitCsvLine(line, delim) {
    if (delim === '\t') return line.split('\t').map(function (s) { return s.trim(); });
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === delim) {
        out.push(cur.trim()); cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  function normHeader(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
  }
  function parseMetricHeader(h) {
    var s = String(h == null ? '' : h).trim();
    var unit = '';
    var m = s.match(/^(.+?)[（(]([^()（）]+)[)）]$/);
    if (m) { s = m[1].trim(); unit = m[2].trim(); }
    return { name: s, unit: unit };
  }
  function resolveMetricRef(name, unit) {
    var n = normName(name);
    if (!n) return null;
    var builtin = null, custom = null;
    for (var i = 0; i < state.metrics.length; i++) {
      var m = state.metrics[i];
      if (normName(m.name) === n) {
        if (m.builtin) builtin = m; else custom = m;
        if (builtin) break;
      }
    }
    if (builtin) {
      if (builtin.kind === 'derived') return { type: 'derived', key: 'derived:' + builtin.id, name: builtin.name, unit: builtin.unit };
      return { type: 'builtin', key: 'id:' + builtin.id, id: builtin.id, name: builtin.name, unit: builtin.unit, agg: builtin.agg };
    }
    if (custom) return { type: 'custom', key: 'id:' + custom.id, id: custom.id, name: custom.name, unit: custom.unit, agg: custom.agg };
    var u = unit || '';
    if (!u && n.charAt(n.length - 1) === '率') u = '%';
    var agg = (u === '%' || u.indexOf('%') >= 0) ? 'avg' : 'sum';
    return { type: 'new', key: 'new:' + n, name: String(name).trim(), unit: u, agg: agg };
  }

  function buildImportPlan(text) {
    var lines = splitTableLines(text);
    if (!lines.length) return { ok: false, error: '没有可解析的内容。', issues: [] };
    var delim = detectDelimiter(lines);
    var header = splitCsvLine(lines[0], delim);
    var dataLines = lines.slice(1);
    if (!dataLines.length) return { ok: false, error: '只有表头行，没有数据行。请连同数据一起复制粘贴。', issues: [] };
    var H = header.map(normHeader);
    var idxCompany = -1, idxPeriod = -1, idxMetric = -1, idxValue = -1;
    H.forEach(function (h, i) {
      if (idxCompany < 0 && /公司|企业|客户名称/.test(h)) idxCompany = i;
      if (idxPeriod < 0 && /月份|期间|年月|日期/.test(h)) idxPeriod = i;
      if (idxMetric < 0 && /指标|项目/.test(h)) idxMetric = i;
      if (idxValue < 0 && /数值|^值$|金额|数量/.test(h)) idxValue = i;
    });
    var isLong = (idxCompany >= 0 && idxPeriod >= 0 && idxMetric >= 0 && idxValue >= 0);

    var plan = {
      ok: true, format: isLong ? 'long' : 'wide', rows: [], issues: [],
      newCompanies: [], existingCompanies: [], newMetrics: [], existingMetrics: [], ignoredMetrics: [],
      periods: [], overwriteCount: 0
    };
    var seenCompanies = {};
    var rowMap = {};
    var existingCompanySet = {};
    state.companies.forEach(function (c) { existingCompanySet[normName(c.name)] = true; });

    var registerRef = function (ref) {
      if (!ref) return;
      var arr = ref.type === 'new' ? plan.newMetrics : (ref.type === 'derived' ? plan.ignoredMetrics : plan.existingMetrics);
      for (var k = 0; k < arr.length; k++) if (arr[k].key === ref.key) return;
      arr.push({ key: ref.key, id: ref.id || null, name: ref.name, unit: ref.unit || '', agg: ref.agg || null, type: ref.type });
    };

    var addRow = function (rawCompany, rawPeriod, ref, rawValue, lineNo) {
      var companyName = String(rawCompany == null ? '' : rawCompany).trim();
      if (!companyName) { plan.issues.push({ line: lineNo, message: '缺少公司名称，已跳过' }); return; }
      var period = normalizePeriod(rawPeriod);
      if (!period) { plan.issues.push({ line: lineNo, message: '无法识别月份「' + String(rawPeriod == null ? '' : rawPeriod).trim() + '」，应为 2026-11 / 2026年11月 / 202611 等' }); return; }
      if (!ref) { plan.issues.push({ line: lineNo, message: '缺少指标名称，已跳过' }); return; }
      if (ref.type === 'derived') return;
      var pv = parseImportNumber(rawValue);
      if (pv.empty) return;
      if (pv.error) { plan.issues.push({ line: lineNo, message: '「' + ref.name + '」的数值「' + String(rawValue).trim() + '」无法识别，已跳过' }); return; }

      var cn = normName(companyName);
      if (!seenCompanies[cn]) {
        seenCompanies[cn] = true;
        if (existingCompanySet[cn]) plan.existingCompanies.push(companyName);
        else plan.newCompanies.push(companyName);
      }
      registerRef(ref);
      if (plan.periods.indexOf(period) < 0) plan.periods.push(period);

      var key = cn + '|' + period + '|' + ref.key;
      var prevRow = rowMap[key];
      if (prevRow) plan.issues.push({ line: lineNo, message: '与第 ' + prevRow.line + ' 行为相同公司/月份/指标，将以后者（本行）为准' });
      rowMap[key] = { companyName: companyName, companyKey: cn, period: period, ref: ref, value: pv.value, line: lineNo };
    };

    if (!isLong) {
      var companyCol = idxCompany >= 0 ? idxCompany : 0;
      var periodCol = idxPeriod >= 0 ? idxPeriod : (companyCol === 1 ? 0 : 1);
      if (periodCol === companyCol) periodCol = companyCol === 0 ? 1 : 0;
      var colRefs = [];
      var colSeen = {};
      for (var ci = 0; ci < header.length; ci++) {
        if (ci === companyCol || ci === periodCol) continue;
        var rawH = String(header[ci] == null ? '' : header[ci]).trim();
        if (!rawH) continue;
        var parsedH = parseMetricHeader(rawH);
        var refH = resolveMetricRef(parsedH.name, parsedH.unit);
        if (!refH) continue;
        if (refH.type === 'derived') { registerRef(refH); continue; }
        if (colSeen[refH.key]) { plan.issues.push({ line: 1, message: '重复的指标列「' + rawH + '」，仅使用第一列' }); continue; }
        colSeen[refH.key] = true;
        colRefs.push({ col: ci, ref: refH });
      }
      if (!colRefs.length) return { ok: false, error: '未在表头中找到可导入的指标列。宽表格式应为「公司 | 月份 | 指标1 | 指标2 …」。', issues: plan.issues };
      dataLines.forEach(function (ln, k) {
        var cells = splitCsvLine(ln, delim);
        var lineNo = k + 2;
        if (!cells.some(function (x) { return String(x).trim() !== ''; })) return;
        var cRaw = cells[companyCol], pRaw = cells[periodCol];
        if (!String(cRaw == null ? '' : cRaw).trim()) { plan.issues.push({ line: lineNo, message: '缺少公司名称，已跳过该行' }); return; }
        if (!normalizePeriod(pRaw)) { plan.issues.push({ line: lineNo, message: '无法识别月份「' + String(pRaw == null ? '' : pRaw).trim() + '」，已跳过该行' }); return; }
        colRefs.forEach(function (cr) { addRow(cRaw, pRaw, cr.ref, cells[cr.col], lineNo); });
      });
    } else {
      dataLines.forEach(function (ln, k) {
        var cells = splitCsvLine(ln, delim);
        var lineNo = k + 2;
        if (!cells.some(function (x) { return String(x).trim() !== ''; })) return;
        var metricName = String(cells[idxMetric] == null ? '' : cells[idxMetric]).trim();
        if (!metricName) { plan.issues.push({ line: lineNo, message: '缺少指标名称，已跳过该行' }); return; }
        var parsedL = parseMetricHeader(metricName);
        var refL = resolveMetricRef(parsedL.name, parsedL.unit);
        if (refL && refL.type === 'derived') { registerRef(refL); return; }
        addRow(cells[idxCompany], cells[idxPeriod], refL, cells[idxValue], lineNo);
      });
    }

    plan.rows = Object.keys(rowMap).map(function (k) { return rowMap[k]; }).sort(function (a, b) { return a.line - b.line; });
    plan.periods.sort();
    var ov = 0;
    plan.rows.forEach(function (row) {
      if (row.ref.type === 'new') return;
      var cid = null;
      for (var i = 0; i < state.companies.length; i++) if (normName(state.companies[i].name) === row.companyKey) { cid = state.companies[i].id; break; }
      if (cid && row.ref.id && rawVal(cid, row.period, row.ref.id) != null) ov++;
    });
    plan.overwriteCount = ov;
    return plan;
  }

  function applyImportPlan(plan) {
    var companyMap = {};
    state.companies.forEach(function (c) { companyMap[normName(c.name)] = c; });
    var createdCompanies = [];
    plan.newCompanies.forEach(function (name) {
      var key = normName(name);
      if (companyMap[key]) return;
      var c = { id: uid('c_'), name: String(name).trim(), color: nextColor() };
      state.companies.push(c);
      companyMap[key] = c;
      createdCompanies.push(c.name);
    });
    var createdMetrics = [];
    var refToId = {};
    plan.existingMetrics.forEach(function (em) { if (em.id) refToId[em.key] = em.id; });
    plan.newMetrics.forEach(function (nm) {
      var existing = null;
      for (var i = 0; i < state.metrics.length; i++) if (normName(state.metrics[i].name) === normName(nm.name)) { existing = state.metrics[i]; break; }
      if (existing) { refToId[nm.key] = existing.id; return; }
      var m = { id: uid('m_'), name: nm.name, unit: nm.unit || '', agg: nm.agg === 'avg' ? 'avg' : 'sum', kind: 'input', builtin: false };
      state.metrics.push(m);
      refToId[nm.key] = m.id;
      createdMetrics.push(m);
    });

    var written = 0, overwritten = 0;
    var touched = {};
    plan.rows.forEach(function (row) {
      var c = companyMap[row.companyKey];
      if (!c) return;
      var mid = row.ref.type === 'new' ? refToId[row.ref.key] : row.ref.id;
      if (!mid) return;
      if (rawVal(c.id, row.period, mid) != null) overwritten++;
      setRecord(c.id, row.period, mid, row.value);
      written++;
      touched[row.period] = true;
    });
    return { written: written, overwritten: overwritten, createdCompanies: createdCompanies, createdMetrics: createdMetrics, periods: Object.keys(touched).sort() };
  }

  function sampleWideText() {
    var p1 = currentPeriod();
    var p0 = addMonths(p1, -1);
    var rows = [
      ['公司', '月份', '销售收入(万元)', '销售成本(万元)', '毛利额(万元)', '销售回款', '应收账款', '库存金额', '期间费用', '净利润'],
      ['示例·华东医药商业', p1, '30,120.50', '27,010.20', '3,110.30', '29,480', '40,860', '18,240', '1,640', '1,502.60'],
      ['示例·华南医药商业', p1, '21,860.00', '19,910.40', '1,949.60', '20,310', '29,600', '13,120', '1,180', '918.40'],
      ['示例·华东医药商业', p0, '29,540.00', '26,510.80', '3,029.20', '28,900', '40,120', '17,950', '1,610', '1,438.10'],
      ['示例·华北医药商业', p0, '16,880.00', '15,430.00', '1,450.00', '15,200', '22,300', '10,050', '920', '612.50']
    ];
    return rows.map(function (r) { return r.join('\t'); }).join('\n');
  }
  function sampleLongText() {
    var p1 = currentPeriod();
    var p0 = addMonths(p1, -1);
    var rows = [
      ['公司', '月份', '指标', '数值'],
      ['示例·华东医药商业', p1, '销售收入', '30210.5'],
      ['示例·华东医药商业', p1, '毛利额', '3120.3'],
      ['示例·华东医药商业', p1, '销售回款', '29080'],
      ['示例·华东医药商业', p1, '毛利率', '10.33'],
      ['示例·华东医药商业', p1, '动销品种数(个)', '1860'],
      ['示例·华南医药商业', p0, '销售收入', '20900'],
      ['示例·华南医药商业', p0, '毛利额', '1990.5'],
      ['示例·华南医药商业', p0, '净利润', '880.2']
    ];
    return rows.map(function (r) { return r.join('\t'); }).join('\n');
  }

  function runImportPreview() {
    var text = ui.import.text;
    if (!text.trim()) {
      ui.import.plan = null;
      ui.import.error = null;
      ui.import.issues = [];
      renderImportPreview();
      return;
    }
    var res = buildImportPlan(text);
    if (res.ok === false) {
      ui.import.plan = null;
      ui.import.error = res.error;
      ui.import.issues = res.issues || [];
    } else {
      ui.import.plan = res;
      ui.import.error = null;
      ui.import.issues = res.issues || [];
    }
    renderImportPreview();
  }
  function setImportText(text) {
    var ta = document.getElementById('importText');
    if (ta) ta.value = text;
    ui.import.text = text;
    ui.import.result = null;
    runImportPreview();
  }
  function issueListHtml(issues) {
    if (!issues || !issues.length) return '';
    var items = issues.slice(0, 10).map(function (it) {
      return '<li>第 ' + escapeHtml(it.line) + ' 行：' + escapeHtml(it.message) + '</li>';
    }).join('');
    var more = issues.length > 10 ? '<li>… 其余 ' + (issues.length - 10) + ' 条已省略</li>' : '';
    return '<div class="pv-issues"><strong>已跳过或需注意 ' + issues.length + ' 处：</strong><ul>' + items + more + '</ul></div>';
  }
  function renderImportPreview() {
    var pv = document.getElementById('importPreview');
    var rs = document.getElementById('importResult');
    if (!pv) return;

    if (rs) {
      if (ui.import.result) {
        var r = ui.import.result;
        var parts = ['已写入 ' + r.written + ' 条指标值'];
        if (r.createdCompanies.length) parts.push('新增公司 ' + r.createdCompanies.length + ' 家（' + r.createdCompanies.map(escapeHtml).join('、') + '）');
        if (r.createdMetrics.length) parts.push('新增自定义指标 ' + r.createdMetrics.length + ' 项（' + r.createdMetrics.map(function (m) { return escapeHtml(m.name + (m.unit ? '(' + m.unit + ')' : '')); }).join('、') + '）');
        if (r.overwritten) parts.push('覆盖已有值 ' + r.overwritten + ' 条');
        if (r.periods.length) parts.push('期间：' + r.periods.map(function (p) { return escapeHtml(periodLabel(p)); }).join('、'));
        rs.innerHTML = '<div class="import-result-ok" role="status"><h3>导入完成</h3><div>' + parts.join('；') + '。</div>' +
          '<div class="result-actions"><button type="button" class="btn btn-primary btn-sm" data-action="goto-dashboard">查看汇总分析</button>' +
          '<button type="button" class="btn btn-sm" data-action="goto-entry">去数据录入核对</button></div></div>';
      } else {
        rs.innerHTML = '';
      }
    }

    if (!ui.import.text.trim()) {
      pv.innerHTML = '<div class="empty-inline">粘贴数据后，这里会显示解析预览：识别到的公司、指标、期间、记录数与问题行。</div>';
      return;
    }
    if (ui.import.error) {
      pv.innerHTML = '<div class="preview-title">解析结果</div><div class="inline-error" role="alert"><strong>无法导入：</strong>' + escapeHtml(ui.import.error) + '</div>' + issueListHtml(ui.import.issues);
      return;
    }
    var plan = ui.import.plan;
    if (!plan || !plan.rows.length) {
      pv.innerHTML = '<div class="preview-title">解析结果</div><div class="inline-error" role="alert"><strong>没有可导入的有效记录。</strong>请检查表格格式与数值。</div>' + issueListHtml(plan && plan.issues);
      return;
    }

    var companyChips = plan.existingCompanies.map(function (n) { return '<span class="chip">' + escapeHtml(n) + '</span>'; }).join('') +
      plan.newCompanies.map(function (n) { return '<span class="chip chip-new">' + escapeHtml(n) + ' <small>新增</small></span>'; }).join('');
    var metricChips = plan.existingMetrics.map(function (m) { return '<span class="chip">' + escapeHtml(m.name) + (m.unit ? ' <small>' + escapeHtml(m.unit) + '</small>' : '') + '</span>'; }).join('') +
      plan.newMetrics.map(function (m) { return '<span class="chip chip-new">' + escapeHtml(m.name) + (m.unit ? ' <small>' + escapeHtml(m.unit) + '</small>' : '') + ' <small>新增 · ' + (m.agg === 'avg' ? '简单平均' : '合计求和') + '</small></span>'; }).join('') +
      plan.ignoredMetrics.map(function (m) { return '<span class="chip chip-ignored">' + escapeHtml(m.name) + ' <small>忽略：自动计算</small></span>'; }).join('');

    var periodsTxt = plan.periods.slice(0, 4).map(function (p) { return periodLabel(p); }).join('、') + (plan.periods.length > 4 ? ' 等 ' + plan.periods.length + ' 个月' : '');
    var companyCount = plan.existingCompanies.length + plan.newCompanies.length;

    pv.innerHTML = '<div class="preview-title">解析预览</div>' +
      '<div class="preview-grid">' +
        '<div><span class="pv-label">识别格式</span><span class="pv-val">' + (plan.format === 'long' ? '长表' : '宽表') + '</span></div>' +
        '<div><span class="pv-label">有效记录</span><span class="pv-val">' + plan.rows.length + ' 条</span></div>' +
        '<div><span class="pv-label">涉及期间</span><span class="pv-val">' + escapeHtml(periodsTxt) + '</span></div>' +
        '<div><span class="pv-label">覆盖已有值</span><span class="pv-val' + (plan.overwriteCount ? ' warn' : '') + '">' + plan.overwriteCount + ' 条</span></div>' +
      '</div>' +
      '<div class="pv-block"><h4>公司（' + companyCount + '：已有 ' + plan.existingCompanies.length + ' · 新增 ' + plan.newCompanies.length + '）</h4><div class="chip-wrap">' + companyChips + '</div></div>' +
      '<div class="pv-block"><h4>指标（' + (plan.existingMetrics.length + plan.newMetrics.length) + ' 可导入' + (plan.ignoredMetrics.length ? ' · ' + plan.ignoredMetrics.length + ' 忽略' : '') + '）</h4><div class="chip-wrap">' + metricChips + '</div></div>' +
      issueListHtml(plan.issues) +
      '<div class="preview-actions">' +
        '<button type="button" class="btn btn-primary" data-action="confirm-import">确认导入 ' + plan.rows.length + ' 条记录</button>' +
        '<span class="hint">' + (plan.overwriteCount ? '将覆盖 ' + plan.overwriteCount + ' 个已有数值，其余为新写入。' : '全部为新写入，不会覆盖已有数值。') + '</span>' +
      '</div>';
  }

  async function confirmImport() {
    var plan = ui.import.plan;
    if (!plan || !plan.rows.length) return;
    ui.import.plan = null;
    var btn = document.querySelector('[data-action="confirm-import"]');
    if (btn) { btn.disabled = true; btn.textContent = '正在导入…'; }
    var result = applyImportPlan(plan);
    await flushSave();
    ui.import.result = result;
    ui.import.text = '';
    ui.import.error = null;
    ui.import.issues = [];
    var ta = document.getElementById('importText');
    if (ta) ta.value = '';
    if (result.periods.length) ui.period = result.periods[result.periods.length - 1];
    if (!getMetric(ui.chartMetric)) ui.chartMetric = 'revenue';
    renderImportPreview();
    updateSampleBanner();
    toast('已导入 ' + result.written + ' 条记录');
  }

  // =========================================================
  // 通用统计 / 表单辅助
  // =========================================================
  function avgOf(values) {
    var sum = 0, n = 0;
    values.forEach(function (v) { if (v != null && isFinite(v)) { sum += v; n++; } });
    return n ? sum / n : null;
  }
  function sumOf(values) {
    var sum = 0, n = 0;
    values.forEach(function (v) { if (v != null && isFinite(v)) { sum += v; n++; } });
    return n ? sum : null;
  }
  function minMaxOf(values) {
    var list = values.filter(function (v) { return v != null && isFinite(v); });
    if (!list.length) return null;
    return { min: Math.min.apply(null, list), max: Math.max.apply(null, list) };
  }
  function fmtDays(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    return fmtNum(v, digits == null ? 1 : digits, 0);
  }
  function payDurHtml(v) {
    if (v == null || !isFinite(v)) return '<span class="empty-cell">—</span>';
    return fmtNum(v, 1, 1);
  }
  function parseOptionalNonNeg(raw) {
    var res = parseImportNumber(raw);
    if (res.empty) return { value: null };
    if (res.error) return { error: true };
    if (res.value < 0) return { negative: true };
    return { value: res.value };
  }
  function kpiCardHtml(opts) {
    return '<div class="kpi' + (opts.main ? ' kpi-main' : '') + '">' +
      '<div class="kpi-label">' + escapeHtml(opts.label) + (opts.unit ? '<span class="kpi-unit">' + escapeHtml(opts.unit) + '</span>' : '') + '</div>' +
      '<div class="kpi-value">' + (opts.value == null ? '—' : escapeHtml(String(opts.value))) + '</div>' +
      '<div class="kpi-foot">' + (opts.foot || '') + '</div>' +
    '</div>';
  }
  function rangeFoot(range) {
    if (!range) return '暂无数据';
    return '最短 ' + fmtDays(range.min) + ' · 最长 ' + fmtDays(range.max) + ' 天';
  }
  function todayStamp() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function downloadCsv(fileName, header, rows) {
    var csv = [header].concat(rows).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    try {
      var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1500);
      toast('已导出 ' + fileName);
      return true;
    } catch (e) {
      toast('导出失败：' + errMsg(e), 'error');
      return false;
    }
  }

  // =========================================================
  // 供应商管理
  // =========================================================
  function filteredSuppliers() {
    var f = ui.suppliers;
    var q = String(f.q || '').trim().toLowerCase();
    return state.suppliers.filter(function (s) {
      if (f.pos === 'none') { if (s.positions.length) return false; }
      else if (f.pos !== 'all') { if (s.positions.indexOf(f.pos) < 0) return false; }
      if (!supplierColsMatch(s)) return false;
      if (!q) return true;
      var hay = [s.name, s.owner || '', s.docType || '', s.settlement, s.note, s.contractTerms, s.contractFile, s.positions.join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function supplierStats(list) {
    return {
      count: list.length,
      varietySum: sumOf(list.map(function (s) { return s.varietyCount; })),
      amountSum: sumOf(list.map(function (s) { return s.amount; })),
      arrivalAvg: avgOf(list.map(function (s) { return s.arrivalDays; })),
      arrivalRange: minMaxOf(list.map(function (s) { return s.arrivalDays; })),
      paymentAvg: avgOf(list.map(function (s) { return s.paymentDays; })),
      paymentRange: minMaxOf(list.map(function (s) { return s.paymentDays; })),
      payDurationAvg: avgOf(list.map(function (s) { return s.payDurationDays; })),
      posCounts: SUPPLIER_POSITIONS.map(function (p) {
        return { name: p, count: list.filter(function (s) { return s.positions.indexOf(p) >= 0; }).length };
      })
    };
  }
  function supplierFormHtml() {
    var editing = null;
    if (ui.suppliers.editingId) {
      for (var i = 0; i < state.suppliers.length; i++) {
        if (state.suppliers[i].id === ui.suppliers.editingId) { editing = state.suppliers[i]; break; }
      }
    }
    var s = editing || { name: '', owner: '', arrivalDays: null, paymentDays: null, docType: '', payDurationDays: null, settlement: '', varietyCount: null, amount: null, positions: [], note: '', contractTerms: '', contractFile: '', paymentBasis: 'estimate' };
    var checks = SUPPLIER_POSITIONS.map(function (p) {
      var on = s.positions.indexOf(p) >= 0;
      return '<label class="check-chip"><input type="checkbox" name="positions" value="' + escapeHtml(p) + '"' + (on ? ' checked' : '') + '><span>' + escapeHtml(p) + '</span></label>';
    }).join('');
    return '<section class="panel form-panel" id="supplierFormPanel" aria-label="' + (editing ? '编辑供应商' : '新增供应商') + '">' +
      '<div class="panel-head"><div><h3 class="panel-title">' + (editing ? '编辑供应商 · ' + escapeHtml(editing.name) : '新增供应商') + '</h3>' +
      '<p class="panel-sub">带 * 为必填；数值留空表示暂未掌握；定位可多选，一家供应商可同时属于多个定位。付款依据标记（合同 / 估算）随看板数据载入生成：合同明确账期的标「合同」，无合同依据的标「估算」。单据类型、供应商付款时长取自「付款时长」表（单据类型取最新一张单据，付款时长为已支付单据的平均天数），可在此修正。</p></div></div>' +
      '<form id="supplierForm" class="entity-form" autocomplete="off" novalidate>' +
        '<div class="form-grid">' +
          '<div class="form-field span-2"><label for="supName">供应商名称 <span class="req">*</span></label>' +
            '<input class="text-input" id="supName" name="name" maxlength="60" value="' + escapeHtml(s.name) + '" placeholder="如：华东医药商业" required></div>' +
          '<div class="form-field"><label for="supOwner">负责人</label>' +
            '<input class="text-input" id="supOwner" name="owner" maxlength="20" value="' + escapeHtml(s.owner || '') + '" placeholder="采购负责人，如：陈国程"></div>' +
          '<div class="form-field"><label for="supSettlement">结算方式</label>' +
            '<input class="text-input" id="supSettlement" name="settlement" list="settlementSuggestions" maxlength="30" value="' + escapeHtml(s.settlement) + '" placeholder="如：月结30天"></div>' +
          '<div class="form-field"><label for="supArrival">报货在途天数（天）</label>' +
            '<input class="text-input" id="supArrival" name="arrivalDays" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(s.arrivalDays)) + '" placeholder="如：7"></div>' +
          '<div class="form-field"><label for="supPayment">付款周期（天）</label>' +
            '<input class="text-input" id="supPayment" name="paymentDays" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(s.paymentDays)) + '" placeholder="如：30"></div>' +
          '<div class="form-field"><label for="supDocType">单据类型</label>' +
            '<input class="text-input" id="supDocType" name="docType" list="docTypeSuggestions" maxlength="20" value="' + escapeHtml(s.docType || '') + '" placeholder="如：预付款、对公付款">' +
            '<datalist id="docTypeSuggestions"><option value="预付款"></option><option value="对公付款"></option></datalist></div>' +
          '<div class="form-field"><label for="supPayDuration">供应商付款时长（天）</label>' +
            '<input class="text-input" id="supPayDuration" name="payDurationDays" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(s.payDurationDays)) + '" placeholder="如：3.2"></div>' +
          '<div class="form-field"><label for="supVariety">品种数量（个）</label>' +
            '<input class="text-input" id="supVariety" name="varietyCount" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(s.varietyCount)) + '" placeholder="如：12"></div>' +
          '<div class="form-field"><label for="supAmount">规模金额（万元）</label>' +
            '<input class="text-input" id="supAmount" name="amount" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(s.amount)) + '" placeholder="如：860"></div>' +
          '<div class="form-field span-2"><span class="field-label-static">定位（可多选）</span><div class="pos-checks" role="group" aria-label="供应商定位">' + checks + '</div></div>' +
          '<div class="form-field span-2"><label for="supContractTerms">合同付款条款（依据）</label>' +
            '<textarea class="text-input contract-textarea" id="supContractTerms" name="contractTerms" rows="2" maxlength="300" placeholder="上游合同中的付款/账期条款要点，如：每月20日对账，收到发票后5个工作日内付款">' + escapeHtml(s.contractTerms || '') + '</textarea></div>' +
          '<div class="form-field span-2"><label for="supContractFile">合同文件</label>' +
            '<input class="text-input" id="supContractFile" name="contractFile" maxlength="200" value="' + escapeHtml(s.contractFile || '') + '" placeholder="如：九州通-浙江睿择合同.pdf"></div>' +
          '<div class="form-field span-2"><label for="supNote">备注（可选）</label>' +
            '<input class="text-input" id="supNote" name="note" maxlength="80" value="' + escapeHtml(s.note) + '" placeholder="如：付款依据 / 补充说明"></div>' +
        '</div>' +
        '<div class="form-actions">' +
          '<button type="submit" class="btn btn-primary">' + (editing ? '保存修改' : '添加供应商') + '</button>' +
          '<button type="button" class="btn" data-action="supplier-cancel">取消</button>' +
          '<span class="form-error" id="supplierFormError" role="alert"></span>' +
        '</div>' +
      '</form>' +
    '</section>';
  }
  function basisTagHtml(s) {
    if (s.paymentBasis === 'contract') {
      var tip = '付款周期依据上游合同' + (s.contractFile ? '：' + s.contractFile : '');
      return '<span class="basis-tag" data-basis="contract" title="' + escapeHtml(tip) + '">合同</span>';
    }
    if (s.paymentBasis === 'estimate') {
      return '<span class="basis-tag" data-basis="estimate" title="无明确合同账期：按「供应商情况」表的结算方式估算">估算</span>';
    }
    return '';
  }
  function supplierFilterRowHtml() {
    var f = supCols();
    return '<tr class="col-filter-row">' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'name', f.name, false, '供应商') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('sup', 'owner', f.owner, ownerFilterOptions('sup'), '负责人') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('sup', 'pos', ui.suppliers.pos || 'all', posFilterOptions(), '定位') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'varietyCount', f.varietyCount, true, '品种数量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'amount', f.amount, true, '规模金额（万元）') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'arrivalDays', f.arrivalDays, true, '报货在途天数') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'paymentDays', f.paymentDays, true, '付款周期') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('sup', 'docType', f.docType, docTypeFilterOptions(), '单据类型') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'payDuration', f.payDuration, true, '供应商付款时长') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'settlement', f.settlement, false, '结算方式') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('sup', 'note', f.note, false, '付款依据 / 备注') + '</th>' +
      '<th scope="col" class="col-filter-cell"></th>' +
    '</tr>';
  }
  function supplierTableHtml(list) {
    var isEmpty = !list.length;
    var st = supplierStats(list);
    var rows = isEmpty
      ? '<tr class="empty-row"><td colspan="12">没有符合筛选条件的供应商。可调整列筛选、搜索词或定位筛选，或点击「清除列筛选」。</td></tr>'
      : list.map(function (s) {
      var pos = s.positions.length
        ? s.positions.map(function (p) { return '<span class="pos-tag" data-pos="' + escapeHtml(p) + '">' + escapeHtml(p) + '</span>'; }).join('')
        : '<span class="empty-cell">未标注</span>';
      return '<tr>' +
        '<th scope="row" class="col-company"><span class="company-cell">' + escapeHtml(s.name) + '</span></th>' +
        '<td class="owner-cell">' + (s.owner ? escapeHtml(s.owner) : '<span class="empty-cell">—</span>') + '</td>' +
        '<td><span class="pos-tags">' + pos + '</span></td>' +
        '<td class="num">' + (s.varietyCount == null ? '<span class="empty-cell">—</span>' : fmtNum(s.varietyCount, 0, 0)) + '</td>' +
        '<td class="num">' + (s.amount == null ? '<span class="empty-cell">—</span>' : fmtNum(s.amount, 2, 2)) + '</td>' +
        '<td class="num">' + fmtDays(s.arrivalDays) + '</td>' +
        '<td class="num">' + fmtDays(s.paymentDays) + basisTagHtml(s) + '</td>' +
        '<td>' + (s.docType ? escapeHtml(s.docType) : '<span class="empty-cell">—</span>') + '</td>' +
        '<td class="num">' + payDurHtml(s.payDurationDays) + '</td>' +
        '<td class="settle-cell"' + (s.contractTerms ? ' title="' + escapeHtml(s.contractTerms) + '"' : '') + '>' + (s.settlement ? escapeHtml(s.settlement) : '<span class="empty-cell">—</span>') + '</td>' +
        '<td class="note-cell"' + (s.note ? ' title="' + escapeHtml(s.note) + '"' : '') + '>' + (s.note ? escapeHtml(s.note) : '<span class="empty-cell">—</span>') + '</td>' +
        '<td class="action-cell"><button type="button" class="btn btn-sm" data-action="supplier-edit" data-id="' + escapeHtml(s.id) + '">编辑</button> <button type="button" class="btn btn-sm btn-danger" data-action="supplier-delete" data-id="' + escapeHtml(s.id) + '">删除</button></td>' +
      '</tr>';
    }).join('');
    var totalRow = '<tr class="total-row">' +
      '<td class="col-company">合计 / 平均</td>' +
      '<td>—</td>' +
      '<td>—</td>' +
      '<td class="num">' + (st.varietySum == null ? '—' : fmtNum(st.varietySum, 0, 0)) + '</td>' +
      '<td class="num">' + (st.amountSum == null ? '—' : fmtNum(st.amountSum, 2, 2)) + '</td>' +
      '<td class="num">' + fmtDays(st.arrivalAvg) + '</td>' +
      '<td class="num">' + fmtDays(st.paymentAvg) + '</td>' +
      '<td>—</td>' +
      '<td class="num">' + fmtDays(st.payDurationAvg) + '</td>' +
      '<td>—</td><td>—</td><td></td>' +
    '</tr>';
    var contractN = list.filter(function (s) { return s.paymentBasis === 'contract'; }).length;
    return '<div class="table-scroll" role="region" aria-label="供应商台账" tabindex="0">' +
      '<table class="data-table supplier-table" aria-label="供应商台账">' +
        '<thead><tr>' +
          '<th scope="col" class="col-company">供应商</th>' +
          '<th scope="col">负责人</th>' +
          '<th scope="col">定位</th>' +
          '<th scope="col" class="num"><span class="th-name">品种数量</span><span class="th-unit">个</span></th>' +
          '<th scope="col" class="num"><span class="th-name">规模金额</span><span class="th-unit">万元</span></th>' +
          '<th scope="col" class="num"><span class="th-name">报货在途天数</span><span class="th-unit">天</span></th>' +
          '<th scope="col" class="num"><span class="th-name">付款周期</span><span class="th-unit">天</span></th>' +
          '<th scope="col">单据类型</th>' +
          '<th scope="col" class="num"><span class="th-name">供应商付款时长</span><span class="th-unit">天</span></th>' +
          '<th scope="col">结算方式（合同摘要）</th>' +
          '<th scope="col">付款依据 / 备注</th>' +
          '<th scope="col">操作</th>' +
        '</tr>' + supplierFilterRowHtml() + '</thead>' +
        '<tbody>' + rows + '</tbody>' +
        (isEmpty ? '' : '<tfoot>' + totalRow + '</tfoot>') +
      '</table>' +
    '</div>' +
    '<div class="table-footnote"><span>合计 / 平均基于当前显示的 ' + list.length + ' 家供应商；表头下方每列可筛选（列筛选与上方搜索、定位筛选叠加生效；数值列输入数字精确匹配、最小-最大 或 >=n / <=n）；报货在途天数、付款周期、供应商付款时长为已填值供应商的简单平均。单据类型取「付款时长」表最新一张单据（按首次提单日期，同日按单据编号）的「单据类型」；供应商付款时长 = 已支付单据（支付日期有值）的（支付日期 − 首次提单日期）平均天数（按日期时间差换算为天，保留 1 位小数），无单据显示「—」。付款周期中 ' + contractN + ' 家标「合同」为上游合同明确的账期，其余按结算方式估算；悬停「付款周期」「结算方式」可看合同条款要点。</span></div>';
  }
  function renderSuppliers() {
    var root = $('#view-suppliers');
    if (!root || !state) return;
    var all = state.suppliers;
    var hasData = all.length > 0;
    var html = '<div class="view-head">' +
      '<div><h2 class="view-title">供应商管理</h2><p class="view-sub">维护供应商的负责人（采购负责人）、报货在途天数、付款周期、单据类型、供应商付款时长（付款时长表）、结算方式（含上游合同付款条款）、规模（品种数量、金额）与定位；付款周期旁标注依据（合同 / 估算）；规模为静态档案，可随时修改，所有修改自动保存到本机。</p></div>' +
      '<div class="head-actions">' +
        '<button type="button" class="btn" data-action="import-kanban-xlsx" title="选择与《看板数据.xlsx》相同结构的表格（.xlsx），在本机重新计算供应商与品种周转">导入看板表格（.xlsx）</button>' +
        '<button type="button" class="btn" data-action="export-suppliers"' + (hasData ? '' : ' disabled') + '>导出 CSV</button>' +
        '<button type="button" class="btn btn-primary" data-action="supplier-new">新增供应商</button>' +
      '</div>' +
    '</div>';

    if (ui.suppliers.formOpen) html += supplierFormHtml();
    if (hasData) html += seedNoteHtml('suppliers');

    if (!hasData) {
      if (!ui.suppliers.formOpen) {
        var seed = kanbanSeed();
        html += '<div class="empty-state">' +
          '<span class="empty-icon">' + ICON_EMPTY + '</span>' +
          '<h2 class="empty-title">还没有供应商档案</h2>' +
          '<p class="empty-text">' + (seed
            ? '可一键载入《' + escapeHtml(seed.meta && seed.meta.source ? seed.meta.source : '看板数据.xlsx') + '》的聚合结果（' + fmtNum(seed.suppliers.length, 0, 0) + ' 家供应商：报货在途天数、付款周期与结算方式（含 ' + fmtNum((seed.meta && seed.meta.contracts && seed.meta.contracts.matchedSuppliers) || 0, 0, 0) + ' 家上游合同付款条款）、品种数量、金额与定位），也可以新增或手工维护。'
            : '新增第一家供应商，记录报货在途天数、付款周期、结算方式、规模（品种数量、金额）与定位（大流通、药企、批发、贴牌、乐药）；也可以载入示例数据快速体验。') + '</p>' +
          '<div class="empty-actions">' +
            (seed ? '<button type="button" class="btn btn-primary" data-action="load-kanban">载入看板原始数据（' + fmtNum(seed.suppliers.length, 0, 0) + ' 家）</button>' : '') +
            '<button type="button" class="btn' + (seed ? '' : ' btn-primary') + '" data-action="import-kanban-xlsx">导入看板表格（.xlsx）</button>' +
            '<button type="button" class="btn" data-action="supplier-new">新增供应商</button>' +
            '<button type="button" class="btn" data-action="load-sample">载入示例数据</button>' +
          '</div>' +
        '</div>';
      }
      root.innerHTML = html;
      return;
    }

    var st = supplierStats(all);
    var tagged = all.filter(function (s) { return s.positions.length; }).length;
    var varietyOwners = all.filter(function (s) { return s.varietyCount != null; }).length;
    var amountAvg = avgOf(all.map(function (s) { return s.amount; }));
    var contractN = all.filter(function (s) { return s.paymentBasis === 'contract'; }).length;
    html += '<div class="kpi-grid">' +
      kpiCardHtml({ main: true, label: '供应商总数', unit: '家', value: String(st.count), foot: '已标注定位 ' + tagged + ' 家' }) +
      kpiCardHtml({ label: '合作品种总数', unit: '个', value: st.varietySum == null ? null : fmtNum(st.varietySum, 0, 0), foot: varietyOwners ? '来自 ' + varietyOwners + ' 家供应商' : '暂无数据' }) +
      kpiCardHtml({ label: '规模金额合计', unit: '万元', value: st.amountSum == null ? null : fmtNum(st.amountSum, 2, 2), foot: amountAvg == null ? '暂无数据' : '家均 ' + fmtNum(amountAvg, 2, 2) + ' 万元' }) +
      kpiCardHtml({ label: '平均报货在途天数', unit: '天', value: fmtDays(st.arrivalAvg), foot: rangeFoot(st.arrivalRange) }) +
      kpiCardHtml({ label: '平均付款周期', unit: '天', value: fmtDays(st.paymentAvg), foot: st.paymentRange ? ('范围 ' + fmtDays(st.paymentRange.min) + '–' + fmtDays(st.paymentRange.max) + ' 天' + (contractN ? ' · 合同 ' + contractN + ' 家' : '')) : (contractN ? '合同 ' + contractN + ' 家' : '暂无数据') }) +
    '</div>';

    var maxPos = Math.max.apply(null, st.posCounts.map(function (p) { return p.count; }).concat([1]));
    var posRows = st.posCounts.map(function (p) {
      var pct = Math.round((p.count / maxPos) * 100);
      return '<div class="bar-row">' +
        '<span class="bar-name">' + escapeHtml(p.name) + '</span>' +
        '<div class="bar-track" role="img" aria-label="' + escapeHtml(p.name + ' ' + p.count + ' 家') + '"><div class="bar-fill' + (pct ? '' : ' zero') + '" style="width:' + pct + '%"></div></div>' +
        '<span class="bar-val">' + p.count + ' 家</span>' +
      '</div>';
    }).join('');
    html += '<section class="panel">' +
      '<div class="panel-head"><div><h3 class="panel-title">定位分布</h3><p class="panel-sub">一家供应商可同时具有多个定位，各定位数量之和可能大于供应商总数。</p></div></div>' +
      '<div class="bar-list compact">' + posRows + '</div>' +
    '</section>';

    var filterOpts = '<option value="all">全部定位</option>' + SUPPLIER_POSITIONS.map(function (p) {
      return '<option value="' + escapeHtml(p) + '"' + (ui.suppliers.pos === p ? ' selected' : '') + '>' + escapeHtml(p) + '</option>';
    }).join('') + '<option value="none"' + (ui.suppliers.pos === 'none' ? ' selected' : '') + '>未标注定位</option>';

    html += '<div class="toolbar">' +
      '<input type="search" class="text-input search-input" id="supplierSearch" placeholder="搜索名称、负责人、单据类型、结算方式、合同条款…" aria-label="搜索供应商" value="' + escapeHtml(ui.suppliers.q) + '">' +
      '<select class="text-input" id="supplierPosFilter" aria-label="按定位筛选">' + filterOpts + '</select>' +
      '<span class="entry-count" id="supplierFilterCount" role="status" aria-live="polite"></span>' +
      '<button type="button" class="btn btn-sm" id="supClearColFilters" data-action="clear-sup-colfilters"' + (supColsActiveCount() ? '' : ' disabled') + '>清除列筛选</button>' +
      '<span class="hint col-filter-hint">列筛选：文本包含；数值可输入 100、100-500、&gt;=100、&lt;=500</span>' +
    '</div>' +
    '<div id="supplierTableWrap"></div>';

    root.innerHTML = html;
    refreshSupplierRows();
  }
  function refreshSupplierRows() {
    var list = filteredSuppliers();
    var wrap = document.getElementById('supplierTableWrap');
    if (wrap) wrap.innerHTML = supplierTableHtml(list);
    var cnt = document.getElementById('supplierFilterCount');
    if (cnt) cnt.textContent = '显示 ' + list.length + ' / ' + state.suppliers.length + ' 家';
    var ps = document.getElementById('supplierPosFilter');
    if (ps) ps.value = ui.suppliers.pos || 'all';
    var cb = document.getElementById('supClearColFilters');
    if (cb) cb.disabled = !(supColsActiveCount() > 0);
  }
  function openSupplierForm(id) {
    ui.suppliers.formOpen = true;
    ui.suppliers.editingId = id || null;
    renderSuppliers();
    var panel = document.getElementById('supplierFormPanel');
    if (panel && panel.scrollIntoView) { try { panel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    var input = document.getElementById('supName');
    if (input) { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }
  }
  function submitSupplierForm() {
    var errEl = document.getElementById('supplierFormError');
    if (!errEl) return;
    errEl.textContent = '';
    var editingId = ui.suppliers.editingId;
    var editing = null;
    if (editingId) {
      for (var i = 0; i < state.suppliers.length; i++) {
        if (state.suppliers[i].id === editingId) { editing = state.suppliers[i]; break; }
      }
    }
    var nameEl = document.getElementById('supName');
    var name = String(nameEl ? nameEl.value : '').trim();
    if (!name) { errEl.textContent = '请填写供应商名称。'; if (nameEl) nameEl.focus(); return; }
    if (state.suppliers.some(function (x) { return x.id !== editingId && normName(x.name) === normName(name); })) {
      errEl.textContent = '已存在同名供应商「' + name + '」。';
      if (nameEl) nameEl.focus();
      return;
    }
    var fields = [
      ['arrivalDays', 'supArrival', '报货在途天数'],
      ['paymentDays', 'supPayment', '付款周期'],
      ['payDurationDays', 'supPayDuration', '供应商付款时长'],
      ['varietyCount', 'supVariety', '品种数量'],
      ['amount', 'supAmount', '规模金额']
    ];
    var nums = {};
    for (var j = 0; j < fields.length; j++) {
      var f = fields[j];
      var el = document.getElementById(f[1]);
      var raw = el ? el.value : '';
      var res = parseOptionalNonNeg(raw);
      if (res.error) { errEl.textContent = f[2] + '「' + String(raw).trim() + '」不是有效数字，请填写非负数值或留空。'; if (el) el.focus(); return; }
      if (res.negative) { errEl.textContent = f[2] + '不能为负数。'; if (el) el.focus(); return; }
      nums[f[0]] = res.value;
    }
    var positions = [];
    $$('#supplierForm input[name="positions"]:checked').forEach(function (cb) { positions.push(cb.value); });
    var settlementEl = document.getElementById('supSettlement');
    var noteEl = document.getElementById('supNote');
    var contractTermsEl = document.getElementById('supContractTerms');
    var contractFileEl = document.getElementById('supContractFile');
    var settlement = String(settlementEl ? settlementEl.value : '').trim();
    var note = String(noteEl ? noteEl.value : '').trim();
    var contractTerms = String(contractTermsEl ? contractTermsEl.value : '').trim();
    var contractFile = String(contractFileEl ? contractFileEl.value : '').trim();
    var ownerEl = document.getElementById('supOwner');
    var owner = String(ownerEl ? ownerEl.value : '').trim().slice(0, 20);
    var docTypeEl = document.getElementById('supDocType');
    var docType = String(docTypeEl ? docTypeEl.value : '').trim().slice(0, 20);
    if (editing) {
      editing.name = name;
      editing.owner = owner;
      editing.arrivalDays = nums.arrivalDays;
      editing.paymentDays = nums.paymentDays;
      editing.docType = docType;
      editing.payDurationDays = nums.payDurationDays;
      editing.settlement = settlement;
      editing.varietyCount = nums.varietyCount;
      editing.amount = nums.amount;
      editing.positions = positions;
      editing.note = note;
      editing.contractTerms = contractTerms;
      editing.contractFile = contractFile;
    } else {
      state.suppliers.push({
        id: uid('sup_'), name: name, owner: owner,
        arrivalDays: nums.arrivalDays, paymentDays: nums.paymentDays,
        docType: docType, payDurationDays: nums.payDurationDays, settlement: settlement,
        varietyCount: nums.varietyCount, amount: nums.amount, positions: positions, note: note,
        contractTerms: contractTerms, contractFile: contractFile, paymentBasis: 'estimate'
      });
    }
    ui.suppliers.formOpen = false;
    ui.suppliers.editingId = null;
    scheduleSave();
    toast(editing ? '已保存供应商「' + name + '」' : '已添加供应商「' + name + '」');
    renderCurrentView();
    updateSampleBanner();
  }
  async function deleteSupplier(id) {
    var s = null;
    for (var i = 0; i < state.suppliers.length; i++) if (state.suppliers[i].id === id) s = state.suppliers[i];
    if (!s) return;
    var ok = await confirmDialog({
      title: '删除供应商',
      message: '将删除供应商「' + s.name + '」的档案（负责人、报货在途天数、付款周期、结算方式、规模与定位）。此操作无法撤销。',
      confirmLabel: '删除供应商',
      danger: true
    });
    if (!ok) return;
    state.suppliers = state.suppliers.filter(function (x) { return x.id !== id; });
    if (ui.suppliers.editingId === id) { ui.suppliers.editingId = null; ui.suppliers.formOpen = false; }
    scheduleSave();
    toast('已删除供应商「' + s.name + '」');
    renderCurrentView();
  }
  function exportSuppliersCsv() {
    if (!state.suppliers.length) { toast('当前没有可导出的供应商', 'error'); return; }
    var list = filteredSuppliers();
    if (!list.length) { toast('当前筛选条件下没有可导出的供应商', 'error'); return; }
    var header = ['供应商', '负责人', '定位', '品种数量(个)', '规模金额(万元)', '报货在途天数(天)', '付款周期(天)', '单据类型', '供应商付款时长(天)', '付款依据', '结算方式', '合同条款', '合同文件', '备注'];
    var rows = list.map(function (s) {
      return [
        s.name, s.owner || '', s.positions.join('、'),
        s.varietyCount == null ? '' : s.varietyCount,
        s.amount == null ? '' : round2(s.amount),
        s.arrivalDays == null ? '' : s.arrivalDays,
        s.paymentDays == null ? '' : s.paymentDays,
        s.docType || '',
        s.payDurationDays == null ? '' : s.payDurationDays,
        s.paymentBasis === 'contract' ? '合同' : (s.paymentBasis === 'estimate' ? '估算' : ''),
        s.settlement, s.contractTerms || '', s.contractFile || '', s.note
      ];
    });
    downloadCsv('供应商台账_' + todayStamp() + '.csv', header, rows);
  }

  // =========================================================
  // 品种周转
  // 库存 = 中宝业务库存 + 摇钱树可售库存 + 10 家药房门店剩余可用库存
  // 销量 = 10 家药房门店 7 天 / 30 天销量；按两个口径计算周转天数与补货建议
  // =========================================================
  function turnTargetDays() {
    var t = ui.turnover && ui.turnover.targetDays;
    if (typeof t !== 'number' || !isFinite(t) || t <= 0) return TURN_DEFAULT_TARGET;
    return Math.min(365, Math.max(1, Math.round(t)));
  }
  function seedStores() {
    var m = activeSeedMeta();
    if (m && Array.isArray(m.stores)) return m.stores.slice();
    return [];
  }
  function allStoreNames() {
    var stores = seedStores();
    var seen = {};
    stores.forEach(function (s) { seen[s] = true; });
    state.turnItems.forEach(function (t) {
      (t.storeDetails || []).forEach(function (d) {
        if (d.store && !seen[d.store]) { seen[d.store] = true; stores.push(d.store); }
      });
    });
    return stores;
  }
  function chOf(t, key) { return (t.channels && t.channels[key]) || {}; }
  function chStock(t, key) { var v = chOf(t, key).stock; return (typeof v === 'number' && isFinite(v)) ? v : 0; }
  function chSales7(t, key) { var v = chOf(t, key).sales7; return (typeof v === 'number' && isFinite(v)) ? v : 0; }
  function chSales30(t, key) { var v = chOf(t, key).sales30; return (typeof v === 'number' && isFinite(v)) ? v : 0; }
  function turnTotalStock(t) { return chStock(t, 'zhongbao') + chStock(t, 'yaoqianshu') + chStock(t, 'store'); }
  function turnSales7(t) { return chSales7(t, 'zhongbao') + chSales7(t, 'yaoqianshu') + chSales7(t, 'store'); }
  function turnSales30(t) { return chSales30(t, 'zhongbao') + chSales30(t, 'yaoqianshu') + chSales30(t, 'store'); }
  // 周转天数（金额口径 / 用户确认）：
  //   周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数
  //   amt = { b: 期初库存金额, e: 期末库存金额, s: 周期销售金额, c: 销售周期天数 }；无金额或无销售时不计算（null）。
  //   有效天数 eff7 仅用于补货建议的 7 天日均（7 天销量 ÷ 有效天数）。
  function effDaysOf(v) {
    return (typeof v === 'number' && isFinite(v) && v > 0 && v <= 7) ? v : 7;
  }
  function amtValid(a) { return !!(a && typeof a === 'object'); }
  function amtAvgOf(a) { return amtValid(a) ? ((a.b || 0) + (a.e || 0)) / 2 : 0; }
  function amtDailyOf(a) {
    if (!amtValid(a) || !(a.s > 0) || !(a.c > 0)) return 0;
    return a.s / a.c;
  }
  function turnDaysAmt(a) {
    var daily = amtDailyOf(a);
    if (!(daily > 0)) return null;
    return round1(amtAvgOf(a) / daily);
  }
  function amtTitle(a) {
    if (!amtValid(a)) return '无金额数据（未取得期初/期末库存金额、周期销售金额或进价），无法计算周转天数';
    var txt = '（期初库存金额 ' + fmtNum(a.b, 2, 2) + ' + 期末库存金额 ' + fmtNum(a.e, 2, 2) + '）÷ 2 = 平均库存金额 ' + fmtNum(amtAvgOf(a), 2, 2) +
      '；周期销售金额 ' + fmtNum(a.s, 2, 2) + ' 元，销售周期天数 ' + fmtNum(a.c, 0, 0) + ' 天';
    txt += '；周转天数 = 平均库存金额 ÷ 周期销售金额 × 销售周期天数';
    return txt;
  }
  function fmtWan(v) {
    return fmtNum((v || 0) / 10000, 2, 2);
  }
  function daily7Of(sales7, eff7) {
    return (sales7 > 0) ? sales7 / effDaysOf(eff7) : 0;
  }
  function daily30Of(sales30) {
    return (sales30 > 0) ? sales30 / 30 : 0;
  }
  function suggestByDaily(stock, daily, target) {
    if (!(daily > 0)) return 0;
    var need = target * daily - (stock || 0);
    return need > 0 ? Math.ceil(need - 1e-9) : 0;
  }
  function itemTurnMetrics(t, targetDays) {
    var stock = turnTotalStock(t);
    var s7 = turnSales7(t);
    var s30 = turnSales30(t);
    var daily7 = daily7Of(s7, t.eff7);
    var daily30 = daily30Of(s30);
    var amt = amtValid(t.amt) ? t.amt : null;
    return {
      stockZb: chStock(t, 'zhongbao'), stockYq: chStock(t, 'yaoqianshu'), stockMd: chStock(t, 'store'),
      stock: stock, s7: s7, s30: s30, eff7: effDaysOf(t.eff7), daily7: daily7, daily30: daily30,
      amt: amt, avgAmt: amtAvgOf(amt), dailySalesAmt: amtDailyOf(amt), days: turnDaysAmt(amt),
      sug7: suggestByDaily(stock, daily7, targetDays), sug30: suggestByDaily(stock, daily30, targetDays)
    };
  }
  function storeRowTurn(row, targetDays) {
    var daily7 = daily7Of(row.sales7, row.eff7);
    var daily30 = daily30Of(row.sales30);
    var amt = amtValid(row.amt) ? row.amt : null;
    return {
      stock: row.stock, s7: row.sales7, s30: row.sales30, eff7: effDaysOf(row.eff7), daily7: daily7, daily30: daily30,
      amt: amt, avgAmt: amtAvgOf(amt), dailySalesAmt: amtDailyOf(amt), days: turnDaysAmt(amt),
      sug7: suggestByDaily(row.stock, daily7, targetDays), sug30: suggestByDaily(row.stock, daily30, targetDays)
    };
  }
  function storeSummaryRow(store, targetDays) {
    var out = { store: store, skus: 0, stock: 0, yqStock: 0, s7: 0, s30: 0, sug7: 0, sug30: 0, daily7: 0, avgAmt: 0, salesAmt: 0, dailySalesAmt: 0, withAmt: 0 };
    state.turnItems.forEach(function (t) {
      (t.storeDetails || []).forEach(function (d) {
        if (d.store !== store) return;
        if (!(d.stock > 0) && !(d.sales7 > 0) && !(d.sales30 > 0)) return;
        var m = storeRowTurn(d, targetDays);
        out.skus += 1;
        out.stock += d.stock || 0;
        out.yqStock += d.yqStock || 0;
        out.s7 += d.sales7 || 0;
        out.s30 += d.sales30 || 0;
        out.daily7 += m.daily7;
        out.sug7 += m.sug7;
        out.sug30 += m.sug30;
        if (m.amt) {
          out.withAmt += 1;
          out.avgAmt += m.avgAmt;
          out.salesAmt += m.amt.s || 0;
          out.dailySalesAmt += m.dailySalesAmt;
        }
      });
    });
    out.days = out.dailySalesAmt > 0 ? round1(out.avgAmt / out.dailySalesAmt) : null;
    return out;
  }
  function itemSearchText(t) {
    return (t.name + ' ' + (t.spec || '') + ' ' + (t.fac || '') + ' ' + (t.owner || '') + ' ' + (t.code || '')).toLowerCase();
  }
  function filteredTurnItems() {
    var q = String(ui.turnover.q || '').trim().toLowerCase();
    var f = turnCols('items');
    var hasCols = itemColsActive(f);
    var target = turnTargetDays();
    if (!q && !hasCols) return state.turnItems.slice();
    return state.turnItems.filter(function (t) {
      if (q && itemSearchText(t).indexOf(q) < 0) return false;
      if (hasCols && !itemColsMatch(t, target, f)) return false;
      return true;
    });
  }
  function sortedTurnItems(list, targetDays) {
    var arr = list.slice();
    var sort = ui.turnover.sort || 'sales30';
    var cache = {};
    function m(t) { var k = t.id; if (!cache[k]) cache[k] = itemTurnMetrics(t, targetDays); return cache[k]; }
    if (sort === 'name') {
      arr.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh-CN'); });
    } else if (sort === 'sales7') {
      arr.sort(function (a, b) { return m(b).s7 - m(a).s7 || m(b).s30 - m(a).s30; });
    } else if (sort === 'stockDesc') {
      arr.sort(function (a, b) { return m(b).stock - m(a).stock || m(b).s30 - m(a).s30; });
    } else if (sort === 'sug30Desc') {
      arr.sort(function (a, b) { return m(b).sug30 - m(a).sug30 || m(b).s30 - m(a).s30; });
    } else if (sort === 'sug7Desc') {
      arr.sort(function (a, b) { return m(b).sug7 - m(a).sug7 || m(b).s7 - m(a).s7; });
    } else if (sort === 'turnAsc' || sort === 'turnDesc') {
      var dir = sort === 'turnDesc' ? -1 : 1;
      arr.sort(function (a, b) {
        var da = m(a).days, db = m(b).days;
        if (da == null && db == null) return m(b).s30 - m(a).s30;
        if (da == null) return 1;
        if (db == null) return -1;
        return dir * (da - db) || m(b).s30 - m(a).s30;
      });
    } else {
      arr.sort(function (a, b) { return m(b).s30 - m(a).s30 || m(b).s7 - m(a).s7 || m(b).stock - m(a).stock; });
    }
    return arr;
  }
  function storeDetailRows() {
    var q = String(ui.turnover.q || '').trim().toLowerCase();
    var storeFilter = ui.turnover.store || 'all';
    var f = turnCols('storeDetails');
    var hasCols = storeDetailColsActive(f);
    var target = turnTargetDays();
    var rows = [];
    state.turnItems.forEach(function (t) {
      if (q && itemSearchText(t).indexOf(q) < 0) return;
      (t.storeDetails || []).forEach(function (d) {
        if (storeFilter !== 'all' && d.store !== storeFilter) return;
        if (!(d.stock > 0) && !(d.sales7 > 0) && !(d.sales30 > 0)) return;
        var row = {
          itemId: t.id, code: t.code || '', name: t.name, spec: t.spec || '', fac: t.fac || '', owner: t.owner || '',
          arrivalDays: t.arrivalDays, store: d.store,
          stock: d.stock || 0, storeStock: d.storeStock || 0, yqStock: d.yqStock || 0,
          sales7: d.sales7 || 0, sales30: d.sales30 || 0, eff7: d.eff7, amt: d.amt || null
        };
        if (hasCols && !storeRowColsMatch(row, target, f)) return;
        rows.push(row);
      });
    });
    return rows;
  }
  function allStoreDetailCount() {
    var n = 0;
    state.turnItems.forEach(function (t) {
      (t.storeDetails || []).forEach(function (d) {
        if ((d.stock > 0) || (d.sales7 > 0) || (d.sales30 > 0)) n++;
      });
    });
    return n;
  }
  function sortedStoreRows(rows) {
    var arr = rows.slice();
    var sort = ui.turnover.sort || 'sales30';
    var target = turnTargetDays();
    var cache = {};
    function m(r) { var k = r.itemId + '|' + r.store; if (!cache[k]) cache[k] = storeRowTurn(r, target); return cache[k]; }
    if (sort === 'name') {
      arr.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'zh-CN') || String(a.store).localeCompare(String(b.store), 'zh-CN'); });
    } else if (sort === 'sales7') {
      arr.sort(function (a, b) { return b.sales7 - a.sales7 || b.sales30 - a.sales30; });
    } else if (sort === 'stockDesc') {
      arr.sort(function (a, b) { return b.stock - a.stock || b.sales30 - a.sales30; });
    } else if (sort === 'sug30Desc') {
      arr.sort(function (a, b) { return m(b).sug30 - m(a).sug30 || b.sales30 - a.sales30; });
    } else if (sort === 'sug7Desc') {
      arr.sort(function (a, b) { return m(b).sug7 - m(a).sug7 || b.sales7 - a.sales7; });
    } else if (sort === 'turnAsc' || sort === 'turnDesc') {
      var dir = sort === 'turnDesc' ? -1 : 1;
      arr.sort(function (a, b) {
        var da = m(a).days, db = m(b).days;
        if (da == null && db == null) return b.sales30 - a.sales30;
        if (da == null) return 1;
        if (db == null) return -1;
        return dir * (da - db) || b.sales30 - a.sales30;
      });
    } else {
      arr.sort(function (a, b) { return b.sales30 - a.sales30 || b.sales7 - a.sales7 || b.stock - a.stock; });
    }
    return arr;
  }
  function turnoverStats(list, targetDays) {
    var out = { count: list.length, stockZb: 0, stockYq: 0, stockMd: 0, totalStock: 0, sales7: 0, sales30: 0, daily7: 0, daily30: 0, sug7: 0, sug30: 0, sug7n: 0, sug30n: 0, invBegin: 0, invEnd: 0, avgAmt: 0, salesAmt: 0, dailySalesAmt: 0, withAmt: 0 };
    list.forEach(function (t) {
      var m = itemTurnMetrics(t, targetDays);
      out.stockZb += m.stockZb; out.stockYq += m.stockYq; out.stockMd += m.stockMd; out.totalStock += m.stock;
      out.sales7 += m.s7; out.sales30 += m.s30; out.daily7 += m.daily7; out.daily30 += m.daily30;
      out.sug7 += m.sug7; out.sug30 += m.sug30;
      if (m.sug7 > 0) out.sug7n++;
      if (m.sug30 > 0) out.sug30n++;
      if (m.amt) {
        out.withAmt += 1;
        out.invBegin += m.amt.b || 0;
        out.invEnd += m.amt.e || 0;
        out.avgAmt += m.avgAmt;
        out.salesAmt += m.amt.s || 0;
        out.dailySalesAmt += m.dailySalesAmt;
      }
    });
    out.days = out.dailySalesAmt > 0 ? round1(out.avgAmt / out.dailySalesAmt) : null;
    return out;
  }
  function storeDetailStats(rows, targetDays) {
    var out = { count: rows.length, stock: 0, yqStock: 0, sales7: 0, sales30: 0, daily7: 0, sug7: 0, sug30: 0, sug7n: 0, sug30n: 0, invBegin: 0, invEnd: 0, avgAmt: 0, salesAmt: 0, dailySalesAmt: 0, withAmt: 0 };
    rows.forEach(function (r) {
      var m = storeRowTurn(r, targetDays);
      out.stock += r.stock; out.yqStock += r.yqStock || 0; out.sales7 += r.sales7; out.sales30 += r.sales30;
      out.daily7 += m.daily7;
      out.sug7 += m.sug7; out.sug30 += m.sug30;
      if (m.sug7 > 0) out.sug7n++;
      if (m.sug30 > 0) out.sug30n++;
      if (m.amt) {
        out.withAmt += 1;
        out.invBegin += m.amt.b || 0;
        out.invEnd += m.amt.e || 0;
        out.avgAmt += m.avgAmt;
        out.salesAmt += m.amt.s || 0;
        out.dailySalesAmt += m.dailySalesAmt;
      }
    });
    out.days = out.dailySalesAmt > 0 ? round1(out.avgAmt / out.dailySalesAmt) : null;
    return out;
  }
  function turnFormHtml() {
    var editing = null;
    if (ui.turnover.editingId) {
      for (var i = 0; i < state.turnItems.length; i++) {
        if (state.turnItems[i].id === ui.turnover.editingId) { editing = state.turnItems[i]; break; }
      }
    }
    var t = editing || { name: '', spec: '', fac: '', owner: '', channels: {}, arrivalDays: null, amt: null };
    var zb = chOf(t, 'zhongbao');
    var yq = chOf(t, 'yaoqianshu');
    var md = chOf(t, 'store');
    var amt = amtValid(t.amt) ? t.amt : { b: null, e: null, s: null, c: null };
    function numField(key, label, value, ph) {
      return '<div class="form-field"><label for="turn_' + key + '">' + label + '</label><input class="text-input" id="turn_' + key + '" name="' + key + '" inputmode="decimal" autocomplete="off" value="' + escapeHtml(formatEditable(value)) + '" placeholder="' + ph + '"></div>';
    }
    return '<section class="panel form-panel" id="turnFormPanel" aria-label="' + (editing ? '编辑商品' : '新增商品') + '">' +
      '<div class="panel-head"><div><h3 class="panel-title">' + (editing ? '编辑商品 · ' + escapeHtml(editing.name) : '新增商品') + '</h3>' +
      '<p class="panel-sub">维护中宝、摇钱树库存与 10 家门店的库存、7 天 / 30 天销量，以及金额口径（期初库存金额、期末库存金额、周期销售金额、销售周期天数）与报货在途天数；周转天数与补货建议由系统按口径自动计算。带 * 为必填。</p></div></div>' +
      '<form id="turnForm" class="entity-form" autocomplete="off" novalidate>' +
        '<div class="form-grid">' +
          '<div class="form-field"><label for="turnName">商品名称 <span class="req">*</span></label>' +
            '<input class="text-input" id="turnName" name="name" maxlength="60" value="' + escapeHtml(t.name) + '" placeholder="如：阿莫西林胶囊" required></div>' +
          '<div class="form-field"><label for="turnSpec">规格</label>' +
            '<input class="text-input" id="turnSpec" name="spec" maxlength="50" value="' + escapeHtml(t.spec) + '" placeholder="如：0.25g×24粒"></div>' +
          '<div class="form-field"><label for="turnFac">厂家（可选）</label>' +
            '<input class="text-input" id="turnFac" name="fac" maxlength="40" value="' + escapeHtml(t.fac || '') + '" placeholder="如：某某制药"></div>' +
          '<div class="form-field"><label for="turnOwner">负责人（采购负责人）</label>' +
            '<input class="text-input" id="turnOwner" name="owner" maxlength="20" value="' + escapeHtml(t.owner || '') + '" placeholder="如：陈国程"></div>' +
        '</div>' +
        '<div class="channel-grid">' +
          '<fieldset class="channel-card"><legend>中宝（业务库存）</legend><div class="channel-fields">' + numField('zhongbao_stock', '库存', zb.stock, '数量') + '</div></fieldset>' +
          '<fieldset class="channel-card"><legend>摇钱树（可售库存）</legend><div class="channel-fields">' + numField('yaoqianshu_stock', '库存', yq.stock, '数量') + '</div></fieldset>' +
          '<fieldset class="channel-card"><legend>门店（10 家药房）</legend><div class="channel-fields">' + numField('store_stock', '门店库存', md.stock, '数量') + numField('store_sales7', '7天销量', md.sales7, '数量/7天') + numField('store_sales30', '30天销量', md.sales30, '数量/30天') + '</div></fieldset>' +
        '</div>' +
        '<div class="channel-grid">' +
          '<fieldset class="channel-card"><legend>金额口径（元，可选）</legend><div class="channel-fields">' + numField('amt_b', '期初库存金额', amt.b, '元') + numField('amt_e', '期末库存金额', amt.e, '元') + numField('amt_s', '周期销售金额', amt.s, '元') + numField('amt_c', '销售周期天数', amt.c, '如：30') + '</div></fieldset>' +
          '<fieldset class="channel-card"><legend>报货</legend><div class="channel-fields">' + numField('arrivalDays', '报货在途天数（天）', t.arrivalDays, '如：3') + '</div></fieldset>' +
        '</div>' +
        '<p class="hint form-hint">周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数；金额字段留空则不计算周转（显示「—」）；仅填期初或期末之一时按该值作为期初与期末，销售周期天数留空按 30 天。补货建议 = max(0, ⌈目标库存天数 × 日均销量 − 库存⌉)；手工维护的商品有效天数按 7 天。修改门店库存或销量后，该商品原有的分门店明细将被清空（汇总口径以手工填写为准）。</p>' +
        '<div class="form-actions">' +
          '<button type="submit" class="btn btn-primary">' + (editing ? '保存修改' : '添加商品') + '</button>' +
          '<button type="button" class="btn" data-action="turn-cancel">取消</button>' +
          '<span class="form-error" id="turnFormError" role="alert"></span>' +
        '</div>' +
      '</form>' +
    '</section>';
  }
  function turnItemRowHtml(t, target) {
    var m = itemTurnMetrics(t, target);
    var meta = [];
    if (t.code) meta.push(t.code);
    if (t.spec) meta.push(t.spec);
    if (t.fac) meta.push(t.fac);
    return '<tr>' +
      '<th scope="row" class="col-company turn-name-cell"><span class="turn-name">' + escapeHtml(t.name) + '</span>' +
        (meta.length ? '<span class="turn-meta" title="' + escapeHtml(meta.join(' · ')) + '">' + escapeHtml(meta.join(' · ')) + '</span>' : '') + '</th>' +
      '<td class="turn-owner-cell">' + (t.owner ? escapeHtml(t.owner) : '<span class="empty-cell">—</span>') + '</td>' +
      '<td class="num group-start">' + fmtNum(m.stockZb, 2, 0) + '</td>' +
      '<td class="num">' + fmtNum(m.stockYq, 2, 0) + '</td>' +
      '<td class="num">' + fmtNum(m.stockMd, 2, 0) + '</td>' +
      '<td class="num cell-strong">' + fmtNum(m.stock, 2, 0) + '</td>' +
      '<td class="num group-start">' + fmtNum(m.s7, 2, 0) + '</td>' +
      '<td class="num">' + fmtNum(m.s30, 2, 0) + '</td>' +
      '<td class="num group-start">' + (m.amt ? fmtWan(m.avgAmt) : '—') + '</td>' +
      '<td class="num">' + (m.amt ? fmtWan(m.amt.s) : '—') + '</td>' +
      '<td class="num turn-days" title="' + escapeHtml(amtTitle(m.amt)) + '">' + fmtDays(m.days) + '</td>' +
      '<td class="num group-start' + (m.sug7 > 0 ? ' sug-pos' : '') + '">' + fmtNum(m.sug7, 0, 0) + '</td>' +
      '<td class="num' + (m.sug30 > 0 ? ' sug-pos' : '') + '">' + fmtNum(m.sug30, 0, 0) + '</td>' +
      '<td class="action-cell"><button type="button" class="btn btn-sm" data-action="turn-edit" data-id="' + escapeHtml(t.id) + '">编辑</button> <button type="button" class="btn btn-sm btn-danger" data-action="turn-delete" data-id="' + escapeHtml(t.id) + '">删除</button></td>' +
    '</tr>';
  }
  function turnPagerHtml(start, total, page, pages, label) {
    return '<div class="pager" role="navigation" aria-label="' + label + '">' +
      '<span class="pager-info">第 ' + fmtNum(start + 1, 0, 0) + '–' + fmtNum(Math.min(start + TURN_PAGE_SIZE, total), 0, 0) + ' 条，共 ' + fmtNum(total, 0, 0) + ' 条</span>' +
      '<div class="pager-btns">' +
        '<button type="button" class="btn btn-sm" data-action="turn-page" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>' +
        '<span class="pager-pos">' + page + ' / ' + pages + ' 页</span>' +
        '<button type="button" class="btn btn-sm" data-action="turn-page" data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页</button>' +
      '</div>' +
    '</div>';
  }
  function turnItemsFilterRowHtml() {
    var f = turnCols('items');
    return '<tr class="col-filter-row">' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'name', f.name, false, '商品') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('items', 'owner', f.owner, ownerFilterOptions('items'), '负责人') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'stockZb', f.stockZb, true, '中宝业务库存') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'stockYq', f.stockYq, true, '摇钱树可售库存') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'stockMd', f.stockMd, true, '门店剩余可用') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'totalStock', f.totalStock, true, '总库存') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'sales7', f.sales7, true, '7 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'sales30', f.sales30, true, '30 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'avgAmt', f.avgAmt, true, '平均库存金额（万元）') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'salesAmt', f.salesAmt, true, '周期销售金额（万元）') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'days', f.days, true, '周转天数') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'sug7', f.sug7, true, '补货建议（按 7 天）') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('items', 'sug30', f.sug30, true, '补货建议（按 30 天）') + '</th>' +
      '<th scope="col" class="col-filter-cell"></th>' +
    '</tr>';
  }
  function turnItemsTableHtml(list, target) {
    var isEmpty = !list.length;
    var st = turnoverStats(list, target);
    var total = list.length;
    var pages = Math.max(1, Math.ceil(total / TURN_PAGE_SIZE));
    if (ui.turnover.page > pages) ui.turnover.page = pages;
    if (ui.turnover.page < 1) ui.turnover.page = 1;
    var page = ui.turnover.page;
    var start = (page - 1) * TURN_PAGE_SIZE;
    var pageList = list.slice(start, start + TURN_PAGE_SIZE);
    var rows = isEmpty
      ? '<tr class="empty-row"><td colspan="14">没有符合筛选条件的商品。可调整列筛选、搜索词或排序方式，或点击「清除列筛选」。</td></tr>'
      : pageList.map(function (t) { return turnItemRowHtml(t, target); }).join('');
    var head = '<thead>' +
        '<tr class="group-row">' +
          '<th scope="col" rowspan="2" class="col-company">商品</th>' +
          '<th scope="col" rowspan="2" class="turn-owner-head" title="采购负责人（取自对码表「采购负责人」）">负责人</th>' +
          '<th scope="colgroup" colspan="4" class="group-head group-start">库存</th>' +
          '<th scope="colgroup" colspan="2" class="group-head group-start">10 家药房门店销量（汇总）</th>' +
          '<th scope="colgroup" colspan="3" class="group-head group-start">金额口径（万元）与周转</th>' +
          '<th scope="colgroup" colspan="2" class="group-head group-start">补货建议（件）</th>' +
          '<th scope="col" rowspan="2">操作</th>' +
        '</tr>' +
        '<tr class="sub-row">' +
          '<th scope="col" class="num group-start">中宝业务库存</th><th scope="col" class="num">摇钱树可售库存</th><th scope="col" class="num">门店剩余可用</th><th scope="col" class="num">总库存</th>' +
          '<th scope="col" class="num group-start">7 天</th><th scope="col" class="num">30 天</th>' +
          '<th scope="col" class="num group-start">平均库存金额</th><th scope="col" class="num">周期销售金额</th><th scope="col" class="num" title="周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数">周转天数（天）</th>' +
          '<th scope="col" class="num group-start">按 7 天</th><th scope="col" class="num">按 30 天</th>' +
        '</tr>' +
        turnItemsFilterRowHtml() +
      '</thead>';
    var totalRow = '<tr class="total-row">' +
        '<td class="col-company">合计</td>' +
        '<td></td>' +
        '<td class="num group-start">' + fmtNum(st.stockZb, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.stockYq, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.stockMd, 2, 0) + '</td>' +
        '<td class="num cell-strong">' + fmtNum(st.totalStock, 2, 0) + '</td>' +
        '<td class="num group-start">' + fmtNum(st.sales7, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.sales30, 2, 0) + '</td>' +
        '<td class="num group-start">' + fmtWan(st.avgAmt) + '</td>' +
        '<td class="num">' + fmtWan(st.salesAmt) + '</td>' +
        '<td class="num turn-days" title="' + escapeHtml('基于 ' + st.withAmt + ' 个有金额数据的商品加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）') + '">' + fmtDays(st.days) + '</td>' +
        '<td class="num group-start">' + fmtNum(st.sug7, 0, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.sug30, 0, 0) + '</td>' +
        '<td></td>' +
      '</tr>';
    return (isEmpty ? '' : turnPagerHtml(start, total, page, pages, '商品分页')) +
      '<div class="table-scroll" role="region" aria-label="商品维度汇总表" tabindex="0">' +
      '<table class="data-table turn-table" aria-label="商品维度汇总表">' + head +
        '<tbody>' + rows + '</tbody>' +
        (isEmpty ? '' : '<tfoot>' + totalRow + '</tfoot>') +
      '</table></div>' +
      '<div class="table-footnote"><span>列筛选：表头下方每列可筛选（与上方搜索叠加；文本为包含匹配；数值支持 数字、最小-最大、&gt;=n、&lt;=n、&gt;n、&lt;n；无值行不命中数值范围）。合计 / 平均基于当前筛选的 ' + fmtNum(total, 0, 0) + ' 个商品：库存与销量求和；<strong>负责人（采购负责人）</strong>取自对码表（「对码关系」/「中宝睿择对码表和负责人」）的「采购负责人」，按 睿择编码 → 中宝编码 → 乐药编码 匹配商品，未收录的商品显示「—」，可在「编辑」中维护；<strong>周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数</strong>，合计行 / KPI 按销售金额日均加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）；平均库存金额、周期销售金额以万元显示（悬停「周转天数」看单商品的期初 / 期末 / 周期销售金额）；仅 ' + fmtNum(st.withAmt, 0, 0) + ' 个商品有金额数据（无金额或无周期销售金额时显示「—」）；销量取 10 家药房「发货渠道 = 汇总」（= 仓库 + 门店）；补货建议按目标库存 ' + target + ' 天逐商品计算后求和（7 天日均 = 7 天销量 ÷ 有效天数，30 天日均 = 30 天销量 ÷ 30）。</span></div>';
  }
  function storeDetailRowHtml(r, target) {
    var m = storeRowTurn(r, target);
    var meta = [];
    if (r.code) meta.push(r.code);
    if (r.spec) meta.push(r.spec);
    if (r.fac) meta.push(r.fac);
    return '<tr>' +
      '<td class="turn-store-cell">' + escapeHtml(r.store) + '</td>' +
      '<th scope="row" class="turn-name-cell"><span class="turn-name">' + escapeHtml(r.name) + '</span>' +
        (meta.length ? '<span class="turn-meta" title="' + escapeHtml(meta.join(' · ')) + '">' + escapeHtml(meta.join(' · ')) + '</span>' : '') + '</th>' +
      '<td class="turn-owner-cell">' + (r.owner ? escapeHtml(r.owner) : '<span class="empty-cell">—</span>') + '</td>' +
      '<td class="num group-start"' + (r.yqStock > 0 ? ' title="' + escapeHtml('门店剩余可用 ' + fmtNum(r.storeStock, 2, 0) + ' + 摇钱树可售 ' + fmtNum(r.yqStock, 2, 0)) + '"' : '') + '>' + fmtNum(r.stock, 2, 0) + '</td>' +
      '<td class="num group-start">' + fmtNum(r.sales7, 2, 0) + '</td>' +
      '<td class="num">' + fmtNum(r.sales30, 2, 0) + '</td>' +
      '<td class="num group-start turn-days" title="' + escapeHtml(amtTitle(m.amt)) + '">' + fmtDays(m.days) + '</td>' +
      '<td class="num group-start' + (m.sug7 > 0 ? ' sug-pos' : '') + '">' + fmtNum(m.sug7, 0, 0) + '</td>' +
      '<td class="num' + (m.sug30 > 0 ? ' sug-pos' : '') + '">' + fmtNum(m.sug30, 0, 0) + '</td>' +
    '</tr>';
  }
  function storeDetailFilterRowHtml() {
    var f = turnCols('storeDetails');
    return '<tr class="col-filter-row">' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('storeDetails', 'store', ui.turnover.store || 'all', storeFilterOptions(), '门店') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'name', f.name, false, '商品') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('storeDetails', 'owner', f.owner, ownerFilterOptions('items'), '负责人') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'stock', f.stock, true, '门店库存') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'sales7', f.sales7, true, '7 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'sales30', f.sales30, true, '30 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'days', f.days, true, '周转天数') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'sug7', f.sug7, true, '补货 7 天') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('storeDetails', 'sug30', f.sug30, true, '补货 30 天') + '</th>' +
    '</tr>';
  }
  function storeDetailTableHtml(rows, target) {
    var isEmpty = !rows.length;
    var st = storeDetailStats(rows, target);
    var total = rows.length;
    var pages = Math.max(1, Math.ceil(total / TURN_PAGE_SIZE));
    if (ui.turnover.page > pages) ui.turnover.page = pages;
    if (ui.turnover.page < 1) ui.turnover.page = 1;
    var page = ui.turnover.page;
    var start = (page - 1) * TURN_PAGE_SIZE;
    var pageList = rows.slice(start, start + TURN_PAGE_SIZE);
    var body = isEmpty
      ? '<tr class="empty-row"><td colspan="9">没有符合筛选条件的门店品种明细。可调整门店、列筛选或搜索词，或点击「清除列筛选」。</td></tr>'
      : pageList.map(function (r) { return storeDetailRowHtml(r, target); }).join('');
    var head = '<thead><tr>' +
        '<th scope="col" class="turn-store-head">门店</th>' +
        '<th scope="col" class="turn-name-head">商品</th>' +
        '<th scope="col" class="turn-owner-head" title="采购负责人（取自对码表「采购负责人」）">负责人</th>' +
        '<th scope="col" class="num group-start" title="门店库存 = 该门店剩余可用库存 + 摇钱树表按「门店名称」归属到该门店的可售库存">门店库存</th>' +
        '<th scope="col" class="num group-start">7 天销量</th>' +
        '<th scope="col" class="num">30 天销量</th>' +
        '<th scope="col" class="num group-start" title="周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数">周转天数</th>' +
        '<th scope="col" class="num group-start">补货 7 天</th>' +
        '<th scope="col" class="num">补货 30 天</th>' +
      '</tr>' + storeDetailFilterRowHtml() + '</thead>';
    var totalRow = '<tr class="total-row">' +
        '<td class="turn-store-cell">合计</td>' +
        '<td class="turn-name-cell">' + fmtNum(total, 0, 0) + ' 条明细</td>' +
        '<td></td>' +
        '<td class="num group-start"' + (st.yqStock > 0 ? ' title="' + escapeHtml('其中摇钱树可售 ' + fmtNum(st.yqStock, 2, 0)) + '"' : '') + '>' + fmtNum(st.stock, 2, 0) + '</td>' +
        '<td class="num group-start">' + fmtNum(st.sales7, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.sales30, 2, 0) + '</td>' +
        '<td class="num group-start turn-days" title="' + escapeHtml('基于 ' + st.withAmt + ' 条有金额数据的明细加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）') + '">' + fmtDays(st.days) + '</td>' +
        '<td class="num group-start">' + fmtNum(st.sug7, 0, 0) + '</td>' +
        '<td class="num">' + fmtNum(st.sug30, 0, 0) + '</td>' +
      '</tr>';
    return (isEmpty ? '' : turnPagerHtml(start, total, page, pages, '门店品种明细分页')) +
      '<div class="table-scroll" role="region" aria-label="分门店品种明细表" tabindex="0">' +
      '<table class="data-table turn-table turn-detail-table" aria-label="分门店品种明细表">' + head +
        '<tbody>' + body + '</tbody>' +
        (isEmpty ? '' : '<tfoot>' + totalRow + '</tfoot>') +
      '</table></div>' +
      '<div class="table-footnote"><span>列筛选：表头下方每列可筛选（门店 / 负责人为下拉，文本为包含匹配，数值支持 数字、最小-最大、&gt;=n、&lt;=n；与上方搜索、门店筛选叠加）。分门店品种明细基于当前筛选的 ' + fmtNum(total, 0, 0) + ' 条记录：<strong>门店库存 = 该门店「发货渠道 = 门店」剩余可用库存 + 摇钱树表按「门店名称」归属到该门店的「可售库存」</strong>（悬停「门店库存」看两部分拆分）；<strong>负责人（采购负责人）</strong>取自对码表「采购负责人」，按商品 睿择编码 → 中宝编码 → 乐药编码 匹配（未收录显示「—」）；<strong>周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数</strong>（门店级金额：表格 10 家药房「发货渠道 = 汇总」行的金额列，缺失时按进价折算），合计行按销售金额日均加权；仅 ' + fmtNum(st.withAmt, 0, 0) + ' 条明细有金额数据（悬停「周转天数」看单条明细的金额构成，无金额或无销售时显示「—」）；补货建议按目标库存 ' + target + ' 天逐店逐商品计算（使用含摇钱树后的门店库存）；仅统计 10 家指定药房「发货渠道 = 汇总」有销量或「发货渠道 = 门店」/ 摇钱树有库存的记录。</span></div>';
  }
  function storesFilterRowHtml() {
    var f = turnCols('stores');
    return '<tr class="col-filter-row">' +
      '<th scope="col" class="col-filter-cell">' + colFilterSelectHtml('stores', 'store', f.store, storeFilterOptions(), '门店') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 'skus', f.skus, true, '品种数') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 'stock', f.stock, true, '门店库存') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 's7', f.s7, true, '7 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 's30', f.s30, true, '30 天销量') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 'days', f.days, true, '周转天数') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 'sug7', f.sug7, true, '补货 7 天') + '</th>' +
      '<th scope="col" class="col-filter-cell">' + colFilterInputHtml('stores', 'sug30', f.sug30, true, '补货 30 天') + '</th>' +
    '</tr>';
  }
  function storesTableHtml(rows, target) {
    var isEmpty = !rows.length;
    var total = { skus: 0, stock: 0, yqStock: 0, s7: 0, s30: 0, sug7: 0, sug30: 0, daily7: 0, avgAmt: 0, salesAmt: 0, dailySalesAmt: 0, withAmt: 0 };
    rows.forEach(function (r) { total.skus += r.skus; total.stock += r.stock; total.yqStock += r.yqStock || 0; total.s7 += r.s7; total.s30 += r.s30; total.sug7 += r.sug7; total.sug30 += r.sug30; total.daily7 += r.daily7 || 0; total.avgAmt += r.avgAmt || 0; total.salesAmt += r.salesAmt || 0; total.dailySalesAmt += r.dailySalesAmt || 0; total.withAmt += r.withAmt || 0; });
    total.days = total.dailySalesAmt > 0 ? round1(total.avgAmt / total.dailySalesAmt) : null;
    var body = isEmpty ? '<tr class="empty-row"><td colspan="8">没有符合筛选条件的门店。可调整门店或列筛选，或点击「清除列筛选」。</td></tr>' : rows.map(function (r) {
      return '<tr>' +
        '<th scope="row" class="col-company">' + escapeHtml(r.store) + '</th>' +
        '<td class="num group-start">' + fmtNum(r.skus, 0, 0) + '</td>' +
        '<td class="num"' + (r.yqStock > 0 ? ' title="' + escapeHtml('门店库存 ' + fmtNum(r.stock, 2, 0) + ' = 门店剩余可用 ' + fmtNum(r.stock - r.yqStock, 2, 0) + ' + 摇钱树可售 ' + fmtNum(r.yqStock, 2, 0)) + '"' : '') + '>' + fmtNum(r.stock, 2, 0) + '</td>' +
        '<td class="num group-start">' + fmtNum(r.s7, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(r.s30, 2, 0) + '</td>' +
        '<td class="num group-start turn-days" title="' + escapeHtml('基于 ' + (r.withAmt || 0) + ' 个有金额数据的商品加权：Σ 平均库存金额 ' + fmtNum(r.avgAmt || 0, 2, 2) + ' 元 ÷ Σ（周期销售金额 ÷ 销售周期天数）；周期销售金额 ' + fmtNum(r.salesAmt || 0, 2, 2) + ' 元') + '">' + fmtDays(r.days) + '</td>' +
        '<td class="num group-start">' + fmtNum(r.sug7, 0, 0) + '</td>' +
        '<td class="num">' + fmtNum(r.sug30, 0, 0) + '</td>' +
      '</tr>';
    }).join('');
    var totalRow = '<tr class="total-row">' +
        '<td class="col-company">合计</td>' +
        '<td class="num group-start">' + fmtNum(total.skus, 0, 0) + '</td>' +
        '<td class="num"' + (total.yqStock > 0 ? ' title="' + escapeHtml('其中摇钱树可售 ' + fmtNum(total.yqStock, 2, 0)) + '"' : '') + '>' + fmtNum(total.stock, 2, 0) + '</td>' +
        '<td class="num group-start">' + fmtNum(total.s7, 2, 0) + '</td>' +
        '<td class="num">' + fmtNum(total.s30, 2, 0) + '</td>' +
        '<td class="num group-start turn-days" title="' + escapeHtml('基于 ' + total.withAmt + ' 个有金额数据的商品加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）') + '">' + fmtDays(total.days) + '</td>' +
        '<td class="num group-start">' + fmtNum(total.sug7, 0, 0) + '</td>' +
        '<td class="num">' + fmtNum(total.sug30, 0, 0) + '</td>' +
      '</tr>';
    var head = '<thead><tr>' +
        '<th scope="col" class="col-company">门店</th>' +
        '<th scope="col" class="num group-start">品种数</th>' +
        '<th scope="col" class="num" title="门店库存 = 该门店剩余可用库存 + 摇钱树表按「门店名称」归属到该门店的可售库存">门店库存</th>' +
        '<th scope="col" class="num group-start">7 天销量</th>' +
        '<th scope="col" class="num">30 天销量</th>' +
        '<th scope="col" class="num group-start" title="周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数">周转天数</th>' +
        '<th scope="col" class="num group-start">补货 7 天</th>' +
        '<th scope="col" class="num">补货 30 天</th>' +
      '</tr>' + storesFilterRowHtml() + '</thead>';
    return '<div class="table-scroll" role="region" aria-label="门店汇总表" tabindex="0">' +
      '<table class="data-table turn-table turn-stores-table" aria-label="门店汇总表">' + head +
        '<tbody>' + body + '</tbody>' +
        (isEmpty ? '' : '<tfoot>' + totalRow + '</tfoot>') +
      '</table></div>' +
      '<div class="table-footnote"><span>列筛选：表头下方每列可筛选（门店为下拉，数值支持 数字、最小-最大、&gt;=n、&lt;=n；合计行基于当前筛选的门店）。按 10 家指定药房门店汇总：<strong>门店库存 = 该门店「发货渠道 = 门店」剩余可用库存合计 + 摇钱树表按「门店名称」归属到该门店的「可售库存」合计</strong>（悬停「门店库存」看拆分）；<strong>周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数</strong>（门店级金额，合计 / 各行按门店内各商品的销售金额日均加权：Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）；悬停「周转天数」看平均库存金额与周期销售金额）；补货建议为门店内各商品补货建议之和（目标库存 ' + target + ' 天，使用含摇钱树后的门店库存）。</span></div>';
  }
  function renderTurnover() {
    var root = $('#view-turnover');
    if (!root || !state) return;
    var all = state.turnItems;
    var hasData = all.length > 0;
    var target = turnTargetDays();
    var sub = ui.turnover.sub || 'items';
    if (!TURN_SUBS.some(function (s) { return s.key === sub; })) sub = 'items';

    var html = '<div class="view-head">' +
      '<div><h2 class="view-title">品种周转</h2><p class="view-sub">库存 = 中宝业务库存 + 摇钱树可售库存 + 10 家药房门店剩余可用库存（摇钱树可售库存按「门店名称」并入分门店明细与门店汇总的门店库存）；销量取 10 家药房门店的 7 天 / 30 天销量（「发货渠道 = 汇总」= 仓库 + 门店；「安全库存」两列）。<strong>周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数</strong>（表格新增金额列，缺列时按成本价折算）；补货建议按 7 天 / 30 天销量给出。</p></div>' +
      '<div class="head-actions">' +
        '<button type="button" class="btn" data-action="import-kanban-xlsx" title="选择与《看板数据.xlsx》相同结构的表格（.xlsx），在本机重新计算供应商与品种周转">导入看板表格（.xlsx）</button>' +
        '<button type="button" class="btn" data-action="export-turnover"' + (hasData ? '' : ' disabled') + '>导出当前视图 CSV</button>' +
        '<button type="button" class="btn btn-primary" data-action="turn-new">新增商品</button>' +
      '</div>' +
    '</div>';

    if (ui.turnover.formOpen) html += turnFormHtml();
    if (hasData) html += seedNoteHtml('turn');

    if (!hasData) {
      if (!ui.turnover.formOpen) {
        var seed = kanbanSeed();
        html += '<div class="empty-state">' +
          '<span class="empty-icon">' + ICON_EMPTY + '</span>' +
          '<h2 class="empty-title">还没有品种周转记录</h2>' +
          '<p class="empty-text">' + (seed
            ? '可一键载入《' + escapeHtml(seed.meta && seed.meta.source ? seed.meta.source : '看板数据.xlsx') + '》的聚合结果（' + fmtNum(seed.turnItems.length, 0, 0) + ' 个商品：中宝业务库存、摇钱树可售库存与 10 家药房门店剩余可用库存，摇钱树可售库存按门店名称并入分门店门店库存；按金额口径（（期初 + 期末）÷ 2 ÷ 周期销售金额 × 销售周期天数）计算周转天数，并按 7 天 / 30 天销量给出补货建议，含分门店品种明细），也可以新增或手工维护。'
            : '新增第一个商品，记录中宝、摇钱树库存与 10 家门店的库存、7 天 / 30 天销量和金额口径字段（期初库存金额、期末库存金额、周期销售金额、销售周期天数）；也可以载入示例数据快速体验。') + '</p>' +
          '<div class="empty-actions">' +
            (seed ? '<button type="button" class="btn btn-primary" data-action="load-kanban">载入看板原始数据（' + fmtNum(seed.turnItems.length, 0, 0) + ' 个商品）</button>' : '') +
            '<button type="button" class="btn' + (seed ? '' : ' btn-primary') + '" data-action="import-kanban-xlsx">导入看板表格（.xlsx）</button>' +
            '<button type="button" class="btn" data-action="turn-new">新增商品</button>' +
            '<button type="button" class="btn" data-action="load-sample">载入示例数据</button>' +
          '</div>' +
        '</div>';
      }
      root.innerHTML = html;
      return;
    }

    var st = turnoverStats(all, target);
    html += '<div class="kpi-grid">' +
      kpiCardHtml({ main: true, label: '总库存', unit: '件', value: fmtNum(st.totalStock, 0, 0), foot: '<span title="中宝 ' + fmtNum(st.stockZb, 0, 0) + ' 件 · 摇钱树 ' + fmtNum(st.stockYq, 0, 0) + ' 件 · 门店 ' + fmtNum(st.stockMd, 0, 0) + ' 件">中宝 ' + fmtNum(st.stockZb / 10000, 1, 1) + ' 万 · 摇钱树 ' + fmtNum(st.stockYq / 10000, 1, 1) + ' 万<br>门店 ' + fmtNum(st.stockMd / 10000, 1, 1) + ' 万</span>' }) +
      kpiCardHtml({ label: '平均库存金额', unit: '万元', value: fmtWan(st.avgAmt), foot: '期初 ' + fmtWan(st.invBegin) + ' 万 · 期末 ' + fmtWan(st.invEnd) + ' 万' }) +
      kpiCardHtml({ label: '周转天数', unit: '天', value: fmtDays(st.days), foot: '周期销售 ' + fmtWan(st.salesAmt) + ' 万 · ' + fmtNum(st.withAmt, 0, 0) + '/' + fmtNum(st.count, 0, 0) + ' 个商品有金额' }) +
      kpiCardHtml({ label: '补货建议 · 按 7 天销量', unit: '件', value: fmtNum(st.sug7, 0, 0), foot: '需补货 ' + fmtNum(st.sug7n, 0, 0) + ' 个 · 目标 ' + target + ' 天' }) +
      kpiCardHtml({ label: '补货建议 · 按 30 天销量', unit: '件', value: fmtNum(st.sug30, 0, 0), foot: '需补货 ' + fmtNum(st.sug30n, 0, 0) + ' 个 · 目标 ' + target + ' 天' }) +
    '</div>';

    var subNote = sub === 'storeDetails' ? '分门店：每家药房 × 商品的库存、销量、周转与补货'
      : (sub === 'stores' ? '门店汇总：每家药房整体库存、销量、周转与补货合计'
      : '商品维度：总库存（三渠道求和）与 10 家药房门店合计销量');
    html += '<section class="panel turn-controls">' +
      '<div class="turn-control-row">' +
        '<label class="control-label" for="turnTargetDays">补货目标库存天数</label>' +
        '<input type="number" class="text-input num-input" id="turnTargetDays" min="1" max="365" step="1" inputmode="numeric" value="' + target + '" aria-label="补货目标库存天数（天）">' +
        '<span class="control-unit">天</span>' +
        '<span class="hint control-hint">补货建议 = max(0, ⌈目标天数 × 日均销量 − 库存⌉)：按 7 天的日均 = 7 天销量 ÷ 有效天数，按 30 天的日均 = 30 天销量 ÷ 30；修改后立即更新。周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数，合计按 Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）加权。</span>' +
      '</div>' +
      '<div class="turn-sub-row">' +
        '<div class="seg" role="group" aria-label="品种周转分析视图">' +
          TURN_SUBS.map(function (s) {
            return '<button type="button" data-action="turn-sub" data-sub="' + s.key + '" aria-pressed="' + (sub === s.key) + '">' + escapeHtml(s.name) + '</button>';
          }).join('') +
        '</div>' +
        '<span class="seg-label">' + escapeHtml(subNote) + '</span>' +
      '</div>' +
    '</section>';

    var sortOpts = TURN_SORTS.map(function (s) {
      return '<option value="' + s.key + '"' + (ui.turnover.sort === s.key ? ' selected' : '') + '>' + escapeHtml(s.name) + '</option>';
    }).join('');
    var clearColsBtn = '<button type="button" class="btn btn-sm" id="turnClearColFilters" data-action="clear-turn-colfilters"' + (turnColsActiveCount(sub) > 0 ? '' : ' disabled') + '>清除列筛选</button>' +
      '<span class="hint col-filter-hint">列筛选：文本包含；数值可输入 100、100-500、&gt;=100、&lt;=500</span>';
    if (sub === 'items' || sub === 'storeDetails') {
      var storeOpts = '';
      if (sub === 'storeDetails') {
        var storeNames = allStoreNames();
        if (ui.turnover.store !== 'all' && storeNames.indexOf(ui.turnover.store) < 0) ui.turnover.store = 'all';
        storeOpts = '<select class="text-input" id="turnStoreFilter" aria-label="按门店筛选"><option value="all"' + (ui.turnover.store === 'all' ? ' selected' : '') + '>全部门店</option>' +
          storeNames.map(function (s) {
            return '<option value="' + escapeHtml(s) + '"' + (ui.turnover.store === s ? ' selected' : '') + '>' + escapeHtml(s) + '</option>';
          }).join('') + '</select>';
      }
      html += '<div class="toolbar">' + storeOpts +
        '<input type="search" class="text-input search-input" id="turnSearch" placeholder="搜索商品名称、规格、厂家、负责人或编码…" aria-label="搜索商品" value="' + escapeHtml(ui.turnover.q) + '">' +
        '<select class="text-input" id="turnSort" aria-label="排序方式">' + sortOpts + '</select>' +
        '<span class="entry-count" id="turnFilterCount" role="status" aria-live="polite"></span>' + clearColsBtn +
      '</div>';
    } else {
      html += '<div class="toolbar"><span class="entry-count" id="turnFilterCount" role="status" aria-live="polite"></span>' + clearColsBtn + '</div>';
    }
    html += '<div id="turnTableWrap"></div>';

    root.innerHTML = html;
    refreshTurnRows();
  }
  function refreshTurnRows() {
    var wrap = document.getElementById('turnTableWrap');
    if (!wrap) return;
    var target = turnTargetDays();
    var sub = ui.turnover.sub || 'items';
    var cnt = document.getElementById('turnFilterCount');
    if (sub === 'storeDetails') {
      var rows = sortedStoreRows(storeDetailRows());
      wrap.innerHTML = storeDetailTableHtml(rows, target);
      if (cnt) cnt.textContent = '显示 ' + rows.length + ' / ' + allStoreDetailCount() + ' 条门店品种明细';
      var ts0 = document.getElementById('turnStoreFilter');
      if (ts0) ts0.value = ui.turnover.store || 'all';
    } else if (sub === 'stores') {
      var allStores = allStoreNames();
      var fS = turnCols('stores');
      var summary = allStores.map(function (s) { return storeSummaryRow(s, target); }).filter(function (r) { return storeSummaryColsMatch(r, fS); });
      wrap.innerHTML = storesTableHtml(summary, target);
      if (cnt) cnt.textContent = '显示 ' + summary.length + ' / ' + allStores.length + ' 家门店';
    } else {
      var list = sortedTurnItems(filteredTurnItems(), target);
      wrap.innerHTML = turnItemsTableHtml(list, target);
      if (cnt) cnt.textContent = '显示 ' + list.length + ' / ' + state.turnItems.length + ' 个商品';
    }
    var cb = document.getElementById('turnClearColFilters');
    if (cb) cb.disabled = !(turnColsActiveCount(sub) > 0);
  }
  function openTurnForm(id) {
    ui.turnover.formOpen = true;
    ui.turnover.editingId = id || null;
    renderTurnover();
    var panel = document.getElementById('turnFormPanel');
    if (panel && panel.scrollIntoView) { try { panel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    var input = document.getElementById('turnName');
    if (input) { try { input.focus(); input.select(); } catch (e) { /* ignore */ } }
  }
  function submitTurnForm() {
    var errEl = document.getElementById('turnFormError');
    if (!errEl) return;
    errEl.textContent = '';
    var editingId = ui.turnover.editingId;
    var editing = null;
    if (editingId) {
      for (var i = 0; i < state.turnItems.length; i++) {
        if (state.turnItems[i].id === editingId) { editing = state.turnItems[i]; break; }
      }
    }
    var nameEl = document.getElementById('turnName');
    var name = String(nameEl ? nameEl.value : '').trim();
    if (!name) { errEl.textContent = '请填写商品名称。'; if (nameEl) nameEl.focus(); return; }
    if (state.turnItems.some(function (x) { return x.id !== editingId && normName(x.name) === normName(name); })) {
      errEl.textContent = '已存在同名商品「' + name + '」。';
      if (nameEl) nameEl.focus();
      return;
    }
    var fields = [
      ['zhongbao_stock', '中宝库存'], ['yaoqianshu_stock', '摇钱树库存'],
      ['store_stock', '门店库存'], ['store_sales7', '门店 7 天销量'], ['store_sales30', '门店 30 天销量']
    ];
    var vals = {};
    for (var a = 0; a < fields.length; a++) {
      var el = document.getElementById('turn_' + fields[a][0]);
      var raw = el ? el.value : '';
      var res = parseOptionalNonNeg(raw);
      if (res.error) { errEl.textContent = fields[a][1] + '「' + String(raw).trim() + '」不是有效数字，请填写非负数值或留空。'; if (el) el.focus(); return; }
      if (res.negative) { errEl.textContent = fields[a][1] + '不能为负数。'; if (el) el.focus(); return; }
      vals[fields[a][0]] = res.value;
    }
    var arrEl = document.getElementById('turn_arrivalDays');
    var ares = parseOptionalNonNeg(arrEl ? arrEl.value : '');
    if (ares.error) { errEl.textContent = '报货在途天数「' + String(arrEl ? arrEl.value : '').trim() + '」不是有效数字，请填写非负数值或留空。'; if (arrEl) arrEl.focus(); return; }
    if (ares.negative) { errEl.textContent = '报货在途天数不能为负数。'; if (arrEl) arrEl.focus(); return; }
    // 金额口径字段（可选）：期初库存金额 / 期末库存金额 / 周期销售金额 / 销售周期天数
    var amtDefs = [['amt_b', '期初库存金额'], ['amt_e', '期末库存金额'], ['amt_s', '周期销售金额'], ['amt_c', '销售周期天数']];
    var av = {};
    for (var ai = 0; ai < amtDefs.length; ai++) {
      var aEl = document.getElementById('turn_' + amtDefs[ai][0]);
      var rawA = aEl ? aEl.value : '';
      var aRes = parseOptionalNonNeg(rawA);
      if (aRes.error) { errEl.textContent = '金额口径' + amtDefs[ai][1] + '「' + String(rawA).trim() + '」不是有效数字，请填写非负数值或留空。'; if (aEl) aEl.focus(); return; }
      if (aRes.negative) { errEl.textContent = '金额口径' + amtDefs[ai][1] + '不能为负数。'; if (aEl) aEl.focus(); return; }
      av[amtDefs[ai][0]] = aRes.value;
    }
    var amtVal = null;
    if (av.amt_b != null || av.amt_e != null || av.amt_s != null || av.amt_c != null) {
      if (av.amt_c != null && !(av.amt_c > 0)) { errEl.textContent = '销售周期天数必须大于 0（如 7、30）。'; var cEl = document.getElementById('turn_amt_c'); if (cEl) cEl.focus(); return; }
      var ab = av.amt_b, ae = av.amt_e;
      if (ab == null && ae != null) ab = ae;
      if (ae == null && ab != null) ae = ab;
      amtVal = { b: ab || 0, e: ae || 0, s: av.amt_s || 0, c: (av.amt_c != null && av.amt_c > 0) ? av.amt_c : 30 };
    }
    var specEl = document.getElementById('turnSpec');
    var spec = String(specEl ? specEl.value : '').trim();
    var facEl = document.getElementById('turnFac');
    var fac = String(facEl ? facEl.value : '').trim();
    var ownerEl = document.getElementById('turnOwner');
    var owner = String(ownerEl ? ownerEl.value : '').trim().slice(0, 20);
    var channels = {
      zhongbao: { stock: vals.zhongbao_stock },
      yaoqianshu: { stock: vals.yaoqianshu_stock },
      store: { stock: vals.store_stock, sales7: vals.store_sales7, sales30: vals.store_sales30 }
    };
    var detailsDropped = false;
    if (editing) {
      var oldDetails = editing.storeDetails || [];
      if (oldDetails.length) {
        var ds = 0, d7 = 0, d30 = 0;
        // 与表单「门店库存」（商品级门店剩余可用，不含摇钱树）比较时用 storeStock（门店剩余可用部分）
        oldDetails.forEach(function (d) { ds += (typeof d.storeStock === 'number' ? d.storeStock : (d.stock || 0)); d7 += d.sales7 || 0; d30 += d.sales30 || 0; });
        var newS = vals.store_stock || 0, new7 = vals.store_sales7 || 0, new30 = vals.store_sales30 || 0;
        if (Math.abs(ds - newS) > 0.001 || Math.abs(d7 - new7) > 0.001 || Math.abs(d30 - new30) > 0.001) {
          editing.storeDetails = [];
          detailsDropped = true;
        }
      }
      editing.name = name;
      editing.spec = spec;
      editing.fac = fac;
      editing.owner = owner;
      editing.channels = channels;
      editing.arrivalDays = ares.value;
      editing.amt = amtVal;
      if (detailsDropped || typeof editing.eff7 !== 'number') editing.eff7 = 7;
    } else {
      state.turnItems.push({
        id: uid('turn_'), code: '', src: 'manual', name: name, spec: spec, fac: fac, owner: owner, eff7: 7,
        channels: channels, storeDetails: [], arrivalDays: ares.value, amt: amtVal
      });
    }
    ui.turnover.formOpen = false;
    ui.turnover.editingId = null;
    scheduleSave();
    toast((editing ? '已保存商品「' + name + '」' : '已添加商品「' + name + '」') + (detailsDropped ? '（门店数据已变动，已清空分门店明细）' : ''));
    renderCurrentView();
    updateSampleBanner();
  }
  async function deleteTurnItem(id) {
    var t = null;
    for (var i = 0; i < state.turnItems.length; i++) if (state.turnItems[i].id === id) t = state.turnItems[i];
    if (!t) return;
    var ok = await confirmDialog({
      title: '删除商品',
      message: '将删除商品「' + t.name + '」的周转记录（中宝、摇钱树库存，10 家门店库存与 7 天 / 30 天销量及分门店明细）。此操作无法撤销。',
      confirmLabel: '删除商品',
      danger: true
    });
    if (!ok) return;
    state.turnItems = state.turnItems.filter(function (x) { return x.id !== id; });
    if (ui.turnover.editingId === id) { ui.turnover.editingId = null; ui.turnover.formOpen = false; }
    scheduleSave();
    toast('已删除商品「' + t.name + '」');
    renderCurrentView();
  }
  function exportTurnCsv() {
    if (!state.turnItems.length) { toast('当前没有可导出的商品', 'error'); return; }
    var target = turnTargetDays();
    var sub = ui.turnover.sub || 'items';
    var stamp = todayStamp() + '_目标' + target + '天';
    // 金额列导出（元）：期初、期末、周期销售金额、销售周期天数、平均库存金额、周转天数
    function amtCsvCols(m) {
      if (!m.amt) return ['', '', '', '', '', ''];
      return [round2(m.amt.b), round2(m.amt.e), round2(m.amt.s), m.amt.c, round2(m.avgAmt), m.days == null ? '' : round2(m.days)];
    }
    if (sub === 'storeDetails') {
      var rows = sortedStoreRows(storeDetailRows());
      if (!rows.length) { toast('当前筛选条件下没有可导出的分门店明细', 'error'); return; }
      var header = ['门店', '商品编码', '商品名称', '规格', '厂家', '负责人', '门店库存', '其中门店剩余可用', '其中摇钱树可售', '7天销量', '30天销量', '期初库存金额(元)', '期末库存金额(元)', '周期销售金额(元)', '销售周期天数(天)', '平均库存金额(元)', '周转天数', '补货建议(7天)', '补货建议(30天)'];
      var body = rows.map(function (r) {
        var m = storeRowTurn(r, target);
        return [r.store, r.code, r.name, r.spec, r.fac, r.owner || '', round2(r.stock), round2(r.storeStock), round2(r.yqStock), round2(r.sales7), round2(r.sales30)].concat(amtCsvCols(m), [m.sug7, m.sug30]);
      });
      downloadCsv('分门店品种明细_' + stamp + '.csv', header, body);
      return;
    }
    if (sub === 'stores') {
      var fS = turnCols('stores');
      var srows = allStoreNames().map(function (s) { return storeSummaryRow(s, target); }).filter(function (r) { return storeSummaryColsMatch(r, fS); });
      var sh = ['门店', '品种数', '门店库存', '其中摇钱树可售', '其中门店剩余可用', '7天销量', '30天销量', '平均库存金额(元)', '周期销售金额(元)', '周转天数', '补货建议(7天)', '补货建议(30天)'];
      var sb = srows.map(function (r) {
        return [r.store, r.skus, round2(r.stock), round2(r.yqStock), round2(r.stock - r.yqStock), round2(r.s7), round2(r.s30), r.withAmt ? round2(r.avgAmt) : '', r.withAmt ? round2(r.salesAmt) : '', r.days == null ? '' : round2(r.days), r.sug7, r.sug30];
      });
      downloadCsv('门店库存汇总_' + stamp + '.csv', sh, sb);
      return;
    }
    var list = sortedTurnItems(filteredTurnItems(), target);
    if (!list.length) { toast('当前筛选条件下没有可导出的商品', 'error'); return; }
    var header = ['商品编码', '商品名称', '规格', '厂家', '负责人', '中宝业务库存', '摇钱树可售库存', '门店库存(10家药房)', '总库存', '7天销量', '30天销量', '期初库存金额(元)', '期末库存金额(元)', '周期销售金额(元)', '销售周期天数(天)', '平均库存金额(元)', '周转天数', '补货建议(7天)', '补货建议(30天)', '数据来源'];
    var rows = list.map(function (t) {
      var m = itemTurnMetrics(t, target);
      var src = t.src === 'zb' ? '中宝独立品种' : (t.src === 'yq' ? '摇钱树独立品种' : (t.src === 'rz' ? '日销售商品' : '手工录入'));
      return [t.code || '', t.name, t.spec, t.fac || '', t.owner || '', round2(m.stockZb), round2(m.stockYq), round2(m.stockMd), round2(m.stock), round2(m.s7), round2(m.s30)].concat(amtCsvCols(m), [m.sug7, m.sug30, src]);
    });
    downloadCsv('商品维度汇总_' + stamp + '.csv', header, rows);
  }

  // =========================================================
  // 设置
  // =========================================================
  function renderSettings() {
    var root = $('#view-settings');
    if (!root || !state) return;
    var custom = state.metrics.filter(function (m) { return !m.builtin; });
    var periods = allPeriods();
    var hasSample = state.companies.some(isSampleCompany);

    var companyRows = state.companies.length ? state.companies.map(function (c) {
      var pCount = Object.keys(state.records[c.id] || {}).length;
      var vCount = countCompanyValues(c.id);
      return '<li class="manage-row">' +
        '<span class="color-dot" style="background:' + escapeHtml(c.color) + '"></span>' +
        '<input class="inline-input name-field" data-company-name="' + escapeHtml(c.id) + '" value="' + escapeHtml(c.name) + '" aria-label="公司名称" maxlength="60">' +
        '<span class="row-meta">已录 ' + pCount + ' 个月 · ' + vCount + ' 个值</span>' +
        '<button type="button" class="btn btn-sm btn-danger" data-action="delete-company" data-id="' + escapeHtml(c.id) + '">删除</button>' +
      '</li>';
    }).join('') : '<li class="empty-inline">还没有公司。在下方输入公司名称添加，或到「数据与示例」载入示例数据。</li>';

    var presetRows = state.metrics.filter(function (m) { return m.builtin; }).map(function (m) {
      var rule;
      if (m.kind === 'derived') {
        var nm = getMetric(m.formula.num), dm = getMetric(m.formula.den);
        rule = (nm ? nm.name : m.formula.num) + ' ÷ ' + (dm ? dm.name : m.formula.den) + '（加权展示）';
      } else {
        rule = aggLabel(m);
      }
      return '<li><span class="pill' + (m.kind === 'derived' ? '' : ' pill-muted') + '">' + (m.kind === 'derived' ? '自动计算' : '预设') + '</span>' +
        '<span class="preset-name">' + escapeHtml(m.name) + '</span>' +
        '<span class="preset-rule">' + escapeHtml((m.unit ? m.unit + ' · ' : '') + rule) + '</span></li>';
    }).join('');

    var customRows = custom.length ? custom.map(function (m) {
      var cnt = countMetricValues(m.id);
      return '<li class="manage-row">' +
        '<input class="inline-input name-field" data-metric-name="' + escapeHtml(m.id) + '" value="' + escapeHtml(m.name) + '" aria-label="自定义指标名称" maxlength="30">' +
        '<input class="inline-input unit-field" data-metric-unit="' + escapeHtml(m.id) + '" value="' + escapeHtml(m.unit) + '" placeholder="单位" aria-label="单位" maxlength="10">' +
        '<select class="agg-select" data-metric-agg="' + escapeHtml(m.id) + '" aria-label="汇总方式">' +
          '<option value="sum"' + (m.agg !== 'avg' ? ' selected' : '') + '>合计求和</option>' +
          '<option value="avg"' + (m.agg === 'avg' ? ' selected' : '') + '>简单平均</option>' +
        '</select>' +
        '<span class="pill pill-muted">自定义</span>' +
        '<span class="row-meta">已录 ' + cnt + ' 个值</span>' +
        '<button type="button" class="btn btn-sm btn-danger" data-action="delete-metric" data-id="' + escapeHtml(m.id) + '">删除</button>' +
      '</li>';
    }).join('') : '<li class="empty-inline">还没有自定义指标。可在下方添加（如「动销品种数」「客户数」）。</li>';

    root.innerHTML =
      '<div class="view-head"><div><h2 class="view-title">设置</h2><p class="view-sub">管理公司、指标口径与本地数据。所有修改自动保存到本机。</p></div></div>' +
      '<div class="settings-stack">' +

        '<section class="panel">' +
          '<div class="panel-head"><div><h3 class="panel-title">公司管理</h3><p class="panel-sub">公司按列表顺序显示在汇总表与录入表中；可直接修改名称。</p></div></div>' +
          '<ul class="manage-list" id="companyManageList">' + companyRows + '</ul>' +
          '<form id="addCompanyForm" class="add-form" autocomplete="off">' +
            '<input class="text-input" id="newCompanyName" maxlength="60" placeholder="新公司名称，如：华东医药商业" aria-label="新公司名称">' +
            '<button type="submit" class="btn btn-primary">添加公司</button>' +
            '<span class="form-error" id="companyFormError" role="alert"></span>' +
          '</form>' +
        '</section>' +

        '<section class="panel">' +
          '<div class="panel-head"><div><h3 class="panel-title">指标管理</h3><p class="panel-sub">预设指标不可删除；自定义指标可修改名称、单位与汇总方式。</p></div></div>' +
          '<div class="subhead">预设与自动计算指标（' + state.metrics.filter(function (m) { return m.builtin; }).length + '）</div>' +
          '<ul class="preset-list">' + presetRows + '</ul>' +
          '<div class="subhead">自定义指标（' + custom.length + '）</div>' +
          '<ul class="manage-list" id="metricManageList">' + customRows + '</ul>' +
          '<form id="addMetricForm" class="add-form" autocomplete="off">' +
            '<input class="text-input" id="newMetricName" maxlength="30" placeholder="新指标名称，如：动销品种数" aria-label="新指标名称">' +
            '<input class="text-input unit" id="newMetricUnit" maxlength="10" placeholder="单位" value="万元" list="unitSuggestions" aria-label="新指标单位">' +
            '<select class="text-input" id="newMetricAgg" aria-label="新指标汇总方式"><option value="sum">合计求和</option><option value="avg">简单平均</option></select>' +
            '<button type="submit" class="btn btn-primary">添加指标</button>' +
            '<span class="form-error" id="metricFormError" role="alert"></span>' +
          '</form>' +
        '</section>' +

        '<section class="panel">' +
          '<div class="panel-head"><div><h3 class="panel-title">数据与示例</h3><p class="panel-sub">数据保存在本机 Newmax 应用数据目录' + (storage.mode === 'local' ? '（当前不在 Newmax 窗口，已降级为浏览器本地存储）' : '') + '。</p></div></div>' +
          '<div class="summary-stats">' +
            '<div class="stat"><div class="stat-label">公司</div><div class="stat-value">' + state.companies.length + '</div></div>' +
            '<div class="stat"><div class="stat-label">指标</div><div class="stat-value">' + state.metrics.length + '</div></div>' +
            '<div class="stat"><div class="stat-label">已录数值</div><div class="stat-value">' + countValues() + '</div></div>' +
            '<div class="stat"><div class="stat-label">覆盖月份</div><div class="stat-value">' + periods.length + '</div></div>' +
            '<div class="stat"><div class="stat-label">供应商</div><div class="stat-value">' + state.suppliers.length + '</div></div>' +
            '<div class="stat"><div class="stat-label">品种周转</div><div class="stat-value">' + state.turnItems.length + '</div></div>' +
          '</div>' +
          '<div class="data-actions">' +
            '<button type="button" class="btn" data-action="import-kanban-xlsx">导入看板表格（.xlsx）</button>' +
            (kanbanSeed() ? '<button type="button" class="btn btn-primary" data-action="load-kanban">载入看板原始数据</button>' : '') +
            '<button type="button" class="btn" data-action="load-sample">' + (hasSample ? '重新载入示例数据' : '载入示例数据') + '</button>' +
            '<button type="button" class="btn btn-danger" data-action="clear-all">清空全部数据</button>' +
          '</div>' +
          '<p class="hint" style="margin-top:10px">「导入看板表格（.xlsx）」可选择电脑上的《看板数据.xlsx》同结构表格（含「采购 入库日期」「日销售数据」「摇钱树库存」「供应商情况」「中宝库存…」工作表），在本机解析并按同一口径重新计算供应商与品种周转（每月更新数据时直接导入新表格即可；公司指标不受影响）。周转天数按金额口径（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数 计算：新表格可在「日销售数据」表增加「期初库存金额」「期末库存金额」「周期销售金额」「销售周期天数」四列（10 家药房「发货渠道 = 汇总」行；汇总行缺失时用仓库 + 门店 行之和）；表格未含这四列时按成本价（进价）折算（中宝最近进价 → 采购最近含税单价 → 摇钱树上次补货价格），缺进价的商品显示「—」。' + (kanbanSeed() ? '「载入看板原始数据」会用内置的《' + escapeHtml((kanbanSeed().meta && kanbanSeed().meta.source) || '看板数据.xlsx') + '》聚合结果（' + kanbanSeed().suppliers.length + ' 家供应商（含 ' + ((kanbanSeed().meta && kanbanSeed().meta.contracts && kanbanSeed().meta.contracts.matchedSuppliers) || 0) + ' 家上游合同付款条款）、' + kanbanSeed().turnItems.length + ' 个品种周转记录（10 家药房门店口径：中宝业务库存 + 摇钱树可售库存 + 门店剩余可用库存；摇钱树可售库存按门店名称并入分门店门店库存，含 7 天/30 天销量与分门店明细））覆盖当前供应商与品种周转，公司指标数据不受影响。' : '') + '示例数据以「示例·」开头的 4 家示例公司、5 家示例供应商与 5 个示例品种写入，仅覆盖示例自身，不会改动你自己的数据；可随时点击顶部横幅或再次操作清除。</p>' +
        '</section>' +

      '</div>';
  }

  function renameCompany(id, newName) {
    var c = null;
    for (var i = 0; i < state.companies.length; i++) if (state.companies[i].id === id) c = state.companies[i];
    if (!c) return;
    var name = String(newName).trim();
    var revert = function () {
      var input = document.querySelector('[data-company-name="' + id + '"]');
      if (input) input.value = c.name;
    };
    if (!name) { revert(); toast('公司名称不能为空', 'error'); return; }
    var dup = state.companies.some(function (x) { return x.id !== id && normName(x.name) === normName(name); });
    if (dup) { revert(); toast('已存在同名公司「' + name + '」', 'error'); return; }
    if (name === c.name) return;
    c.name = name;
    scheduleSave();
    toast('已重命名为「' + name + '」');
    renderCurrentView();
  }
  function addCompanyFromForm() {
    var input = document.getElementById('newCompanyName');
    var errEl = document.getElementById('companyFormError');
    if (!input) return;
    var name = String(input.value).trim();
    if (!name) { if (errEl) errEl.textContent = '请输入公司名称。'; input.focus(); return; }
    if (state.companies.some(function (c) { return normName(c.name) === normName(name); })) {
      if (errEl) errEl.textContent = '已存在同名公司「' + name + '」。';
      input.focus();
      return;
    }
    state.companies.push({ id: uid('c_'), name: name, color: nextColor() });
    scheduleSave();
    toast('已添加公司「' + name + '」');
    renderCurrentView();
    updateSampleBanner();
    var again = document.getElementById('newCompanyName');
    if (again) again.focus();
  }
  async function deleteCompany(id) {
    var c = null;
    for (var i = 0; i < state.companies.length; i++) if (state.companies[i].id === id) c = state.companies[i];
    if (!c) return;
    var vCount = countCompanyValues(id);
    var pCount = Object.keys(state.records[id] || {}).length;
    var ok = await confirmDialog({
      title: '删除公司',
      message: '将删除公司「' + c.name + '」' + (vCount ? '，其 ' + pCount + ' 个月共 ' + vCount + ' 个已录指标值将一并移除，且无法恢复。' : '。该公司暂无已录数据。'),
      confirmLabel: '删除公司',
      danger: true
    });
    if (!ok) return;
    state.companies = state.companies.filter(function (x) { return x.id !== id; });
    delete state.records[id];
    scheduleSave();
    toast('已删除公司「' + c.name + '」');
    renderCurrentView();
  }
  function addMetricFromForm() {
    var nameEl = document.getElementById('newMetricName');
    var unitEl = document.getElementById('newMetricUnit');
    var aggEl = document.getElementById('newMetricAgg');
    var errEl = document.getElementById('metricFormError');
    if (!nameEl) return;
    var name = String(nameEl.value).trim();
    var unit = String(unitEl ? unitEl.value : '').trim();
    var agg = aggEl && aggEl.value === 'avg' ? 'avg' : 'sum';
    if (!name) { if (errEl) errEl.textContent = '请输入指标名称。'; nameEl.focus(); return; }
    if (state.metrics.some(function (m) { return normName(m.name) === normName(name); })) {
      if (errEl) errEl.textContent = '已存在同名指标「' + name + '」（含预设与自动计算指标）。';
      nameEl.focus();
      return;
    }
    state.metrics.push({ id: uid('m_'), name: name, unit: unit, agg: agg, kind: 'input', builtin: false });
    scheduleSave();
    toast('已添加自定义指标「' + name + '」');
    renderCurrentView();
    var again = document.getElementById('newMetricName');
    if (again) again.focus();
  }
  function updateMetricField(id, field, value) {
    var m = null;
    for (var i = 0; i < state.metrics.length; i++) if (state.metrics[i].id === id) m = state.metrics[i];
    if (!m || m.builtin) return;
    if (field === 'name') {
      var name = String(value).trim();
      var input = document.querySelector('[data-metric-name="' + id + '"]');
      if (!name) { if (input) input.value = m.name; toast('指标名称不能为空', 'error'); return; }
      if (state.metrics.some(function (x) { return x.id !== id && normName(x.name) === normName(name); })) {
        if (input) input.value = m.name;
        toast('已存在同名指标「' + name + '」', 'error');
        return;
      }
      if (name === m.name) return;
      m.name = name;
    } else if (field === 'unit') {
      m.unit = String(value).trim();
    } else if (field === 'agg') {
      m.agg = value === 'avg' ? 'avg' : 'sum';
    }
    scheduleSave();
    renderCurrentView();
  }
  async function deleteMetric(id) {
    var m = null;
    for (var i = 0; i < state.metrics.length; i++) if (state.metrics[i].id === id) m = state.metrics[i];
    if (!m || m.builtin) return;
    var cnt = countMetricValues(id);
    var ok = await confirmDialog({
      title: '删除自定义指标',
      message: '将删除指标「' + m.name + '」' + (cnt ? '，以及各公司已录的 ' + cnt + ' 个数值，且无法恢复。' : '。该指标暂无已录数值。'),
      confirmLabel: '删除指标',
      danger: true
    });
    if (!ok) return;
    state.metrics = state.metrics.filter(function (x) { return x.id !== id; });
    state.companies.forEach(function (c) {
      var recs = state.records[c.id];
      if (!recs) return;
      Object.keys(recs).forEach(function (p) {
        if (recs[p]) { delete recs[p][id]; if (!Object.keys(recs[p]).length) delete recs[p]; }
      });
      if (!Object.keys(recs).length) delete state.records[c.id];
    });
    if (ui.chartMetric === id) ui.chartMetric = 'revenue';
    scheduleSave();
    toast('已删除自定义指标「' + m.name + '」');
    renderCurrentView();
  }

  // =========================================================
  // 导出 / 复制
  // =========================================================
  function buildSummaryMatrix(period) {
    var metrics = state.metrics;
    var header = ['公司'].concat(metrics.map(function (m) { return m.name + (m.unit ? '(' + m.unit + ')' : ''); }));
    var rows = state.companies.map(function (c) {
      return [c.name].concat(metrics.map(function (m) {
        var v = companyMetricValue(c.id, period, m);
        return v == null ? '' : round2(v);
      }));
    });
    var hasAvg = inputMetrics().some(function (m) { return m.agg === 'avg'; });
    rows.push([hasAvg ? '合计/平均' : '合计'].concat(metrics.map(function (m) {
      var v = totalMetricValue(period, m);
      return v == null ? '' : round2(v);
    })));
    return { header: header, rows: rows, period: period };
  }
  function csvCell(s) {
    s = String(s == null ? '' : s);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv() {
    if (!periodHasData(ui.period)) { toast('当前期间没有可导出的数据', 'error'); return; }
    var mx = buildSummaryMatrix(ui.period);
    var csv = [mx.header].concat(mx.rows).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    var fileName = '医药商业指标汇总_' + mx.period + '.csv';
    try {
      var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1500);
      toast('已导出 ' + fileName);
    } catch (e) {
      toast('导出失败：' + errMsg(e), 'error');
    }
  }
  // ---------------- 分享观看链接 ----------------
  async function copyText(text) {
    var ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { ok = false; }
    }
    return ok;
  }
  function openShareDialog() {
    var dlg = document.getElementById('shareDialog');
    var inp = document.getElementById('shareLinkInput');
    if (inp) inp.value = SHARE_VIEW_URL;
    var link = document.getElementById('shareOpenLink');
    if (link) link.setAttribute('href', SHARE_VIEW_URL);
    var note = document.getElementById('shareNote');
    if (note) {
      var seed = kanbanSeed();
      var gen = seed && seed.meta && seed.meta.generatedAt ? String(seed.meta.generatedAt) : '';
      note.textContent = '链接中的数据是只读分享页的看板数据快照' + (gen ? '（生成于 ' + gen + '）' : '') + '；本机新增、编辑或导入的数据不会自动同步到该链接。';
    }
    if (dlg) {
      if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
      else if (!dlg.open) dlg.setAttribute('open', '');
    }
    var cp = document.getElementById('shareCopyBtn');
    if (cp && cp.focus) cp.focus();
  }
  function closeShareDialog() {
    var dlg = document.getElementById('shareDialog');
    if (!dlg || !dlg.open) return;
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }
  async function copyShareLink() {
    var inp = document.getElementById('shareLinkInput');
    var url = (inp && inp.value ? inp.value : SHARE_VIEW_URL).trim() || SHARE_VIEW_URL;
    var ok = await copyText(url);
    if (ok) {
      toast('已复制观看页链接，可直接发给对方在浏览器中打开');
    } else {
      if (inp) { inp.focus(); if (inp.select) inp.select(); }
      toast('复制失败：当前环境不允许访问剪贴板，已选中链接，请按 Ctrl+C 复制', 'error');
    }
  }

  async function copyTable() {
    if (!periodHasData(ui.period)) { toast('当前期间没有可复制的数据', 'error'); return; }
    var mx = buildSummaryMatrix(ui.period);
    var tsv = [mx.header].concat(mx.rows).map(function (r) {
      return r.map(function (c) { return String(c == null ? '' : c).replace(/[\t\r\n]/g, ' '); }).join('\t');
    }).join('\n');
    var ok = await copyText(tsv);
    if (ok) toast('已复制汇总表，可直接粘贴到 Excel（制表符分隔）');
    else toast('复制失败：当前环境不允许访问剪贴板，请改用「导出 CSV」', 'error');
  }

  // =========================================================
  // 事件绑定
  // =========================================================
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var tab = e.target.closest ? e.target.closest('.tab') : null;
      if (tab && tab.dataset.view) { switchView(tab.dataset.view); return; }
      var el = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!el || el.disabled) return;
      var action = el.dataset.action;
      switch (action) {
        case 'prev-period': ui.period = addMonths(ui.period, -1); renderCurrentView(); break;
        case 'next-period': ui.period = addMonths(ui.period, 1); renderCurrentView(); break;
        case 'set-compare': ui.compare = el.dataset.value || 'mom'; renderDashboard(); break;
        case 'goto-period': ui.period = normalizePeriod(el.dataset.period) || ui.period; renderCurrentView(); break;
        case 'goto-entry': switchView('entry'); break;
        case 'goto-import': switchView('import'); break;
        case 'goto-dashboard': switchView('dashboard'); break;
        case 'goto-settings': switchView('settings'); break;
        case 'export-csv': exportCsv(); break;
        case 'copy-table': copyTable(); break;
        case 'load-sample': loadSampleData(); break;
        case 'clear-sample': clearSampleData(); break;
        case 'clear-all': clearAllData(); break;
        case 'carry-prev': carryFromPrevMonth(); break;
        case 'delete-company': deleteCompany(el.dataset.id); break;
        case 'delete-metric': deleteMetric(el.dataset.id); break;
        case 'confirm-import': confirmImport(); break;
        case 'fill-sample-wide': setImportText(sampleWideText()); break;
        case 'fill-sample-long': setImportText(sampleLongText()); break;
        case 'clear-import-text': setImportText(''); break;
        case 'ai-analyze': runAiAnalysis(); break;
        case 'goto-suppliers': switchView('suppliers'); break;
        case 'goto-turnover': switchView('turnover'); break;
        case 'supplier-new': openSupplierForm(null); break;
        case 'supplier-edit': openSupplierForm(el.dataset.id); break;
        case 'supplier-cancel': ui.suppliers.formOpen = false; ui.suppliers.editingId = null; renderCurrentView(); break;
        case 'supplier-delete': deleteSupplier(el.dataset.id); break;
        case 'export-suppliers': exportSuppliersCsv(); break;
        case 'turn-new': openTurnForm(null); break;
        case 'turn-edit': openTurnForm(el.dataset.id); break;
        case 'turn-cancel': ui.turnover.formOpen = false; ui.turnover.editingId = null; renderCurrentView(); break;
        case 'turn-delete': deleteTurnItem(el.dataset.id); break;
        case 'export-turnover': exportTurnCsv(); break;
        case 'turn-page': var tp = Number(el.dataset.page); if (tp) { ui.turnover.page = tp; refreshTurnRows(); } break;
        case 'turn-sub': var sb = el.dataset.sub || 'items'; if (sb !== ui.turnover.sub) { ui.turnover.sub = sb; ui.turnover.q = ''; ui.turnover.page = 1; } renderTurnover(); break;
        case 'clear-sup-colfilters': resetSupplierCols(); refreshSupplierRows(); break;
        case 'clear-turn-colfilters': resetTurnCols(ui.turnover.sub || 'items'); ui.turnover.page = 1; refreshTurnRows(); break;
        case 'load-kanban': loadKanbanData(); break;
        case 'import-kanban-xlsx': openKanbanXlsxPicker(); break;
        case 'open-share': openShareDialog(); break;
        case 'close-share': closeShareDialog(); break;
        case 'copy-share-link': copyShareLink(); break;
      }
    });
    var shareDlg = document.getElementById('shareDialog');
    if (shareDlg) {
      shareDlg.addEventListener('click', function (e) { if (e.target === shareDlg) closeShareDialog(); });
      shareDlg.addEventListener('close', function () {
        var sb = document.getElementById('shareBtn');
        if (sb && sb.focus) { try { sb.focus(); } catch (e) { /* ignore */ } }
      });
    }

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.id === 'importText') {
        ui.import.text = t.value;
        ui.import.result = null;
        ui.import.error = null;
        ui.import.plan = null;
        ui.import.issues = [];
        var rs = document.getElementById('importResult');
        if (rs) rs.innerHTML = '';
        clearTimeout(importTimer);
        importTimer = setTimeout(runImportPreview, 250);
        return;
      }
      if (t.matches('[data-entry-input]')) handleEntryInput(t);
      if (t.matches('[data-col-filter]')) {
        if (e.isComposing) return;
        applyColFilterInput(t);
        return;
      }
      if (t.id === 'supplierSearch') { ui.suppliers.q = t.value; refreshSupplierRows(); return; }
      if (t.id === 'turnSearch') { ui.turnover.q = t.value; ui.turnover.page = 1; refreshTurnRows(); return; }
    });

    document.addEventListener('compositionend', function (e) {
      var t = e.target;
      if (t && t.matches && t.matches('[data-col-filter]')) applyColFilterInput(t);
    });

    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-period-input]')) {
        var p = normalizePeriod(t.value);
        if (p) { ui.period = p; renderCurrentView(); }
        else { t.value = ui.period; }
        return;
      }
      if (t.id === 'kanbanXlsxInput') { var kfile = t.files && t.files[0]; t.value = ''; if (kfile) handleKanbanXlsxFile(kfile); return; }
      if (t.id === 'chartMetricSelect') { ui.chartMetric = t.value; renderDashboard(); return; }
      if (t.matches('[data-company-name]')) { renameCompany(t.dataset.companyName, t.value); return; }
      if (t.matches('[data-metric-name]')) { updateMetricField(t.dataset.metricName, 'name', t.value); return; }
      if (t.matches('[data-metric-unit]')) { updateMetricField(t.dataset.metricUnit, 'unit', t.value); return; }
      if (t.matches('[data-metric-agg]')) { updateMetricField(t.dataset.metricAgg, 'agg', t.value); return; }
      if (t.matches('[data-col-filter-select]')) { applyColFilterSelect(t); return; }
      if (t.id === 'supplierPosFilter') { ui.suppliers.pos = t.value; refreshSupplierRows(); return; }
      if (t.id === 'turnSort') { ui.turnover.sort = t.value; ui.turnover.page = 1; refreshTurnRows(); return; }
      if (t.id === 'turnStoreFilter') { ui.turnover.store = t.value || 'all'; ui.turnover.page = 1; refreshTurnRows(); return; }
      if (t.id === 'turnTargetDays') {
        var tv = Number(t.value);
        if (isFinite(tv) && tv > 0) ui.turnover.targetDays = Math.min(365, Math.max(1, Math.round(tv)));
        ui.turnover.page = 1;
        renderTurnover();
        return;
      }
    });

    document.addEventListener('focusout', function (e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-entry-input]')) return;
      if (!t.classList.contains('invalid')) return;
      var companyId = t.dataset.company, metricId = t.dataset.metric;
      var saved = rawVal(companyId, ui.period, metricId);
      t.value = saved == null ? '' : formatEditable(saved);
      t.classList.remove('invalid');
      t.removeAttribute('aria-invalid');
      if (!document.querySelector('[data-entry-input].invalid')) setEntryHint('');
    });

    document.addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'addCompanyForm') { e.preventDefault(); addCompanyFromForm(); }
      else if (e.target && e.target.id === 'addMetricForm') { e.preventDefault(); addMetricFromForm(); }
      else if (e.target && e.target.id === 'supplierForm') { e.preventDefault(); submitSupplierForm(); }
      else if (e.target && e.target.id === 'turnForm') { e.preventDefault(); submitTurnForm(); }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target || !e.target.matches || !e.target.matches('[data-entry-input]')) return;
      e.preventDefault();
      var metricId = e.target.dataset.metric;
      var list = $$('[data-entry-input]').filter(function (x) { return x.dataset.metric === metricId; });
      var idx = list.indexOf(e.target);
      if (idx >= 0 && idx + 1 < list.length) { list[idx + 1].focus(); list[idx + 1].select(); }
    });

    window.addEventListener('beforeunload', function () {
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; flushSave(); }
    });
  }

  // =========================================================
  // 初始化
  // =========================================================
  async function init() {
    bindEvents();
    var boot = document.getElementById('bootState');
    if (boot) boot.textContent = '正在读取本地数据…';
    await refreshCapabilities();
    await loadState();
    var migrated = migrateContractTerms();
    var ownersMigrated = migrateSupplierOwners();
    var payMigrated = migrateSupplierPayments();
    var turnMigrated = migrateTurnItems();
    if (migrated || ownersMigrated || payMigrated || turnMigrated) { await flushSave(); }
    await initBrand();
    ui.period = latestDataPeriod() || currentPeriod();
    if (!getMetric(ui.chartMetric)) ui.chartMetric = state.metrics[0] ? state.metrics[0].id : 'revenue';
    if (boot) boot.hidden = true;
    ui.booted = true;
    if (storage.error) setSaveStatus('error', storage.error);
    syncTabs();
    renderCurrentView();
    var notes = [];
    if (migrated) notes.push('已按上游合同更新 ' + migrated + ' 家供应商的付款依据');
    if (ownersMigrated) notes.push('已按对码表规则更新 ' + ownersMigrated + ' 家供应商的负责人（睿择编码为空的行不计负责人）');
    if (payMigrated) notes.push('已按「付款时长」表补充 ' + payMigrated + ' 家供应商的单据类型 / 供应商付款时长');
    if (turnMigrated) notes.push('已按最新看板口径更新 ' + turnMigrated + ' 个商品周转记录（金额口径周转 + 负责人）');
    if (notes.length) toast(notes.join('；'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
