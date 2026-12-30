# Build Plan

## Visible Build Trace

| Phase | Status | Step | Evidence |
|------|--------|------|----------|
| requirements | completed | 澄清需求（录入方式 / 指标范围 / 汇总维度；供应商管理字段；品种周转三渠道与门店到货周期；提供《看板数据.xlsx》原始表格与「购进制单日期 = 品种入库日期」口径），整理 R1–R12、假设与能力映射 | `REQUIREMENTS.md`；用户确认「手工录入 + 表格粘贴导入」「常用指标预设 + 可自定义」「多公司 × 月份，含同比/环比」「供应商管理」「品种周转」「看板数据.xlsx 购进制单日期=品种入库日期」 |
| plan | completed | 确定技术形态（静态 vanilla 前端 + `sdk.data` 持久化 + `sdk.ai.chat` 可选分析）、数据模型与视图结构、看板数据聚合口径与 `tools/build_kanban_seed.py` 生成流程 | `DESIGN_SYSTEM.md`、`newmax.app.json`、`tools/build_kanban_seed.py` |
| generate | completed | 编写 `src/index.html`、`src/styles.css`、`src/app.js`，并由 `tools/build_kanban_seed.py` 生成 `src/kanban-seed.js`（85 家供应商、2,112 个品种，539 KB） | `src/`、`src/kanban-seed.js`、`node --check` 不可用故由 `preview_app` 加载验证语法 |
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
| 修正 / validate（2026-12-30 · 周转天数金额口径 + 报货在途天数改名，turnVersion 6） | completed | 按用户要求「周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数；到货周期改为报货在途天数」：用户确认数据来源为「新表格加列」（日销售数据表新增期初库存金额 / 期末库存金额 / 周期销售金额 / 销售周期天数 4 列，支持别名）、缺列时按成本价（进价）折算；`tools/build_kanban_seed.py` 与 `src/kanban-import.js` 增加金额列识别、汇总行 / 仓库+门店回退、进价（中宝最近进价 → 采购最近含税单价 → 摇钱树上次补货价格）折算、amt = { b, e, s, c } 与 summary / meta.amountSource / amountCols，TURN_VERSION 6；`src/app.js` 周转计算改为 `turnDaysAmt` / `amtAvgOf` / `amtDailyOf`，商品维度、分门店明细、门店汇总、KPI 与合计改用金额口径（合计按 Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）加权），排序改为周转天数从快到慢 / 从慢到快，商品表增加「金额口径（万元）与周转」3 列（平均库存金额 / 周期销售金额 / 周转天数），分门店明细与门店汇总由 9 列改为 8 列单列周转，表单增加 4 个金额口径字段，三类导出 CSV 增加金额列，口径说明 / 脚注 / 空状态同步；供应商「到货周期」全部改名为「报货在途天数」（口径不变）；重新生成种子（85 家供应商、4,450 个商品、13,154 条门店明细、330 个商品按进价折算有金额、约 3.3 MB）；`preview_app` + `evaluate_app` + `inspect_app_ui` 实测（内置种子 KPI 平均库存金额 1,449.23 万 / 周转 27.9 天 / 330 个有金额；首行惠松 29.1 天；分门店明细合计 21.5 天；门店汇总山东 20.7 / 金华 58.8；新增测试商品金额 (50,000+70,000)/2 ÷ 100,000 × 30 = 18.0 天、编辑后 24.0 天；导入带金额列测试表后惠松商品级 22.00 万 / 40.00 万 / 16.5 天、门店明细山东 15.0 / 沈阳 14.0、元典蒲地蓝 15.0 天（表格金额）、999 感冒灵 15.0 天（仓库+门店回退）、合计 29.0 天 / 331 个有金额，重载持久化；无金额列原表导入与内置种子逐项比对零差异；供应商页平均报货在途天数 2.5 天） | 见 `ACCEPTANCE.md`「验证记录（2026-12-30 · 金额口径周转 + 报货在途天数改名，turnVersion 6）」 |
| 增补 / validate（2026-12-30 · 负责人 + 妙答原始数据格式导入，turnVersion 7） | completed | 按用户要求「增加负责人」并附《妙答原始数据.xlsx》：解析「中宝睿择对码表和负责人」（及看板数据「对码关系」）的「采购负责人」——供应商按「供货单位」匹配（60 / 85 家，1 家多负责人合并为「陈国程、许金亮」）、商品按 睿择编码 → 中宝编码 → 乐药编码 匹配（243 / 4,450 个，含中宝独立品种 31 个）；`tools/build_kanban_seed.py` 与 `src/kanban-import.js` 增加对码表负责人解析、supplier/item 的 owner 字段与 summary（sup_withOwner 60、turn_withOwner 243），TURN_VERSION 7，重新生成种子（约 3.4 MB）；`src/app.js` 供应商台账增加「负责人」列、表单「负责人」字段、搜索/导出 CSV/口径说明同步，新增 `migrateSupplierOwners` 为旧看板供应商按 id 补齐负责人（不覆盖已有值）；品种周转商品维度汇总（14 列）与分门店品种明细（9 列）增加「负责人」列、表单「负责人（采购负责人）」字段、搜索/导出 CSV/脚注/口径说明同步，示例数据补充负责人，迁移提示改为「已按最新看板口径更新 N 个商品周转记录（金额口径周转 + 负责人）」；导入兼容《妙答原始数据.xlsx》格式：「日销售备货报表」（12-01~12-29）、「中宝库存」、「中宝睿择对码表和负责人」、「摇钱树库存」、「门店摇钱树对照关系」（按合作仓 → 门店归属 7 个仓），缺「采购 入库日期」「供应商情况」时沿用当前供应商档案（`existingSuppliers`）并更新负责人，摘要注明沿用供应商 / 负责人匹配数 / 未含采购入库表，确认框提示仅覆盖品种周转与供应商归属；真实窗口实测：内置数据迁移后 供应商 60/85 有负责人（按「许金亮」搜索 15 家，表头/CSV 含负责人列）、商品 243/4,450 有负责人（按「陈国程」搜索 119 个）；新增测试供应商「测试·负责人验证」（负责人 测试负责人甲）→ 行显示、按负责人搜索 1 家、CSV 含 `测试·负责人验证,测试负责人甲` → 删除恢复 85 家；新增测试商品「测试·负责人商品」（负责人 测试负责人乙）→ 行显示、按负责人搜索、编辑改为 测试负责人丙 → 删除恢复 4,450 个；分门店明细 9 列（含负责人）、明细 CSV 19 列、商品 CSV 20 列；导入《妙答原始数据.xlsx》→ 4513 个商品、13,488 条门店明细、总库存 1,289,152、7 天销量 438,668（12-23~12-29）、30 天 1,746,492、负责人 60/85 与 245/4,513、周转 23.9 天（436 个有金额），门店库存 1,014,180 = 268,728 + 745,452，重载后保持；「载入看板原始数据」恢复内置（4,450 个 / 27.9 天）；原《看板数据.xlsx》经 KanbanImport.build 与内置种子逐项比对零差异（suppliers/turnItems/summary 均相等） | 见 `ACCEPTANCE.md`「验证记录（2026-12-30 · 负责人 + 妙答原始数据格式导入，turnVersion 7）」 |
| 增补 / validate（2026-12-30 · 数据表逐列筛选） | completed | 按用户要求「供应商管理和品种周转分析 数据表上每个字段增加筛选功能」：`src/app.js` 新增列筛选状态（`defaultSupplierCols` / `defaultSupplierUi` / `supCols`、`defaultTurnCols` / `turnCols` / `resetTurnCols` / `resetSupplierCols`，每子视图独立 `ui.turnover.colFilters`）、数值筛选解析与匹配（`parseNumFilter` / `matchNumFilter`：精确、最小-最大、>=n、>n、<=n、<n，支持 ≥ / ≤ 与千分位，非法输入 invalid）、文本 / 负责人 / 门店匹配与各列专用匹配（`supplierColsMatch` / `itemColsMatch` / `storeRowColsMatch` / `storeSummaryColsMatch`）、筛选控件 HTML（`colFilterInputHtml` / `colFilterSelectHtml` / `ownerFilterOptions` / `storeFilterOptions` / `posFilterOptions`）；供应商台账（10 列，9 个筛选控件，定位 / 负责人下拉与工具栏同步，品种数量 / 规模金额 / 报货在途天数 / 付款周期为数值范围输入，供应商 / 结算方式 / 付款依据为文本），品种周转商品维度汇总（14 列，13 个筛选控件；商品文本、负责人下拉、11 个数值列「范围」）、分门店品种明细（9 列；门店 / 负责人下拉、商品文本、6 个数值列）、门店汇总（8 列；门店下拉 + 7 个数值列）；筛选行位于每张表表头下方（`.col-filter-row`），输入时重绘表格并恢复焦点（跳过 IME 组合输入，compositionend 再应用），修改筛选重置第 1 页；无结果时保留表头筛选行并显示空结果行，隐藏分页与合计行；工具栏新增「清除列筛选」与提示；合计行、count 与导出 CSV 均基于筛选结果；storeDetails 门店列筛选与工具栏 `#turnStoreFilter` 同步、supplier 定位列与 `#supplierPosFilter` 同步；载入 / 导入 / 重置数据时清空列筛选；`src/styles.css` 新增 `.col-filter-row` / `.col-filter-input` / `.col-filter-select` / `.filter-active` / `.filter-invalid` / `.empty-row` 等样式；真实窗口实测（供应商：名称「九州通」6 家、负责人「许金亮」14 家「未填」25 家、定位下拉与工具栏双向同步 14 / 15 家、品种数量 5-10 → 7 家、金额 400-700 → 4 家、非法 abc → 0 家且标红保留筛选行、清除恢复 85 家；商品维度：名称「感冒灵」32 个并重置到第 1 页、负责人「陈国程」119 个 / 「未填」4207 个、总库存 100000-200000 → 2 个、平均库存金额 70-100 万 → 5 个、周转天数 20-30 → 34 个、补货 7 天 >20000 → 4 个、非法输入 0 个；分门店明细：金华 154 / 山东 2806（与工具栏同步）、负责人「许金亮」545 条、30 天销量 >=2000 → 155 条、周转 0-10 → 717 条；门店汇总：金华 1 家且合计行等于金华、周转 50-60 → 金华 / 遵义、品种数 >=1000 → 7 家、补货 7 天 >300000 → 山东；导出 CSV 按筛选结果：供应商 14 行→15 行、商品 119 个→120 行、门店 1 家→2 行；截图审阅表头筛选行正常） | 见 `ACCEPTANCE.md`「验证记录（2026-12-30 · 数据表逐列筛选）」 |
| 修正 / validate（2026-12-30 · 对码表睿择编码（B 列）为空的行不计负责人，turnVersion 8） | completed | 按用户要求「B 列没有睿择编码的，删除负责人」：`tools/build_kanban_seed.py` 与 `src/kanban-import.js` 的对码表解析新增判定——首个「睿择编码」列（B 列）为空的行即使「采购负责人」有值也整行跳过（不统计供货单位负责人，也不建立 睿择 / 中宝 / 乐药 编码映射），记录 `ownerSkippedRows`（两份表格各 22 行）；导入沿用供应商档案时仅清空「仅有 B 列为空的对码行」的供应商负责人（`skippedOwnerSups`）；重新生成 `src/kanban-seed.js`（turnVersion 8）：供应商负责人 60 → 54 家（广东康美药业、上海九州通、浙江众成、吉林大江医药物流、广西圣特药业、浙江健春堂药房连锁 6 家清空）、商品负责人 243 → 224 个（感康 感冒灵颗粒 RZ6488598 等 19 个清空），其余字段零差异；`src/app.js` 的 `migrateSupplierOwners` 在种子版本升级时按新种子校准 kb_s_ 供应商负责人（含清空，其余情况仅补空），toast 文案、口径说明与导入摘要注明「对码表中睿择编码（B 列）为空的行不计负责人（当前 22 行）」；真实窗口实测：旧 v7 数据启动自动迁移为 turnVersion 8，供应商 54/85 有负责人（6 家显示「—」，陈国程 41 家 / 许金亮 14 家 / 未填 31 家），商品 224/4,450（陈国程 104 个 / 许金亮 120 个 / 未填 4,226 个，RZ6488598 显示「—」）；`KanbanImport.build` 解析《看板数据.xlsx》：54/224、跳过 22 行、与种子 owner 零差异；解析《妙答原始数据.xlsx》：沿用供应商 54/85、商品 226/4,513、跳过 22 行；真实 UI 触发导入确认框摘要显示「负责人：供应商 54 / 85 家有负责人，商品 226 / 4513 个有负责人（来自对码表「采购负责人」；对码表中睿择编码（B 列）为空的行不计负责人，共 22 行）」后取消，数据未变 | 见 `ACCEPTANCE.md`「验证记录（2026-12-30 · 对码表睿择编码为空的行不计负责人，turnVersion 8）」 |
| 修正 / validate（2026-12-30 · 分享兼容：内置种子移出 data 目录） | completed | 用户分享后对方页面（2026-12-30 18:14 发布的 0.12.0）没有「载入看板原始数据」按钮：检查 NewMax 分享打包逻辑（app.asar 中 buildSharePackage / excluded 规则：排除名为 data、node_modules、logs 等目录与以 . 开头的条目、.log/.db 等敏感文件名；单文件上限 16 MiB、源码总量 32 MiB、最多 2000 个文件、内容不得含私钥/令牌模式），发布包 app.newmax.json 仅 2.35 MB（若含 src/kanban-seed.js，仅该文件 base64 就需 4.57 MB），确认 `src/data/kanban-seed.js` 因 data 目录被排除，window.KANBAN_SEED 未加载。修复：内置种子移到 `src/kanban-seed.js`（删除空目录 src/data）；`src/index.html` 引用改为 `<script src="kanban-seed.js" defer>`；`src/app.js` 未找到种子提示改为 src/kanban-seed.js；`tools/build_kanban_seed.py` 的 docstring 与 OUT_PATH 改为 src/kanban-seed.js；重新运行脚本生成到新路径，输出 md5 不变（c5f5920508bd5fab8ea944438e075e12，3,430,522 字节，turnVersion 8）；按分享打包排除规则复刻检查：`src/kanban-seed.js` 不被排除、文件名不匹配敏感模式、内容不匹配私钥/令牌模式、3.43 MB < 16 MiB 单文件上限、模拟打包 88 个文件合计 5.16 MB < 32 MiB 上限；文档与清单中的种子路径全部更新（REQUIREMENTS / BUILD_PLAN / ACCEPTANCE / newmax.app.json）。需由用户在应用内重新分享（新版本 0.13.0）后由对方用新口令安装；本机无法端到端验证对方安装窗口 | 见 `ACCEPTANCE.md`「验证记录（2026-12-30 · 分享兼容：内置种子移出 data 目录）」 |

## App Structure

```txt
app-efe67657-0128-4a3c-ab67-847895b695f5/
  newmax.app.json        清单：名称、图标 symbol:bar_chart:teal、requiredCapabilities [ai.chat, data.kv]
  REQUIREMENTS.md        需求 R1–R16、假设、能力映射
  DESIGN_SYSTEM.md       「精算账簿」视觉规范
  BUILD_PLAN.md          本文件
  ACCEPTANCE.md          验收清单与实测记录
  tools/
    build_kanban_seed.py 读取《看板数据.xlsx》+ contract_payment_terms.json → 聚合生成 src/kanban-seed.js（85 家供应商、4,450 个商品、13,154 条门店明细、10 家药房名单）
    contract_payment_terms.json 70 份上游合同人工核对后的付款条款（43 家台账供应商）
    win_ocr.ps1 / ocr_pdf.py / ocr_all.py / ocr_context.py / render_page.py 离线 OCR 与单页原图核对脚本
    ocr_text/            70 份合同的 OCR 原文（供复核付款条款）
    ocr_all.log          批量 OCR 日志
  src/
    index.html           静态骨架：顶栏、示例横幅、六个视图、确认对话框、toast、种子脚本引用
    styles.css           全部样式（CSS 变量、表格、卡片、图表、口径说明、分页、响应式）
    app.js               数据模型、持久化、汇总计算、导入解析、供应商、品种周转、渲染与事件
    kanban-import.js     本机解析《看板数据.xlsx》同结构表格（ZIP + XML）并按同口径聚合（window.KanbanImport）
    kanban-seed.js  window.KANBAN_SEED（85 家供应商 + 4,450 个商品 + 13,154 条分门店明细 + 10 家药房名单 + 口径元数据，约 3.0 MB），由脚本生成
```

无后端服务、无构建步骤、无远程依赖。数据键：`sdk.data` 中的 `pharma-metrics-v1`。

## 数据模型

```js
{
  version: 1,
  companies: [{ id, name, color }],
  metrics: [{ id, name, unit, agg: 'sum'|'avg'|'ratio', kind: 'input'|'derived', builtin, formula?: {num, den} }],
  records: { [companyId]: { [period 'YYYY-MM']: { [metricId]: number } } },
  suppliers: [{ id, name, owner, arrivalDays, paymentDays, settlement, varietyCount, amount, positions: [], note, contractTerms, contractFile, paymentBasis: 'contract'|'estimate'|'' }],
  turnItems: [{ id, code, src: 'rz'|'zb'|'yq'|'manual', name, spec, fac, owner, eff7, channels: { zhongbao: { stock }, yaoqianshu: { stock }, store: { stock, sales7, sales30 } }, storeDetails: [{ store, stock, storeStock, yqStock, sales7, sales30, eff7, amt }], amt: { b, e, s, c }|null, arrivalDays }],
  meta: { createdAt, updatedAt, turnVersion?, importMeta?: { source, importedAt, generatedAt, purchaseRange, salesRange, sales7Range, stores, summary, contracts } }
}
```

- 内置录入指标：revenue 销售收入、cost 销售成本、grossProfit 毛利额、collection 销售回款、receivable 应收账款、inventory 库存金额、expense 期间费用、netProfit 净利润。
- 内置自动计算指标：grossMargin 毛利率（grossProfit ÷ revenue）、netMargin 净利率（netProfit ÷ revenue）。
- 合计规则：`sum` 求和；`avg` 简单平均；`ratio` 合计分子 ÷ 合计分母 × 100。
- 示例公司以名称前缀 `示例·` 识别，载入/清除示例数据不触碰用户自有公司与记录。
- 看板种子（`src/kanban-seed.js`）以 `kb_s_` / `kb_t_` 前缀 id 标识；载入时替换 `suppliers` 与 `turnItems`，不触碰 `companies` / `records` / `metrics`。
- 看板数据聚合口径（详见 `tools/build_kanban_seed.py` 顶部注释）：
  - 供应商：`采购 入库日期` 的「购进 · 正式」单据 → 到货周期 = 平均(制单日期 − 采购订单日期)、品种数 = 去重商品编码、金额 = 含税金额合计（万元）；结算方式（合同摘要）/付款周期/合同条款/合同文件优先取 `contract_payment_terms.json`（43 家匹配到上游合同，其中 42 家明确账期标「合同」）；合同未明确账期或无合同的沿用 `供应商情况` 表按结算方式估算（标「估算」）；定位按名称与厂家关系初判。
  - 合同折算（详见 `contract_payment_terms.json` 的 rules）：预付/款到发货/先款后货/先回款后发货/现款发货 = 0 天；货到/验收/入库/收票后 N 个自然日 = N 天（「一个月内」按 30 天）；月结/账期写明 N 天按 N 天、未写明按 30 天；定点回款按合同起止日折算（每月 25 日前结清上月 20 日起货款 = 35 天）。
  - 品种周转（10 家药房口径，2026-12-30 金额口径）：`中宝库存1229` 的「业务库存」（按中宝编码匹配日销售商品） + `摇钱树库存` 按乐药编码（其次本公司商品编码 = 中宝编码）汇总的「可售库存」（并按「门店名称」列归属到对应药房门店，合入分门店明细与门店汇总的门店库存） + `日销售数据`「发货渠道 = 门店」的 10 家指定药房「库存（仓库/门店剩余可用库存）」；总库存为三者之和（商品维度不重复计；分门店明细 / 门店汇总的门店库存 = 门店剩余可用 + 摇钱树可售）；销量取 10 家药房「发货渠道 = 汇总」行（= 仓库 + 门店，每个门店的销量汇总）的「安全库存(近7天销量)」列（最近 7 天每日销量之和，434,726）与「安全库存(近30天销量)」列（近 30 天窗口，1,699,076）；商品范围为三渠道任一有库存或 10 家门店有汇总销量（7 天 / 近 30 天列）的商品（4,450 个：4,404 个日销售商品 + 46 个中宝独立品种）；报货在途天数按中宝编码或通用名 + 规格匹配 `采购 入库日期` 的 制单日期 − 采购订单日期 天数（写入商品记录 arrivalDays，仅在商品编辑表单中维护与保存，不参与周转与补货计算，也不在商品维度汇总、分门店明细、门店汇总与导出中展示）；商品与门店明细另含金额口径 amt = { b, e, s, c }：优先读 `日销售数据` 表新增 4 列（期初库存金额、期末库存金额、周期销售金额、销售周期天数；10 家药房「发货渠道 = 汇总」行，缺失时用 仓库 + 门店 行之和），缺列时按进价折算（中宝「最近进价」→ 采购最近一笔「购进·正式」含税单价 → 摇钱树「上次补货价格」/库存金额 ÷ 可售库存；期末 = 库存 × 进价、期初 = 期末、周期销售金额 = 30 天销量 × 进价、周期 30 天）；无进价 amt = null。
  - 周转天数（金额口径，用户确认，2026-12-30）：周转天数 =（期初库存金额 + 期末库存金额）÷ 2 ÷ 周期销售金额 × 销售周期天数；合计 / KPI / 门店汇总 = Σ 平均库存金额 ÷ Σ（周期销售金额 ÷ 销售周期天数）；无金额或无销售显示「—」；补货建议口径不变（仍按 7 天 / 30 天销量与目标库存天数）。
  - 补货建议 = max(0, ⌈目标库存天数 × 日均销量 − 库存⌉)，7 天日均 = 7 天销量 ÷ 有效天数，30 天日均 = 30 天销量 ÷ 30（目标默认 30 天，可调 1–365）。

## Current Implementation Tasks

- [x] 文档与清单更新（requirements / design / manifest）
- [x] `src/index.html` 骨架（含 `kanban-seed.js` 引用）
- [x] `src/styles.css` 视觉与响应式（含 `.method-note` 口径说明、`.pager` 分页）
- [x] `src/app.js`：持久化、汇总计算、对比、录入、粘贴导入、设置、导出、AI 分析、供应商管理、品种周转（排序/分页/加权周转）、看板数据载入
- [x] `tools/build_kanban_seed.py` + `src/kanban-seed.js`
- [x] `preview_app` + `inspect_app_ui` + `evaluate_app` 验证并记录 `ACCEPTANCE.md`
- [x] 上游合同付款条款：离线 OCR 70 份合同 + 原页核对 → `tools/contract_payment_terms.json` → 种子合并（43 家）
- [x] `src/app.js` / `src/styles.css`：合同条款字段、付款依据徽标（合同/估算）、合同摘要列、表单字段、搜索、CSV 列、口径说明、旧数据一次性自动迁移
- [x] 增补验证：真实窗口检查迁移提示、付款依据徽标 42/43、KPI 脚注、搜索合同条款、编辑表单回显、新增/删除测试供应商、CSV（含 BOM 与 3 个新列）、重载持久化
- [x] 10 家药房口径：重写 `tools/build_kanban_seed.py` 品种周转部分（STORE_NAMES 10 家、中宝库存1229 业务库存、摇钱树可售库存、7 天/30 天销量、分门店明细、编码匹配、补货建议统计）并生成 `src/kanban-seed.js`（2,924 商品 / 5,678 条门店明细）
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
- [x] 周转天数金额口径 + 报货在途天数改名（2026-12-30，turnVersion 6）：`build_kanban_seed.py` / `kanban-import.js` 支持日销售数据表 4 个金额列（汇总行、仓库+门店回退）与进价折算，输出 amt 与 summary（turn_withAmt 330、turn_avgAmt 1,449.23 万、turn_salesAmt 1,558.07 万、turn_daysAmt 27.9）；`app.js` 商品维度 13 列（平均库存金额 / 周期销售金额 / 周转天数）、分门店明细与门店汇总 8 列单列周转、KPI 5 张（总库存 / 平均库存金额 / 周转天数 / 补货建议×2）、表单金额字段、三类导出 CSV 含金额列、排序「周转天数从快到慢 / 从慢到快」；供应商页 / 商品表单 / 导出 / 说明统一改名「报货在途天数」；真实窗口实测（内置数据 27.9 天 / 330 有金额；新增金额 18→24 天；带金额列测试表导入 331 个有金额 / 合计 29.0 天 / 商品 16.5 天 / 门店 15.0 与 14.0 / 回退 15.0；无金额列原表与内置种子零差异；重载持久化与恢复内置）
- [x] 负责人（采购负责人）+ 妙答原始数据格式导入（2026-12-30，turnVersion 7）：对码表「采购负责人」→ 供应商 owner（60/85）与商品 owner（243/4450）；供应商台账 11 列（+负责人）、商品维度 14 列（+负责人）、分门店明细 9 列（+负责人）、表单/搜索/导出 CSV/口径说明同步；`migrateSupplierOwners` 补齐旧供应商负责人；`kanban-import.js` 支持「日销售备货报表」「中宝睿择对码表和负责人」「门店摇钱树对照关系」与缺采购/供应商情况表时沿用当前供应商档案；真实窗口验证导入《妙答原始数据.xlsx》（4513 商品 / 13,488 明细 / 负责人 60 与 245 / 周转 23.9 天）与恢复内置、原表导入零差异
- [x] 数据表逐列筛选（2026-12-30）：供应商台账与品种周转三张表表头下方筛选行（文本包含 / 负责人·定位·门店下拉 / 数值精确·最小-最大·比较），与搜索、定位、门店筛选叠加，修改筛选重置分页，合计行与导出按筛选结果，「清除列筛选」及空结果保留筛选行；真实窗口逐列验证与 CSV 导出验证
- [x] 对码表睿择编码（B 列）为空的行不计负责人（2026-12-30，turnVersion 8）：种子脚本与导入解析跳过 B 列「睿择编码」为空的对码行（各 22 行）；重新生成种子（供应商负责人 54/85、商品负责人 224/4,450，其余字段零差异）；`migrateSupplierOwners` 版本升级时校准（含清空）；导入沿用供应商档案时清空失效负责人；导入摘要与口径说明注明；真实窗口验证旧数据迁移、负责人与「未填」计数、`KanbanImport.build` 解析两份表格与妙答导入确认框
- [x] 分享兼容（2026-12-30）：内置种子由 src/data/kanban-seed.js 移到 src/kanban-seed.js（避开分享打包排除的 data 目录），index.html / app.js / build 脚本与文档路径同步；重新生成 md5 不变；按分享打包规则复刻检查种子会被包含；preview/evaluate 验证 window.KANBAN_SEED 加载与空状态「载入看板原始数据（85 家）」按钮
