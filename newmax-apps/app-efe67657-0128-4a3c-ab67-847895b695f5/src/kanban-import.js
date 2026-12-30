/* 看板数据表格本地解析与聚合（与 tools/build_kanban_seed.py 同口径）。
 * 读取用户选择的《看板数据.xlsx》（.xlsx 的 ZIP + XML），在浏览器/应用本机解析，不联网。
 * 暴露 window.KanbanImport = { build(arrayBuffer, opts), parseWorkbook, buildSeed, STORE_NAMES }。
 */
(function (global) {
  'use strict';

  // 门店范围：只统计以下 10 家药房，顺序即界面展示顺序（与 build_kanban_seed.py 的 STORE_NAMES 一致）
  var STORE_NAMES = [
    '山东定惠大药房有限公司',
    '沈阳定惠大药房有限公司',
    '广州佑安药房有限公司',
    '重庆定惠大药房有限公司',
    '厦门定惠大药房有限公司',
    '金华定惠大药房有限公司',
    '苏州定惠大药房有限公司',
    '北京定惠大药房有限公司',
    '长沙定惠大药房有限公司',
    '遵义定惠大药房有限公司'
  ];
  var TARGET_DAYS = 30;
  var TURN_VERSION = 8;
  var CIRCULATION_KEYWORDS = ['九州通', '英特', '华东医药', '阿里健康', '华润', '国药控股', '国药集团', '国药股份', '上药', '上海医药', '重药', '广州医药', '创美药业'];
  var PAYMENT_DAYS_BY_SETTLEMENT = { '预付款': 0, '货到付款': 0, '月结': 30, '账期30天': 30, '电汇承兑 60天': 60 };
  // 金额口径（新表格新增列）：期初库存金额 / 期末库存金额 / 周期销售金额 / 销售周期天数（别名按表头归一化匹配）
  var AMT_ALIASES = {
    b: ['期初库存金额', '起初库存金额', '期初金额', '期初库存额', '期初库存(金额)', '期初库存金额(元)', '期初金额(元)'],
    e: ['期末库存金额', '期末金额', '期末库存额', '期末库存(金额)', '期末库存金额(元)', '期末金额(元)'],
    s: ['周期销售金额', '周期销售额', '周期销售(金额)', '周期销售金额(元)', '销售金额', '销售额', '销售额(元)'],
    c: ['销售周期天数', '销售周期(天)', '周期销售天数', '销售周期', '统计周期天数', '周期天数']
  };
  function normHeader(h) {
    return String(h === null || h === undefined ? '' : h).replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
  }
  function findAmtCols(hdrRow) {
    var normed = [], i, j;
    for (i = 0; i < hdrRow.length; i++) normed.push(normHeader(hdrRow[i]));
    var found = {};
    Object.keys(AMT_ALIASES).forEach(function (key) {
      var names = AMT_ALIASES[key];
      for (j = 0; j < names.length; j++) {
        var idx = normed.indexOf(normHeader(names[j]));
        if (idx >= 0) { found[key] = idx; break; }
      }
    });
    return found;
  }
  function newAmtBucket() { return { b: 0, e: 0, s: 0, cs: {} }; }
  function addAmtBucket(bucket, vals) {
    if (vals.b !== null) bucket.b += vals.b;
    if (vals.e !== null) bucket.e += vals.e;
    if (vals.s !== null) bucket.s += vals.s;
    if (vals.c !== null && vals.c > 0) {
      var k = Math.round(vals.c);
      bucket.cs[k] = (bucket.cs[k] || 0) + 1;
    }
  }
  function amtFromTable(bucket) {
    if (!bucket) return null;
    var b = bucket.b, e = bucket.e, s = bucket.s;
    if (b <= 0 && e <= 0 && s <= 0) return null;
    if (b <= 0) b = e;
    if (e <= 0) e = b;
    var c = 30, best = 0;
    Object.keys(bucket.cs).forEach(function (k) {
      var n = bucket.cs[k], cv = parseInt(k, 10);
      if (n > best || (n === best && cv > c)) { best = n; c = cv; }
    });
    if (!(c > 0)) c = 30;
    return { b: round2(b), e: round2(e), s: round2(s), c: Math.round(c) };
  }
  function amtFromCost(stock, sales30, price) {
    if (!(price > 0)) return null;
    var end = round2(stock * price);
    return { b: end, e: end, s: round2(sales30 * price), c: 30 };
  }

  // ---------------- 基础工具 ----------------
  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = Number(String(v).trim());
    if (isFinite(n)) return n;
    n = parseFloat(String(v));
    return isFinite(n) ? n : 0;
  }
  function roundTo(v, nd) {
    // 近似 Python 的 round（四舍六入五成双）；输入均为非负数
    v = Number(v);
    if (!isFinite(v)) return v;
    var f = Math.pow(10, nd);
    var x = v * f;
    var fl = Math.floor(x);
    var frac = x - fl;
    if (Math.abs(frac - 0.5) < 1e-7) {
      var even = 2 * Math.round(x / 2);
      return even / f;
    }
    return Math.round(x) / f;
  }
  function round2(v) { return roundTo(v, 2); }
  function round1(v) { return roundTo(v, 1); }
  function norm(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[\s（）()]/g, '').replace(/克/g, 'g').replace(/毫升/g, 'ml').toLowerCase();
  }
  function str(v) { return (v === null || v === undefined) ? '' : String(v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }

  function makeUtcDate(y, mo, d, h, mi, s) {
    return new Date(Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0));
  }
  function parseDt(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return v;
    if (typeof v === 'number') {
      if (!isFinite(v)) return null;
      // Excel 序列号（1900 日期系统）；60 之前无 1900-02-29，需补 1 天
      var days = Math.floor(v);
      var frac = v - days;
      if (days < 60) days += 1;
      return new Date(Date.UTC(1899, 11, 30) + days * 86400000 + Math.round(frac * 86400000));
    }
    var s = String(v).trim();
    if (!s) return null;
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i.exec(s);
    if (m) {
      var hh = +(m[4] || 0);
      var ap = (m[7] || '').toUpperCase();
      if (ap === 'PM' && hh < 12) hh += 12;
      if (ap === 'AM' && hh === 12) hh = 0;
      return makeUtcDate(+m[3], +m[1], +m[2], hh, +(m[5] || 0), +(m[6] || 0));
    }
    m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (m) return makeUtcDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = /^(\d{4})年(\d{1,2})月(\d{1,2})日?/.exec(s);
    if (m) return makeUtcDate(+m[1], +m[2], +m[3], 0, 0, 0);
    return null;
  }
  function splitZbName(raw) {
    raw = str(raw).trim();
    if (!raw) return ['', ''];
    var m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(raw);
    if (!m) return [raw, ''];
    return [m[1], (m[2] || '').trim()];
  }
  function shortContractLabel(files) {
    if (!files || !files.length) return '';
    var first = String(files[0]).replace(/\.(pdf|jpe?g|png)$/i, '');
    first = first.replace(/^\d+[-.]\s*/, '').trim();
    if (first.length > 22) first = first.slice(0, 21) + '…';
    return first + (files.length > 1 ? ' 等 ' + files.length + ' 份' : '');
  }

  // ---------------- XML 工具 ----------------
  function xmlDecode(s) {
    if (s.indexOf('&') < 0) return s;
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, g) {
      if (g === 'amp') return '&';
      if (g === 'lt') return '<';
      if (g === 'gt') return '>';
      if (g === 'quot') return '"';
      if (g === 'apos') return "'";
      if (g.charAt(1) === 'x' || g.charAt(1) === 'X') return String.fromCodePoint(parseInt(g.slice(2), 16));
      return String.fromCodePoint(parseInt(g.slice(1), 10));
    });
  }
  // 读取标签属性字符串中的属性值（attrs 不含 '<' 与结尾 '>'）
  function attr(attrs, name) {
    var key = ' ' + name + '="';
    var i = attrs.indexOf(key);
    if (i >= 0) {
      var j = attrs.indexOf('"', i + key.length);
      return j > i ? attrs.slice(i + key.length, j) : '';
    }
    var head = name + '="';
    if (attrs.slice(0, head.length) === head) {
      var k = attrs.indexOf('"', head.length);
      return k > 0 ? attrs.slice(head.length, k) : '';
    }
    return '';
  }
  function colIndexOf(ref) {
    var c = 0;
    for (var i = 0; i < ref.length; i++) {
      var ch = ref.charCodeAt(i);
      if (ch >= 65 && ch <= 90) c = c * 26 + (ch - 64);
      else if (ch >= 97 && ch <= 122) c = c * 26 + (ch - 96);
      else break;
    }
    return c - 1;
  }
  function excelSerialToStr(n) {
    var d = parseDt(n);
    if (!d) return '';
    var s = ymd(d);
    var frac = n - Math.floor(n);
    if (frac > 1e-6) {
      s += ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds());
    }
    return s;
  }

  // ---------------- XLSX（ZIP）读取 ----------------
  function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('当前 NewMax 版本不支持解压 .xlsx（缺少 DecompressionStream），请更新 NewMax 后重试'));
    }
    try {
      var ds = new DecompressionStream('deflate-raw');
      var stream = new Blob([u8]).stream().pipeThrough(ds);
      return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
    } catch (e) {
      return Promise.reject(new Error('解压 .xlsx 失败：' + (e && e.message ? e.message : e)));
    }
  }
  function readZipEntries(buf) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    if (u8.length < 22 || dv.getUint32(0, true) !== 0x04034b50) {
      throw new Error('不是有效的 .xlsx 文件（文件头不是 ZIP 格式）');
    }
    var eocd = -1;
    var min = Math.max(0, u8.length - 65557);
    for (var i = u8.length - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 .xlsx 文件（未找到 ZIP 目录）');
    var count = dv.getUint16(eocd + 10, true);
    var cdOff = dv.getUint32(eocd + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff) throw new Error('暂不支持 ZIP64 格式的 .xlsx，请用 Excel / WPS 另存后重试');
    var entries = {};
    var p = cdOff;
    for (var n = 0; n < count; n++) {
      if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOff = dv.getUint32(p + 42, true);
      var name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nameLen)).replace(/^\//, '');
      entries[name] = { method: method, compSize: compSize, localOff: localOff };
      p += 46 + nameLen + extraLen + commentLen;
    }
    return {
      has: function (name) { return Object.prototype.hasOwnProperty.call(entries, name.replace(/^\//, '')); },
      read: function (name) {
        var e = entries[String(name).replace(/^\//, '')];
        if (!e) return Promise.resolve(null);
        if (e.localOff + 30 > u8.length || dv.getUint32(e.localOff, true) !== 0x04034b50) throw new Error('xlsx 文件结构损坏（本地文件头缺失）');
        var nlen = dv.getUint16(e.localOff + 26, true);
        var elen = dv.getUint16(e.localOff + 28, true);
        var start = e.localOff + 30 + nlen + elen;
        var data = u8.subarray(start, start + e.compSize);
        if (e.method === 0) return Promise.resolve(data);
        if (e.method === 8) return inflateRaw(data);
        throw new Error('xlsx 使用了不支持的压缩方式（' + e.method + '）');
      }
    };
  }
  function decodeUtf8(u8) { return new TextDecoder('utf-8').decode(u8); }

  function parseWorkbookSheets(xml) {
    var out = [];
    var re = /<sheet\b([^>]*?)\/?>/g;
    var m;
    while ((m = re.exec(xml))) {
      var attrs = m[1];
      var name = xmlDecode(attr(attrs, 'name'));
      var rid = '';
      var k = attrs.indexOf('r:id="');
      if (k >= 0) { var e = attrs.indexOf('"', k + 6); rid = attrs.slice(k + 6, e); }
      out.push({ name: name, rId: rid });
    }
    return out;
  }
  function parseRels(xml) {
    var map = {};
    var re = /<Relationship\b([^>]*?)\/?>/g;
    var m;
    while ((m = re.exec(xml))) {
      var id = attr(m[1], 'Id');
      var target = attr(m[1], 'Target');
      if (id) map[id] = target;
    }
    return map;
  }
  function resolveXlTarget(target) {
    if (!target) return '';
    if (target.charAt(0) === '/') return target.replace(/^\/+/, '');
    var parts = ('xl/' + target).split('/');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
    return out.join('/');
  }

  function parseSharedStrings(xml) {
    var out = [];
    var pos = 0;
    while (true) {
      var a = xml.indexOf('<si', pos);
      if (a < 0) break;
      var ch = xml.charCodeAt(a + 3);
      if (ch !== 62 && ch !== 32 && ch !== 47) { pos = a + 3; continue; }
      var gt = xml.indexOf('>', a);
      if (gt < 0) break;
      if (xml.charCodeAt(gt - 1) === 47) { out.push(''); pos = gt + 1; continue; }
      var end = xml.indexOf('</si>', gt);
      if (end < 0) break;
      var seg = xml.slice(gt + 1, end);
      var text = '';
      var tp = 0;
      while (true) {
        var t1 = seg.indexOf('<t', tp);
        if (t1 < 0) break;
        var tch = seg.charCodeAt(t1 + 2);
        if (tch !== 62 && tch !== 32 && tch !== 9 && tch !== 10 && tch !== 13) { tp = t1 + 2; continue; }
        var tgt = seg.indexOf('>', t1);
        if (tgt < 0) break;
        if (seg.charCodeAt(tgt - 1) === 47) { tp = tgt + 1; continue; }
        var tend = seg.indexOf('</t>', tgt);
        if (tend < 0) break;
        text += xmlDecode(seg.slice(tgt + 1, tend));
        tp = tend + 4;
      }
      out.push(text);
      pos = end + 5;
    }
    return out;
  }

  function isDateFormatCode(code) {
    if (!code) return false;
    var c = String(code).replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
    if (!/[ymdhs]/i.test(c)) return false;
    if (/^general$/i.test(c.replace(/\s+/g, ''))) return false;
    return /[yd]/i.test(c) || (/m/i.test(c) && /[hs]/i.test(c));
  }
  function parseDateStyles(stylesXml) {
    // 返回 { [cellXfs 下标]: true } 表示该样式是日期/时间格式
    var custom = {};
    var m;
    var reN = /<numFmt\b([^>]*?)\/?>/g;
    while ((m = reN.exec(stylesXml))) {
      var id = attr(m[1], 'numFmtId');
      var code = attr(m[1], 'formatCode');
      if (id !== '' && code) custom[+id] = xmlDecode(code);
    }
    var flags = {};
    var cx = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
    if (cx) {
      var xfRe = /<xf\b([^>]*?)\/?>/g;
      var idx = 0;
      while ((m = xfRe.exec(cx[1]))) {
        var nf = +(attr(m[1], 'numFmtId') || 0);
        var isDate = (nf >= 14 && nf <= 22) || (nf >= 45 && nf <= 47) || isDateFormatCode(custom[nf]);
        flags[idx++] = isDate;
      }
    }
    return flags;
  }

  // 解析 sheet XML 为 rows[行号-1][列号]（仅取普通值：字符串 / 数字 / 日期字符串）
  function parseSheetXml(xml, shared, dateFlags) {
    var sd = xml.indexOf('<sheetData');
    if (sd < 0) return [];
    var sdGt = xml.indexOf('>', sd);
    if (sdGt < 0) return [];
    var end = xml.lastIndexOf('</sheetData>');
    if (end < 0) end = xml.length;
    if (xml.charCodeAt(sdGt - 1) === 47) return [];
    var rows = [];
    var pos = sdGt + 1;
    var len = end;
    while (pos < len) {
      var rowStart = xml.indexOf('<row', pos);
      if (rowStart < 0 || rowStart >= len) break;
      var chAfter = xml.charCodeAt(rowStart + 4);
      if (chAfter !== 32 && chAfter !== 62 && chAfter !== 47 && chAfter !== 9 && chAfter !== 10 && chAfter !== 13) { pos = rowStart + 4; continue; }
      var tagEnd = xml.indexOf('>', rowStart);
      if (tagEnd < 0 || tagEnd > len) break;
      if (xml.charCodeAt(tagEnd - 1) === 47) { pos = tagEnd + 1; continue; } // 空行
      var rowAttrs = xml.slice(rowStart + 4, tagEnd);
      var rAttr = attr(rowAttrs, 'r');
      var rowClose = xml.indexOf('</row>', tagEnd);
      if (rowClose < 0 || rowClose > len) rowClose = len;
      var row = parseRowXml(xml, tagEnd + 1, rowClose, shared, dateFlags);
      if (rAttr) rows[parseInt(rAttr, 10) - 1] = row;
      else rows.push(row);
      pos = rowClose + 6;
    }
    return rows;
  }
  function parseRowXml(xml, p, end, shared, dateFlags) {
    var row = [];
    var seq = 0;
    while (p < end) {
      var c = xml.indexOf('<c', p);
      if (c < 0 || c >= end) break;
      var ch = xml.charCodeAt(c + 2);
      if (ch !== 32 && ch !== 62 && ch !== 47 && ch !== 9 && ch !== 10 && ch !== 13) { p = c + 2; continue; }
      var gt = xml.indexOf('>', c);
      if (gt < 0 || gt > end) break;
      var selfClose = xml.charCodeAt(gt - 1) === 47;
      var attrs = xml.slice(c + 2, selfClose ? gt - 1 : gt);
      var ref = attr(attrs, 'r');
      var col = ref ? colIndexOf(ref) : seq;
      seq = col + 1;
      var innerStart = gt + 1;
      var innerEnd;
      if (selfClose) {
        innerEnd = gt + 1;
        p = gt + 1;
      } else {
        innerEnd = xml.indexOf('</c>', innerStart);
        if (innerEnd < 0 || innerEnd > end) { innerEnd = end; p = end; }
        else p = innerEnd + 4;
      }
      if (selfClose) { row[col] = null; continue; }
      var t = attr(attrs, 't');
      var s = attr(attrs, 's');
      var val = null;
      if (t === 's') {
        var vi = xml.indexOf('<v>', innerStart);
        if (vi >= 0 && vi < innerEnd) {
          var ve = xml.indexOf('</v>', vi);
          if (ve > vi && ve < innerEnd + 4) {
            var idx = parseInt(xml.slice(vi + 3, ve), 10);
            val = shared[idx] !== undefined ? shared[idx] : '';
          }
        }
      } else if (t === 'inlineStr') {
        var text = '';
        var tp = innerStart;
        while (tp < innerEnd) {
          var t1 = xml.indexOf('<t', tp);
          if (t1 < 0 || t1 >= innerEnd) break;
          var tch = xml.charCodeAt(t1 + 2);
          if (tch !== 62 && tch !== 32 && tch !== 9 && tch !== 10 && tch !== 13) { tp = t1 + 2; continue; }
          var tgt = xml.indexOf('>', t1);
          if (tgt < 0) break;
          if (xml.charCodeAt(tgt - 1) === 47) { tp = tgt + 1; continue; }
          var tend = xml.indexOf('</t>', tgt);
          if (tend < 0 || tend > innerEnd) break;
          text += xmlDecode(xml.slice(tgt + 1, tend));
          tp = tend + 4;
        }
        val = text;
      } else {
        var v2 = xml.indexOf('<v>', innerStart);
        if (v2 >= 0 && v2 < innerEnd) {
          var v3 = xml.indexOf('</v>', v2);
          if (v3 > v2) {
            var raw = xml.slice(v2 + 3, v3);
            if (t === 'str') val = xmlDecode(raw);
            else if (t === 'b') val = raw === '1';
            else if (t === 'e') val = '';
            else {
              var nv = Number(raw);
              if (isFinite(nv)) {
                if (s !== '' && dateFlags && dateFlags[+s]) val = excelSerialToStr(nv);
                else val = nv;
              } else val = xmlDecode(raw);
            }
          }
        }
      }
      row[col] = val;
    }
    return row;
  }

  function neededSheet(name) {
    if (name === '采购 入库日期' || name === '日销售数据' || name === '日销售备货报表' || name === '摇钱树库存' || name === '供应商情况') return true;
    if (name.indexOf('中宝库存') === 0) return true;
    if (name.indexOf('对码') >= 0 || name === '门店摇钱树对照关系' || name === '付款时长') return true;
    return false;
  }

  async function parseWorkbook(buf) {
    var zip = readZipEntries(buf);
    if (!zip.has('xl/workbook.xml')) throw new Error('不是有效的 .xlsx 文件（缺少 workbook.xml）');
    var wbXml = decodeUtf8(await zip.read('xl/workbook.xml'));
    var relsTarget = null;
    if (zip.has('xl/_rels/workbook.xml.rels')) relsTarget = parseRels(decodeUtf8(await zip.read('xl/_rels/workbook.xml.rels')));
    if (!relsTarget) throw new Error('xlsx 文件结构不完整（缺少工作表关系表）');
    var shared = [];
    if (zip.has('xl/sharedStrings.xml')) shared = parseSharedStrings(decodeUtf8(await zip.read('xl/sharedStrings.xml')));
    var dateFlags = null;
    if (zip.has('xl/styles.xml')) dateFlags = parseDateStyles(decodeUtf8(await zip.read('xl/styles.xml')));
    var sheetDefs = parseWorkbookSheets(wbXml);
    var sheetNames = sheetDefs.map(function (s) { return s.name; });
    var sheets = {};
    for (var i = 0; i < sheetDefs.length; i++) {
      var sd = sheetDefs[i];
      if (!neededSheet(sd.name)) continue;
      var path = resolveXlTarget(relsTarget[sd.rId] || '');
      if (!path || !zip.has(path)) continue;
      var data = await zip.read(path);
      if (!data) continue;
      sheets[sd.name] = parseSheetXml(decodeUtf8(data), shared, dateFlags);
      // 及时释放大 XML 字符串，便于 GC
      data = null;
    }
    return { sheetNames: sheetNames, sheets: sheets };
  }

  // ---------------- 聚合（与 tools/build_kanban_seed.py 同口径） ----------------
  function trimRow(row) {
    if (!row) return [];
    var out = new Array(row.length);
    for (var i = 0; i < row.length; i++) {
      var v = row[i];
      out[i] = (v === null || v === undefined) ? '' : (typeof v === 'string' ? v.trim() : v);
    }
    return out;
  }
  function buildSeed(wb, opts) {
    opts = opts || {};
    var sheets = wb.sheets || {};
    function needSheet(name) {
      if (!sheets[name]) throw new Error('表格缺少工作表「' + name + '」（需要与《看板数据.xlsx》相同的工作表结构）');
      return sheets[name];
    }
    function headerRow(rows, sheetLabel, mustCols) {
      if (!rows || !rows.length) throw new Error('工作表「' + sheetLabel + '」没有数据');
      var hdr = trimRow(rows[0]);
      for (var i = 0; i < mustCols.length; i++) {
        if (hdr.indexOf(mustCols[i]) < 0) throw new Error('工作表「' + sheetLabel + '」缺少列「' + mustCols[i] + '」');
      }
      return hdr;
    }
    function rowsFrom(rows) {
      var out = [];
      for (var i = 1; i < rows.length; i++) if (rows[i]) out.push(rows[i]);
      return out;
    }

    // ---------- 1. 采购 入库日期（妙答原始数据等未含该表时沿用当前供应商档案） ----------
    var buySheetName = sheets['采购 入库日期'] ? '采购 入库日期' : null;
    var supInfoSheetName = sheets['供应商情况'] ? '供应商情况' : null;
    var carriedSuppliers = !buySheetName && !supInfoSheetName;
    var sup = new Map();
    function supEntry(name) {
      if (!sup.has(name)) sup.set(name, { arrival: [], amount: 0, varieties: new Set(), fac_self: 0, fac_total: 0, docs: new Set() });
      return sup.get(name);
    }
    var prodArrival = new Map();
    var nameArrivalRaw = new Map();
    var prodPrice = new Map();   // 商品编码 -> { t: 最近制单日期毫秒, price: 含税单价 }（成本价折算备用）
    var purchaseDates = [];
    if (buySheetName) {
      var buyRows = sheets[buySheetName];
      var hdr = headerRow(buyRows, buySheetName, ['供货单位', '业务类别', '单据状态', '生产厂家', '采购订单日期', '制单日期', '商品编码', '品名', '含税金额', '采购单号']);
      var ci = function (name) { return hdr.indexOf(name); };
      var cSup = ci('供货单位'), cCat = ci('业务类别'), cStatus = ci('单据状态'), cFac = ci('生产厂家'), cOrder = ci('采购订单日期'), cMake = ci('制单日期'), cCode = ci('商品编码'), cName = ci('品名'), cAmount = ci('含税金额'), cDoc = ci('采购单号'), cPriceCol = ci('含税单价');
      var buy = rowsFrom(buyRows);
      for (var bi = 0; bi < buy.length; bi++) {
        var r = buy[bi];
        var sName = str(r[cSup]).trim();
        if (!sName) continue;
        var se = supEntry(sName);
        var cat = str(r[cCat]).trim();
        var status = str(r[cStatus]).trim();
        var fac = str(r[cFac]);
        se.fac_total += 1;
        if (sName && fac && (fac.indexOf(sName) >= 0 || sName.indexOf(fac) >= 0)) se.fac_self += 1;
        var o = parseDt(r[cOrder]);
        var mk = parseDt(r[cMake]);
        if (mk) purchaseDates.push(mk);
        if (cat === '购进' && status === '正式') {
          se.amount += num(r[cAmount]);
          var codeP = str(r[cCode]).trim();
          se.varieties.add(codeP);
          se.docs.add(str(r[cDoc]).trim());
          var priceP = cPriceCol >= 0 ? num(r[cPriceCol]) : 0;
          if (codeP && priceP > 0) {
            var tp = mk ? mk.getTime() : (o ? o.getTime() : 0);
            var curP = prodPrice.get(codeP);
            if (!curP || tp >= curP.t) prodPrice.set(codeP, { t: tp, price: priceP });
          }
          if (o && mk) {
            var days = (mk.getTime() - o.getTime()) / 86400000;
            if (days >= 0) {
              se.arrival.push(days);
              var code0 = str(r[cCode]).trim();
              if (!prodArrival.has(code0)) prodArrival.set(code0, []);
              prodArrival.get(code0).push(days);
              var nk = norm(r[cName]);
              if (!nameArrivalRaw.has(nk)) nameArrivalRaw.set(nk, []);
              nameArrivalRaw.get(nk).push(days);
            }
          }
        }
      }
    }
    function avgMap(m) {
      var out = new Map();
      m.forEach(function (v, k) { if (v && v.length) out.set(k, v.reduce(function (a, b) { return a + b; }, 0) / v.length); });
      return out;
    }
    var codeArrival = avgMap(prodArrival);
    var nameArrival = avgMap(nameArrivalRaw);
    var prodPriceMap = new Map();
    prodPrice.forEach(function (v, k) { prodPriceMap.set(k, v.price); });

    // ---------- 2. 供应商情况 ----------
    var settle = new Map();
    if (supInfoSheetName) {
      var supInfoRows = rowsFrom(sheets[supInfoSheetName]);
      for (var si = 0; si < supInfoRows.length; si++) {
        var sr = supInfoRows[si];
        var sname2 = str(sr[1]).trim();
        if (!sname2) continue;
        settle.set(sname2, { settlement: str(sr[2]).trim(), cls: str(sr[3]).trim() });
      }
    }

    // ---------- 2b. 对码表（负责人）：供货单位 / 睿择·中宝·乐药编码 -> 采购负责人 ----------
    var ownerSheetName = null;
    (function () {
      var names = wb.sheetNames || Object.keys(sheets);
      for (var oi = 0; oi < names.length; oi++) {
        var onm = String(names[oi]);
        if (onm === '对码关系' || onm.indexOf('对码') >= 0) { ownerSheetName = onm; break; }
      }
    })();
    var supOwnerCounts = new Map();   // 供货单位 -> Map(负责人 -> 行数)
    var ruiOwner = new Map();
    var zbOwner = new Map();
    var lyOwner = new Map();
    var ownerSkippedRows = 0;         // 对码表中睿择编码（B 列）为空、负责人已忽略的行数
    var skippedOwnerSups = new Set(); // 因睿择编码（B 列）为空被忽略的供货单位（沿用供应商档案时清空其旧负责人）
    if (ownerSheetName && sheets[ownerSheetName]) {
      var owRows = sheets[ownerSheetName];
      var owHdr = trimRow(owRows[0] || []);
      var cOwSup = owHdr.indexOf('供货单位'), cOwRui = owHdr.indexOf('睿择编码'), cOwZb = owHdr.indexOf('中宝编码'), cOwLy = owHdr.indexOf('乐药编码'), cOwOwner = owHdr.indexOf('采购负责人');
      if (cOwOwner >= 0) {
        for (var oi2 = 1; oi2 < owRows.length; oi2++) {
          var owr = owRows[oi2];
          if (!owr) continue;
          var owOwner = str(owr[cOwOwner]).trim();
          if (!owOwner) continue;
          // B 列（首个「睿择编码」）为空的行：负责人无效，整行不参与供应商负责人统计，也不建立编码映射
          var owRui = cOwRui >= 0 ? str(owr[cOwRui]).trim() : '';
          if (cOwRui >= 0 && !owRui) {
            ownerSkippedRows++;
            if (cOwSup >= 0) {
              var skSup = str(owr[cOwSup]).trim();
              if (skSup) skippedOwnerSups.add(skSup);
            }
            continue;
          }
          if (cOwSup >= 0) {
            var owSup = str(owr[cOwSup]).trim();
            if (owSup) {
              if (!supOwnerCounts.has(owSup)) supOwnerCounts.set(owSup, new Map());
              var sc = supOwnerCounts.get(owSup);
              sc.set(owOwner, (sc.get(owOwner) || 0) + 1);
            }
          }
          if (owRui && !ruiOwner.has(owRui)) ruiOwner.set(owRui, owOwner);
          if (cOwZb >= 0) {
            var owZb = str(owr[cOwZb]).trim();
            if (owZb && !zbOwner.has(owZb)) zbOwner.set(owZb, owOwner);
          }
          if (cOwLy >= 0) {
            var owLy = str(owr[cOwLy]).trim();
            if (/^SP\d+$/.test(owLy) && !lyOwner.has(owLy)) lyOwner.set(owLy, owOwner);
          }
        }
      }
    }
    function ownerOfSupplier(name) {
      var m = supOwnerCounts.get(name);
      if (!m || !m.size) return '';
      var arr = [];
      m.forEach(function (cnt, o) { arr.push([o, cnt]); });
      arr.sort(function (a, b) { return b[1] - a[1]; }); // 次数相同保持对码表出现顺序（现代 JS 排序稳定）
      return arr.map(function (x) { return x[0]; }).join('、');
    }
    function itemOwner(rui, zb, ly) {
      if (rui && ruiOwner.has(rui)) return ruiOwner.get(rui);
      if (zb && zbOwner.has(zb)) return zbOwner.get(zb);
      if (ly && lyOwner.has(ly)) return lyOwner.get(ly);
      return '';
    }

    // 供应商主档 = 采购表 ∪ 供应商情况表（按名称去重），按购进金额从高到低排序（无购进的排最后）
    var supNames = [];
    var seenSup = new Set();
    sup.forEach(function (v, k) { if (k && !seenSup.has(k)) { seenSup.add(k); supNames.push(k); } });
    settle.forEach(function (v, k) { if (k && !seenSup.has(k)) { seenSup.add(k); supNames.push(k); } });
    supNames.sort(function (a, b) {
      var aa = sup.has(a) ? sup.get(a).amount : -1.0;
      var bb = sup.has(b) ? sup.get(b).amount : -1.0;
      if (bb !== aa) return bb - aa;
      return a < b ? -1 : (a > b ? 1 : 0);
    });

    function paymentDays(text) {
      if (!text) return null;
      if (Object.prototype.hasOwnProperty.call(PAYMENT_DAYS_BY_SETTLEMENT, text)) return PAYMENT_DAYS_BY_SETTLEMENT[text];
      var m = /(\d+)\s*天/.exec(text);
      if (m) return parseInt(m[1], 10);
      return null;
    }
    function inferPositions(name, se) {
      if (!se) return [];
      var pos = [];
      var isManufacturer = !!(se.fac_total > 0 && se.fac_self / se.fac_total >= 0.5);
      if (isManufacturer) pos.push('药企');
      else {
        var hit = false;
        for (var i = 0; i < CIRCULATION_KEYWORDS.length; i++) if (name.indexOf(CIRCULATION_KEYWORDS[i]) >= 0) { hit = true; break; }
        pos.push(hit ? '大流通' : '批发');
      }
      return pos;
    }

    // ---------- 2c. 付款时长表（《妙答原始数据.xlsx》「付款时长」，可选）：单据类型取最新一张单据；供应商付款时长 = 已支付单据（支付日期 − 首次提单日期）平均天数 ----------
    function normPayeeName(name) {
      var s = str(name).replace(/\s+/g, '');
      if (/有限公$/.test(s)) s += '司'; // 收款方笔误「…有限公」补全为「…有限公司」
      return s;
    }
    var payStats = null; // 供应商名 -> { docType, payDurationDays, paidDocs }
    var payInfo = { sheet: '', rows: 0, paidRows: 0, matched: 0, unmatched: 0 };
    var payRows = sheets['付款时长'] || null;
    if (payRows && payRows.length) {
      var pHeader = trimRow(payRows[0] || []);
      var pPayee = pHeader.indexOf('收款方'), pType = pHeader.indexOf('单据类型'), pPay = pHeader.indexOf('支付日期'), pFirst = pHeader.indexOf('首次提单日期'), pNo = pHeader.indexOf('单据编号');
      if (pPayee >= 0 && pType >= 0 && pPay >= 0 && pFirst >= 0) {
        var payTargets = {};
        if (carriedSuppliers) {
          (Array.isArray(opts.existingSuppliers) ? opts.existingSuppliers : []).forEach(function (x) { if (x && x.name) payTargets[normPayeeName(x.name)] = x.name; });
        } else {
          supNames.forEach(function (n) { payTargets[normPayeeName(n)] = n; });
        }
        var pAcc = {}, pUnmatched = {};
        for (var pi = 1; pi < payRows.length; pi++) {
          var pr = payRows[pi];
          if (!pr) continue;
          var pAny = false;
          for (var pk = 0; pk < pr.length; pk++) { if (pr[pk] !== null && pr[pk] !== undefined && pr[pk] !== '') { pAny = true; break; } }
          if (!pAny) continue;
          payInfo.rows++;
          var pName = normPayeeName(pr[pPayee]);
          var pCanon = payTargets[pName];
          if (!pCanon) { if (pName) pUnmatched[pName] = true; continue; }
          if (!pAcc[pCanon]) pAcc[pCanon] = { latestKey: null, latestNo: '', docType: '', durs: [] };
          var pA = pAcc[pCanon];
          var pFd = parseDt(pr[pFirst]), pPd = parseDt(pr[pPay]);
          var pBid = pNo >= 0 ? str(pr[pNo]).trim() : '';
          var pKey = pFd ? pFd.getTime() : -8640000000000000;
          if (pA.latestKey === null || pKey > pA.latestKey || (pKey === pA.latestKey && pBid > pA.latestNo)) {
            pA.latestKey = pKey; pA.latestNo = pBid; pA.docType = str(pr[pType]).trim();
          }
          if (pPd && pFd) { pA.durs.push((pPd.getTime() - pFd.getTime()) / 86400000); payInfo.paidRows++; }
        }
        payStats = {};
        Object.keys(pAcc).forEach(function (nm) {
          var a = pAcc[nm];
          var avg = null;
          if (a.durs.length) { var sumD = 0; for (var di = 0; di < a.durs.length; di++) sumD += a.durs[di]; avg = round1(sumD / a.durs.length); }
          payStats[nm] = { docType: a.docType, payDurationDays: avg, paidDocs: a.durs.length };
        });
        payInfo.sheet = '付款时长';
        payInfo.matched = Object.keys(payStats).length;
        payInfo.unmatched = Object.keys(pUnmatched).length;
      }
    }
    // 表格未含「付款时长」表时（如《看板数据.xlsx》）：沿用当前供应商档案中同名供应商的单据类型 / 付款时长（有值时）
    var prevPay = {};
    (Array.isArray(opts.existingSuppliers) ? opts.existingSuppliers : []).forEach(function (x) {
      if (!x || !x.name) return;
      var kPay = normPayeeName(x.name);
      if (!prevPay[kPay] && (x.docType || (typeof x.payDurationDays === 'number' && isFinite(x.payDurationDays)))) {
        prevPay[kPay] = { docType: String(x.docType || ''), payDurationDays: (typeof x.payDurationDays === 'number' && isFinite(x.payDurationDays)) ? x.payDurationDays : null };
      }
    });
    function payFieldsFor(name) {
      if (payStats) {
        var ps = payStats[name];
        return ps ? { docType: ps.docType || '', payDurationDays: (ps.payDurationDays == null ? null : ps.payDurationDays) } : { docType: '', payDurationDays: null };
      }
      var pv = prevPay[normPayeeName(name)];
      return pv ? { docType: pv.docType, payDurationDays: pv.payDurationDays } : { docType: '', payDurationDays: null };
    }

    var contracts = opts.contracts || null; // { 供应商名: { settlement, paymentDays, contract, files } }
    var contractsMeta = opts.contractsMeta || {};
    var suppliers = [];
    if (carriedSuppliers) {
      // 表格未含「采购 入库日期」「供应商情况」（如《妙答原始数据.xlsx》）：沿用当前供应商档案，仅按对码表更新负责人
      var existingSup = Array.isArray(opts.existingSuppliers) ? opts.existingSuppliers : [];
      suppliers = existingSup.map(function (x, xi) {
        var c = {};
        Object.keys(x || {}).forEach(function (k) { c[k] = x[k]; });
        if (Array.isArray(c.positions)) c.positions = c.positions.slice();
        if (c.id == null) c.id = 'kb_s_' + (xi + 1 < 10 ? '0' : '') + (xi + 1);
        var ow = ownerOfSupplier(c.name);
        if (ow) c.owner = ow;
        else if (skippedOwnerSups.has(c.name)) c.owner = ''; // 对码表仅有睿择编码（B 列）为空的行：删除负责人
        if (!c.owner) c.owner = '';
        var pfC = payFieldsFor(c.name);
        c.docType = pfC.docType;
        c.payDurationDays = pfC.payDurationDays;
        return c;
      });
    } else {
      for (var sni = 0; sni < supNames.length; sni++) {
        var nm = supNames[sni];
        var se2 = sup.has(nm) ? sup.get(nm) : null;
        var st2 = settle.get(nm) || null;
        var sheetSettlement = st2 ? st2.settlement : '';
        var settlement = sheetSettlement;
        var pdays = paymentDays(sheetSettlement);
        var contractTerms = '';
        var contractFile = '';
        var basis = 'estimate';
        var noteParts = [];
        var term = contracts ? contracts[nm] : null;
        if (term) {
          settlement = (term.settlement || sheetSettlement || '').trim();
          var cdays = term.paymentDays;
          if (cdays !== null && cdays !== undefined) {
            var cf = Number(cdays);
            pdays = cf !== Math.floor(cf) ? round1(cf) : Math.floor(cf);
            basis = 'contract';
          } else {
            pdays = paymentDays(sheetSettlement);
            basis = 'estimate';
          }
          contractTerms = str(term.contract).trim();
          contractFile = (term.files || []).join('；');
          if (basis === 'contract') noteParts.push('合同：' + shortContractLabel(term.files || []));
          else noteParts.push('合同未明确账期，付款周期沿用估算');
        } else {
          if (settlement) noteParts.push('无对应上游合同，按结算方式估算');
          else noteParts.push('无对应上游合同；情况表未收录结算方式');
        }
        var arrival = (se2 && se2.arrival.length) ? se2.arrival.reduce(function (a, b) { return a + b; }, 0) / se2.arrival.length : null;
        var variety = se2 ? se2.varieties.size : null;
        var amount = se2 ? round2(se2.amount / 10000.0) : null;
        if (!se2) { arrival = null; variety = null; amount = null; }
        var positions = inferPositions(nm, se2);
        var payF = payFieldsFor(nm);
        suppliers.push({
          id: 'kb_s_' + (sni + 1 < 10 ? '0' : '') + (sni + 1),
          name: nm,
          owner: ownerOfSupplier(nm),
          arrivalDays: arrival !== null ? round1(arrival) : null,
          paymentDays: pdays,
          docType: payF.docType,
          payDurationDays: payF.payDurationDays,
          settlement: settlement,
          varietyCount: variety,
          amount: amount,
          positions: positions,
          note: noteParts.join('；').slice(0, 80),
          contractTerms: contractTerms,
          contractFile: contractFile,
          paymentBasis: basis
        });
      }
    }

    // ---------- 3. 日销售数据（看板数据.xlsx）/ 日销售备货报表（妙答原始数据.xlsx）（门店 = 10 家药房） ----------
    var dsSheetName = sheets['日销售数据'] ? '日销售数据' : (sheets['日销售备货报表'] ? '日销售备货报表' : null);
    if (!dsSheetName) throw new Error('表格缺少工作表「日销售数据」（或「日销售备货报表」）（需要与《看板数据.xlsx》或《妙答原始数据.xlsx》相同的工作表结构）');
    var dsRows = sheets[dsSheetName];
    var hdr2 = headerRow(dsRows, dsSheetName, ['门店名称', '发货渠道', '中宝编码', '睿择编码', '乐药编码', '商品名称', '通用名', '药品规格', '厂家', '安全库存(近7天销量)', '安全库存(近30天销量)', '库存（仓库/门店剩余可用库存）']);
    function ci2(name) { return hdr2.indexOf(name); }
    var dateCols = [];
    for (var hc = 0; hc < hdr2.length; hc++) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(hdr2[hc]))) dateCols.push(hc);
    }
    if (!dateCols.length) throw new Error('工作表「' + dsSheetName + '」缺少日期列（表头形如 2026-12-01）');
    var d7 = dateCols.slice(-7);
    var salesRange = [String(hdr2[dateCols[0]]), String(hdr2[dateCols[dateCols.length - 1]])];
    var sales7Range = [String(hdr2[d7[0]]), String(hdr2[d7[d7.length - 1]])];
    var cStore = ci2('门店名称'), cChan = ci2('发货渠道'), cRui = ci2('睿择编码'), cZb = ci2('中宝编码'), cLy = ci2('乐药编码');
    var cGName = ci2('商品名称'), cGen = ci2('通用名'), cSpec = ci2('药品规格'), cFac2 = ci2('厂家');
    var colS7 = ci2('安全库存(近7天销量)'), colS30 = ci2('安全库存(近30天销量)');
    var colStock = ci2('库存（仓库/门店剩余可用库存）');

    // 金额列（可选，新表格新增）：期初库存金额 / 期末库存金额 / 周期销售金额 / 销售周期天数
    var amtCols = findAmtCols(hdr2);
    var amtMode = (amtCols.b !== undefined || amtCols.e !== undefined || amtCols.s !== undefined);
    function readRowAmt(row) {
      if (!amtMode) return null;
      var vals = { b: null, e: null, s: null, c: null };
      var any = false;
      ['b', 'e', 's', 'c'].forEach(function (k) {
        if (amtCols[k] === undefined) return;
        var v = row[amtCols[k]];
        if (v === null || v === undefined || v === '') return;
        vals[k] = Math.max(0, num(v));
        any = true;
      });
      return any ? vals : null;
    }

    var storeSet = new Set(STORE_NAMES);
    var prod = new Map();
    var zbToRui = new Map();
    var lyToRui = new Map();
    var mdStore = new Map();        // code + '\u0001' + store -> {stock, sales7, sales30, days7:[]}
    var mdTotals = new Map();       // code -> {stock, sales7, sales30}
    var itemDays7 = new Map();      // code -> [7 天逐日销量]
    var mdAmt = new Map();          // code + '\u0001' + store -> 金额桶（发货渠道 = 汇总）
    var fbAmt = new Map();          // code + '\u0001' + store -> 金额桶（仓库 + 门店，汇总行缺金额时回退）
    var itemAmt = new Map();        // code -> 金额桶（10 家药房合计）
    var storeSeen = new Set();

    var ds = rowsFrom(dsRows);
    for (var di = 0; di < ds.length; di++) {
      var dr = ds[di];
      var code = str(dr[cRui]).trim();
      if (!code) continue;
      if (!prod.has(code)) {
        prod.set(code, {
          name: str(dr[cGName]).trim(),
          gen: str(dr[cGen]).trim(),
          spec: str(dr[cSpec]).trim(),
          fac: str(dr[cFac2]).trim(),
          zb: str(dr[cZb]).trim(),
          ly: str(dr[cLy]).trim()
        });
      }
      var zbCode = str(dr[cZb]).trim();
      var lyCode = str(dr[cLy]).trim();
      if (zbCode) {
        if (!zbToRui.has(zbCode)) zbToRui.set(zbCode, new Set());
        zbToRui.get(zbCode).add(code);
      }
      if (/^SP\d+$/.test(lyCode)) {
        if (!lyToRui.has(lyCode)) lyToRui.set(lyCode, new Set());
        lyToRui.get(lyCode).add(code);
      }
      var chan = str(dr[cChan]).trim();
      if (chan !== '仓库' && chan !== '门店' && chan !== '汇总') continue;
      var store = str(dr[cStore]).trim();
      if (!storeSet.has(store)) continue;
      // 金额列：汇总行优先，仓库 + 门店 行作为回退（汇总 = 仓库 + 门店）
      var valsAmt = readRowAmt(dr);
      if (valsAmt) {
        var akey = code + '\u0001' + store;
        var amap = (chan === '汇总') ? mdAmt : fbAmt;
        if (!amap.has(akey)) amap.set(akey, newAmtBucket());
        addAmtBucket(amap.get(akey), valsAmt);
      }
      if (chan === '仓库') continue;
      storeSeen.add(store);
      var key = code + '\u0001' + store;
      var mv = mdStore.get(key);
      if (!mv) { mv = { stock: 0, sales7: 0, sales30: 0, days7: new Array(d7.length).fill(0) }; mdStore.set(key, mv); }
      var mt = mdTotals.get(code);
      if (!mt) { mt = { stock: 0, sales7: 0, sales30: 0 }; mdTotals.set(code, mt); }
      if (chan === '门店') {
        var stock = Math.max(0, num(dr[colStock]));
        mv.stock += stock;
        mt.stock += stock;
      } else {
        var s7 = Math.max(0, num(dr[colS7]));
        var s30 = Math.max(0, num(dr[colS30]));
        mv.sales7 += s7;
        mv.sales30 += s30;
        if (!itemDays7.has(code)) itemDays7.set(code, new Array(d7.length).fill(0));
        var id7 = itemDays7.get(code);
        for (var dj = 0; dj < d7.length; dj++) {
          var vv = Math.max(0, num(dr[d7[dj]]));
          mv.days7[dj] += vv;
          id7[dj] += vv;
        }
        mt.sales7 += s7;
        mt.sales30 += s30;
      }
    }
    // 汇总行缺少金额的 门店 × 商品 用 仓库 + 门店 行之和回退；再把门店金额汇总到商品
    if (amtMode) {
      fbAmt.forEach(function (v, k) { if (!mdAmt.has(k)) mdAmt.set(k, v); });
      mdAmt.forEach(function (v, k) {
        var sep0 = k.indexOf('\u0001');
        var codeA = k.slice(0, sep0);
        if (!itemAmt.has(codeA)) itemAmt.set(codeA, newAmtBucket());
        var it = itemAmt.get(codeA);
        it.b += v.b; it.e += v.e; it.s += v.s;
        Object.keys(v.cs).forEach(function (ck) { it.cs[ck] = (it.cs[ck] || 0) + v.cs[ck]; });
      });
    }

    // ---------- 4. 中宝库存（业务库存） ----------
    var zbSheetName = null;
    var allSheetNames = (wb.sheetNames || Object.keys(sheets));
    for (var zi = 0; zi < allSheetNames.length; zi++) {
      if (String(allSheetNames[zi]).indexOf('中宝库存') === 0) { zbSheetName = String(allSheetNames[zi]); break; }
    }
    if (!zbSheetName) throw new Error('表格缺少「中宝库存」工作表（如「中宝库存1229」）');
    var zbRows = sheets[zbSheetName];
    var hdrZb = headerRow(zbRows, zbSheetName, ['商品编码', '品名规格', '生产企业', '业务库存']);
    var zcIdx = hdrZb.indexOf('商品编码'), zNameIdx = hdrZb.indexOf('品名规格'), zFacIdx = hdrZb.indexOf('生产企业'), zStockIdx = hdrZb.indexOf('业务库存');
    var zPriceIdx = hdrZb.indexOf('最近进价');
    var zbStock = new Map();
    var zbList = rowsFrom(zbRows);
    for (var zj = 0; zj < zbList.length; zj++) {
      var zr = zbList[zj];
      var zc = str(zr[zcIdx]).trim();
      if (!zc) continue; // 剔除表尾无编码的合计行
      var nmsp = splitZbName(zr[zNameIdx]);
      zbStock.set(zc, {
        stock: Math.max(0, num(zr[zStockIdx])), name: nmsp[0], spec: nmsp[1], fac: str(zr[zFacIdx]).trim(),
        price: zPriceIdx >= 0 ? Math.max(0, num(zr[zPriceIdx])) : 0
      });
    }

    // ---------- 5. 摇钱树库存（可售库存，并按「门店名称」归属到门店） ----------
    var yqRows = needSheet('摇钱树库存');
    var hdr3 = headerRow(yqRows, '摇钱树库存', ['乐药编码', '本公司商品编码', '商品名称', '规格', '生产厂家', '合作公司', '可售库存', '近7天销量', '近30天销量']);
    function ci3(name) { var i = hdr3.indexOf(name); return i; }
    var colStore3 = ci3('门店名称');
    var colYqLast = ci3('上次补货价格');
    var colYqAmt = ci3('库存金额');
    var colYqWarehouse = ci3('合作仓');
    // 妙答格式：摇钱树表无「门店名称」列或门店为空时，用「门店摇钱树对照关系」表按合作仓 -> 门店 归属
    var yqWhMap = new Map();
    if (sheets['门店摇钱树对照关系']) {
      var whRows = sheets['门店摇钱树对照关系'];
      var whHdr = trimRow(whRows[0] || []);
      var wChang = whHdr.indexOf('合作仓'), wStore = whHdr.indexOf('门店');
      if (wChang >= 0 && wStore >= 0) {
        for (var wi = 1; wi < whRows.length; wi++) {
          var wr = whRows[wi];
          if (!wr) continue;
          var wch = str(wr[wChang]).trim(), wst = str(wr[wStore]).trim();
          if (wch && wst && !yqWhMap.has(wch)) yqWhMap.set(wch, wst);
        }
      }
    }
    var ys = new Map();
    var yqStoreRows = new Map();   // ly + '\u0001' + store -> 可售库存
    var yqOtherStock = 0;
    var yqStoreSeen = new Set();
    var yqPriceLy = new Map();     // 乐药编码 -> 成本价（上次补货价格，其次 库存金额 ÷ 可售库存）
    var yqPriceBen = new Map();    // 本公司商品编码 -> 成本价
    var yqList = rowsFrom(yqRows);
    for (var yi = 0; yi < yqList.length; yi++) {
      var yr = yqList[yi];
      var ly = str(yr[ci3('乐药编码')]).trim();
      if (!ly) continue;
      var yd = ys.get(ly);
      if (!yd) { yd = { stock: 0, s7: 0, s30: 0, name: '', spec: '', fac: '', ben: '', companies: new Set() }; ys.set(ly, yd); }
      var yst = Math.max(0, num(yr[ci3('可售库存')]));
      yd.stock += yst;
      yd.s7 += num(yr[ci3('近7天销量')]);
      yd.s30 += num(yr[ci3('近30天销量')]);
      yd.name = str(yr[ci3('商品名称')]).trim();
      yd.spec = str(yr[ci3('规格')]).trim();
      yd.fac = str(yr[ci3('生产厂家')]).trim();
      yd.companies.add(str(yr[ci3('合作公司')]).trim());
      var yben = str(yr[ci3('本公司商品编码')]).trim();
      if (yben && !yd.ben) yd.ben = yben;
      var yprice = 0;
      if (colYqLast >= 0) {
        var lp = num(yr[colYqLast]);
        if (lp > 0) yprice = lp;
      }
      if (!(yprice > 0) && colYqAmt >= 0) {
        var amtV = num(yr[colYqAmt]);
        if (amtV > 0 && yst > 0) yprice = amtV / yst;
      }
      if (yprice > 0) {
        if (!yqPriceLy.has(ly)) yqPriceLy.set(ly, yprice);
        if (yben && !yqPriceBen.has(yben)) yqPriceBen.set(yben, yprice);
      }
      var ystore = colStore3 >= 0 ? str(yr[colStore3]).trim() : '';
      if (!storeSet.has(ystore) && colYqWarehouse >= 0) {
        var ywh = str(yr[colYqWarehouse]).trim();
        if (ywh && yqWhMap.has(ywh)) ystore = yqWhMap.get(ywh);
      }
      if (storeSet.has(ystore)) {
        yqStoreSeen.add(ystore);
        if (yst > 0) {
          var yk = ly + '\u0001' + ystore;
          yqStoreRows.set(yk, (yqStoreRows.get(yk) || 0) + yst);
        }
      } else if (yst > 0) {
        yqOtherStock += yst;
      }
    }

    // ---------- 6. 编码匹配与商品实体组装 ----------
    function primaryRui(codesSet) {
      var arr = Array.from(codesSet);
      arr.sort(function (a, b) {
        var ma = mdTotals.get(a), mb = mdTotals.get(b);
        var sa = ma ? ma.sales30 : 0, sb = mb ? mb.sales30 : 0;
        if (sb !== sa) return sb - sa;
        var ka = ma ? ma.stock : 0, kb = mb ? mb.stock : 0;
        if (kb !== ka) return kb - ka;
        return a < b ? -1 : (a > b ? 1 : 0);
      });
      return arr[0];
    }

    // 中宝：中宝编码 -> 日销售商品；未匹配日销售的进入独立商品
    var zbByRui = new Map();
    var zbStandalone = new Map();
    var zbShared = 0;
    zbStock.forEach(function (d, zc) {
      var cands = zbToRui.get(zc);
      if (cands && cands.size) {
        if (cands.size > 1) zbShared += 1;
        var main = primaryRui(cands);
        zbByRui.set(main, (zbByRui.get(main) || 0) + d.stock);
      } else {
        zbStandalone.set(zc, d.stock);
      }
    });

    // 摇钱树：乐药编码 -> 日销售商品（按乐药编码，其次本公司商品编码=中宝编码）
    //        -> 未匹配日销售的中宝独立商品（按本公司商品编码） -> 摇钱树独立商品（仅保留可售库存 > 0）
    var yqByRui = new Map();
    var yqByZb = new Map();
    var yqStandalone = new Map();
    var yqKind = {};
    var yqNoMatchZero = 0;
    var yqTarget = new Map();
    ys.forEach(function (d, ly) {
      var rui = null;
      var kind = '';
      if (lyToRui.has(ly)) { rui = primaryRui(lyToRui.get(ly)); kind = 'ly'; }
      else if (d.ben && zbToRui.has(d.ben)) { rui = primaryRui(zbToRui.get(d.ben)); kind = 'zb'; }
      if (rui !== null) {
        yqByRui.set(rui, (yqByRui.get(rui) || 0) + d.stock);
        yqTarget.set(ly, ['rui', rui]);
        yqKind[kind] = (yqKind[kind] || 0) + 1;
      } else if (d.ben && zbStandalone.has(d.ben)) {
        yqByZb.set(d.ben, (yqByZb.get(d.ben) || 0) + d.stock);
        yqTarget.set(ly, ['zb', d.ben]);
        yqKind.zb_standalone = (yqKind.zb_standalone || 0) + 1;
      } else if (d.stock > 0) {
        yqStandalone.set(ly, d);
        yqTarget.set(ly, ['yq', ly]);
        yqKind.standalone = (yqKind.standalone || 0) + 1;
      } else {
        yqNoMatchZero += 1;
      }
    });

    // 摇钱树可售库存按「门店名称」归属到门店：商品键 -> Map(门店 -> 可售库存)
    var yqRuiStore = new Map();
    var yqZbStore = new Map();
    var yqStandaloneStore = new Map();
    var yqStoreMatched = 0;
    function addStoreQty(outer, key, store, qty) {
      var m = outer.get(key);
      if (!m) { m = new Map(); outer.set(key, m); }
      m.set(store, (m.get(store) || 0) + qty);
    }
    yqStoreRows.forEach(function (qty, k) {
      var sep = k.indexOf('\u0001');
      var ly = k.slice(0, sep), store = k.slice(sep + 1);
      var tgt = yqTarget.get(ly);
      if (!tgt) { yqOtherStock += qty; return; }
      yqStoreMatched += qty;
      if (tgt[0] === 'rui') addStoreQty(yqRuiStore, tgt[1], store, qty);
      else if (tgt[0] === 'zb') addStoreQty(yqZbStore, tgt[1], store, qty);
      else addStoreQty(yqStandaloneStore, tgt[1], store, qty);
    });

    function arrivalFor(zbCode, name, spec, gen) {
      if (zbCode && codeArrival.has(zbCode)) return round1(codeArrival.get(zbCode));
      var key = norm((gen || name) + (spec || ''));
      if (nameArrival.has(key)) return round1(nameArrival.get(key));
      return null;
    }

    // ---------- 成本价（进价）与金额口径周转 ----------
    function priceFor(zbCode, lyCode, benCode) {
      if (zbCode) {
        var zd = zbStock.get(zbCode);
        if (zd && zd.price > 0) return zd.price;
        if (prodPriceMap.has(zbCode)) return prodPriceMap.get(zbCode);
      }
      if (lyCode && yqPriceLy.has(lyCode)) return yqPriceLy.get(lyCode);
      if (benCode && yqPriceBen.has(benCode)) return yqPriceBen.get(benCode);
      return null;
    }
    function amtForItem(code, stock, sales30, price) {
      if (amtMode && code && itemAmt.has(code)) {
        var a = amtFromTable(itemAmt.get(code));
        if (a) return a;
      }
      return amtFromCost(stock, sales30, price);
    }
    function amtForDetail(code, store, stock, sales30, price) {
      if (amtMode && code) {
        var bk = mdAmt.get(code + '\u0001' + store);
        if (bk) {
          var a = amtFromTable(bk);
          if (a) return a;
        }
      }
      return amtFromCost(stock, sales30, price);
    }

    // mdByCode: code -> Map(store -> {stock, sales7, sales30, days7})
    var mdByCode = new Map();
    mdStore.forEach(function (v, k) {
      var sep = k.indexOf('\u0001');
      var code2 = k.slice(0, sep), store2 = k.slice(sep + 1);
      var m = mdByCode.get(code2);
      if (!m) { m = new Map(); mdByCode.set(code2, m); }
      m.set(store2, v);
    });

    function storeDetailsFor(code, yqByStore, price) {
      var out = [];
      var byStore = code ? mdByCode.get(code) : null;
      var yqMap = yqByStore || null;
      for (var i = 0; i < STORE_NAMES.length; i++) {
        var s = STORE_NAMES[i];
        var v = byStore ? byStore.get(s) : null;
        var yq = (yqMap && yqMap.get(s)) || 0;
        var baseStock = v ? v.stock : 0;
        var s7 = v ? v.sales7 : 0;
        var s30 = v ? v.sales30 : 0;
        var total = baseStock + yq;
        if (total <= 0 && s7 <= 0 && s30 <= 0) continue;
        var eff7 = 0;
        if (v) { for (var j = 0; j < v.days7.length; j++) if (v.days7[j] > 0) eff7++; }
        out.push({
          store: s,
          stock: round2(total),
          storeStock: round2(baseStock),
          yqStock: round2(yq),
          sales7: round2(s7),
          sales30: round2(s30),
          eff7: eff7,
          amt: amtForDetail(code, s, total, s30, price)
        });
      }
      return out;
    }

    var EMPTY_MD = { stock: 0, sales7: 0, sales30: 0 };
    function packItem(key, code, src, name, spec, fac, zbVal, yqVal, md, details, arr, eff7, amt, owner) {
      return {
        id: 'kb_t_' + key,
        code: code,
        src: src,
        name: str(name).slice(0, 60),
        spec: str(spec).slice(0, 50),
        fac: str(fac).slice(0, 40),
        owner: owner || '',
        eff7: eff7 || 0,
        channels: {
          zhongbao: { stock: round2(zbVal) },
          yaoqianshu: { stock: round2(yqVal) },
          store: { stock: round2(md.stock), sales7: round2(md.sales7), sales30: round2(md.sales30) }
        },
        storeDetails: details,
        arrivalDays: arr,
        amt: amt || null
      };
    }

    var turnItems = [];
    // A. 日销售数据中的商品（睿择编码）
    prod.forEach(function (p, c) {
      var md = mdTotals.get(c) || EMPTY_MD;
      var zbVal = zbByRui.get(c) || 0;
      var yqVal = yqByRui.get(c) || 0;
      if (zbVal <= 0 && yqVal <= 0 && md.stock <= 0 && md.sales7 <= 0 && md.sales30 <= 0) return;
      var arr = arrivalFor(p.zb, p.name, p.spec, p.gen);
      var days = itemDays7.get(c) || [];
      var eff7 = 0;
      for (var k = 0; k < days.length; k++) if (days[k] > 0) eff7++;
      var price = priceFor(p.zb, p.ly, p.zb);
      var total = zbVal + yqVal + md.stock;
      var amt = amtForItem(c, total, md.sales30, price);
      var owner = itemOwner(c, p.zb, p.ly);
      turnItems.push(packItem(c, c, 'rz', p.name, p.spec, p.fac, zbVal, yqVal, md, storeDetailsFor(c, yqRuiStore.get(c), price), arr, eff7, amt, owner));
    });
    // B. 未匹配日销售的中宝库存商品（可合并摇钱树按本公司商品编码匹配的库存）
    zbStandalone.forEach(function (zbVal, zc) {
      var yqVal = yqByZb.get(zc) || 0;
      if (zbVal <= 0 && yqVal <= 0) return;
      var d = zbStock.get(zc);
      var arr = arrivalFor(zc, d.name, d.spec);
      var price = priceFor(zc, null, zc);
      var amt = amtForItem(zc, zbVal + yqVal, 0, price);
      var owner = itemOwner(null, zc, null);
      turnItems.push(packItem('zb_' + zc, zc, 'zb', d.name, d.spec, d.fac, zbVal, yqVal, EMPTY_MD, storeDetailsFor(null, yqZbStore.get(zc), price), arr, 0, amt, owner));
    });
    // C. 未匹配日销售与中宝的摇钱树品种（可售库存 > 0 才保留）
    yqStandalone.forEach(function (d, ly) {
      var arr = arrivalFor(null, d.name, d.spec);
      var price = priceFor(null, ly, d.ben);
      var amt = amtFromCost(d.stock, 0, price);
      var owner = lyOwner.get(ly) || (d.ben && zbOwner.get(d.ben)) || '';
      turnItems.push(packItem('yq_' + ly, ly, 'yq', d.name, d.spec, d.fac, 0, d.stock, EMPTY_MD, storeDetailsFor(null, yqStandaloneStore.get(ly), price), arr, 0, amt, owner));
    });

    function totalStockOf(t) {
      var ch = t.channels;
      return ch.zhongbao.stock + ch.yaoqianshu.stock + ch.store.stock;
    }
    turnItems.sort(function (a, b) {
      var x = b.channels.store.sales30 - a.channels.store.sales30;
      if (x !== 0) return x;
      x = b.channels.store.sales7 - a.channels.store.sales7;
      if (x !== 0) return x;
      x = totalStockOf(b) - totalStockOf(a);
      if (x !== 0) return x;
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });

    // ---------- 7. 统计摘要 ----------
    function effDays(e) { return (e && e > 0) ? e : 7; }
    function daily7Of(t) {
      var s7 = t.channels.store.sales7;
      return s7 > 0 ? s7 / effDays(t.eff7) : 0;
    }
    function daily30Of(t) {
      var s30 = t.channels.store.sales30;
      return s30 > 0 ? s30 / 30.0 : 0;
    }
    function suggestDaily(stock, daily) {
      if (!(daily > 0)) return 0;
      var need = TARGET_DAYS * daily - stock;
      return need > 0 ? Math.ceil(need - 1e-9) : 0;
    }
    var turnZb = 0, turnYq = 0, turnMd = 0, turnS7 = 0, turnS30 = 0, turnDaily7 = 0;
    var sug7 = 0, sug30 = 0, sug7n = 0, sug30n = 0;
    for (var ti = 0; ti < turnItems.length; ti++) {
      var t = turnItems[ti];
      turnZb += t.channels.zhongbao.stock;
      turnYq += t.channels.yaoqianshu.stock;
      turnMd += t.channels.store.stock;
      turnS7 += t.channels.store.sales7;
      turnS30 += t.channels.store.sales30;
      var d7v = daily7Of(t), d30v = daily30Of(t);
      turnDaily7 += d7v;
      var s7v = suggestDaily(totalStockOf(t), d7v);
      var s30v = suggestDaily(totalStockOf(t), d30v);
      sug7 += s7v; sug30 += s30v;
      if (s7v > 0) sug7n += 1;
      if (s30v > 0) sug30n += 1;
    }

    // 金额口径汇总（周转天数 =（期初 + 期末）÷ 2 ÷ 周期销售金额 × 销售周期天数；合计按销售金额日均加权）
    function amtDaily(a) { return (a && a.s > 0 && a.c > 0) ? a.s / a.c : 0; }
    function amtAvg(a) { return a ? (a.b + a.e) / 2.0 : 0; }
    var hasTableAmt = amtMode && itemAmt.size > 0;
    if (hasTableAmt) {
      var tableHit = false;
      itemAmt.forEach(function (b) { if (amtFromTable(b)) tableHit = true; });
      hasTableAmt = tableHit;
    }
    var amtItems = turnItems.filter(function (t) { return !!t.amt; });
    var turnInvB = 0, turnInvE = 0, turnAvgAmt = 0, turnSalesAmt = 0, turnDailySalesAmt = 0;
    amtItems.forEach(function (t) {
      turnInvB += t.amt.b; turnInvE += t.amt.e;
      turnAvgAmt += amtAvg(t.amt);
      turnSalesAmt += t.amt.s;
      turnDailySalesAmt += amtDaily(t.amt);
    });
    var turnDaysAmt = turnDailySalesAmt > 0 ? round1(turnAvgAmt / turnDailySalesAmt) : null;

    var storeStats = [];
    var detailStockSum = 0, detailYqSum = 0;
    for (var sti = 0; sti < STORE_NAMES.length; sti++) {
      var sName3 = STORE_NAMES[sti];
      var stStock = 0, stYq = 0, stS7 = 0, stS30 = 0, stDaily7 = 0, skus = 0;
      var stAvgAmt = 0, stSalesAmt = 0, stDailySalesAmt = 0, stAmtN = 0;
      for (var tj = 0; tj < turnItems.length; tj++) {
        var dets = turnItems[tj].storeDetails;
        for (var dk = 0; dk < dets.length; dk++) {
          var dd = dets[dk];
          if (dd.store !== sName3) continue;
          if (dd.stock <= 0 && dd.sales7 <= 0 && dd.sales30 <= 0) continue;
          skus += 1;
          stStock += dd.stock;
          stYq += dd.yqStock || 0;
          stS7 += dd.sales7;
          stS30 += dd.sales30;
          if (dd.sales7 > 0) stDaily7 += dd.sales7 / effDays(dd.eff7);
          if (dd.amt) {
            stAmtN += 1;
            stAvgAmt += amtAvg(dd.amt);
            stSalesAmt += dd.amt.s;
            stDailySalesAmt += amtDaily(dd.amt);
          }
          detailStockSum += dd.stock;
          detailYqSum += dd.yqStock || 0;
        }
      }
      storeStats.push({
        store: sName3,
        skus: skus,
        stock: round2(stStock),
        yqStock: round2(stYq),
        sales7: round2(stS7),
        sales30: round2(stS30),
        daily7: round2(stDaily7),
        avgAmt: round2(stAvgAmt),
        salesAmt: round2(stSalesAmt),
        withAmt: stAmtN,
        days: stDailySalesAmt > 0 ? round1(stAvgAmt / stDailySalesAmt) : null
      });
    }

    var supPos = {};
    suppliers.forEach(function (s) {
      (s.positions || []).forEach(function (p) { supPos[p] = (supPos[p] || 0) + 1; });
    });
    function fmtDateRange(list) {
      if (!list.length) return ['', ''];
      var min = list[0].getTime(), max = min;
      for (var i = 1; i < list.length; i++) { var tm = list[i].getTime(); if (tm < min) min = tm; if (tm > max) max = tm; }
      return [ymd(new Date(min)), ymd(new Date(max))];
    }
    var pRange = fmtDateRange(purchaseDates);

    function has(ch, key, val) { return ch[key][val]; }
    var summary = {
      suppliers: suppliers.length,
      sup_withArrival: suppliers.filter(function (s) { return s.arrivalDays !== null && s.arrivalDays !== undefined; }).length,
      sup_withOwner: suppliers.filter(function (s) { return !!s.owner; }).length,
      ownerSkippedRows: ownerSkippedRows,
      sup_withDocType: suppliers.filter(function (s) { return !!s.docType; }).length,
      sup_withPayDuration: suppliers.filter(function (s) { return s.payDurationDays !== null && s.payDurationDays !== undefined; }).length,
      sup_docType: (function () { var o = {}; suppliers.forEach(function (s) { if (s.docType) o[s.docType] = (o[s.docType] || 0) + 1; }); return o; })(),
      pay_duration_rows: payInfo.rows,
      pay_duration_paidRows: payInfo.paidRows,
      pay_duration_matched: payInfo.matched,
      pay_duration_unmatched: payInfo.unmatched,
      sup_withSettlement: suppliers.filter(function (s) { return !!s.settlement; }).length,
      sup_withContract: suppliers.filter(function (s) { return s.paymentBasis === 'contract'; }).length,
      sup_contractFile: suppliers.filter(function (s) { return !!s.contractFile; }).length,
      sup_pos: supPos,
      turnItems: turnItems.length,
      turn_withZb: turnItems.filter(function (x) { return x.channels.zhongbao.stock > 0; }).length,
      turn_withYqs: turnItems.filter(function (x) { return x.channels.yaoqianshu.stock > 0; }).length,
      turn_withStore: turnItems.filter(function (x) { return x.channels.store.stock > 0 || x.channels.store.sales30 > 0; }).length,
      turn_withArrival: turnItems.filter(function (x) { return x.arrivalDays !== null && x.arrivalDays !== undefined; }).length,
      turn_withOwner: turnItems.filter(function (x) { return !!x.owner; }).length,
      turn_srcRz: turnItems.filter(function (x) { return x.src === 'rz'; }).length,
      turn_srcZb: turnItems.filter(function (x) { return x.src === 'zb'; }).length,
      turn_srcYq: turnItems.filter(function (x) { return x.src === 'yq'; }).length,
      turn_zbStock: round2(turnZb),
      turn_yqStock: round2(turnYq),
      turn_storeStock: round2(turnMd),
      turn_totalStock: round2(turnZb + turnYq + turnMd),
      turn_sales7: round2(turnS7),
      turn_sales30: round2(turnS30),
      turn_daily7: round2(turnDaily7),
      turn_eff7Items: turnItems.filter(function (x) { return (x.eff7 || 0) > 0; }).length,
      turn_withAmt: amtItems.length,
      turn_amtSource: hasTableAmt ? 'table' : 'cost',
      turn_invBegin: round2(turnInvB),
      turn_invEnd: round2(turnInvE),
      turn_avgAmt: round2(turnAvgAmt),
      turn_salesAmt: round2(turnSalesAmt),
      turn_dailySalesAmt: round2(turnDailySalesAmt),
      turn_daysAmt: turnDaysAmt,
      turn_targetDays: TARGET_DAYS,
      turn_suggest7: sug7,
      turn_suggest30: sug30,
      turn_suggest7Count: sug7n,
      turn_suggest30Count: sug30n,
      turn_storeSkuRows: turnItems.reduce(function (a, x) { return a + x.storeDetails.length; }, 0),
      turn_storeDetailStock: round2(detailStockSum),
      turn_yqInStore: round2(detailYqSum),
      turn_yqStoreMatched: round2(yqStoreMatched),
      turn_yqOtherStock: round2(yqOtherStock),
      turn_yqStoreSeen: yqStoreSeen.size,
      turn_yqKind: yqKind,
      turn_yqNoMatchZero: yqNoMatchZero,
      turn_zbShared: zbShared,
      stores: storeStats,
      purchaseRange: pRange,
      salesRange: salesRange,
      sales7Range: sales7Range,
      zbSheet: zbSheetName,
      matchedStores: storeSeen.size
    };

    var now = new Date();
    var meta = {
      source: opts.fileName || '看板数据.xlsx',
      generatedAt: ymd(now),
      importedAt: now.toISOString(),
      sheets: (wb.sheetNames || Object.keys(sheets)).filter(function (n) { return !!sheets[n]; }),
      excelSheets: wb.sheetNames || [],
      suppliersCarried: carriedSuppliers,
      ownerSheet: ownerSheetName || '',
      ownerSkippedRows: ownerSkippedRows,
      paymentSheet: payInfo.sheet || '',
      paymentSource: payInfo.sheet ? (opts.fileName || '') : '',
      paymentRows: payInfo.rows,
      sellingCols: { sales7: '安全库存(近7天销量)', sales30: '安全库存(近30天销量)' },
      salesChannel: '汇总（= 仓库 + 门店，每个门店的销量汇总）',
      purchaseRange: (pRange && pRange[0]) ? pRange.join(' ~ ') : '',
      salesRange: salesRange.join(' ~ '),
      sales7Range: sales7Range.join(' ~ '),
      turnVersion: TURN_VERSION,
      amountSource: hasTableAmt ? 'table' : 'cost',
      amountCols: {
        b: amtCols.b !== undefined ? String(hdr2[amtCols.b]) : '',
        e: amtCols.e !== undefined ? String(hdr2[amtCols.e]) : '',
        s: amtCols.s !== undefined ? String(hdr2[amtCols.s]) : '',
        c: amtCols.c !== undefined ? String(hdr2[amtCols.c]) : ''
      },
      targetDays: TARGET_DAYS,
      stores: STORE_NAMES.slice(),
      summary: summary,
      contracts: contractsMeta
    };
    return { meta: meta, suppliers: suppliers, turnItems: turnItems };
  }

  function build(buf, opts) {
    return parseWorkbook(buf).then(function (wb) { return buildSeed(wb, opts); });
  }

  global.KanbanImport = {
    build: build,
    parseWorkbook: parseWorkbook,
    buildSeed: buildSeed,
    STORE_NAMES: STORE_NAMES.slice()
  };
})(typeof window !== 'undefined' ? window : this);
