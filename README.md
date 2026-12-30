<!-- newmax-app:app-efe67657-0128-4a3c-ab67-847895b695f5:start -->
# 医药商业公司指标汇总

[built by newmax](https://newmax.ai)

面向医药商业公司的经营指标与供应链管理工具：按公司与月份录入或粘贴导入经营指标并自动汇总、对比；内置《看板数据\.xlsx》原始数据聚合结果与 70 份上游合同的付款条款核对结果，可一键载入供应商档案与品种周转（10 家药房门店口径：库存 = 中宝业务库存 \+ 摇钱树可售库存 \+ 门店剩余可用库存，摇钱树库存按「门店名称」并入分门店明细与门店汇总的门店库存；销量取 10 家药房「发货渠道 = 汇总」（仓库 \+ 门店）的 7 天 / 近 30 天销量的「安全库存」两列；按表格口径计算周转天数（7 天 = 库存 ÷（7 天销量 ÷ 7 天有效天数），30 天 = 库存 ÷ 30 天销量 × 30）与补货建议，提供商品维度汇总、分门店品种明细与门店汇总；支持在应用内直接导入同结构《看板数据\.xlsx》表格（本机解析、不联网），每月更新数据直接导入新表格即可重新计算供应商与品种周转。）。

## 功能 / Features

- R1 首次打开显示空状态与可执行引导，不伪造业务数据；可一键载入带「示例」标识的示例数据（含示例公司、示例供应商与示例品种），并可一键清除。
- R2 按「公司 × 月份」维护经营指标：内置医药商业常用指标（销售收入、销售成本、毛利额、毛利率、销售回款、应收账款、库存金额、期间费用、净利润、净利率），并支持自定义指标（名称、单位、汇总方式：合计求和/简单平均）。
- R3 数据录入视图：选定月份后以表格逐格录入各公司指标值，自动保存到本地；非法数值被拦截并提示；支持沿用上月数据。
- R4 粘贴导入视图：粘贴 Excel/CSV 文本（宽表或长表），显示解析预览（公司、指标、期间、有效记录、覆盖与问题行），确认后导入，缺失公司与自定义指标自动创建。
- R5 汇总分析视图：展示所选月份各公司指标表与合计行；金额类求和，平均类取简单平均，毛利率/净利率为加权计算（合计分子 ÷ 合计分母）。
- R6 对比分析：支持环比（上月）与同比（去年同月），展示各公司及合计的变化幅度（百分比或百分点），无基期数据时明确占位；提供各公司指标对比条形图与近 12 个月合计趋势图。
- R7 设置视图：管理公司（新增/重命名/删除）与自定义指标（新增/编辑/删除），删除前确认并同步清理相关记录；可载入示例数据或清空全部数据。
- R8 导出：当前汇总表可导出为 CSV 文件，或复制为可粘贴回 Excel 的制表符文本。

## 源码 / Source

- [浏览应用源码 / Browse source](newmax-apps/app-efe67657-0128-4a3c-ab67-847895b695f5/)
- [应用原始文档 / App documentation](newmax-apps/app-efe67657-0128-4a3c-ab67-847895b695f5/README.md)
- 版本 / Version: 0\.8\.0
- NewMax runtime: ^1\.0\.0
- 权限 / Permissions: ai\.chat, data\.kv
- [本次发布 / Release](https://github.com/CGCabc/newmax-app-shares-cgc/releases/tag/app-4b88ef09-fa3a-4482-ba28-b45618647ca5)

## 安装 / Install

1. 安装并打开 / Install and open [NewMax](https://newmax.ai).
2. 本地应用 → 激活应用。 / Local apps → Activate app.
3. 粘贴下方完整口令，等待下载校验。 / Paste the full code below and wait for verification.
4. 检查来源与权限后，点击「信任并安装」。 / Review the publisher and permissions, then choose Trust and install.

```text
NEWMAX-APP:1:CGCabc/newmax-app-shares-cgc/app-4b88ef09-fa3a-4482-ba28-b45618647ca5:856d9060f4e8d597738486805bc1799f8e9d7ae43347af021493f0b691023a7a
```

无需 GitHub 登录；安装后需手动打开应用。口令对应此版本，旧口令不会自动升级。
No GitHub sign-in is required. Open the app manually after installation. Each code installs a fixed snapshot.

## 使用说明 / Notes

这是依赖 NewMax 的应用源码，不是独立系统安装程序。个人数据、账号密钥与开发对话不随包分发；外部服务、连接器和依赖可能需要自行配置。
This app requires NewMax. Personal data, credentials and development chats are not included. External services, connectors and dependencies may need separate setup.

许可证请查看源码中的 LICENSE 或原始文档；此发布流程不会自动添加或修改许可。
See the source LICENSE or original documentation for licensing. Publishing does not assign or change a license.
<!-- newmax-app:app-efe67657-0128-4a3c-ab67-847895b695f5:end -->

# newmax-app-shares-cgc
Public NewMax local app shares
