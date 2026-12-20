# 现行架构说明（2026-12）

- **职责**：本仓库现行分层、模块边界、端口与门面、不变量、平台数据分界的唯一架构入口；关键选择理由与未决项的索引。
- **状态**：现行。2026-12-19 自三份原档收敛（架构重构方案 / 技术栈评估 / 实施验收计划，均随 1.0.0 清理移出主树，git 历史可回溯；本文引用标"原档 Ln"）。
- **事实源分级**：分层规则的机器化是 `scripts/check-module-boundaries.ts`（段根与逐 import 判层）；数值类不变量的机器化是各门禁与单测。**本文与脚本冲突时以脚本为准并改本文。**
- **关联正文**：引擎抽取方案（随 1.0.0 清理移出主树，git 历史可回溯）（包化 R3/§6.1）、[册A A3（工作台模型）](workbench-and-document-2026-12-20.md)、[M0 契约](tauri-migration-m0-contract-2026-10-29.md)、[HTML 能力契约](../contracts/html-capabilities.md)、[册A A6 预览缓存](workbench-and-document-2026-12-20.md)、[册A A6 测量层](workbench-and-document-2026-12-20.md)、[输出方案](output-delivery-observability-2026-12-20.md)、[PDF 能力结论](output-delivery-observability-2026-12-20.md)。
- **退出条件**：段根或分层变更时同步本文与边界脚本；§7/§8 各项收口后随批更新。

## 1. 分层模型

引擎包 `@marklflow/engine` 只产候选产物，不直接发布、写文件、触发下载；宿主（`src/`）组装与发布；平台持有副作用。注入方向 **UI → application → 端口 ← 平台实现**（原重构方案 L49/L112/L118；机器化 `scripts/check-module-boundaries.ts:199-493` 逐 import 判层）。

| 层       | 段根                                      | 职责                                                      | 关键禁止                                               |
| -------- | ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| 引擎纯层 | `engine/src/{model,parse,policy}`         | 纯语义与规则：模型、解析、净化策略/诊断契约               | 禁读 window（domGlobals 检查只管 pure 层）；npm 白名单 |
| 引擎层   | `engine/src/{render,export,storage}`      | 渲染、导出、存储适配；DOM 全局是声明给宿主的要求          | 不知道应用；只经门面可达（deep import 一律红）         |
| 应用层   | `src/application/*`（14 根，见 §2）       | 任务编排、会话、缓存端口、命令与流程                      | 纯根不引 React、不碰 DOM                               |
| 平台层   | `src/platform/{web,tauri}` + `src/styles` | 端口实现与宿主原语；`@tauri-apps` 只许在 `platform/tauri` | 应用层不直碰 `console`/原生 API                        |
| 表现层   | `src/components` + `src/presentation`     | React 视图；只消费应用服务与任务状态                      | 不直调引擎、不做平台判断（`isTauri()` 封装在组合根）   |

调度与交付的两条独立轴：**前后台各一个 Worker、每角色最多 1 活跃、各自串行**（原重构方案 L209；`src/application/tasks/roleQueue.ts`、`roleScheduler.ts`、`roleExecutor.ts`、`dualWorkerPolicy.ts`）；**导出独立于角色队列**——ExportService 持单一 busy 与冻结输入，切换文档不取消，预览 DOM 不作权威输入（L213/237-239；`src/application/exports/exportService.ts`）。

## 2. 模块地图（以边界脚本段根为准）

旧方案的目标模块表已被 2026-12 的引擎包化与工作台模型取代；本表按 `scripts/check-module-boundaries.ts` 现行段根（其常量注释即"为什么"）列应用层 14 根 + 2 消息根：

| 根                                             | 职责                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `application/tasks`                            | 角色队列与任务治理（双串行 Worker 策略、预览身份、预算冻结）                               |
| `application/exports`                          | 统一导出入口与文件名预算（单 busy、冻结输入）                                              |
| `application/sync`                             | 同步层（与输入层互不引用，总体设计 §4.3.1）                                                |
| `application/input`                            | 输入门限（纯：只与用户交互、不与组件交互）                                                 |
| `application/messagecategories`                | 共享封闭词表（纯；导出层可用；目标路径无扩展名）                                           |
| `application/limits`                           | 读写上限（纯数据单文件、零 import；2026-12-19 自 engine 迁出；契约 JSON 只是测试对账基准） |
| `application/sessions`                         | 会话（内容、撤销、dirty 判定）                                                             |
| `application/workspace`                        | 工作区（文档列表与切换）                                                                   |
| `application/workbench`                        | 工作台容器（纯状态与转换；工作台模型 §11）                                                 |
| `application/flows`                            | 流程运行器（纯编排；§13.1）                                                                |
| `application/drafts`                           | 草稿落盘器（纯排队与落盘）                                                                 |
| `application/commands`                         | 命令层＝入口＋步骤（应用层最上面；**只有 App 引它**，反向一条不许；`INV-WB-19`）           |
| `application/layout`                           | 测量层上半：版面读数端口类型与"谁在定"（测量层 §5）                                        |
| `application/previewcache`                     | 缓存端口（同步内存 Map：lookup/invalidate/evict，`memoryPreviewCache.ts:52,101,111`）      |
| `application/messages` / `application/notices` | 消息构造与通知（命令层可引的三模块之二）                                                   |

逐根的允许/禁止依赖以脚本为准；验收目录 E01—E12 是现行验收索引（原实施验收 L161-174；现行契约挂 `docs/README.md:44-50`）。

## 3. 端口与门面

- **引擎门面族**：逻辑上一个门面契约，物理上是聚合 `index` + 五个子门面；绕开包名直捣 `engine/src` 的 deep import 一律红（`check-module-boundaries.ts:14-16,97-106`）。
- **统一导出入口**：各格式同入口（`src/application/exports/exportService.ts`、`exportFile.ts`）；平台组合根 `platform/web/exportService.ts` 与 `platform/tauri/exportService.ts` 各自注入交付端口。
- **Worker 适配**：`src/workers/markdownWorker.ts` 由 `src/platform/web/markdownWorkerAdapter.ts:25` 创建；适配器管 Worker/回调归属（原重构方案 §8 资源归属表）。
- **文件名契约**：系统保存驱动只接建议名、不保证默认采用（[命名契约](export-filename-contract-2026-10-29.md)；三案 2026-12-12 结案记录见 reviews `export-pdf-filename-and-export-dialog-2026-12-12.md`）。
- **读写上限**：`src/application/limits.ts`（导入 52_428_800、原生写 104_857_600）。
- **消息边界**：净化的纯规则/诊断契约与 DOM 净化实现分离，不用模拟 window 掩盖依赖（原重构方案 L118；`engine/src/policy/`）。

## 4. 不变量索引

| 编号 | 不变量                                                                                                                          | 代码锚点                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| AR01 | 依赖方向可检查：逐 import 判层，段链匹配、路径小写                                                                              | `scripts/check-module-boundaries.ts:199-493`                                                        |
| AR02 | HTML 是内容唯一映射与格式转换唯一输出源；禁截图 PDF/整页栅格化后备                                                              | `docs/contracts/html-capabilities.md`；`engine/src/model/exportHtml.ts:31/47`                       |
| AR03 | 资产限制：单图 10MB、合计 25MB、最多 128 项、HTML 输入 50MiB                                                                    | `engine/src/export/documentAssets.ts:9-10,64`                                                       |
| AR04 | 阶段期限：资源 15s、引擎 20s、分页 60s；A4 预览/导出总量 120s                                                                   | `engine/src/model/runtimeBudget.ts:14-18`                                                           |
| AR05 | 缓存键 (documentId, previewKind, mdHash, renderConfigVersion)；半成品不入库；activationEpoch 不作有效性条件（全仓零命中）       | `src/application/previewCache/memoryPreviewCache.ts:52`、`src/application/tasks/previewIdentity.ts` |
| AR06 | 前后台各一 Worker、每角色 ≤1 活跃、后台按文档/模式合并 FIFO、统一切换作废/恢复                                                  | `src/application/tasks/roleQueue.ts`、`dualWorkerPolicy.ts`                                         |
| AR07 | 导出单 busy、冻结输入、切换不取消；不自动重试任务或交付                                                                         | `src/application/exports/exportService.ts`                                                          |
| AR08 | 会话 dirty ＝ document.revision 与 savedRevision 比较；导出不更新 savedRevision                                                 | `src/application/sessions/documentSessions.ts`                                                      |
| AR09 | 语义树存 nodeId/sourceRange；产物保留 data-node-id 与行范围映射，不退回全文百分比同步                                           | `engine/src/parse/markdown.ts`、`markdownSummary.ts`                                                |
| AR10 | 纯模型模块禁读 window；净化规则与 DOM 实现分离                                                                                  | `engine/src/policy/`；边界脚本 domGlobals 检查                                                      |
| AR11 | 采纳六门槛（无新增 P0/P1 缺陷、类型契约不退化、普通 HTTP 与离线可交付、资源/恢复/取消清楚、实测收益覆盖成本、用户不另装运行库） | 制度性原则（原栈评估 L121）                                                                         |
| AR12 | 输出默认 HEX/RGB；OKLCH 不作输出前提                                                                                            | `package.json:48` check:palette                                                                     |
| AR13 | 资源归属：会话管内容/撤销、任务管本次输入与计时器、适配器管 Worker/回调、缓存管产物、视图管监听器                               | 原重构方案 §8；分层一致                                                                             |

## 5. 平台数据分界

- **Web 路径**：浏览器原生输出；不生成 PDF 字节、不封装 Chromium、不采用 Puppeteer（原栈评估 L5/L169；依赖面无 puppeteer/jspdf/svg2pdf）。
- **Tauri 路径**：Windows 静默 PDF **已实施**——WebView2 COM `PrintToPdf` 随生产构建（`src-tauri/Cargo.toml:20-27`，webview2-com =0.39.1；M9 六轮取证见 [PDF 能力结论](output-delivery-observability-2026-12-20.md) §1.6）；macOS/Linux 未验（Cargo.toml:33-34 仅有 libc）。
- **写边界**：原生写字节上限 104_857_600（`src/application/limits.ts:21`）；仅实际提交完成才报 saved。
- **数据分界原则**：json/toml 作为配置可跨端共享；contracts JSON 是测试对账基准，不是运行输入（A 类常量化后交付零契约 import）；rust/ts 内容与数据分界按 M0 契约。
- **存储后端决策延后**：先修数据契约与恢复流程，不为 Tauri 先引 SQLite/ORM（原栈评估 L107/L111）。

## 6. 技术栈与关键选择理由

| 栈        | 版本/位置                                                          | 取舍理由（原档依据）                       |
| --------- | ------------------------------------------------------------------ | ------------------------------------------ |
| 构建/运行 | Bun 全脚本；浏览器不依赖用户装 Bun                                 | 原 L29                                     |
| 构建/类型 | Vite 8.3.5、TS 7.0.2、四套 tsconfig（主/worker/tools/integration） | 类型环境按浏览器/Worker/构建划分（原 L30） |
| UI        | React 19、Tailwind 4.3.3、radix-ui、lucide-react                   | 原 L31                                     |
| 解析      | unified 11.0.5 / remark-parse 11.0.0（已入 engine 包）             | 解析只留纯语义节点（原 L33）               |
| 校验      | zod 4.6.7（任务消息/外部输入/持久化版本边界）                      | 原 L34                                     |
| 净化/CSS  | DOMPurify 3.4.17、css-tree 3.2.1                                   | 原 L35                                     |
| 公式      | MathJax **3.2.2 锁版**                                             | 4.x 升级另作验证（原 L36；§8 D03）         |
| 图        | mermaid ^12.2.0                                                    | DOM 执行器适配（原 L37）                   |
| 分页      | Paged.js **0.4.3 锁版**（对照基线）                                | 替换取决于对照实验（原 L39；§8 D02）       |
| DOCX      | docx ^9.14.0（实装 9.15.0）；OMML 原生公式已落地                   | `engine/src/export/mathmlToOoml.ts:1`      |
| 散列      | hash.js 1.1.7（SHA-256/随机标识；须保普通 HTTP 回退）              | → @noble/hashes 对比未执行（原 L45）       |
| 原生      | webview2-com、windows、sha2、tracing 三件、tempfile、toml、uuid    | `src-tauri/Cargo.toml:20-62`               |
| 测试      | playwright 1.64.1、vitest 5.0.5、oxlint/oxfmt                      | 门禁链 `package.json:17,22`                |

**关键裁决**（不封装 Chromium、不 Puppeteer、Paged.js 保留、jsPDF/svg2pdf 不推进、两个串行 Worker + 共享 DOM 入口 + 同步内存 Map 足够、不新增任务/缓存/调度/状态机框架）的原档依据见上；**候选＝待测**的唯一裁决口径是 AR11 六门槛 + 决策记录八要素（问题/基线/候选/同条件结果/降级/许可/理由/回滚，原栈评估 L125）。

## 7. 阶段收口摘要（一次，不展开）

草案6 各阶段（R0—R5 引擎/调度、U3—U6 工作台与双 Worker、P1—P5 产品化、V1/V2 视图）已于 2026-10 底完成并经逐轮审查；逐轮证据原在 reviews/architecture-\*-implementation-\*.md，随 1.0.0 清理删除（git 历史承接）。此后的事实链：旧 TaskSupervisor/TaskQueue 独立入口已删（R0）⇒ 旧 AC01—AC42 验收编号由 E01—E12 取代（原档自声明）⇒ OMML 原生公式落地 ⇒ PDF 文件名与对话框三案 2026-12-12 结案 ⇒ EX-T 静默 PDF 由探针路线实施（D0/D1 → D7-1 → M9 生产接入）。历史基线哈希与测试计数不复用为现行证据；现行门禁是六条 lane（[CI 说明](../ci.md)）。

## 8. 未决项（另列）

| 项目                                                                                                  | 出处                                           | 承接/现状                                                                                               |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| EX-W0 系统证据（其余项）                                                                              | 原实施验收 L3/L304                             | [手动清单](../acceptance/ex-w0-native-manual-checklist-2026-11-01.md)；文件名三条已结案，其余未收口     |
| EX-W3 完整验收/发布（EX-T0 依赖完整 EX-W3）                                                           | 原实施验收 L292/L310                           | web-export-support（随 1.0.0 清理移出主树，git 历史可回溯） 为历史范围支持表，仍开放                    |
| OMML O3—O5 完成度 + Word/WPS 阅读器验收                                                               | 原实施验收 L211                                | [手动清单](../acceptance/word-wps-native-formula-manual-checklist-2026-11-01.md)承接，完成度未核        |
| 强 DOM 执行隔离 / 独立渲染进程（T2/D05）                                                              | 原重构方案 L310                                | 无承接                                                                                                  |
| 持久化缓存 C1/C2（IndexedDB 适配、关闭重开恢复）                                                      | 原实施验收 L204                                | 无承接——现仅内存缓存；契约见 [册A A6 预览缓存](workbench-and-document-2026-12-20.md)                    |
| PWA / 完整资源离线 / HTTP 应用 / file:// 启动（A0 差距表）                                            | 原栈评估 L127                                  | 无承接；不得从发布门槛删除                                                                              |
| D01 Web 可靠性边界（DOM 硬取消 ⇒ 先调整交付形态）                                                     | 原重构方案 L306                                | 无承接                                                                                                  |
| D02 分页引擎对照（Vivliostyle PoC、AGPL-3.0 许可核对）                                                | 原重构方案 L307                                | 无承接；基线仍 0.4.3                                                                                    |
| D03 MathJax 4.x 升级 / Worker PoC                                                                     | 原重构方案 L308                                | 无承接；3.2.2 锁版仍现行；原总体设计 §7.7 的 M1—M4 阶段表（"首版 P4 后按需推进"）随 R4 移出主树并入本条 |
| D04 编辑器迁移（CodeMirror 6）                                                                        | 原重构方案 L309                                | **活跃**：分支 feat/cm6-editor；[可行性评估](cm6-vim-feasibility-and-cost-2026-11-01.md)                |
| EPUB 导出                                                                                             | 原重构方案 L231                                | 统一入口预留，本轮不实施                                                                                |
| HTML H2—H4 特性后续                                                                                   | 原重构方案 L74；原总体设计 §16.8（随 R4 移出） | [html-capabilities 契约](../contracts/html-capabilities.md)承接，逐项完成度未核                         |
| 性能回归阈值"实施前写入验收配置"                                                                      | 原实施验收 L138                                | 无承接（运行预算数值在 runtimeBudget）                                                                  |
| 压力/堆趋势观察                                                                                       | 原实施验收 L176                                | 观察到泄漏后定向安排                                                                                    |
| 存储后端决策                                                                                          | 原栈评估 L107                                  | 平台端口适配后再定                                                                                      |
| 依赖清理候选：@google/genai、express、dotenv、motion、autoprefixer、esbuild、tsx                      | 原栈评估 L105                                  | 均在 `package.json`，一条未清                                                                           |
| hash.js → @noble/hashes 对比                                                                          | 原栈评估 L103                                  | 未执行                                                                                                  |
| Shiki 4.5.0（Worker 语法一致性与体积对比）                                                            | 原栈评估 L93                                   | 未安装、仍开放                                                                                          |
| Graphviz WASM 条件替换（hpcc-js-wasm）                                                                | 原栈评估 L87                                   | 依赖面无包，仍开放                                                                                      |
| 五项待验证实验：Shiki token/预编译、替换 unified/Tree-sitter、替换分页引擎、content-visibility/虚拟化 | 原总体设计 §7.6（随 R4 移出）                  | **边界声明**：明确不纳入首版承诺；进入正式方案各有条件                                                  |
| P0 前确认项四条：分页引擎样例、目标浏览器与 Word 阅读器版本、离线首次启动、自动下载 PDF               | 原总体设计 §15（随 R4 移出）                   | 实施已大幅发生但逐项结论无记录——收口时逐项判别或确认已答                                                |
