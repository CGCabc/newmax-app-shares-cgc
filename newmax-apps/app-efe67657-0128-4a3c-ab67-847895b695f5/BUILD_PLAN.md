# Build Plan

## Visible Build Trace

| Phase | Status | Step | Evidence |
|------|--------|------|----------|
| requirements | completed | 澄清需求（录入方式 / 指标范围 / 汇总维度；供应商管理字段；品种周转三渠道与门店到货周期；提供《看板数据.xlsx》原始表格与「购进制单日期 = 品种入库日期」口径），整理 R1–R12、假设与能力映射 | `REQUIREMENTS.md`；用户确认「手工录入 + 表格粘贴导入」「常用指标预设 + 可自定义」「多公司 × 月份，含同比/环比」「供应商管理」「品种周转」「看板数据.xlsx 购进制单日期=品种入库日期」 |
| plan | completed | 确定技术形态（静态 vanilla 前端 + `sdk.data` 持久化 + `sdk.ai.chat` 可选分析）、数据模型与视图结构、看板数据聚合口径与 `tools/build_kanban_seed.py` 生成流程 | `DESIGN_SYSTEM.md`、`newmax.app.json`、`tools/build_kanban_seed.py` |
| generate | completed | 编写 `src/index.html`、`src/styles.css`、`src/app.js`，并由 `tools/build_kanban_seed.py` 生成 `src/data/kanban-seed.js`（85 家供应商、2,112 个品种，539 KB） | `src/`、`src/data/kanban-seed.js`、`node --check` 不可用故由 `preview_app` 加载验证语法 |
| run | completed | `preview_app` 校验清单与入口并打开真实窗口（windowId=2） | `preview_app` 返回 `success:true, reloaded:true` |
| validate | completed | `inspect_app_ui` 截图审阅 + `evaluate_app` 逐条验收（汇总/对比/导出/复制、录入与非法值、粘贴导入、设置增删、AI 分析、供应商 CRUD 与筛选、品种周转分页/排序/搜索、看板数据载入、清空与重载持久化） | 见 `ACCEPTANCE.md`「验证记录」 |
| snapshot | completed | 记录 `ACCEPTANCE.md` 并 `complete_app` | `ACCEPTANCE.md`；`complete_app` 绑定当前 preview |
| requirements / plan（2026-12-28 增补） | completed | 按用户要求「根据上游合同，进一步完善供应商付款周期」：盘点《上游合同（双方盖章）》70 份合同，逐份离线 OCR + 原页核对勾选项/手写天数，整理 `tools/contract_payment_terms.json`（43 家匹配供应商）；新增 R13、更新 R10/R12 与假设 | `REQUIREMENTS.md` R13、`tools/contract_payment_terms.json`、`tools/ocr_text/`（OCR 原文） |
| generate / run / validate（2026-12-28 增补） | completed | `build_kanban_seed.py` 合并合同条款并重新生成种子；`app.js`/`styles.css` 增加合同条款字段、依据徽标「合同/估算」、合同摘要列、表单字段、搜索、CSV 列、口径说明与旧数据自动迁移；`preview_app` + `inspect_app_ui` + `evaluate_app` 实测 | 见 `ACCEPTANCE.md`「2026-12-28 上游合同付款条款（R13）」 |
| requirements / plan（2026-12-29 增补） | completed | 按用户新口径「库存数据来源：中宝业务库存 + 摇钱树可售库存 + 10 家药房门店剩余可用库存；销量取 10 家药房门店 7 天 / 30 天销量；按两个销量口径计算周转天数与补货建议；分门店品种明细与商品维度汇总；只保留 10 家药房数据」，更新 R11 / R12，新增 R14 与假设 | `REQUIREMENTS.md`；用户消息（10 家药房名单与口径说明） |
| generate / run / validate（2026-12-29 增补） | completed | 重写 `tools/build_kanban_seed.py` 的品种周转聚合（中宝库存1229 业务库存、摇钱树可售库存、10 家药房门店渠道、7 天/30 天销量、分门店明细、编码匹配）并重新生成种子（2,924 个商品、5,678 条门店明细、1.4 MB）；重构 `src/app.js` 品种周转视图（KPI、目标库存天数、三个子视图、搜索/排序/分页、合计、新增/编辑/删除、导出 CSV、旧数据迁移）；更新 `src/styles.css`、`DESIGN_SYSTEM.md`、`newmax.app.json`；`preview_app` + `inspect_app_ui` + `evaluate_app` 实测 | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 10 家药房门店口径）」 |
| 修正 / validate（2026-12-29） | completed | 按用户公式修正周转天数口径：7 天 = 库存 ÷（7 天销量 ÷ 7）；30 天 = 库存 ÷ 30 天销量（原按 30 天销量 ÷ 30 折算）；更新 `src/app.js` 的 `turnDays7/turnDays30`、三处表格脚注、表单提示、口径说明与 `build_kanban_seed.py` summary，重新生成种子；`preview_app` + `evaluate_app` 复验（KPI 30 天周转 7.8、首行 7.6、合计 7.8、明细合计 1.6、门店汇总山东 1.3 / 金华 2.7、CSV 列 7.6 / 0.8 / 1.3） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 修正 · 30 天周转公式）」 |
| 修正 / validate（2026-12-29 · 有效天数口径） | completed | 按用户确认的表格算法（参考摇钱树表「有效天数 → 有效日均 → 算可售天数」）修正：7 天周转 = 库存 ÷（7 天销量 ÷ 7 天有效天数，有效天数 = 最近 7 天有销量的天数，0 天按 7 天）；30 天销量改取「安全库存(近30天销量)」列（184,067），30 天周转 = 库存 ÷ 30 天销量；补货建议日均同步（7 天 = 有效日均，30 天 = 30 天销量 ÷ 30）。`build_kanban_seed.py` 输出 eff7 / 新 30 天销量并重新生成种子（2,939 个商品、5,711 条门店明细、turnVersion 3）；`src/app.js` 更新数据模型、计算、排序、脚注与说明、迁移判定；`preview_app` + `evaluate_app` 复验（KPI 7 天 111.8 / 30 天 7.4、补货 89,119 / 22,826、门店明细合计 19.2 / 1.5、门店汇总山东 15.4 / 1.2 / 金华 42.2 / 2.5、禾穗速校 氨咖黄敏胶囊有效天数 6 → 70.8 天、新增/删除、三类 CSV 导出） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 有效天数 + 近30天列）」 |
| 修正 / validate（2026-12-29 · 销量取汇总渠道，turnVersion 4） | completed | 按用户反馈「10 家药房门店销量没有汇总」：销量改取日销售数据「发货渠道 = 汇总」行（= 仓库 + 门店，每个门店的销量汇总）的「安全库存(近7天销量)」（434,726）与「安全库存(近30天销量)」（1,699,076）两列及汇总行最近 7 天逐日销量（有效天数）；门店库存仍取「发货渠道 = 门店」的「库存（仓库/门店剩余可用库存）」；`build_kanban_seed.py` 重新生成种子（4,450 个商品、13,132 条门店明细、turnVersion 4）；`src/app.js` 迁移改用种子 `meta.turnVersion`（并随 state 持久化）、表头「10 家药房门店销量（汇总）」与口径说明更新；`preview_app` + `evaluate_app` 复验（KPI 7 天 20.9 / 30 天 0.8、7 天销量 434,726 / 30 天销量 1,699,076、补货 834,217 / 603,458、首行惠松 27.2 / 1、门店明细 13,132 条合计 3.8 / 0.2、门店汇总山东 0.5 / 0.0、金华 42.2 / 2.5、三类 CSV） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 销量取汇总渠道，turnVersion 4）」 |
| 修正 / validate（2026-12-29 · 30 天周转按 30 天折算） | completed | 按用户公式「30 天销量周转天数 = 库存 / 30 天销量 * 30」修改 `turnDays30`（× 30）、种子 summary `turn_days30 24.1` 并重新生成种子；副标题、口径说明、表单提示与三处脚注同步为「30 天 = 库存 ÷ 30 天销量 × 30」；`preview_app` + `evaluate_app` 复验（KPI 30 天 24.1、首行惠松 29.1、合计 24.1、分门店明细合计 4.9、门店汇总山东 0.7 / 金华 74.7 / 合计 4.9、CSV 29.1 / 0.7）；7 天周转（有效天数）与补货建议不变 | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 修正 · 30 天周转 = 库存 ÷ 30 天销量 × 30）」 |
| 修正 / validate（2026-12-29 · 摇钱树库存按门店名称并入分门店库存，turnVersion 5） | completed | 按用户反馈「摇钱树库存增加了门店名称，将库存加在分门店库存明细门店库存和门店汇总的品种库存中」：`build_kanban_seed.py` 逐行读取摇钱树「门店名称」列，按与商品维度相同的编码匹配把可售库存归属到对应商品与药房门店（7 家药房，797,244 全部归属），分门店明细 `storeDetails` 增加 `storeStock`（门店剩余可用）与 `yqStock`（摇钱树可售），`stock = storeStock + yqStock`；种子重新生成（4,450 商品 / 13,154 条门店明细 / 约 3.0 MB，turnVersion 5）；`src/app.js` 数据模型、分门店明细与门店汇总的门店库存/合计/title 拆分、门店汇总合计 yqStock、导出 CSV 拆分列、口径说明、副标题、编辑保存比较（用 storeStock 与表单门店库存比对）、迁移提示同步；`preview_app` + `evaluate_app` + `inspect_app_ui` 复验（分门店明细合计 1,076,219 = 278,975 + 797,244、门店汇总山东 315,412 = 11,930 + 303,482、商品维度 KPI 不变 1,365,123 / 20.9 / 24.1 / 834,217 / 603,458、CSV 拆分列、编辑保存不清空明细、重载持久化） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 摇钱树库存按门店名称并入分门店库存，turnVersion 5）」 |
| 修正 / validate（2026-12-29 · 分门店品种明细删除到货周期列） | completed | 按用户要求「分门店品种明细中删除到货周期」：`src/app.js` 的 `storeDetailRowHtml` 删除到货周期单元格、`storeDetailTableHtml` 删除「到货周期(天)」表头与合计行到货周期单元格（合计行标签「合计 / 平均」改为「合计」，共 9 列）、`exportTurnCsv` 分门店明细导出去掉「门店到货周期(天)」列（14 列）；商品维度汇总的门店到货周期列与商品编辑表单的门店到货周期字段保持不变；`preview_app` + `evaluate_app` + `inspect_app_ui` 复验（表头 9 列无到货周期、合计行 9 格、导出 CSV 13,155 行 × 14 列、商品维度与门店汇总回归正常） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 分门店品种明细删除到货周期列）」 |
| 修正 / validate（2026-12-29 · 商品维度汇总删除门店到货周期列） | completed | 按用户要求「商品维度汇总删除门店到货周期」：`src/app.js` 的 `turnItemRowHtml` 删除门店到货周期单元格、`turnItemsTableHtml` 删除「门店到货周期 天」表头与合计行（合计行标签「合计 / 平均」改为「合计」，共 12 列）并删除脚注中「门店到货周期为已填商品的平均」、`exportTurnCsv` 商品维度导出去掉「门店到货周期(天)」列（16 → 15 列）；口径说明删除「门店到货周期」条目、空状态文案同步；商品编辑表单的「门店到货周期（天）」字段与数据字段 `arrivalDays` 保留（不参与周转与补货计算）；`preview_app` + `evaluate_app` + `inspect_app_ui` 复验（表头 12 列无到货周期、合计行 12 格、导出 CSV 4,451 行 × 15 列、分门店明细与门店汇总回归正常、编辑表单字段回显 2.7） | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 商品维度汇总删除到货周期列）」 |
| 增补 / validate（2026-12-29 · 应用内导入看板表格 .xlsx） | completed | 按用户要求「将导入入口改为我给的表格，以后更新数据按同一格式的表格导入」：新增 `src/kanban-import.js`（约 47 KB，window.KanbanImport：ZIP 解包 + DecompressionStream 解压 + 逐行读取 workbook / sharedStrings / styles / sheet XML，按 `tools/build_kanban_seed.py` 同口径聚合供应商与品种周转，turnVersion 5）；`src/index.html` 引入脚本与隐藏 file input `#kanbanXlsxInput`；`src/app.js` 新增「导入看板表格（.xlsx）」入口（供应商管理、品种周转标题栏与空状态、设置 → 数据与示例）、`handleKanbanXlsxFile`（解析摘要确认 → 覆盖导入 → 持久化 `meta.importMeta`）、`activeSeedMeta()`（口径说明优先用导入元信息并显示「导入于…」与「表格导入」条目）、`sanitizeState` 保留 importMeta、载入内置数据时清除 importMeta；与内置种子对同一份《看板数据.xlsx》逐项比对零差异（85 家供应商全部字段、4,450 个商品逐项 channels / storeDetails / eff7 / arrivalDays / 顺序、summary 全字段）；`preview_app` + `evaluate_app` 实测解析 2.3 s、导入确认与刷新持久化、失败提示（扩展名 / 损坏文件 / 缺工作表）与恢复内置 | 见 `ACCEPTANCE.md`「验证记录（2026-12-29 · 应用内导入看板表格 .xlsx）」 |

## App Structure

```txt
app-efe67657-0128-4a3c-ab67-847895b695f5/
  newmax.app.json        清单：名称、图标 symbol:bar_chart:teal、requiredCapabilities [ai.chat, data.kv]
  REQUIREMENTS.md        需求 R1–R16、假设、能力映射
  DESIGN_SYSTEM.md       「精算账簿」视觉规范
  BUILD_PLAN.md          本文件
  ACCEPTANCE.md          验收清单与实测记录
  tools/
    build_kanban_seed.py 读取《看板数据.xlsx》+ contract_payment_terms.json → 聚合生成 src/data/kanban-seed.js（85 家供应商、4,450 个商品、13,154 条门店明细、10 家药房名单）
    contract_payment_terms.json 70 份上游合同人工核对后的付款条款（43 家台账供应商）
    win_ocr.ps1 / ocr_pdf.py / ocr_all.py / ocr_context.py / render_page.py 离线 OCR 与单页原图核对脚本
    ocr_text/            70 份合同的 OCR 原文（供复核付款条款）
    ocr_all.log          批量 OCR 日志
  src/
    index.html           静态骨架：顶栏、示例横幅、六个视图、确认对话框、toast、种子脚本引用
    styles.css           全部样式（CSS 变量、表格、卡片、图表、口径说明、分页、响应式）
    app.js               数据模型、持久化、汇总计算、导入解析、供应商、品种周转、渲染与事件
    kanban-import.js     本机解析《看板数据.xlsx》同结构表格（ZIP + XML）并按同口径聚合（window.KanbanImport）
    data/kanban-seed.js  window.KANBAN_SEED（85 家供应商 + 4,450 个商品 + 13,154 条分门店明细 + 10 家药房名单 + 口径元数据，约 3.0 MB），由脚本生成
```

无后端服务、无构建步骤、无远程依赖。数据键：`sdk.data` 中的 `pharma-metrics-v1`。

## 数据模型

```js
{
  version: 1,
  companies: [{ id, name, color }],
  metrics: [{ id, name, unit, agg: 'sum'|'avg'|'ratio', kind: 'input'|'derived', builtin, formula?: {num, den} }],
  records: { [companyId]: { [period 'YYYY-MM']: { [metricId]: number } } },
  suppliers: [{ id, name, arrivalDays, paymentDays, settlement, varietyCount, amount, positions: [], note, contractTerms, contractFile, paymentBasis: 'contract'|'estimate'|'' }],
  turnItems: [{ id, code, src: 'rz'|'zb'|'yq'|'manual', name, spec, fac, eff7, channels: { zhongbao: { stock }, yaoqianshu: { stock }, store: { stock, sales7, sales30 } }, storeDetails: [{ store, stock, storeStock, yqStock, sales7, sales30, eff7 }], arrivalDays }],
  meta: { createdAt, updatedAt, turnVersion?, importMeta?: { source, importedAt, generatedAt, purchaseRange, salesRange, sales7Range, stores, summary, contracts } }
}
```

- 内置录入指标：revenue 销售收入、cost 销售成本、grossProfit 毛利额、collection 销售回款、receivable 应收账款、inventory 库存金额、expense 期间费用、netProfit 净利润。
- 内置自动计算指标：grossMargin 毛利率（grossProfit ÷ revenue）、netMargin 净利率（netProfit ÷ revenue）。
- 合计规则：`sum` 求和；`avg` 简单平均；`ratio` 合计分子 ÷ 合计分母 × 100。
- 示例公司以名称前缀 `示例·` 识别，载入/清除示例数据不触碰用户自有公司与记录。
- 看板种子（`src/data/kanban-seed.js`）以 `kb_s_` / `kb_t_` 前缀 id 标识；载入时替换 `suppliers` 与 `turnItems`，不触碰 `companies` / `records` / `metrics`。
- 看板数据聚合口径（详见 `tools/build_kanban_seed.py` 顶部注释）：
  - 供应商：`采购 入库日期` 的「购进 · 正式」单据 → 到货周期 = 平均(制单日期 − 采购订单日期)、品种数 = 去重商品编码、金额 = 含税金额合计（万元）；结算方式（合同摘要）/付款周期/合同条款/合同文件优先取 `contract_payment_terms.json`（43 家匹配到上游合同，其中 42 家明确账期标「合同」）；合同未明确账期或无合同的沿用 `供应商情况` 表按结算方式估算（标「估算」）；定位按名称与厂家关系初判。
  - 合同折算（详见 `contract_payment_terms.json` 的 rules）：预付/款到发货/先款后货/先回款后发货/现款发货 = 0 天；货到/验收/入库/收票后 N 个自然日 = N 天（「一个月内」按 30 天）；月结/账期写明 N 天按 N 天、未写明按 30 天；定点回款按合同起止日折算（每月 25 日前结清上月 20 日起货款 = 35 天）。
  - 品种周转（10 家药房口径）：`中宝库存1229` 的「业务库存」（按中宝编码匹配日销售商品） + `摇钱树库存` 按乐药编码（其次本公司商品编码 = 中宝编码）汇总的「可售库存」（并按「门店名称」列归属到对应药房门店，合入分门店明细与门店汇总的门店库存） + `日销售数据`「发货渠道 = 门店」的 10 家指定药房「库存（仓库/门店剩余可用库存）」；总库存为三者之和（商品维度不重复计；分门店明细 / 门店汇总的门店库存 = 门店剩余可用 + 摇钱树可售）；销量取 10 家药房「发货渠道 = 汇总」行（= 仓库 + 门店，每个门店的销量汇总）的「安全库存(近7天销量)」列（最近 7 天每日销量之和，434,726）与「安全库存(近30天销量)」列（近 30 天窗口，1,699,076）；商品范围为三渠道任一有库存或 10 家门店有汇总销量（7 天 / 近 30 天列）的商品（4,450 个：4,404 个日销售商品 + 46 个中宝独立品种）；门店到货周期按中宝编码或通用名 + 规格匹配 `采购 入库日期` 的到货天数（写入商品记录 arrivalDays，仅在商品编辑表单中维护与保存，不参与周转与补货计算，也不在商品维度汇总、分门店明细、门店汇总与导出中展示）。
  - 周转天数（表格算法，用户确认）：7 天 = 总库存 ÷（7 天销量 ÷ 7 天有效天数），有效天数 = 最近 7 天中该商品在 10 家药房合计有销量的天数（0 天按 7 天，同摇钱树表的有效日均 / 算可售天数）；30 天 = 总库存 ÷ 30 天销量 × 30；KPI / 合计的 7 天周转 = 合计总库存 ÷ 合计 7 天有效日均（Σ 各商品 7 天销量 ÷ 有效天数），30 天 = 合计总库存 ÷ 合计 30 天销量；分门店明细 / 门店汇总用门店库存（= 门店剩余可用 + 摇钱树可售）与门店销量（门店有效天数 = 该门店该商品最近 7 天有销量的天数，门店汇总 7 天周转 = 门店库存合计 ÷ 门店内各商品有效日均之和）。
  - 补货建议 = max(0, ⌈目标库存天数 × 日均销量 − 库存⌉)，7 天日均 = 7 天销量 ÷ 有效天数，30 天日均 = 30 天销量 ÷ 30（目标默认 30 天，可调 1–365）。

## Current Implementation Tasks

- [x] 文档与清单更新（requirements / design / manifest）
- [x] `src/index.html` 骨架（含 `data/kanban-seed.js` 引用）
- [x] `src/styles.css` 视觉与响应式（含 `.method-note` 口径说明、`.pager` 分页）
- [x] `src/app.js`：持久化、汇总计算、对比、录入、粘贴导入、设置、导出、AI 分析、供应商管理、品种周转（排序/分页/加权周转）、看板数据载入
- [x] `tools/build_kanban_seed.py` + `src/data/kanban-seed.js`
- [x] `preview_app` + `inspect_app_ui` + `evaluate_app` 验证并记录 `ACCEPTANCE.md`
- [x] 上游合同付款条款：离线 OCR 70 份合同 + 原页核对 → `tools/contract_payment_terms.json` → 种子合并（43 家）
- [x] `src/app.js` / `src/styles.css`：合同条款字段、付款依据徽标（合同/估算）、合同摘要列、表单字段、搜索、CSV 列、口径说明、旧数据一次性自动迁移
- [x] 增补验证：真实窗口检查迁移提示、付款依据徽标 42/43、KPI 脚注、搜索合同条款、编辑表单回显、新增/删除测试供应商、CSV（含 BOM 与 3 个新列）、重载持久化
- [x] 10 家药房口径：重写 `tools/build_kanban_seed.py` 品种周转部分（STORE_NAMES 10 家、中宝库存1229 业务库存、摇钱树可售库存、7 天/30 天销量、分门店明细、编码匹配、补货建议统计）并生成 `src/data/kanban-seed.js`（2,924 商品 / 5,678 条门店明细）
- [x] `src/app.js`：品种周转数据模型（code / src / fac / sales7 / sales30 / storeDetails）、计算（总库存、周转天数、补货建议、目标库存天数）、三个子视图（商品维度汇总 / 分门店品种明细 / 门店汇总）、KPI、筛选排序分页、合计行、新增/编辑/删除、导出当前视图 CSV、口径说明、旧种子数据自动迁移
- [x] `src/styles.css`：`.turn-controls` / `.turn-name-cell` / `.turn-meta` / `.sug-pos` / 明细与门店汇总表 sticky 覆盖等样式
- [x] 更新 `DESIGN_SYSTEM.md`、`REQUIREMENTS.md`、`newmax.app.json`（version 0.5.0、R11/R12/R14、验收标准第 10/11 条、假设）
- [x] 增补验证：真实窗口检查迁移提示、KPI、目标天数调整、搜索/排序/分页、分门店筛选与门店汇总、新增/编辑/非法值/删除、三类 CSV、示例数据、载入看板数据、口径说明、重载持久化
- [x] 有效天数口径（2026-12-29 修正）：种子脚本输出 eff7（商品级 + 门店明细）与「安全库存(近30天销量)」列销量并重新生成（turnVersion 3，2,939 商品 / 5,711 门店明细）；`src/app.js` 的 `turnDays7(stock, sales7, eff7)`、`daily7Of`、`suggestByDaily`、汇总函数、门店汇总合计、编辑表单 eff7、迁移判定与口径说明同步更新
- [x] 复验：真实窗口检查迁移 toast（2939）、KPI（111.8 / 7.4 / 89,119 / 22,826）、首行惠松 102.3 / 7.2、有效天数 6 的品种（禾穗速校 氨咖黄敏胶囊 70.8）、分门店明细 5711 条（19.2 / 1.5）、门店汇总（山东 15.4 / 1.2、金华 42.2 / 2.5）、新增/删除、三类 CSV（商品 2940 行、明细 5712 行、门店 11 行）
- [x] 销量取汇总渠道（2026-12-29，turnVersion 4）：种子脚本销量改取「发货渠道 = 汇总」（= 仓库 + 门店）两列并重新生成（4,450 商品 / 13,132 条门店明细 / 约 2.6 MB）；前端迁移改为按 `meta.turnVersion` 判定并持久化，表头与口径说明、脚注同步
- [x] 复验：preview 重载无重复迁移且 `meta.turnVersion = 4` 已保存；KPI（20.9 / 0.8 / 834,217 / 603,458）、首行惠松 27.2 / 1、合计行 434,726 / 1,699,076 / 20.9 / 0.8、分门店明细 13,132 条合计（3.8 / 0.2）、门店汇总（山东 0.5 / 0.0、金华 42.2 / 2.5）、搜索 32 个感冒灵商品、排序「7天周转从慢到快」、三类 CSV（4,451 行 / 13,133 行 / 11 行）
- [x] 30 天周转按 30 天折算（2026-12-29 修正）：`turnDays30 = 库存 ÷ 30 天销量 × 30`，种子 summary `turn_days30 24.1`；文案与脚注同步；真实窗口验证 KPI 24.1、首行 29.1、门店汇总山东 0.7 / 金华 74.7 / 合计 4.9、CSV 导出 29.1 / 0.7

## Validation Path

1. `mcp__newmax-app__preview_app` 校验清单与入口并打开窗口。
2. `mcp__newmax-app__inspect_app_ui` 查看空状态与各视图截图、DOM。
3. `mcp__newmax-app__evaluate_app` 操作真实控件，逐条断言 `builder.acceptanceCriteria`（含 `location.reload()` 后数据仍在、错误路径、导入预览、环比/同比切换、设置增删、导出与复制、AI 握手与真实调用）。
4. 更新 `ACCEPTANCE.md` 并 `complete_app`。

## Future Edit Protocol

- Every feature request starts by updating `REQUIREMENTS.md`.
- Every code edit updates this file with the affected files and validation path.
- Every shipped change updates `ACCEPTANCE.md` with checked and unchecked criteria.
- [x] 摇钱树库存按门店名称归属（2026-12-29，turnVersion 5）：种子脚本读取摇钱树「门店名称」列，把可售库存归属到对应商品与药房门店（`storeStock` / `yqStock` 拆分）并重新生成（4,450 商品 / 13,154 条门店明细 / 约 3.0 MB）；前端分门店明细与门店汇总的门店库存、合计、title 拆分、导出 CSV 拆分列、口径说明更新；编辑保存用 `storeStock` 与表单门店库存比较避免误清空明细
- [x] 复验：真实窗口分门店明细 13,154 条合计 1,076,219、门店汇总山东 315,412（摇钱树 303,482）/ 合计 1,076,219、金华无摇钱树 154 条；商品维度 KPI 不变（1,365,123 / 20.9 / 24.1 / 834,217 / 603,458）；CSV 门店汇总 11 行含「其中摇钱树可售 / 其中门店剩余可用」、分门店明细筛选金华 155 行含拆分列；编辑「诺得胜 川贝清肺糖浆」保存后 toast 无「已清空分门店明细」且明细仍 13,154 条；preview 重载无重复迁移；截图审阅通过
- [x] 分门店品种明细删除到货周期列（2026-12-29）：分门店明细表格（9 列）、合计行、导出 CSV（14 列）去掉到货周期；商品维度汇总与编辑表单保留门店到货周期；真实窗口验证表头 `门店 | 商品 | 门店库存 | 7 天销量 | 30 天销量 | 周转 7 天 | 周转 30 天 | 补货 7 天 | 补货 30 天`，合计行 9 格，导出首行 14 列，商品维度仍含「门店到货周期」
- [x] 商品维度汇总删除门店到货周期列（2026-12-29）：商品维度表格（12 列）、合计行、脚注、导出 CSV（15 列）与口径说明去掉到货周期；编辑表单字段与 `arrivalDays` 数据保留；真实窗口验证表头 `商品 | 库存 | 10 家药房门店销量（汇总）| 周转天数（天）| 补货建议（件）| 操作`，首行 12 格，合计行 12 格（合计 / 288,904 / 797,244 / 278,975 / 1,365,123 / 434,726 / 1,699,076 / 20.9 / 24.1 / 834,217 / 603,458），导出 4,451 行 × 15 列（末尾 `…补货建议(30天),数据来源`），分门店明细 13,154 条与门店汇总 9 列不变
- [x] 应用内导入看板表格（2026-12-29）：新增 `src/kanban-import.js`、`#kanbanXlsxInput`、「导入看板表格（.xlsx）」按钮（供应商管理 / 品种周转 / 设置及空状态）、确认摘要与覆盖导入、`meta.importMeta` 持久化与口径说明（导入于… / 表格导入）、错误提示与恢复内置；与内置种子比对零差异；真实窗口实测导入 85 家供应商 / 4,450 商品、13,154 条门店明细、合计 1,076,219，刷新后保持；错误路径（notes.txt / 坏 xlsx / 缺表 xlsx）提示且不改数据；「载入看板原始数据」恢复内置并清除导入标记
