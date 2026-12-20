# 1.0.0 文档清理审查（2026-12-19）

职责：1.0.0 发布前的文档跨模块收口依据（生命周期指南 §4 末行触发：准备 1.0 时做阶段材料与支持范围的收口；指南现居 AGENTS.md「五、文档生命周期纪律」，原档 git 历史可回溯）。状态：**批次 A 已执行（2026-12-19：47 份移除 + 34 份回链修复 + 本报告入库）；批次 B/C 待批准——本文件不授权未批准的删除**。退出条件：各批次执行完毕、结论被现行正文吸收后，本文件按指南 §3.3 自身退出主树。

审查方法：三路只读复核（reviews 90 份 / design 57 份 / acceptance+contracts+根 137 个文件），以 2026-11-14 生命周期指南为分类基线，逐份核对引用者（代码、脚本、测试、文档互链）与头部状态行。判定表见附录 A/B/C。指南基线（11-14）后新增的 57 份均为现行材料（契约 JSON 28 份、12 月设计文档 13 份等），**不在清理范围**。

## 一、硬保护项（不可移动/删除）

共 17 项，详见附录 C：

- contracts JSON 的消费形态（**2026-12-19 常量化收口后**，批 1-6 见提交史）：A 类 5 份（paper-sizes、file-read、runtime-budget、dual-worker-budget、layout-readings）**生产 import 已清零**——常量在代码（paper-sizes 双端、runtime-budget 归引擎、limits 归应用、其余归应用各自模块），JSON 只当**测试对账基准**；`docs/contracts/` 现存 10 份 JSON（A 类 5 + B 类 4 对账契约 + m0 冻结基线）+ 2 md，22 份设计类骨架在 `docs/design/contracts/`。`check-contract-imports` 门禁随 import 形状退役（批 6）。
- acceptance A0/A1 冻结基线 3 份：`scripts/architecture-baseline-contract.ts:46-48` 覆盖保护 + `scripts/check-architecture-baseline.ts:14` 读取。
- pdf-probe 取证：`frozen-sample.html` 被 `src-tauri/src/config.rs:103` 定位、探针客户端 fetch；22 个 jsonl/txt 按 CLI 由 `scripts/pdf-probe-check.ts` 消费——判保留。

## 二、批次计划

### 批次 A：可立即执行（移除 + 回链修复）

| 对象 | 数量 | 前置 |
| --- | --- | --- |
| reviews 移除候选 | 33 份 | 其中 2 份零引用直接删；其余先修 ~30 处文档互链与 README R100/R108/R109 导航 |
| acceptance 旧清单 | 1 份（ex-w0-2026-10-27） | 修 8 处回链（design 4、reviews 3、同目录 JSON 2） |
| design 已收口副本 | 13 份（scroll-sync-model/rebuild-plan、EX-W 四计划、d7+d8、typescript-strict-plan、html 三件套+export-source-plan） | 有效规范已承接（contracts/html-capabilities、验收 JSON）；移除时同步改引用 |
| 根目录垃圾 | `.README.md.swp`（vim 残留） | 无 |

### 批次 B：先写正文/迁出结论，再移除

1. **架构替代正文**（前提）：architecture-refactor-plan / stack-assessment / implementation-acceptance 三份在写出现行架构说明前不能删（指南 §3.2 C73）。**已完成**（2026-12-19）：[现行架构说明](../design/architecture-2026-12.md)按 C73 四要素承接（模块边界/关键选择理由/一次收口摘要/未验项另列），三路提取代理逐条三分类后合成，T3 解封。
2. **未决项迁出**（5 处）：pdf-probe-stage-record（1148 行日志容器瘦身 + 另建能力结论/操作说明）、docx-blank-formula-and-pdf-second-print（问题二待判别 @414）、export-delivery-research-questions（遗留 @37、@85）、document-delete-flow（缺口 @3/50/55）、tauri-m3 与 log-closeout 的真实系统待验项。
3. 完成上述后：reviews 吸收后移除 39 份；design 判"收口后移除"的 15 份中 13 份已入批次 A，其余 2 份（V0.2.10、产品版本规划）**已于 2026-12-19 经批准移除**。

   **执行进度（2026-12-19）**：未决项迁出 5 处已提交（`95953df`：docx-blank 与 research-questions → 输出方案 §8.2、删除流与 M3 及日志收口 → OS 审计 §六/§七、消息面方案 4 处、本地文档方案 M3 注记；stage-record 瘦身 + 能力结论另建 ✓）。reviews 39 份经用户决定**先删除、吸收核查后置**：删除后复扫，存活文档的 17 处入链已就地中和（标注"随 1.0.0 清理移出主树"），余 38 行引用全在 T3 的三份架构档内、随批 B-1 消亡；b2 代理标记的实施方案 §8 判读对照表承接疑点记录于[探针能力结论 §5](../design/output-delivery-observability-2026-12-20.md)。

### 批次 C：随阶段收口处理（不进 1.0.0 硬截止）

- acceptance 证据 JSON：**60 份零引用孤儿已于 2026-12-19 删除**（附录 D，引用图全零 + 无目录遍历消费者，经用户确认）；受保护 3 份与 pdf-probe 取证保留。`view-bars-check.png` 经查为**本地未跟踪工作截图**（git 忽略、无引用、无提交历史），不属仓库语料——保留本地、不入库，处置权在本地文件所有者。
- design 15 份"保留但需精简"的正文瘦身（本地文档稿 297 KB 等）。**执行进度**：预览两份合并 ✓、流水型 6 份瘦身 ✓、concept-pruning 方法并入工程最佳实践 §11（候选行迁入本地文档方案，文档已删 ✓）；cm6-vim 待迁移收口；pdf-probe-implementation-plan 并入批 B 处理；open-questions 决定摘要已并入输出方案 §8.2（47 条决定全数有承接，3 条补写 + 真未决迁移，文档已删 ✓）；web-export-support 待办。
- html-local-2026-10-24、typescript-strict-2026-10-25：SHA256 索引者（u0-u1/u2 evidence JSON）已随 60 份删除消失 ⇒ 功能引用清零，**两份已于批次 C 移除**（git 历史可回溯；剩余提及仅为生命周期指南与本报告的叙事记载）。

## 三、需要决定的三件事

1. ~~三份未跟踪 design 文件~~（**复核更正 2026-12-19**：`git ls-files` 证实三份均为已跟踪文件，此前"未跟踪"判断有误，删除可从 git 历史恢复）：`V0.2.11` 是现行入口保持不变；`V0.2.10` 与 `产品版本规划_V0.2.10` 本轮仍不删，待明确批准（生命周期指南 §3.2 要求先确认需求覆盖）。
2. **架构替代正文的作者与时点**（批次 B 前提）。
3. 批次 A 是否现在执行。

## 四、风险与防护

1. 文档互链按文件名匹配，**中文标题引用未扫描**（如"设计原则""概念裁剪"）——删除前按标题补扫。
2. README:89 双入口依赖 pdf-probe-stage-record——瘦身前先改导航。
3. 部分契约 JSON 仅注释级引用，规则漂移无机器防护。
4. `frozen-sample.meta.json` 是生成器写出目标（`scripts/pdf-probe-sample.ts:35`），清理会覆盖。
5. reviews 表中 5 份文件的关键词命中待人工复核，防误报。

## 附录

- 附录 A：reviews 90 份判定表（本文件下方，源：临时表 reviews-table.md）
- 附录 B：design 57 份判定表
- 附录 C：acceptance/contracts 判定表

## 附录 A：reviews 90 份判定表

# docs/reviews 处置判定表（2026-12-19 复核）

依据：docs/development/documentation-lifecycle.md §3.3。方法：全仓（src/engine/src-tauri/scripts/tests/.github/docs/.github）对 90 份文件名主干做引用扫描（无命中再按去日期前缀补扫），无引用者读头部 20 行判状态/日期/未决项。

统计：保留 18 份；吸收后移除 39 份；移除候选 33 份。

## 保留（18）

| 文件 | 前缀组 | 判定 | 依据 |
|---|---|---|---|
| README.md | 目录索引 | 保留 | 目录入口索引：根 AGENTS.md:21、CLAUDE.md:48、根 README.md:3、docs/README.md:9/22 等 19 处引用 |
| architecture-a1-implementation-2026-10-25.md | architecture 组 | 保留 | docs/acceptance/architecture-a0-a1-review-runtime.json:4 引用（冻结验收索引） |
| ci-e2e-stability-2026-10-30.md | ci-e2e/codebase 组 | 保留 | docs/ci-incidents.md:99 引用（故障档案条目） |
| export-pdf-filename-and-export-dialog-2026-12-12.md | 输出阶段组 | 保留 | 代码/测试硬引用：src/application/exports/exportService.ts:236、src/components/export/ExportModal.tsx:211/396、src/platform/web/pdfDelivery.ts:12、tests e2e+unit 3 处 |
| html-review-2026-10-24.md | html-review 组 | 保留 | docs/contracts/html-capabilities.md:9、docs/README.md:109、根 README.md:253 引用；原始验收环境/指纹 |
| image-export-capture-xml-2026-12-13.md | 输出阶段组 | 保留 | 代码/测试硬引用：engine/src/export/imageCapture.ts:147、src/application/exports/exportService.ts:122、tests e2e+unit 3 处 |
| native-print-paper-size-2026-12-14.md | 输出/平台契约 | 保留 | docs/contracts/paper-sizes.json:4、docs/README.md:36 引用 |
| os-compatibility-audit-2026-12-14.md | pdf-probe/windows 组 | 保留 | docs/ci.md:125、docs/README.md:16 引用的平台审计记录 |
| pdf-content-check-decision-2026-11-04.md | 输出阶段组 | 保留 | docs/development/analysis-and-verification.md:120 引用为判别探针范例；尚未@90 项清理时确认已迁出 |
| pdf-probe-stage-record-2026-11-02.md | pdf-probe/windows 组 | 保留 | §3.3 明示保留（真实 IPC/PrintToPDF 证据+未验项）；docs/README.md:89 指为操作说明；另被 8 份 design 文档引用；未验证@5/102 仍在 |
| tauri-migration-m1-2026-10-29.md | tauri-migration 组 | 保留 | docs/acceptance/tauri-migration-m1-2026-10-29.json:13 引用（冻结验收索引）；未验证@18 未迁出 |
| tauri-migration-m2-2026-10-30.md | tauri-migration 组 | 保留 | docs/acceptance/tauri-migration-m2-2026-10-30.json:12 引用（冻结验收索引） |
| third-party-boundary-x-2026-10-29.md | 边界治理组 | 保留 | docs/contracts/tauri-migration-m0-baseline-2026-10-29.json:157/252 引用；平台门槛 尚未@3 需确认已入待办 |
| typescript-strict-review-2026-10-25.md | 边界治理组 | 保留 | docs/ci.md:185 引用（CI 门禁沿革） |
| web-native-pdf-code-review-2026-10-27.md | web-native 组 | 保留 | docs/acceptance/web-native-pdf-baseline-2026-10-27.json:51 引用 |
| web-regression-closeout-2026-10-29.md | web 交付组 | 保留 | docs/acceptance 两份 JSON:41/71、78/82 引用 |
| web-regression-code-review-2026-10-29.md | web 交付组 | 保留 | docs/acceptance/web-regression-code-review-2026-10-29.json:74 引用 |
| windows-build-check-2026-11-03.md | pdf-probe/windows 组 | 保留 | §3.3 明示保留（可执行 Windows 排错说明）；docs/README.md:89、docs/design/runtime-config-2026-11-05.md:140 |

## 吸收后移除（39）

| 文件 | 前缀组 | 判定 | 依据 |
|---|---|---|---|
| architecture-a0-a1-review-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:252（历史计划）；未决信号：后续@3/后续@36/未验证@73；先吸收进组摘要再删 |
| architecture-a0-baseline-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:29（历史计划）；未决信号：后续@19/后续@23/待补@37；先吸收进组摘要再删 |
| architecture-a2-dual-worker-adjustment-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:29,266,280（历史计划）；未决信号：待办@9/待办@27/后续@32；先吸收进组摘要再删 |
| architecture-a2-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:258（历史计划）；未决信号：后续@16/后续@26/后续@30；先吸收进组摘要再删 |
| architecture-final-f2-2026-10-26.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:11（历史计划）；未决信号：后续@11/尚未@13/后续@30；先吸收进组摘要再删 |
| architecture-r3a-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：后续@9/未验证@23/尚未@25；先吸收进组摘要再删 |
| architecture-r3b-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：尚未@13/待办@17/后续@28；先吸收进组摘要再删 |
| architecture-r5-review-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：后续@14/待办@28/遗留@39；先吸收进组摘要再删 |
| architecture-simplification-review-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:159,288（历史计划）；未决信号：尚未@3/待办@19/后续@28；先吸收进组摘要再删 |
| architecture-u2-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:284（历史计划）；未决信号：后续@11/下一步@15/尚未@19；先吸收进组摘要再删 |
| architecture-u5a-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：遗留@28；先吸收进组摘要再删 |
| architecture-u6a-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：尚未@13/后续@23；先吸收进组摘要再删 |
| architecture-u6b-implementation-2026-10-25.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：后续@7/后续@23/未迁移@29；先吸收进组摘要再删 |
| architecture-u6e-implementation-2026-10-26.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：遗留@7/后续@31；先吸收进组摘要再删 |
| architecture-u6f-implementation-2026-10-26.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；未决信号：待定@15/后续@35；先吸收进组摘要再删 |
| architecture-v1-implementation-2026-10-26.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:15（历史计划）；未决信号：后续@12/遗留@37/后续@49；先吸收进组摘要再删 |
| architecture-v2-implementation-2026-10-26.md | architecture 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:13（历史计划）；未决信号：后续@27/尚未@28/后续@39；先吸收进组摘要再删 |
| codebase-review-2026-11-02.md | ci-e2e/codebase 组 | 吸收后移除 | documentation-lifecycle.md:107 仅作分组示例引用；旧全仓审查，未关闭问题需先进 known-failures/待办 |
| confirm-and-notices-2026-11-12.md | message 组 | 吸收后移除 | 引用仅 docs/design 历史计划文档（历史计划）；未决信号：未验证@36；先吸收进组摘要再删 |
| document-delete-flow-2026-11-11.md | message 组 | 吸收后移除 | 引用仅 docs/design 历史计划文档（历史计划）；未决信号：缺口@3/未验证@45/缺口@50；先吸收进组摘要再删 |
| docx-blank-formula-and-pdf-second-print-report-2026-10-31.md | 输出阶段组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:27（历史计划）；未决信号：尚未@173/待定@414/尚未@471；先吸收进组摘要再删 |
| export-delivery-research-questions-2026-10-31.md | 输出阶段组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:27（历史计划）；未决信号：尚未@4/遗留@37/仍需@85；先吸收进组摘要再删 |
| export-source-h0-h2-review-2026-10-26.md | export-source 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:294（历史计划）；未决信号：尚未@13/后续@23/后续@27；先吸收进组摘要再删 |
| export-source-h2a-2026-10-26.md | export-source 组 | 吸收后移除 | 引用仅 docs/design/html-export-source-plan-2026-10-26.md:5（历史计划）；未决信号：未验证@12；先吸收进组摘要再删 |
| filename-replacement-f0-f1-2026-10-29.md | 边界治理组 | 吸收后移除 | 引用仅 docs/design/export-filename-contract-2026-10-29.md:39（历史计划）；未决信号：尚未@9/待补@32；先吸收进组摘要再删 |
| filename-replacement-f2-2026-10-29.md | 边界治理组 | 吸收后移除 | 引用仅 docs/design/third-party-boundary-replacement-plan-2026-10-29.md:132（历史计划）；未决信号：后续@22/待补@24；先吸收进组摘要再删 |
| image-signature-p1-2026-10-29.md | 边界治理组 | 吸收后移除 | 引用仅 docs/design/third-party-boundary-replacement-plan-2026-10-29.md:136（历史计划）；未决信号：待补@22；先吸收进组摘要再删 |
| log-closeout-2026-11-11.md | log 组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:3,280（历史计划）；未决信号：后续@14/待补@22/后续@34；先吸收进组摘要再删 |
| log-web-events-2026-11-11.md | log 组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:280（历史计划）；未决信号：尚未@12/待补@14/后续@16；先吸收进组摘要再删 |
| mathml-position-crash-assessment-2026-10-31.md | 输出阶段组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:27（历史计划）；未决信号：后续@21/后续@63/尚未@86；先吸收进组摘要再删 |
| message-lifecycle-t1-t3-2026-11-12.md | message 组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:251（历史计划）；未决信号：待补@9/后续@20/后续@36；先吸收进组摘要再删 |
| message-waapi-probe-2026-11-12.md | message 组 | 吸收后移除 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:229（历史计划）；未决信号：后续@3/后续@23/未验证@25；先吸收进组摘要再删 |
| tauri-migration-m3-2026-10-30.md | tauri-migration 组 | 吸收后移除 | 仅 docs/design/tauri-migration-plan:146 引用；跨 OS/系统选择器未验项需先迁入待办 |
| tauri-pdf-delivery-assessment-2026-10-26.md | 输出阶段组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:9（历史计划）；未决信号：缺口@20/缺口@28/后续@41；先吸收进组摘要再删 |
| web-native-delivery-2026-10-27.md | web-native 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:3（历史计划）；未决信号：后续@21/待补@23/待补@27；先吸收进组摘要再删 |
| web-native-delivery-code-review-2026-10-29.md | web-native 组 | 吸收后移除 | 无任何引用者；审查结论@13 已定，待补@20 需确认后随组吸收 |
| web-native-pdf-baseline-2026-10-27.md | web-native 组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:3（历史计划）；未决信号：仍需@11/尚未@15/后续@23；先吸收进组摘要再删 |
| web-unified-save-2026-10-29.md | web 交付组 | 吸收后移除 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:3,294（历史计划）；未决信号：待补@3/尚未@15/待补@29；先吸收进组摘要再删 |
| web-unified-save-code-review-2026-10-29.md | web 交付组 | 吸收后移除 | 引用仅 docs/design/web-unified-save-implementation-plan-2026-10-29.md:32（历史计划）；未决信号：待补@3/后续@13/后续@15；先吸收进组摘要再删 |

## 移除候选（33）

| 文件 | 前缀组 | 判定 | 依据 |
|---|---|---|---|
| architecture-final-f1-2026-10-26.md | architecture 组 | 移除候选 | 无引用者；阶段/结论记录，未见未验标记 |
| architecture-p1-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-p2-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:23（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-p3-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:21（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-p4-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:19（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-p5-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:17（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-r0-r1-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-r2-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-r4-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u3a-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u3b-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u4a-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u4b-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u5b-implementation-2026-10-25.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u6c-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| architecture-u6d-implementation-2026-10-26.md | architecture 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:27（历史计划）；阶段/结论记录，未见未验标记 |
| check-dedup-c0-2026-10-29.md | 边界治理组 | 移除候选 | 引用仅 docs/design/third-party-boundary-replacement-plan-2026-10-29.md:138（历史计划）；阶段/结论记录，未见未验标记 |
| check-dedup-c1-2026-10-29.md | 边界治理组 | 移除候选 | 引用仅 docs/design/third-party-boundary-replacement-plan-2026-10-29.md:140（历史计划）；阶段/结论记录，未见未验标记 |
| docx-omml-o0-2026-10-26.md | 输出阶段组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:9（历史计划）；阶段/结论记录，未见未验标记 |
| export-source-h0-2026-10-26.md | export-source 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:294（历史计划）；阶段/结论记录，未见未验标记 |
| export-source-h1-2026-10-26.md | export-source 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:3（历史计划）；阶段/结论记录，未见未验标记 |
| export-source-h2b-2026-10-26.md | export-source 组 | 移除候选 | 引用仅 docs/design/html-export-source-plan-2026-10-26.md:5（历史计划）；阶段/结论记录，未见未验标记 |
| export-source-h2c1-2026-10-26.md | export-source 组 | 移除候选 | 引用仅 docs/design/html-export-source-plan-2026-10-26.md:5（历史计划）；阶段/结论记录，未见未验标记 |
| export-source-h2c2-2026-10-26.md | export-source 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:3（历史计划）；阶段/结论记录，未见未验标记 |
| html-export-architecture-doc-review-2026-10-26.md | html-review 组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:308（历史计划）；阶段/结论记录，未见未验标记 |
| image-signature-p0-2026-10-29.md | 边界治理组 | 移除候选 | 引用仅 docs/design/third-party-boundary-replacement-plan-2026-10-29.md:134（历史计划）；阶段/结论记录，未见未验标记 |
| log-ls1-2026-11-11.md | log 组 | 移除候选 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:3（历史计划）；阶段/结论记录，未见未验标记 |
| log-ls2-2026-11-11.md | log 组 | 移除候选 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:3（历史计划）；阶段/结论记录，未见未验标记 |
| log-ls3-2026-11-11.md | log 组 | 移除候选 | 引用仅 docs/design/output-delivery-observability-2026-12-20.md:3（历史计划）；阶段/结论记录，未见未验标记 |
| pdf-export-filename-2026-10-26.md | 输出阶段组 | 移除候选 | 引用仅 docs/design/architecture-implementation-acceptance-2026-10-25.md:213（历史计划）；阶段/结论记录，未见未验标记 |
| tauri-migration-e0-2026-10-30.md | tauri-migration 组 | 移除候选 | 仅 docs/design/tauri-migration-plan:150 引用；状态"审查与验证通过，无未解决阻断"；待补@18 为验收 JSON 路径补链，吸收时补索引 |
| tauri-migration-e1-2026-10-30.md | tauri-migration 组 | 移除候选 | 引用仅 docs/design/tauri-migration-plan-2026-10-29.md:151（历史计划）；阶段/结论记录，未见未验标记 |
| tauri-migration-e2-2026-10-30.md | tauri-migration 组 | 移除候选 | 引用仅 docs/design/tauri-migration-plan-2026-10-29.md:152（历史计划）；阶段/结论记录，未见未验标记 |

## 风险

1. 引用面几乎全在 docs/ 内：90 份中 88 份被引用，但只有 2 份被 src/engine/tests 硬引用；删除任何 reviews 文件都要同步改 docs/design 历史计划文档里的链接（约 30 份文档受影响），否则互链断裂。

2. pdf-probe-stage-record（1148 行）与 windows-build-check（480 行）被 docs/README.md:89 同一位置指为 Windows 操作/排错入口，且内部仍有未验证@5/102、未验证@469 等项；替代文档落地前不可删。

3. 未判别/未验结论集中的 5 份必须先迁出：docx-blank-formula（问题二待判别@414）、export-delivery-research-questions（遗留@37/仍需@85）、document-delete-flow（缺口@3/50/55+未验证@45）、tauri-migration-m3（跨 OS 未验）、log-closeout（真实 Windows 待验）。

4. 判定基于头部 20 行+关键词扫描，architecture 组 r2/u3b/u5b/u6c/u6d 的"待办"标记疑为功能描述而非未决项（已按移除候选处理），吸收成组摘要时需逐份复核。

5. architecture 组 16 份移除候选仅被 architecture-implementation-acceptance-2026-10-25.md 与 architecture-refactor-plan-2026-10-25.md 两份历史文档引用（各 ~27 处）；按 §3.3 合并为一份收口摘要时须同步改这两份的引用指向。

## 附录 B：design 57 份判定表

# docs/design/ 处置判定表（57 份，2026-12-19）

依据：documentation-lifecycle.md §3.1（C49-60）/ §3.2（C71-86）+ docs/README.md 四节（现行 R26-76 / 验收 R77-95 / 在途 R96-105 / 历史 R106+）+ 全仓反向引用（docs/、scripts/、tests/、.github/，按文件名匹配）。
判定类别：**保留现行入口** = README 现行节在链或指南定为当前版本；**保留但需精简** = 阶段未收口或指南点名正文需收编；**收口后移除** = 纯历史副本/过程记录且收口证据已在别处；**需先写替代正文** = 仍承载现行架构规则且无替代正文。
行号说明：Rn=docs/README.md，Cn=documentation-lifecycle.md；其余为引用者 `路径:行号`。

| 文件 | 指南定位 | 判定 | 一行依据 |
|---|---|---|---|
| 产品版本规划_0.1至0.9与1.0验证_V0.2.10.md | §3.2 C71 | 收口后移除 | README R108 仅历史节；未跟踪文件，删除无 git 回溯，移除前需完成 C71"确认需求覆盖" |
| adr-html-001.md | §3.1 C60 | 保留现行入口 | C60 有效决策保留；README R34 经 contracts/html-capabilities 引用 |
| app-layer-slimming-2026-12-05.md | 新增 | 保留现行入口 | README R64 现行节（App 2102 行构成测量 ✓） |
| app-layer-slimming-plan-2026-12-05.md | 新增 | 保留但需精简 | 配套实施计划，修订至 12-10、U/E 阶段在途；README 未链、无外部引用 |
| output-delivery-observability-2026-12-20.md | §3.1 C57 | 保留现行入口 | README R61；analysis-and-verification.md:83 引用 |
| architecture-implementation-acceptance-2026-10-25.md | §3.2 C73 | 需先写替代正文 | C73 明文"不能直接删掉尚无替代正文的架构规则"；EX 进度需并入未来架构说明 |
| architecture-refactor-plan-2026-10-25.md | §3.2 C73 | 需先写替代正文 | README R33 现行节仍以它为架构入口且自注"待收敛为当前架构说明" |
| architecture-stack-assessment-2026-10-25.md | §3.2 C73 | 需先写替代正文 | 同 C73 组；技术栈取舍理由需由当前架构说明承接后再移 |
| cm6-vim-feasibility-and-cost-2026-11-01.md | §3.2 C85 | 保留但需精简 | README R104：2026-12-18 已决定迁移（feat/cm6-editor 在准备）；完成后 §1–§8 收口为简短决定记录 |
| concept-pruning.md | §3.2 C86 | 保留但需精简 | 状态"进行中"（对象=文件身份/授权）；C86：方法并入 design-principles、结论归 local-document-support 后再关 |
| design-principles.md | §3.1 C49 | 保留现行入口 | README R32；ci-incidents.md:123、closure-checklist.md:31 引用 |
| document-info-layer-2026-12-05.md | 新增 | 保留现行入口 | README R67 现行节 |
| docx-omml-implementation-plan-2026-10-26.md | §3.2 C75 | 保留但需精简 | O1–O5 未实施、未切换生产公式输出；C75"未完成格式仍保留" |
| engine-extraction-plan-2026-12-15.md | 新增 | 保留现行入口 | README R58；scripts/check-module-boundaries.ts:25、check-engine-package.ts:2 引用 |
| export-filename-contract-2026-10-29.md | §3.1 C54 | 保留现行入口 | README R37；F0/F1 进度按 C54 不作长期契约正文（精简项） |
| export-outputs-d7-freeze-2026-11-04.md | §3.2 C76 | 收口后移除 | d8-m9 记 M8(D7-1) 已通过、验收项全齐、宿主取证 ✓；README R100 在途行需同步改 |
| export-outputs-d8-m9-plan-2026-11-05.md | §3.2 C76 | 收口后移除 | 头部"第一版已实施 ✓ + 待交付宿主取证 ✓"，C76"证据与回执范围闭合"已满足 |
| output-delivery-observability-2026-12-20.md | §3.1 C52 | 保留但需精简 | README R37 现行入口；C52 要求分清当前事实/在途/旧路线（html 单源规则归此） |
| export-outputs-open-questions-2026-11-02.md | §3.2 C77 | 保留但需精简 | 106KB 决定流水；C77 要求先提炼有效决定并核对主方案吸收后再移除整轮 |
| flow-decomposition-and-localization-2026-12-13.md | 新增 | 保留现行入口 | README R71；scripts/check-contracts.ts:19、tests/e2e/docx-generate.spec.ts:12 引用 |
| html-compatibility-baseline.md | §3.2 C74 | 收口后移除 | V0.2.10 第16章摘录与总体方案双写；有效规范已入 contracts/html-capabilities（README R34） |
| html-compatibility-plan.md | §3.2 C74 | 收口后移除 | A0–A7 过程计划；EX-H1 统一 HTML 契约已实施；README R109 仅历史节 |
| html-implementation-status.md | §3.2 C74 | 收口后移除 | html 分支实施流水；规范归 contracts，README R109 仅历史节 |
| html-export-source-plan-2026-10-26.md | §3.2 C75 | 收口后移除 | HTML 单源/不封 Chromium 等路线规则由 §3.1 统一输出方案（C52）承接 |
| layout-layer-2026-12-07.md | 新增 | 保留现行入口 | README R72；tests/unit/layout-readings.test.ts:65 引用 |
| local-document-support-2026-11-05.md | §3.1 C50 | 保留但需精简 | README R56；C50：近 297KB，实施流水与重复决策移出正文 |
| local-resource-support-2026-11-09.md | §3.1 C51 | 保留现行入口 | README R57（2026-12-15 范围修订为引用资源） |
| output-delivery-observability-2026-12-20.md | §3.1 C56 | 保留现行入口 | README R59；working-practices.md:154 引用；LS 步骤按 C56 移出正文 |
| markdown-renderer-comparison-plan.md | §3.2 C84 | 保留但需精简 | 条件性对照计划未启动；C84 允许与预览优化合并为一份未来文档 |
| Markdown编辑器总体设计方案_V0.2.10.md | §3.2 C71 | 收口后移除 | 已被 V0.2.11 承接（C72）；README R108 仅历史节；未跟踪文件，移除无 git 回溯 |
| Markdown编辑器总体设计方案_V0.2.11.md | §3.2 C72 | 保留现行入口 | C72"总体设计的当前版本"；README R73 现行节引 §4.3 同步口径、R108"其余部分仍以 V0.2.11 为准"；**未跟踪，需先入库** |
| measure-not-replicate-2026-12-07.md | 新增 | 保留现行入口 | README R70；tests/e2e/workbench-source-scroll.spec.ts:1501 引用 |
| output-delivery-observability-2026-12-20.md | §3.1 C57 | 保留现行入口 | README R61；T1/T2 已接入、T3 待补在 §10.7；S-1–S-4 历史段宜精简 |
| outline-collapse-2026-11-06.md | §3.1 C58 | 保留现行入口 | README R62；已实施，实施步骤按 C58 归阶段摘要 |
| pdf-probe-implementation-plan-2026-11-02.md | §3.2 C78 | 保留但需精简 | README R101 在途；C78：能力结论/守卫进平台契约、证据按 3.4 归档后收口 |
| preview-placement-race-2026-12-06.md | 新增 | 保留现行入口 | README R68 现行节 |
| preview-rerender-plan-2026-11-06.md | §3.2 C84 | 保留但需精简 | README R103 未来计划；状态"未来版本设计"，未启动不等于放弃 |
| runtime-config-2026-11-05.md | §3.1 C55 | 保留现行入口 | README R59；reviews/pdf-probe-stage-record-2026-11-02.md:1035 引用 |
| rust-module-organization-plan-2026-11-11.md | §3.2 C83 | 保留但需精简 | README R60/R102；实施分支在途；C83：收口后留模块图/归属，步骤进提交历史 |
| scroll-sync-model-2026-12-03.md | 新增 | 收口后移除 | 头部自述"已被滚动同步重建计划取代（2026-12-05）"；纯被取代副本 |
| scroll-sync-rebuild-plan-2026-12-05.md | 新增 | 收口后移除 | 头部"U0–U6 全部完成"+收口证据 §九；规则以 V0.2.11 §4.3 为准 |
| startup-loading-2026-12-18.md | 新增 | 保留现行入口 | README R42 现行节（startup_timing） |
| tauri-migration-m0-contract-2026-10-29.md | §3.1 C53 | 保留但需精简 | README R55；C53：M0 来源冻结与旧端口描述进阶段追溯，不得覆盖现行接口 |
| tauri-migration-plan-2026-10-29.md | §3.2 C79 | 保留但需精简 | README R100 在途；M4+ 未完成；cherry-pick 清单与步骤流水不作长期入口 |
| third-party-boundary-replacement-plan-2026-10-29.md | §3.2 C82 | 保留但需精简 | 头部：F/P/C/X 已过但"完整发布验收仍未通过"；C82 自动完成≠门槛闭合 |
| typescript-strict-plan.md | §3.2 C82 | 收口后移除 | 验收记录 docs/acceptance/typescript-strict-2026-10-25.md:3；规则已由 tsconfig/门禁承接（移除前确认门槛闭合） |
| ui-primitive-layer-2026-12-02.md | 新增 | 保留现行入口 | README R63；头部"已实施 ✓"，色板与原语契约成门 |
| web-export-support-2026-10-29.md | §3.2 C81 | 保留但需精简 | README R83（历史范围声明）；C81"迁移为持续维护支持矩阵"的动作未完成 |
| web-native-delivery-implementation-plan-2026-10-27.md | §3.2 C80 | 收口后移除 | EX-W1 步骤计划；证据 docs/reviews/web-native-delivery-2026-10-27.md:3；规则已进输出方案 |
| web-native-pdf-baseline-plan-2026-10-27.md | §3.2 C80 | 收口后移除 | EX-W0 步骤计划；证据 docs/reviews/web-native-pdf-baseline-2026-10-27.md:3 |
| web-regression-closeout-plan-2026-10-29.md | §3.2 C80 | 收口后移除 | EX-W3 步骤计划；证据 docs/reviews/web-regression-closeout-2026-10-29.md:3；未闭环项由 README R83 矩阵承接 |
| web-unified-save-implementation-plan-2026-10-29.md | §3.2 C80 | 收口后移除 | EX-W2 步骤计划；证据 docs/reviews/web-unified-save-2026-10-29.md:3 |
| window-chrome-2026-12-17.md | 新增 | 保留现行入口 | README R41 现行节 |
| workbench-document-state-2026-12-05.md | 新增 | 保留现行入口 | README R65；tests/e2e/preview-unavailable.spec.ts:8 引用 |
| workbench-model-2026-12-06.md | 新增 | 保留现行入口 | README R66；command-box-timeout/command-channel/preview-unavailable 三份 e2e 头部引用 |
| workbench-spacing-contract-2026-11-01.md | §3.1 C59 | 保留现行入口 | README R62；已实施；tests/e2e/workbench-padding.spec.ts:6 引用 |
| workbench-ui-design-2026-11-13.md | §3.1 C59 | 保留现行入口 | README R62；状态"仅设计，未实施"，四项最小变更为现行设计基线 |

## 风险（5 条）

1. **架构规则无替代正文**：C73 三件套是"架构、会话、预览任务与缓存"（README R33）的现行事实来源，当前架构说明尚未写；任何"先删后补"顺序都会丢规则，必须先立替代正文。
2. **三份未跟踪文件**：V0.2.10、V0.2.11、产品版本规划均从未提交（git log 无记录）。V0.2.11 被判"保留现行入口"却不在库里——清理 PR 必须先把 V0.2.11 入库，而 V0.2.10/产品规划删除后将完全无法回溯（C71"保留在可定位的提交"对它们不成立），需明确决策。
3. **README 将出现的失链/过期**：R100 在途行仍列 D7 冻结与 D8/M9（本文判已收口）；R109 历史行指向 html 三件套（移除后应改指 contracts/html-capabilities）；R108 指向 V0.2.10/产品规划（移除后需改写）。清理 PR 要同步改导航，否则违反"入口唯一"。
4. **标题引用未扫描**：反向引用按文件名匹配，按中文标题（如"设计原则""概念裁剪""总体设计"）的正文引用未计入；concept-pruning、design-principles、V0.2.11 的真实引用面可能更大，删除前建议按标题再扫一遍。
5. **"保留"≠原样通过**：§3.1 的 14 份里至少 6 份被指南点名精简（297KB 本地文档稿、M0 历史端口、统一输出旧路线、消息 S-1–S-4 历史段等）；"保留现行入口"只解决删不删，不解决正文收编，1.0.0 清理需另立精简清单。

## 附录 C：acceptance/contracts 判定表

# acceptance / contracts / docs 根部 文档审计判定表（1.0.0 清理依据）

- 仓库：E:\code\AI\Marklflow（只读审计，2026-12-19）
- 判定词：**硬保护（不可动）** = 被应用/测试/脚本以路径程序化读取或 import；**保留** = 被文档索引或 lifecycle 列名保留、当前仍有用；**收口后移除** = 阶段历史证据，待对应阶段收口后处置；**移除候选** = lifecycle 明示优先退出。
- 依据锚点：docs/development/documentation-lifecycle.md §3.4（:109 起，逐文件分类表 :113-117）、§3.5（:126 起，保护项 :118/:130-132）。
- 两类全局保护不逐行重复：① scripts/check-contracts.ts:192-201 用 readdirSync 扫 docs/contracts 全部 *.json 做结构校验（known-failures.md 被显式豁免）⇒ 全部 32 份 contracts JSON 至少受这道门管；② docs/README.md 是全部现行文档的索引入口（CLAUDE.md:48、AGENTS.md:21 指定），表中"README 索引"均指 docs/README.md 相应行。
- 引用核查范围：git grep（已跟踪文件）× src、src-tauri/src、tests、scripts、package.json、.github、docs。acceptance 证据 JSON 的"无代码引用"= 上述代码侧范围 0 命中（docs 内引用已单列）。

## A. docs/ 根部（3 份）

| 文件 | 判定 | 消费者或依据 |
|---|---|---|
| docs/README.md | 保留 | CLAUDE.md:48、AGENTS.md:21 指为唯一文档索引；全仓现行文档靠它挂链 |
| docs/ci.md | 保留 | CLAUDE.md:52；docs/ci-incidents.md:75,87,266 逐条回引；docs/development/ci-script-model.md:10 |
| docs/ci-incidents.md | 保留 | .github/workflows/ci.yml:37,202 注释引用（CI-14/CI-15）；CLAUDE.md:52,55；AGENTS.md:6；docs/development/ 多文件回引（working-practices.md:132 等） |

## B. docs/contracts/（32 JSON + 2 md）

| 文件 | 判定 | 消费者或依据 |
|---|---|---|
| architecture-runtime-budget.json | 硬保护（不可动） | src/application/tasks/budget.ts:1 import；scripts/check-architecture-baseline.ts:10；tests/unit/architecture-pure.test.ts:53；lifecycle:130 |
| architecture-dual-worker-budget.json | 硬保护（不可动） | src/application/tasks/dualWorkerPolicy.ts:2 import；lifecycle:130 |
| file-read.json | 硬保护（不可动） | src-tauri/src/files/mod.rs:35 运行时读取（Rust 测试共用样本）；tests/unit/file-read-cases.test.ts:2 import；lifecycle:130 |
| paper-sizes.json | 硬保护（不可动） | src-tauri/src/paper.rs:11 include_str!（原生侧编译进二进制）；tests/unit/paper-sizes.test.ts:2、theme-schema.test.ts:4 import |
| selection-payload.json | 硬保护（不可动） | src-tauri/src/files/access.rs:459 读取；tests/unit/selection-payload.test.ts:2 |
| write-back-status.json | 硬保护（不可动） | src-tauri/src/files/access.rs:497 读取；tests/unit/write-back-status.test.ts:2 |
| export-artifacts.json | 硬保护（不可动） | scripts/check-export-artifacts.ts:38 readFileSync（门禁）；tests/unit/export-artifacts.test.ts:2 import |
| layout-readings.json | 硬保护（不可动） | src/application/layout/readings.ts:22 import（readings.ts 由它派生，:150 未知来源即抛错）；tests/unit/layout-readings.test.ts:10 |
| html-capabilities.json | 硬保护（不可动） | tests/unit/contracts.test.ts:2 import；lifecycle:131 明示不可与说明 md 合并删除 |
| native-failures.json | 硬保护（不可动） | scripts/check-native-failures.ts:79 readFileSync（INV-NATIVE-1 门禁） |
| visual-surfaces.json | 硬保护（不可动） | tests/e2e/visual-surfaces.spec.ts:27 readFileSync（视觉验收门按它渲染） |
| toolbar-insertions.json | 硬保护（不可动） | tests/e2e/toolbar-insertions.spec.ts:2 import |
| tauri-migration-m0-baseline-2026-10-29.json | 保留（冻结来源清单） | lifecycle:132 明示"按迁移追溯需要保留，不与运行预算混为一类" |
| close-tab.json | 保留 | README:39；tests/unit/close-tab.test.ts:16 出处注释 |
| command-box.json | 保留 | README:46；tests/unit/flow-runner.test.ts（README 行列名） |
| document-session.json | 保留 | README:47 |
| document-theme.json | 保留 | README:51；tests/unit/theme-schema.test.ts:12 注释 |
| draft-persist.json | 保留 | README:43 |
| editor-shortcuts.json | 保留 | README:54；tests/unit/editor-shortcuts.test.ts:9 注释 |
| html-boundary.json | 保留 | README:35；tests/unit/html-boundary.test.ts:15 注释 |
| image-quality.json | 保留 | README:52；tests/unit/quality-draft.test.ts:10 注释 |
| log-directory.json | 保留 | README:53；tests/unit/log-directory-entry.test.ts:12、e2e:12、src/application/workspace/logDirectoryEntry.ts:11 注释 |
| notify-surface.json | 保留 | scripts/check-notify-surface.ts:17、src/application/messages.ts:63、notices.ts:78 出处注释（无直接读取，见风险 4） |
| outline.json | 保留 | README:38 |
| paginated-pages.json | 保留 | tests/e2e/paginated-preview-parity.spec.ts:16 注释 |
| preview-cache.json | 保留 | README:50（仅索引；规则由 preview-activation 等 3 个单测实现） |
| preview-placement.json | 保留 | README:40 |
| save-control.json | 保留 | README:49 |
| save-family.json | 保留 | README:45 |
| source-import.json | 保留 | tests/unit/line-ending.test.ts:9 注释（INV-IMPORT-7） |
| storage-recovery.json | 保留 | README:44 |
| sync-status.json | 保留 | README:48 |
| html-capabilities.md | 保留 | lifecycle:60（说明引用矩阵、不得复制支持状态）；README:34 |
| known-failures.md | 保留 | README:15（CI 节）、docs/ci.md、docs/ci-incidents.md、tests/e2e/workbench-tabs.spec.ts、closure-checklist.md 引用；check-contracts.ts:192 显式豁免（目录内唯一 md） |

## C. docs/acceptance/ 的 10 份 md

| 文件 | 判定 | 消费者或依据 |
|---|---|---|
| ex-w0-native-manual-checklist-2026-10-27.md | 移除候选 | lifecycle:114 明示"优先退出主树候选"；正文自标被 11-01 版取代。移除前须修回链：docs/design/architecture-implementation-acceptance-2026-10-25.md:304、docs/design/html-export-source-plan-2026-10-26.md:127、docs/design/web-export-support-2026-10-29.md:47、docs/design/web-native-delivery-implementation-plan-2026-10-27.md:15、docs/reviews/web-native-delivery-2026-10-27.md:3,23、docs/reviews/docx-blank-formula-and-pdf-second-print-report-2026-10-31.md:367、web-unified-save-manual-checklist-2026-10-29.md:3、web-native-delivery-2026-10-27.json:54 |
| ex-w0-native-manual-checklist-2026-11-01.md | 保留（当前可执行清单） | lifecycle:113；README:84；docs/contracts/export-artifacts.json:143 引用 |
| web-unified-save-manual-checklist-2026-10-29.md | 保留（当前可执行清单） | lifecycle:115；README:85；web-unified-save-2026-10-29.json:42 引用；注意 :3 回链旧 ex-w0-10-27 稿 |
| word-wps-native-formula-manual-checklist-2026-11-01.md | 保留（当前可执行清单） | lifecycle:115；README:86；fixture tests/fixtures/acceptance/word-wps-formula-sample.docx 在仓 |
| tauri-c-a-manual-checklist-2026-11-01.md | 保留（当前可执行清单） | lifecycle:116；README:87 |
| tauri-m3-native-io-manual-checklist-2026-11-01.md | 保留（当前可执行清单） | lifecycle:116；README:87 |
| m5-b4-desktop-verification-2026-11-10.md | 保留（当前可执行清单） | lifecycle:116；README:87；docs/design/local-document-support-2026-11-05.md:1122 |
| local-resources-evidence-2026-12-15.md | 保留（最新层验收证据） | README:88；docs/design/local-resource-support-2026-11-09.md:5 |
| html-local-2026-10-24.md | 收口后移除（阶段历史） | lifecycle:117"阶段历史"；被 architecture-u0-u1-evidence.json:45、architecture-u2-evidence.json:72 以 SHA256 索引；docs/design/html-implementation-status.md:35 引用 |
| typescript-strict-2026-10-25.md | 收口后移除（阶段历史） | lifecycle:117；被 architecture-u0-u1-evidence.json:50、architecture-u2-evidence.json:77 以 SHA256 索引；docs/design/typescript-strict-plan.md:40 引用 |

## D. docs/acceptance/ JSON 与原始产物

### D1. 硬保护 JSON（3 份）

| 文件 | 判定 | 消费者或依据 |
|---|---|---|
| architecture-a0-baseline.json | 硬保护（不可动） | scripts/check-architecture-baseline.ts:14 readFileSync；scripts/architecture-baseline-contract.ts:46（覆盖保护）；tests/unit/review-architecture-baseline.test.ts:10；lifecycle:118 |
| architecture-a1-comparison.json | 硬保护（不可动） | scripts/architecture-baseline-contract.ts:47；lifecycle:118 |
| architecture-a1-evidence.json | 硬保护（不可动） | scripts/architecture-baseline-contract.ts:48；lifecycle:118 |

### D2. pdf-probe/ 目录（24 个文件）

| 文件 | 判定 | 消费者或依据 |
|---|---|---|
| pdf-probe/frozen-sample.html | 硬保护（不可动） | src-tauri/src/config.rs:103（原生侧按路径定位样本）；tests/fixtures/architecture/pdf-probe-client.ts:151 fetch |
| pdf-probe/frozen-sample.meta.json | 硬保护（生成器写出目标） | scripts/pdf-probe-sample.ts:35 resolve 写出——重跑生成器会覆盖，见风险 5 |
| 其余 22 个（delivery-host-windows*.jsonl/.txt、3 个 *.meta.json、local-macos-pdf-probe.jsonl/.meta.json） | 保留（探针运行取证） | 无路径级代码引用；由 scripts/pdf-probe-check.ts:9 按 CLI 参数消费此类日志（用法行），是探针复核的输入形态。逐个文件清单见 acceptance-tree 原始采集（Temp/doc-audit-marklflow/raw-grep.txt） |

### D3. 其余证据 JSON（63 份 JSON + 1 PNG）——判定一律"收口后移除"

依据均为：代码侧（src、src-tauri/src、tests、scripts、package.json、.github）0 命中；属对应阶段的机器证据，随阶段收口/与审查文档合并处置（lifecycle §3.4 方法）。个别文件的 docs 内耦合已标注。

| 文件 | 备注 |
|---|---|
| architecture-a0-a1-review-evidence.json / architecture-a0-a1-review-runtime.json | |
| architecture-p5-pdf-check.json | |
| architecture-r0-r1-evidence.json / r2 / r3a / r3b / r4 | |
| architecture-u0-u1-evidence.json / u2 | 注意：:45,50,72,77 以 SHA256 索引 html-local 与 typescript-strict 两份 md（风险 2） |
| architecture-u5b-runtime-overhead.json | |
| architecture-u6b-math-dom.json / u6c / u6d | |
| architecture-v2-baseline / v2-comparison / v2-pdf-check / v2-runtime.json | |
| ci-e2e-stability-2026-10-30.json | |
| docx-omml-parser-probe-2026-10-26.json | |
| export-source-h0-baseline.json / h0-h2-review-evidence / h1 / h2a / h2b / h2c1 / h2c2 | |
| filename-replacement-f1-2026-10-29.json / f2 | |
| html-local-evidence.json / html-review-evidence / html-review-pdf-check / html-review-ui-check | |
| image-signature-p0-2026-10-29.json / p0-browser / p1 / p1-browser | |
| message-surface-2026-11-07-evidence.json / message-waapi-probe-2026-11-12.json | |
| tauri-migration-e0 / e1 / e2 / m0 / m1 / m2 / m3（2026-10-29/30） | |
| third-party-boundary-x-2026-10-29.json | |
| typescript-strict-review-evidence.json | |
| view-bars-check.png | 证据图片；代码侧无引用 |
| web-native-delivery-2026-10-27.json | :54 manualChecklist 指向旧 ex-w0-10-27 md |
| web-native-delivery-code-review-2026-10-29.json | |
| web-native-pdf-baseline / code-review / code-review-preflight / preflight（2026-10-27） | |
| web-regression-artifacts / auto / closeout / code-review（2026-10-29） | |
| web-unified-save-2026-10-29.json | :42 指向 web-unified-save-manual-checklist-2026-10-29.md（保留清单） |
| web-unified-save-code-review-2026-10-29.json | |

## 硬保护项及其消费者（汇总清单，17 项）

1. contracts/architecture-runtime-budget.json — src/application/tasks/budget.ts:1
2. contracts/architecture-dual-worker-budget.json — src/application/tasks/dualWorkerPolicy.ts:2
3. contracts/file-read.json — src-tauri/src/files/mod.rs:35
4. contracts/paper-sizes.json — src-tauri/src/paper.rs:11（include_str!）
5. contracts/selection-payload.json — src-tauri/src/files/access.rs:459
6. contracts/write-back-status.json — src-tauri/src/files/access.rs:497
7. contracts/export-artifacts.json — scripts/check-export-artifacts.ts:38
8. contracts/layout-readings.json — src/application/layout/readings.ts:22
9. contracts/html-capabilities.json — tests/unit/contracts.test.ts:2
10. contracts/native-failures.json — scripts/check-native-failures.ts:79
11. contracts/visual-surfaces.json — tests/e2e/visual-surfaces.spec.ts:27
12. contracts/toolbar-insertions.json — tests/e2e/toolbar-insertions.spec.ts:2
13. acceptance/architecture-a0-baseline.json — scripts/check-architecture-baseline.ts:14 + architecture-baseline-contract.ts:46
14. acceptance/architecture-a1-comparison.json — scripts/architecture-baseline-contract.ts:47
15. acceptance/architecture-a1-evidence.json — scripts/architecture-baseline-contract.ts:48
16. acceptance/pdf-probe/frozen-sample.html — src-tauri/src/config.rs:103 + tests/fixtures/architecture/pdf-probe-client.ts:151
17. acceptance/pdf-probe/frozen-sample.meta.json — scripts/pdf-probe-sample.ts:35（生成器写出目标，冻结取证）

二级保护：全部 32 份 contracts JSON 受 scripts/check-contracts.ts:192-201 结构校验；acceptance 三份 a0/a1 受 scripts/architecture-baseline-contract.ts 覆盖保护（lifecycle:118）。

## 风险（按优先级）

1. **ex-w0-2026-10-27.md 回链未修**：8 处外部引用分布在 docs/design（4）、docs/reviews（3）、acceptance JSON（1）+ 同目录 web-unified-save 清单（1）。lifecycle:114 的移除前提是"修复新清单回链及其他引用"——直接删会留下断链与过时执行口径。
2. **证据 JSON 以 SHA256 索引阶段历史 md**：architecture-u0-u1-evidence.json:45,50 与 architecture-u2-evidence.json:72,77 记录 html-local-2026-10-24.md 和 typescript-strict-2026-10-25.md 的哈希。md 移除会使这些证据文件的完整性校验悬空，需与对应 JSON 同批处置或改记"已移除"。
3. **pdf-probe/ 的 22 个 jsonl/txt 是"取证保留"而非"机器引用"**：无任何路径级消费者，唯一形态保证是 pdf-probe-check.ts 的 CLI 输入。若有人按"0 引用即垃圾"清理，Windows PDF 能力复核的证据链（含 m9 取消/失败轮）不可再生。
4. **部分契约 JSON 只有注释级引用**：notify-surface、paginated-pages、source-import 等规则本体在测试代码里，JSON 仅被"出处"注释与 check-contracts 结构校验覆盖；规则漂移（改测试不改契约）无机器防护——清理时不可当作无主文件合并删除。
5. **frozen-sample.meta.json 双重身份**：既是冻结样本的元数据证据，又是 scripts/pdf-probe-sample.ts:35 的固定写出路径；任何重跑样本生成器的操作都会原地覆盖冻结取证，收口时应改为只读或移出写出路径。

## 附录 D：acceptance 零引用证据 JSON 清单（2026-12-19 删除）

判定方法：引用图扫描——对 60 份文件名（含扩展名）做全仓跟踪文件扫描（代码、脚本、测试、CI、md、其余 JSON），全部零引用；无目录遍历消费者（4 处路径级命中全属受保护 3 份与 pdf-probe 取证）。受保护 3 份（a0-baseline、a1-comparison、a1-evidence，见 §一）与 pdf-probe 取证不在列。已跟踪，git 历史可恢复。

> **前提修正（2026-12-19 复查）**："全部零引用"被证伪——复查发现 12 份存活 md 有 18 处链接指向本清单中 12 份 JSON（如 `ci-e2e-stability-2026-10-30.md` 判"保留"的理由恰是"被 ci-incidents:99 引用"，而它自己链接的 JSON 在本清单第 436 行）；当次扫描存在漏检。处置按既定原则：链接就地标注"移出主树、git 历史可回溯"，文件不恢复（删除决定维持）。

| 文件 | 组 |
| --- | --- |
| `docs/acceptance/architecture-a0-a1-review-evidence.json` | architecture-a0-a1-review-evidence |
| `docs/acceptance/architecture-a0-a1-review-runtime.json` | architecture-a0-a1-review-runtime |
| `docs/acceptance/architecture-p5-pdf-check.json` | architecture-p5-pdf-check |
| `docs/acceptance/architecture-r0-r1-evidence.json` | architecture-r0-r1-evidence |
| `docs/acceptance/architecture-r2-evidence.json` | architecture-r2-evidence |
| `docs/acceptance/architecture-r3a-evidence.json` | architecture-r3a-evidence |
| `docs/acceptance/architecture-r3b-evidence.json` | architecture-r3b-evidence |
| `docs/acceptance/architecture-r4-evidence.json` | architecture-r4-evidence |
| `docs/acceptance/architecture-u0-u1-evidence.json` | architecture-u0-u1-evidence |
| `docs/acceptance/architecture-u2-evidence.json` | architecture-u2-evidence |
| `docs/acceptance/architecture-u5b-runtime-overhead.json` | architecture-u5b-runtime-overhead |
| `docs/acceptance/architecture-u6b-math-dom.json` | architecture-u6b-math-dom |
| `docs/acceptance/architecture-u6c-diagram-dom.json` | architecture-u6c-diagram-dom |
| `docs/acceptance/architecture-u6d-pagination-dom.json` | architecture-u6d-pagination-dom |
| `docs/acceptance/architecture-v2-baseline.json` | architecture-v2-baseline |
| `docs/acceptance/architecture-v2-comparison.json` | architecture-v2-comparison |
| `docs/acceptance/architecture-v2-pdf-check.json` | architecture-v2-pdf-check |
| `docs/acceptance/architecture-v2-runtime.json` | architecture-v2-runtime |
| `docs/acceptance/ci-e2e-stability-2026-10-30.json` | ci-e2e-stability |
| `docs/acceptance/docx-omml-parser-probe-2026-10-26.json` | docx-omml-parser-probe |
| `docs/acceptance/export-source-h0-baseline.json` | export-source-h0-baseline |
| `docs/acceptance/export-source-h0-h2-review-evidence.json` | export-source-h0-h2-review-evidence |
| `docs/acceptance/export-source-h1-evidence.json` | export-source-h1-evidence |
| `docs/acceptance/export-source-h2a-evidence.json` | export-source-h2a-evidence |
| `docs/acceptance/export-source-h2b-evidence.json` | export-source-h2b-evidence |
| `docs/acceptance/export-source-h2c1-evidence.json` | export-source-h2c1-evidence |
| `docs/acceptance/export-source-h2c2-evidence.json` | export-source-h2c2-evidence |
| `docs/acceptance/filename-replacement-f1-2026-10-29.json` | filename-replacement-f1 |
| `docs/acceptance/filename-replacement-f2-2026-10-29.json` | filename-replacement-f2 |
| `docs/acceptance/html-local-evidence.json` | html-local-evidence |
| `docs/acceptance/html-review-evidence.json` | html-review-evidence |
| `docs/acceptance/html-review-pdf-check.json` | html-review-pdf-check |
| `docs/acceptance/html-review-ui-check.json` | html-review-ui-check |
| `docs/acceptance/image-signature-p0-2026-10-29.json` | image-signature-p0 |
| `docs/acceptance/image-signature-p0-browser-2026-10-29.json` | image-signature-p0-browser |
| `docs/acceptance/image-signature-p1-2026-10-29.json` | image-signature-p1 |
| `docs/acceptance/image-signature-p1-browser-2026-10-29.json` | image-signature-p1-browser |
| `docs/acceptance/message-surface-2026-11-07-evidence.json` | message-surface-2026-11-07-evidence |
| `docs/acceptance/message-waapi-probe-2026-11-12.json` | message-waapi-probe |
| `docs/acceptance/tauri-migration-e0-2026-10-30.json` | tauri-migration-e0 |
| `docs/acceptance/tauri-migration-e1-2026-10-30.json` | tauri-migration-e1 |
| `docs/acceptance/tauri-migration-e2-2026-10-30.json` | tauri-migration-e2 |
| `docs/acceptance/tauri-migration-m0-2026-10-29.json` | tauri-migration-m0 |
| `docs/acceptance/tauri-migration-m1-2026-10-29.json` | tauri-migration-m1 |
| `docs/acceptance/tauri-migration-m2-2026-10-30.json` | tauri-migration-m2 |
| `docs/acceptance/tauri-migration-m3-2026-10-30.json` | tauri-migration-m3 |
| `docs/acceptance/third-party-boundary-x-2026-10-29.json` | third-party-boundary-x |
| `docs/acceptance/typescript-strict-review-evidence.json` | typescript-strict-review-evidence |
| `docs/acceptance/web-native-delivery-2026-10-27.json` | web-native-delivery |
| `docs/acceptance/web-native-delivery-code-review-2026-10-29.json` | web-native-delivery-code-review |
| `docs/acceptance/web-native-pdf-baseline-2026-10-27.json` | web-native-pdf-baseline |
| `docs/acceptance/web-native-pdf-code-review-2026-10-27.json` | web-native-pdf-code-review |
| `docs/acceptance/web-native-pdf-code-review-preflight-2026-10-27.json` | web-native-pdf-code-review-preflight |
| `docs/acceptance/web-native-pdf-preflight-2026-10-27.json` | web-native-pdf-preflight |
| `docs/acceptance/web-regression-artifacts-2026-10-29.json` | web-regression-artifacts |
| `docs/acceptance/web-regression-auto-2026-10-29.json` | web-regression-auto |
| `docs/acceptance/web-regression-closeout-2026-10-29.json` | web-regression-closeout |
| `docs/acceptance/web-regression-code-review-2026-10-29.json` | web-regression-code-review |
| `docs/acceptance/web-unified-save-2026-10-29.json` | web-unified-save |
| `docs/acceptance/web-unified-save-code-review-2026-10-29.json` | web-unified-save-code-review |

## 五、复查（2026-12-19 第二轮，删除清单执行完毕后）

方法：对现存 101 份 md（docs/ 全部 + 根 README/TUTORIAL/AGENTS/CHANGELOG）做全量死链扫描（逐链接目标存在性判定）＋瘦身账＋状态行抽查。

**修复（本轮已就地完成）**：

- 7 处相对前缀写错（`../../` 出仓）：working-practices:154 ×2、flow-decomposition:680、pdf-probe-implementation-plan:203/324、ci-incidents:1095、CHANGELOG:172——均改为正确相对路径，目标已验证在盘。
- 18 处链接指向已删证据 JSON（12 个文件）：就地标注"证据 JSON 已随 1.0.0 清理移出主树，git 历史可回溯"，文件不恢复（删除决定维持，见附录 D 修正）。
- 2 处链接指向已删文档：V0.2.11 → 产品版本规划_V0.2.10（标注移出）；local-document-support → concept-pruning（改指工程最佳实践 §11（现居 AGENTS.md「一、§11」，原档 git 历史可回溯））。

**保留不修（8 处，核为误报或有意保留）**：外链内含括号的解析误报 2（Apple 文档 URL，链接实际有效）；根 README:235 为快捷键示例 `[title](url)`；正文示例路径 2（`images/a.png`、`C:\pics\a.png`）；本机历史实验路径 3（`D:/codex/...`，如实记录实验环境）。

**瘦身账（未精简，判断型残项，当前 KB）**：local-document-support 288、V0.2.11 193、workbench-model 93、pdf-probe-implementation-plan 80、flow-decomposition 78、app-layer-slimming-plan 69、log-base-plan 64、export-outputs-plan 63、app-messaging 60、message-surface 55、outline-collapse 52。

**新增待复核 1 条**：workbench-ui-design-2026-11-13.md:165 状态行"步骤 5—7、9 未提交；步骤 8 未实施"——需对 git 历史核实 5—7/9 是否已提交。既有 10 条待复核不变（见 §二批次 C）。

## 六、删除轮 R2 计划（2026-12-19 制定，待批准后执行）

背景：附录 A 只逐份判定过 reviews 的 90 份 **md**；复查时发现 reviews/ 还有 **24 份 evidence JSON** 从未被逐份判定，且其中部分"保留"md 的引用前提已被 D3 删除破坏。R2 以全类型引用扫描重立账。

### R2-A：reviews/ evidence JSON 24 份（全部）

- 事实：全类型孤儿扫描（代码/脚本/测试/CI/md/JSON）——19 份零引用；5 份（u5b/u6a/u6b/u6c/u6f）仅被同组待删 JSON 链式引用，整组删除后引用归零。无目录遍历消费者（`pdf-probe-check.ts` 只走 acceptance/pdf-probe）。
- 处置：**整组删除**（与 60 份 acceptance 孤儿同类：过程证据退出主树，git 历史可回溯）。

### R2-B：reviews/ md 6 份（"保留"前提已失效）

保留理由引用的 acceptance JSON 已随 D3 删除，且受保护 3 JSON 不引用它们（已核）、无其他存活入链（已扫）：

| 文件 | 前提失效点 | 前置动作 |
| --- | --- | --- |
| architecture-a1-implementation-2026-10-25.md | 引用它的 runtime JSON 已删 | 无（结论已由现行架构说明 §7 收口摘要承接） |
| tauri-migration-m1-2026-10-29.md | 引用它的 m1 JSON 已删 | **先迁"未验证@18"**（审计在档注明未迁出）→ 迁 tauri-migration-plan 或 OS 审计 §七 |
| tauri-migration-m2-2026-10-30.md | 引用它的 m2 JSON 已删 | 查未验项并先迁出 |
| web-native-pdf-code-review-2026-10-27.md | 引用它的 baseline JSON 已删 | 无 |
| web-regression-closeout-2026-10-29.md | 引用它的两份 JSON 已删 | 删时改指 web-export-support:53 的链接（标注移出） |
| web-regression-code-review-2026-10-29.md | 引用它的 JSON 已删 | 无 |

### R2-C：typescript-strict-review-2026-10-25.md

ci.md:185 的沿革段落已自含快照数字（76 单元/契约、22 Chromium）与运行边界——吸收实质已完成；删除后该链接改注"随 1.0.0 清理移出主树，git 历史可回溯"。

### R2-D：research/web-persistence-on-unload-questions.md

生命周期指南 §3 表（lifecycle:84）已给出处置意见："将有依据的结果归入持久化说明，未解决问题留一条待办；题单本身不作为最终交付文档长期保留"。吸收动作：local-document-support Q5 行补一条待办指针；题单删除（`docs/research/` 目录随之消失；local-doc:848 链接改注）。

### R2-E：根部 `.README.md.swp`

未跟踪 vim 交换文件，无内容价值，删除。

### 明确不删（R2 复核后维持保留）

pdf-probe 域 3 份（stage-record / windows-build-check / pdf-content-check-decision）、os-compatibility-audit、html-review、image-export-capture-xml、export-pdf-filename-and-export-dialog、native-print-paper-size、third-party-boundary-x（contracts/m0-baseline.json 活引用）、reviews/README 索引、本审计报告（T4 收尾自撤）、acceptance/ 手动清单 7 md、受保护 3 JSON 与 pdf-probe 取证 24 文件。

### 执行顺序与门

R2-A → R2-B（含两项未验项迁出）→ R2-C/D/E → reviews/README 索引行同步 → 死链复扫归零 → `bun run format` + `check:sync` → 单独提交。体量预估：33 项、md 约 110 KB。

### 待批准的判断项

1. R2-B 六份是否照删（tauri-m1/m2 曾是"冻结验收索引"的引用对象，但索引 JSON 已在 D3 删除，链已断）。
2. R2-D 题单：按 lifecycle 意见删，或留到草稿落盘收口后再删。

### 执行记录（2026-12-20）

两项判断项经批准：R2-B 照计划全删；R2-D 按 lifecycle 意见删。已执行：R2-A 24 份 JSON、R2-B 6 份 md（m1 未验项先行迁入OS 兼容审计 §七（原档随 R5 移出主树）：桌面壳与桥接的 Windows release/bundle、跨 OS、远端 CI）、R2-C、R2-D（local-doc Q5 行补待办指针）、R2-E。reviews/ 由 43 文件收敛至 12（10 保留 + 索引 + 本报告）；`docs/research/` 目录消失；reviews/README 索引无需改行（被删档无索引行，已核）。删除后全量死链复扫：真死链 0（余 9 处均为 §五 所列误报/历史路径类）。

## 七、复查二：内容新鲜度（2026-12-20，R2 后）

方法：机械完整性（死链/目录账）主会话自扫——现存 93 份 md、真死链 0（余 9 处误报/历史路径类）；内容新鲜度按域划四格派提取代理（输出域 / 平台消息域 / 工作台编辑器域 / 基建规范域），逐条三分类对代码与 git 核。四域合计 170 条判定（现行 77 / 已过时 69 / 无法核实 24）。代理明细报告在临时目录（会话结束即消失），结论以"文档:行号"沉淀于下。

**已修 34 处（一行类，逐处带代码/提交证据）**：

- 工作台域：workbench-ui-design 状态行与 :173 表行矛盾消除（步骤 5/6/7/9 = b9ea576/d2b9ce0/62e9403/6a45f54 在档）、:141 paperSizes 路径改 engine 包；outline-collapse outlineTree 路径 + 未决项标 CI-26 收口（2f033a1/ec22b6a）；瘦身计划 CI-22（0da1da3）/U15（298b97a）两行标已落
- V0.2.11：头部"尚未实现"、尾部"CI/CD 尚未创建"两处快照加更正注
- 输出域：export plan 头部"尚未修改代码" + §2 表七处（PDF Promise<void> 过时主张 + 六处 `src/core/` 失效路径改现行）；OMML 头部三层时态矛盾归一（O1/O2 已实施、O3 降级、O4/O5 未做）、"O1—O5 均未实施"与"改动尚未提交"两处快照注；文件名契约"不推进F2"时态 + 库外断链路径改注；web-export-support OMML 行
- 平台域：M0 契约四处快照注（静默 PDF 已落地、SDK 路径、受守卫命令 10+1、生产调用链已接线）；tauri-migration-plan 头部 M4 快照；local-doc 头部 M4b 状态更正、crypto 路径；app-messaging §4 待补注（形状已定案）、failures 路径、§3.7 迁入段被 runtime-config 定案的更正；runtime-config log.directory 三说归一（两处）
- 基建域（本轮前半）：lifecycle 台账 8 行标已迁移/已采纳/已瘦身、cm6-vim 行改"已采纳"；layout-layer 事实源反转（常量在代码）+ 六条→七条；engine-extraction 状态三处 + 表结构注记；preview-cache 目录措辞；README 两处

**挂账（深改类，需整节重写或待核，逐条 文档:行号）**：

1. 输出方案 §2 现状列逐行主张（除已注两处）仍按 2026-11-02 基线——整表按现行重写需对照代码一轮。
2. M0 契约 §3 其余"当前"事实停在 00a8ce2 基线；:132/:145 两个"无法核实"项（D1b 运行证据记录未见直接文档）；"瘦身待复核"第 6 节矛盾仍在档。
3. 日志域重复记账：log-base §3.2/§4.2/§6.1/§6.2 与 runtime-config §9.1/§10 六处"真机验收待补"与 OS 审计 §七 同项无互指；RC §9.1 残留已废除字段的验收项"directory 默认与覆盖"。
4. local-doc:32 M3 注记与 §17.2 疑相抵——需对 M3 评审原文核对"M3"所指范围（无法核实）。
5. ci.md 三处"未推送/远端 CI 未执行"历史快照未标时间边界，易误读为现状。
6. ci-incidents 编号疑有洞（速查表 CI-22→CI-24 跳过 CI-23）——需对"编号稳定"承诺核对。
7. 输出方案 :20"尚无启动时统一选择的生产入口"收口状态无法核实（能力文档 §3 两侧并存，缺 D8/M9 收口记录）。
8. workbench-ui-design 步骤 8（输出层 mm/pt 整体审计）无实施记录、有 paperSizes mm 反证——待判。
9. ee:29-36 普查表结构破损（已加注记不重建）；MSG §4.1 补写义务仍在（形状已定案后未回填）。
10. （2026-12-20 自瘦身计划 §9 迁入，随 R3-B 删除）无端到端安全网的两支：U10d「前提已不成立」那张网（应用里没有第二条路撞上它）；U11a「激活失败」（证据是运行器层单测，与"引擎起不来"共用同一派生）——已记录、不假装有。
11. （同上迁入）桌面端手动核一次：跨目录确认只在原生侧有入口、端到端走不到（U14a 修正 `currentDocumentId` 闭包首帧之后，工作台模型 §15.2）。CI-21 挂账由 [ci-incidents CI-21](../ci-incidents.md) 承接（现象/复核/探针覆盖范围全在档），瘦身计划 §9 不再另记。

## 八、删除轮 R3 计划（2026-12-20 制定，待批准后执行）

对象：五份"已完成的计划"——内容全部或近乎全部被现行文档/脚本/提交历史承接，合计约 467 KB。按前置代价分两档。

### R3 本轮（前置小，批准后即执行）

| 对象 | 体量 | 前置 | 删除时同步 |
| --- | --- | --- | --- |
| A. pdf-probe-implementation-plan-2026-11-02.md | 82 KB | 吸收状态残留 1 项：§8「装配缺陷与隔离失败」判读对照表逐条确认与 [Windows 检查说明 §4](../acceptance/windows-build-check-2026-11-03.md)（出问题时按这个顺序查，:418）的承接关系——派核对代理一次完成 | 能力结论 §5 第 2 条与头部关联行、README:95 的实施方案指针改 git 承接；阶段记录指向同改 |
| B. app-layer-slimming-plan-2026-12-05.md | 71 KB | §9 未结项迁移：CI-21 探针挂账与 ci-incidents CI-21 条目互指；两支无 e2e 与桌面手动核两条并入本报告 §七 挂账 | 文内对它的引用（workbench-model 等）随入链清点改指 |
| D. engine-extraction-plan-2026-12-15.md | 34 KB | §6 执行记录独有工程事实（TS7 exports 坑、tsconfig paths 三坑、`@/` 锚点）并入工程最佳实践相应节 | [现行架构说明](../design/architecture-2026-12.md)关联行、lifecycle 行改 git 承接；现行规则由 boundaries 脚本注释承载（脚本即事实源） |

### R4 下轮（需提取+合并，另批执行）

- C. flow-decomposition-and-localization-2026-12-13.md（81 KB）：U1—U7 已收口；规则条目需先归 workbench-model/flows 归属再删。
- E. V0.2.11 总体设计方案（198 KB）：§4.3 的 INV-SYNC-n 与 §8.6 的 INV-IMG-n 是**活不变量**（9 个测试 + App/exportService/inputGate 等多处引用），删除前须把两个不变量清单迁入现行归属文档（workbench-model 或独立不变量节），再按 §4.5.6-4.5.7 原型口径弃读、全文瘦身或删除。

### 执行门

每份删除后入链清点改指 → 全量死链复扫归零 → `bun run format` + `check:sync` → 单独提交。

## 九、R5：reviews 清空 + 未决清单建立（2026-12-20，经批准的收敛目标第一批）

用户目标：交付态下设计 ≤2 份、review 只留未结问题、开发类留必要纪律、完成的测试清单删除。R5 执行 review 半边：

- **新建** [未决与待验清单](../acceptance/open-items-2026-12-20.md)（acceptance/）：四类 43 条（真机 19 / 门槛 6 / 产品决定 3 / 待复核 11 + 守卫复核 1、证据档核查注），逐条带来源；五份验收清单均无回填证据档 ⇒ 全部视为未执行。
- **迁 acceptance**（git mv，链接 18 处重算）：windows-build-check、pdf-probe-stage-record、html-review、image-export-capture-xml、ci-e2e-stability——它们是验收资产不是评审。
- **删除**（未结项已提取，结案内容 git 承接）：os-compatibility-audit、third-party-boundary-x、pdf-content-check-decision、export-pdf-filename-and-export-dialog、native-print-paper-size、reviews/README（格式规范已迁工程最佳实践 §12）。
- **reviews/ 目录只剩本报告**（T4 收尾自撤）；引用面 15 处改指（README 四行、ci.md、window-chrome、plan-template、a-v、stage-record、third-party-boundary、本报告内部路径五处）。
- 死链复扫：真死链 0（余 8 处既有误报/历史路径类）。

## 十、R6 系列：全库收敛计划（2026-12-20 制定，经用户两次修正）

用户目标：交付态文档大幅减少——设计合并为 2-3 份、review 只留未结问题（R5 已做）、开发类留必要纪律、完成的测试清单删除。**方法次序（用户修正）：先删除无效/过时/冗余内容（覆盖所有目录）， survivors 变小后再提取有效内容合并成册**——不先提取。

### 删除轮一（R6a）：design 整档删除（无效/过时/已完成，判据来自前五轮复核）

候选：web-export-support（历史范围支持表，未结项已在未决清单）、docx-omml（O1/O2 已实施、O3 降级、O4/O5 未决已在架构 §8 与 word-wps 清单）、third-party-boundary-replacement-plan（F/P/C/X 全部收口）、app-layer-slimming 设计思路（§8 自记"做完了"）、document-info-layer（被工作台模型/文档状态取代，待核）、preview-placement-race（排查记录，待核）、measure-not-replicate（原则已入设计原则/测量层，待核重复度）、window-chrome（2026-12-17 新档，状态待核）。

### 删除轮二（R6b）：纪律归位 + 大档就地修剪（2026-12-20 用户补充：纪律类归 CLAUDE.md / AGENTS.md）

**纪律归位（R6b-1，单独提交）**——用户原则：通用开发约定不属于本应用的文档内容，归 CLAUDE.md（会话纪律，已载多数）与 AGENTS.md（协作入口）：
- `working-practices.md` 全部（分析/分派/等待/一致性/验证/评审问题集 §12/关键代码描述 §10/import 实录 §6.1）→ AGENTS.md
- `analysis-and-verification.md`：通用方法论（§2 排错、§3 审查、§4.5 用例形状）→ AGENTS.md；**项目验证配置**（§4 档位表与 lane 命令）→ ci.md
- `plan-template` / `closure-checklist` / `documentation-lifecycle` 的纪律骨架 → AGENTS.md；`ci-script-model` / `workflow-lint` → ci.md；`shared-operations-inventory` 按清单性质判别
- 两份原档删除；CLAUDE.md 文档索引行与全仓引用面同步改指

**大档就地修剪（R6b-2，单独提交）**：local-document-support（288KB：流水/重复决策删除，规则与 §17 保留）、export-outputs（历史区）、log-base（LS 历史）、tauri-migration-plan（阶段流水）、outline-collapse / workbench-ui-design（已收口步骤节）。

### 删除轮三（R6c）：残余清点

acceptance（完成清单——当前五份全未执行、无可删）、contracts 判别、根文档、引用面总清账。

### 合并轮（R7，删除轮完成后）

存活有效内容提取合并为 2-3 份设计文档（架构说明含不变量总索引；分册方案届时按 survivors 实况定）；cm6-vim 保留至迁移收口。R8：T4 审计自撤。

### 契约 JSON 终态（2026-12-20 用户决定，批次 C 口径的收尾）

批次 C 曾定"设计类契约内容迁入设计文档、JSON 留骨架"；用户终态指示：**有效的设计类契约内容归入设计册后，JSON 文档删除**。执行约束——三类 JSON 的机器消费面必须同步改造，否则门禁/测试红：

- **C 类 22 份**（design/contracts/ 骨架）：`check-contracts` 双目录扫描消费其 `requirements[].id`——删 JSON 须把该门改为读设计册的不变量表（或内联进校验器），并保持 `check:gate-parity` 绿。
- **B 类 4 份**（export-artifacts、m0-baseline 等）：validator 直接读文件——删前先改校验器（期望值内联）或保留为机器输入并在清单标注"机器输入非设计文档"。
- **A 类 parity 对账**（paper-sizes、layout-readings 等）：测试两侧深相等消费——删 JSON 时把期望值内联进测试体。
- 受保护 3 份冻结证据与 pdf-probe 取证 meta（`scripts/pdf-probe-check.ts` 消费）**不动**。

归属：此改造随 R7 合并轮同批做（改门禁 + 改测试 + 删 JSON + gate-parity 验证），不单独开轮。

### 删除轮一执行记录（2026-12-20，R6a）

七份整档删除（97 KB，判据见上节，逐份核实）：web-export-support（历史范围支持表，未结项已在未决清单）、docx-omml（O1/O2 已实施、余项在架构 §8 与 word-wps 清单）、third-party-boundary-replacement-plan（F/P/C/X 全收口）、app-layer-slimming 设计思路（§8 自记完成）、document-info-layer（三期计划已由 U15 执行，被工作台模型/文档状态取代）、preview-placement-race（细则已随 §4.3.9 迁工作台模型 §16.10，余为排查叙事）、measure-not-replicate（原则本体在设计原则 §1.11 与测量层）。window-chrome（2026-12-17 现行）核实后**保留**。入链中和 20 处；死链复扫真死链 0（余 6 处既有误报类）。md 总量 88→76。

### 执行记录（2026-12-20）

范围经批准：A+D+B 本轮，C/E 排 R4。已执行：

- **A**（探针实施方案 82 KB）：前置判读表核对发现 6 行中 4 行未承接、1 行部分——5 行判读已增补进[Windows 检查说明 §4](../acceptance/windows-build-check-2026-11-03.md)排查表（行内注明迁入来源）；[探针能力结论](../design/output-delivery-observability-2026-12-20.md) §5 第 2 条疑点随之收口。已删。
- **D**（引擎抽取方案 34 KB）：7 条独有工程事实（TS7 exports 坑、tsconfig paths 覆盖、`@/` 锚点、门面聚合的受限图/mock 代价、AST 改写纪律）已并入工程最佳实践 §6.1（现居 AGENTS.md「一、§6.1」，原档 git 历史可回溯）（去重核过脚本注释）；现行规则由 boundaries 脚本承载。已删。
- **B**（瘦身实施计划 71 KB）：§9 未结项迁移完成——CI-21 由[故障档案 CI-21](../ci-incidents.md) 承接（现象/复核全在档）；无 e2e 两支与桌面手动核并入本报告 §七 第 10/11 条。已删。
- 入链中和 25 处（README 三行改指现行归属；lifecycle impl-plan 行标已迁移）；复扫仅剩 lifecycle 处置记录（反引号提及，有意保留）。三份合计 187 KB。
- **R4 待批**：flow-decomposition（81 KB，规则先归 workbench-model/flows）与 V0.2.11（198 KB，INV-SYNC/INV-IMG 活不变量定义先搬家——9 测试 + 多处源码引用）。

### 执行记录（2026-12-20，R4）

范围经批准后执行，两份合计 279 KB：

- **flow-decomposition**（81 KB）：测试方法论（用例形状三条职责、契约一处存放、命名位置规则、失败归属到层、INV-TEST-1..7 逐字、"明确不做"三条、漂移触发条件）迁入分析与验证规范 §4.5（现居 AGENTS.md「二、§4.5」，原档 git 历史可回溯）；check-contracts.ts:19 出处注释改指新家；README 收录行改指。四条未决项核实均有现行承接（M5-b4→local-doc §17.3、A3 真机→native-print-paper-size、日志目录真机→OS 审计 §七、OS 遗留→OS 审计）；约 20 处测试/夹具"出处"注释按历史溯源保留（git 可回溯）。已删。
- **V0.2.11**（198 KB）：INV-SYNC 1—20 + §4.3 十一段规则 → [册A A3.13 视图同步](../design/workbench-and-document-2026-12-20.md)（四份配套文档与 ci-incidents:399 引用同改）；INV-IMG 1—12 → [统一输出方案 §11](../design/output-delivery-observability-2026-12-20.md)（IMG-1/5 注细则指针防双事实源，IMG-3/11 补对号说明；working-practices:167 落点同改）；§4.5.6a → [册A A6·测量层 §10](../design/workbench-and-document-2026-12-20.md)（与 workbench-ui-design 互指分工）；§8.2 文件名复查义务挪入 export-pdf-filename review；前瞻未决项（MathJax M1—M4 并 D03、H2—H4 并出处、五项实验边界声明、P0 确认项）收现行架构说明 §8。已删。
- 入链清零：15 处存活引用全部改指（README:73 滚动同步行与 README 两行、closure-checklist:45、lifecycle 两行、review 两处、四份配套设计文档）；复扫仅剩 lifecycle 处置记录（反引号提及，有意保留）。docs/design/ 从 56 份收敛到 54 份。

### 执行记录（2026-12-20，R6b-1 纪律归位）

两份合并由子代理完成并互查去重（AGENTS.md 合并代理确认 a-v §6 全量触发条件随节落位）；主会话做改指、删除与清账。

- **迁移**：working-practices 全部 → AGENTS.md「一、通用做法」（含 §6.1 import 实录、§10 关键代码描述、§12 评审问题集）；analysis-and-verification 通用方法论 → AGENTS.md「二、分析与验证」（档位表与 lane 命令随 §4 迁 ci.md）；plan-template →「三、计划骨架」；closure-checklist →「四、收口清单」；documentation-lifecycle 纪律骨架 →「五、文档生命周期纪律」；shared-operations P0 三项 →「六、通用操作 P0 注意」；ci-script-model 与 workflow-lint → docs/ci.md 三节（验证档位与 lane 配置 / CI 脚本的分段模型 / 工作流自身的门）。AGENTS.md 22 → 869 行，ci.md 185 → 540 行。
- **删除**：8 份 development 档（working-practices 278、analysis-and-verification 303、plan-template 153、closure-checklist 110、documentation-lifecycle 179、ci-script-model 175、workflow-lint 119、shared-operations 86 行，合计 1403 行）；docs/development/ 仅剩 rust-feature-criteria.md（R6c 候选）。
- **改指**：CLAUDE.md 文档索引 4 行（§8.6 INV-IMG 落点同步改指统一输出方案 §11）；docs/README.md 10 行；根 README 3 行；AGENTS.md 4 处活链接改指 ci.md 对应节；ci.md 3 个节标题去原档路径。
- **中性化**：23 处链接改「（随 1.0.0 清理移出主树，git 历史可回溯）」（CHANGELOG 1、ci-incidents 8、设计档 9、rust-feature-criteria 4）；本报告历史记录区 4 处死链同日修。
- **复扫**：sweep 仅剩 AGENTS.md 6 处反引号来源标注（迁自 xxx（2026-12-20 并入，原档随之删除），非链接，有意保留）；死链扫描剩 6 处已知伪报（Apple URL 截断 2、示例路径 3、字面 url 1），与删前一致。
- **档数**：doc-audit 口径全仓 68 份 md。

### 执行记录（2026-12-20，R6b-2 大档就地修剪）

六档由六个子代理逐档分类（互不重叠、每档一个格子；export-outputs 分类超时由主会话自核），主会话按区间断言统一应用（每区间删前核标题行匹配，不匹配即跳过），删后行内手术清残留。

- **local-document-support** 1169→921 行：§16 修订记录整删（199 行流水与已收敛裁剪候选，AGENTS.md:215 已声明 git 可回溯）；§17.2/§17.3 尾部压缩留待验/未决/纪律行（m5-b4 回写锚点 §17.2 存活）；§1–§15 与 §17 主干全保。文内 4 处 §16 引用清除。
- **tauri-migration-plan** 274→149 行：Q6—Q44 重复节 §11–§23 与瘦身待复核整删（权威在输出方案 §4.2/§8.1 与 M0 契约 §3.12–14，删前逐条核过自指）；§9 衔接节删（D/M 对照权威在输出方案 §8.2）；标题块/§2/§4.1/§4.5/§8/§10 压缩；§5/§6 行内手术（M2 时点流水半句删、阶段完成枚举压成一句）；头部会话流水句删。§7 M9 行的 ✓（2026-11-05 证据）与头部旧快照的相抵已由头部 2026-12-20 复查注记承载，不删行。
- **outline-collapse** 521→327 行：§1 现场事实、§8 改动落点、§9 验收条目、§11 结构迁移步骤、§12 实施流水、§14 修订史整删；§4 过程记录行删。义务清偿：§3.1 落点改 `engine/src/parse/outlineTree.ts`；§3.7 改指文末 INV-OUTLINE 契约节；§6.1.3 的 §11 指针改写；标题状态句去 §11/§12 死引用。CI-26 已在故障档案记账。
- **log-base-plan** 346→310 行：§6 执行约定与 §6.2 LS1–LS3 实施记录整删（活规则在 §4.2/§5；rust-module-organization-plan:7 只引已完成事实，不指向删节）；标题块/§4.1/§6.1/§9 压缩；2 处指向已移出主树文档的短语删。INV-LOG-1..7、类别词表、通道与取信规则全保。
- **workbench-ui-design** 201→151 行：§8 验收清单复述与 §9 实施步骤整删；2026-12-17 状态栏增补（代码与 e2e 引作「§4 增补，2026-12-17」）迁入 §4 尾兑现引用；标题块合并来历删。§1–§7 行为规格全保（design-principles:172/181、layout-layer:327/333 互指落保留节）。
- **export-outputs** 312→310 行：本体历史已被 R4/R5 吸收（§8.2 决策溯源 2026-12-19 迁入），仅清 §10 尾两处时点句；§8.2 未决项与 §11 INV-IMG 全保。
- **义务兑现**：workbench-ui-design 步骤 8（输出层 mm/pt 待判）删前先入 open-items 四、12；m1「未验证@18」已由 open-items:36（自 M1 迁入）落账，tauri-migration-plan 尾删不丢项。
- **复扫**：死链 6 处均为已知伪报（与删前一致）；外部小节引用面核清——taurimig/outline/localdoc-§16 零残留，wbui/logbase 存量引用全落保留节。六档合计 2823→2169 行。
**迟到分类（r6b2-expout，转 R6c 输入）**：export-outputs 的分类代理迟到回传，提出更深剪枝——§4.2 探针验证流水压缩（仅留就绪判据 81-83、feature 边界 115/123、权限/身份/拒绝码/命令集 133-143、D0-3 定论 153-155）、§8.1（D1a—D1d 已收口记录）整删、§8.2 头部溯源叙述删、§2:27 过时测试计数删、41 行「拟议契约」与 57-59「当前均待验证」措辞更新。本轮未执行：§8.2 未决项的 Q 编号指针（Q30(a)/Q23/Q10/Q29）与 §4.2 被删段落的对应关系需逐条核悬空后才能动，转 R6c 与引用面总清账同批处理。

### 执行记录（2026-12-20，R6c 残余清点）

- **acceptance（13 份）判别**：五份真机手册（ex-w0/tauri-c-a/tauri-m3/web-unified-save/word-wps）全未执行——它们是待执行的验收载体，保留；其余为活证据档（m5-b4 被 localdoc §17.3 引用、pdf-probe-stage-record 被输出方案/日志基座/能力结论引用、html-review 被 html-capabilities.md 引用、windows-build-check 是平台验证记录）。**无可删**，与计划预判一致。
- **contracts 判别**：html-capabilities.md（H0/H1 契约正文+外来 HTML 规则）与 known-failures.md（fixme 登记簿，现一条待修）为活契约保留；10 份 JSON 的终态（有效设计类契约内容归入设计册后删 JSON + consumer retrofit）按用户决定随 R7 同批处理，本轮不动。
- **rust-feature-criteria.md（128 行）判别**：保留。Rust 侧现行判据（地板与门/expect-allow 边界/新依赖流程），ci-incidents 与 docs/README 引用；§3「已经落地（2026-11-29）」为决策记录非流水。不合并不删除；R7 若设开发册再议。
- **根文档**：README/CHANGELOG/AGENTS/CLAUDE 全活保留；审计工具副产物 dead-links.json（未跟踪）删除。
- **export-outputs 深剪（迟到分类方案执行，带悬空修正）**：312→215 行。§4.2 探针流水压缩（就绪判据 81-83、Q24/Q28/Q30/Q33-Q38 权威行、D0-3 定论保留）；**修正迟到方案的孤儿缺陷：Q30 定义行纳入保留（§8.2 的 Q30(a) 指针需它）**；§8 路线删 D0/D1 行与三段快照叙述（表头行补保留防幸存行孤儿）；§8.1 整删（D1a-D1d 已收口记录）；§8.2 删溯源叙述，承接补写与全部未决项保留；行内手术：§4:41「拟议契约」措辞随 D2 落地更新、Windows 行状态句随 D1 通过更新、§2:27 过时测试计数句删。
- **复扫**：死链 6 处已知伪报不变；Q30 指针与定义配对存活。
