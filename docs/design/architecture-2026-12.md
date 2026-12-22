# 现行架构说明（2026-12）

- **职责**：本仓库现行分层、模块边界、端口与门面、不变量、平台数据分界的唯一架构入口；关键选择理由与未决项的索引。
- **状态**：现行。2026-12-19 自三份原档收敛（架构重构方案 / 技术栈评估 / 实施验收计划，均随 1.0.0 清理移出主树，git 历史可回溯；本文引用标"原档 Ln"）。
- **事实源分级**：分层规则的机器化是 `scripts/check-module-boundaries.ts`（段根与逐 import 判层）；数值类不变量的机器化是各门禁与单测。**本文与脚本冲突时以脚本为准并改本文。**
- **关联正文**：引擎抽取方案（随 1.0.0 清理移出主树，git 历史可回溯）（包化 R3/§6.1）、[册A A3（工作台模型）](workbench-and-document-2026-12-20.md)、[M0 契约](../contracts/tauri-migration-m0-contract-2026-10-29.md)、[HTML 能力契约](../contracts/html-capabilities.md)、[册A A6 预览缓存](workbench-and-document-2026-12-20.md)、[册A A6 测量层](workbench-and-document-2026-12-20.md)、[输出方案](output-delivery-observability-2026-12-20.md)、[PDF 能力结论](output-delivery-observability-2026-12-20.md)。
- **退出条件**：段根或分层变更时同步本文与边界脚本；§7/§8 各项收口后随批更新。

## 1. 分层模型

引擎包 `@marklflow/engine` 只产候选产物，不直接发布、写文件、触发下载；宿主（`src/`）组装与发布；平台持有副作用。注入方向 **UI → application → 端口 ← 平台实现**（原重构方案 L49/L112/L118；机器化 `scripts/check-module-boundaries.ts:199-493` 逐 import 判层）。

| 层       | 段根                                                            | 职责                                                                    | 关键禁止                                                          |
| -------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 引擎纯层 | `engine/src/{model,parse,policy}`                               | 纯语义与规则：模型、解析、净化策略/诊断契约                             | 禁读 window（domGlobals 检查只管 pure 层）；npm 白名单            |
| 引擎层   | `engine/src/{render,export,storage}`                            | 渲染、导出、存储适配；DOM 全局仅限 `ENGINE_DOM_BOUND`（10 项）显式登记  | 不知道应用；只经门面可达（deep import 一律红）；域外禁读 DOM 全局 |
| 应用层   | `src/application/*`（17 根，见 §2）                             | 任务编排、会话、共享渲染编排、主题色系、缓存端口、状态台、命令与流程    | 纯根不引 React、不碰 DOM                                          |
| 平台层   | `src/platform/*.ts` + `src/platform/{web,tauri}` + `src/styles` | 中立端口门面、端口实现与宿主原语；`@tauri-apps` 只许在 `platform/tauri` | 应用层不直碰 `console`/原生 API                                   |
| 表现层   | `src/components` + `src/presentation`                           | React 视图；只消费应用服务与任务状态                                    | 不直调引擎、不做平台判断（`isTauri()` 封装在组合根）              |

调度与交付的两条独立轴：**前后台各一个 Worker、每角色最多 1 活跃、各自串行**（原重构方案 L209；`src/application/tasks/roleQueue.ts`、`roleScheduler.ts`、`roleExecutor.ts`、`dualWorkerPolicy.ts`）；**导出独立于角色队列**——ExportService 持单一 busy 与冻结输入，切换文档不取消，预览 DOM 不作权威输入（L213/237-239；`src/application/exports/exportService.ts`）。

## 2. 模块地图（以边界脚本段根为准）

旧方案的目标模块表已被 2026-12 的引擎包化与工作台模型取代；本表按 `scripts/check-module-boundaries.ts` 现行段根（其常量注释即"为什么"）列应用层 17 根 + 2 消息根：

| 根                                             | 职责                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `application/tasks`                            | 角色队列与任务治理（双串行 Worker 策略、预览身份、预算冻结）                                  |
| `application/exports`                          | 统一导出入口与文件名预算（单 busy、冻结输入）                                                 |
| `application/sync`                             | 同步层（与输入层互不引用，总体设计 §4.3.1）                                                   |
| `application/input`                            | 输入门限（纯：只与用户交互、不与组件交互）                                                    |
| `application/messagecategories`                | 共享封闭词表（纯；导出层可用；目标路径无扩展名）                                              |
| `application/limits`                           | 读写上限（纯数据单文件、零 import；2026-12-19 自 engine 迁出；契约 JSON 只是测试对账基准）    |
| `application/sessions`                         | 会话（内容、撤销、dirty 判定）                                                                |
| `application/workspace`                        | 工作区（文档列表与切换）                                                                      |
| `application/workbench`                        | 工作台容器（纯状态与转换；工作台模型 §11）                                                    |
| `application/flows`                            | 流程运行器（纯编排；§13.1）                                                                   |
| `application/drafts`                           | 草稿落盘器（纯排队与落盘）                                                                    |
| `application/commands`                         | 命令层＝入口＋步骤（应用层最上面；**只有 App 引它**，反向一条不许；`INV-WB-19`）              |
| `application/layout`                           | 测量层上半：版面读数端口类型与"谁在定"（测量层 §5）                                           |
| `application/previewcache`                     | 缓存端口（同步内存 Map：lookup/invalidate/evict，`memoryPreviewCache.ts:52,101,111`）         |
| `application/rendering`                        | 共享渲染编排层（平台无关的 `PreviewRuntime`、`PreviewWorkerRuntime`、`PreviewRendererPort`）  |
| `application/status`                           | 状态显示台纯模型与通道投影（`StatusBoard` 与各领域 contributor，不碰 DOM/React）              |
| `application/theme`                            | 工作界面主题纯模型、独立深/浅色系表与注册表（§8G T1，与预览文档纸面严格正交，不碰 DOM/React） |
| `application/messages` / `application/notices` | 消息构造与通知（命令层可引的三模块之二）                                                      |

逐根的允许/禁止依赖以脚本为准；验收目录 E01—E12 是现行验收索引（原实施验收 L161-174；现行契约挂 `docs/README.md:44-50`）。

## 3. 端口与门面

- **引擎门面族**：逻辑上一个门面契约，物理上是聚合 `index` + 五个子门面；绕开包名直捣 `engine/src` 的 deep import 一律红（`check-module-boundaries.ts:14-16,97-106`）。
- **统一导出入口**：各格式经插件注册表同入口（`src/application/exports/exportService.ts`、`plugin.ts`、`plugins/*`、`exportDialog.ts`、`exportFile.ts`）；共享平台装配 `src/platform/exportPlugins.ts` 与中立会话入口 `src/platform/exportService.ts` 统一封装五大内置插件，Web（`platform/web/exportService.ts`）与原生（`platform/tauri/exportService.ts`）组合根仅注入 `selectSave`/`deliverPdf`/`generateImage` 交付原语（§8F E1–E4）。
- **共享渲染入口**：平台无关的预览运行时与渲染端口在 `src/application/rendering/`；共享引擎渲染管线与宿主端口装配在 `src/platform/rendering.ts`、`src/platform/enginePorts.ts` 与 `src/platform/workspaceResourceSets.ts`，Web（`platform/web/workbenchPreviewRuntime.ts`）与原生（`platform/tauri/rendering.ts`）共用同一份渲染管线与编排壳。
- **Worker 适配**：`src/workers/markdownWorker.ts` 由 `src/platform/web/markdownWorkerAdapter.ts:25` 创建；适配器管 Worker/回调归属（原重构方案 §8 资源归属表）。
- **文件名契约**：系统保存驱动只接建议名、不保证默认采用（[命名契约](../contracts/export-filename-contract-2026-10-29.md)；三案 2026-12-12 结案记录见 reviews `export-pdf-filename-and-export-dialog-2026-12-12.md`）。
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

来源：册A/册B 册头编号纪律段、docs/contracts/ 契约区与 AGENTS.md（INV-TEST）；收口过程记录随 git 历史可回溯（收口审计 2026-12-20 退役）。

### 4A 不变量总索引（全仓 INV-* 族）

AR01—AR13 是架构级约定（见上表），无代码按号引用，机器化在边界脚本与各门禁（上表各行"代码锚点"列）。`INV-*` 族是领域规则的编号事实，定义在各册与契约档，代码按号引用；全仓族一览：

| 族                                                                                               | 编号范围                                                | 定义源                                                                                           | 引用方式                                                                                       |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| INV-WB                                                                                           | 1..21                                                   | 册A A3（工作台模型）                                                                             | 代码按号引用（如 INV-WB-19 命令层唯一入口；INV-WB-10 版面读数门禁 `check-layout-readings.ts`） |
| INV-SYNC（判定十条）                                                                             | 1..10                                                   | 册A A3.12（状态判定）                                                                            | 代码按号引用；与验收族同前缀，引用时注明"判定/验收"                                            |
| INV-SYNC（验收二十条）                                                                           | 1..20                                                   | 册A A3.13（视图同步唯一事实源）                                                                  | 同上；测试锚点见 A3.13 族表                                                                    |
| INV-OUTLINE                                                                                      | 1..8                                                    | 册A A5 契约节（"A4 契约：大纲"）                                                                 | 族表逐条带测试锚点（`tests/unit/outline-state.test.ts` 等）                                    |
| INV-CHROME                                                                                       | 1..5                                                    | 册A A6 外框                                                                                      | 族表带检查与用例锚点                                                                           |
| INV-PREVIEW                                                                                      | 1..8                                                    | 册A A6 预览契约（摆放）                                                                          | `tests/unit/preview-restoration.test.ts`、`tests/e2e/workbench-source-scroll.spec.ts`          |
| INV-PCACHE                                                                                       | 1..7                                                    | 册A A6 预览契约（缓存）                                                                          | 族表带锚点                                                                                     |
| INV-EDIT / INV-TB / INV-SELECT / INV-BOX                                                         | 1..3 / 1..2 / 1 / 1..8                                  | 册A A1（编辑器）                                                                                 | 族表逐条带测试锚点（如 INV-EDIT-1 撤销键）                                                     |
| INV-SESSION / INV-SAVEUI / INV-SAVE / INV-DRAFT / INV-CLOSE / INV-STORE / INV-IMPORT / INV-THEME | 1..5 / 1..10 / 1..13 / 1..8 / 1..6 / 1..8 / 1..8 / 1..4 | 册A A2（会话与保存契约族）                                                                       | 代码按号引用；族表逐条带测试锚点                                                               |
| INV-IMG                                                                                          | 1..12                                                   | 册B B1 §11（2026-12-20 自总体设计 V0.2.11 §8.6 迁入；图片导出唯一事实源）                        | 代码锚点随族表（`options.imageQuality`、`AVIF_SPEED`、`resolveFormat` 等）                     |
| INV-PAGE                                                                                         | 1..5                                                    | 册B B2 §1 契约表                                                                                 | 契约表；按号见册B B2                                                                           |
| INV-QUALITY                                                                                      | 1..5                                                    | 册B B2 §2 契约表                                                                                 | 滑块交互细则；`options.imageQuality`                                                           |
| INV-LOG                                                                                          | 1..7                                                    | 册B B5 §5.2.3                                                                                    | 代码按号引用（表带字段锚点）                                                                   |
| INV-LOGDIR                                                                                       | 1..5                                                    | 册B B5 文末契约节                                                                                | 契约规则清单（自 contracts/ 迁入）                                                             |
| INV-NOTIFY                                                                                       | 1..2                                                    | 册B B4.5 契约节                                                                                  | 门禁 `scripts/check-notify-surface.ts`                                                         |
| INV-HTML                                                                                         | 1..5                                                    | docs/contracts/html-capabilities.md 规则清单                                                     | 契约表（如 INV-HTML-1 URL 白名单）                                                             |
| INV-TEST                                                                                         | 1..7                                                    | AGENTS.md「二、§4.5」（L492-498；迁自《流程分解与失败定位》，编号沿用原文）                      | 用例评审与检查方法按号引用                                                                     |
| INV-NATIVE-1                                                                                     | 1                                                       | 无册内清单；现知唯一引用点在收口审计 :292（已退役，git 历史可回溯；native-failures.json 硬保护） | 门禁 `scripts/check-native-failures.ts`                                                        |
| AR01—AR13                                                                                        | 01..13                                                  | 本档 §4 上表                                                                                     | 无代码按号引用；机器化在边界脚本与门禁                                                         |

INV-SYNC 两族之分：**判定十条**管状态判定、**验收二十条**管视图同步唯一事实源——同前缀不同族，写号须注明。空位号是未迁小节（两册册头同款纪律）。管理规则：**编号稳定不复用 ⇒⇒ 改事实改文字不改号 ⇒⇒ 删掉的事实保留编号并标"已废弃"**。

## 5. 平台数据分界

- **Web 路径**：浏览器原生输出；不生成 PDF 字节、不封装 Chromium、不采用 Puppeteer（原栈评估 L5/L169；依赖面无 puppeteer/jspdf/svg2pdf）。
- **Tauri 路径**：Windows 静默 PDF **已实施**——WebView2 COM `PrintToPdf` 随生产构建（`src-tauri/Cargo.toml:20-27`，webview2-com =0.39.1；M9 六轮取证见 [PDF 能力结论](output-delivery-observability-2026-12-20.md) §1.6）；macOS/Linux 未验（Cargo.toml:33-34 仅有 libc）。
- **写边界**：原生写字节上限 104_857_600（`src/application/limits.ts:21`）；仅实际提交完成才报 saved。
- **数据分界原则**：json/toml 作为配置可跨端共享；contracts JSON 是测试对账基准，不是运行输入（A 类常量化后交付零契约 import）；rust/ts 内容与数据分界按 M0 契约。
- **存储后端决策延后**：先修数据契约与恢复流程，不为 Tauri 先引 SQLite/ORM（原栈评估 L107/L111）。

来源：rust 模块整理方案（活结论已并入本节；收口流水与行数账不迁，源档 git 历史可回溯）。

## 5A 原生侧模块组织

原生侧（`src-tauri/src/`）的组织方案已收口（2026-12-02）：前置 LS1–LS3 与整理各步（N0、N1、F1–F3、L1–L3、X）完成，实施分支 `refactor/rust-module-organization` 并入 `architecture-refactor`，各步实施记录与验证证据在提交历史。本节只保留模块图、归属与行为约束。

### 5A.1 不变约束

整理只动文件布局、不动行为：IPC 命令名称、注册面、参数名与大小写、可选 call_id、返回值、错误码、选择器取消口径与字段序列化不变（不要求前端迁移）；Rust 持有路径与授权、前端只持不透明 key；原文件写回、新目标写入与 PDF 输出语义分离（同目录临时提交、覆盖复核、大小限制、清理顺序不变；提交前复核不是跨进程原子 CAS，不新增此承诺）；日志 schema、字段、限流与队列预算、健康计数、stdout 默认关闭、默认 INFO、执行等待与退出期限不变；仍以冻结 HTML 为导出内容源（不引截图/Chromium/Puppeteer，不升级 MathJax，不替换 Paged.js）；锁持有范围、线程归属、同步/异步方式与 COM 发起/完成等待边界不变。文件迁移会改变日志 at 源定位串、构建标识与代码行号——字段含义与关联关系不变，测试核对新的实际定位、不删定位断言。真实 Windows 日志验收、平台日志目录、发布态日志获取入口仍是未完成项，结构整理不得把它们改成已完成。

### 5A.2 模块图与所有权

```text
src-tauri/src/
  commands.rs          中性命令契约：命令枚举与稳定名称映射
  files/               文件通道
    mod.rs             薄门面：重导出 + 两端共用限额（READ_LIMIT / WRITE_LIMIT）
    access.rs          授权、文件引用、摘要与绑定状态
    io.rs              读取、解码、条件提交与错误映射
    ipc.rs             守卫、受保护命令接线、选择器与拖放
    pdf.rs             打印命令：授权消费、回执、流程调用
  logging/             日志基座
    mod.rs             公开入口与初始化/退出装配
    web.rs             页面载荷、消息词表、准入及限流
    record.rs          字段采集、记录编码与 tracing Layer
    spans.rs           run / command / page_call 关联状态
    sink.rs            队列、写线程、stdout、轮转与保留机制
    health.rs          共享计数与快照
```

依赖与所有权：commands 不依赖 files、logging 或 Tauri 运行实例；files 与 logging 都依赖 commands，业务从 `crate::commands` 取命令分类、不经 logging 取。files 适配层依赖 access/io 与日志公开入口，access/io 不反向依赖 Tauri 命令层；需要共同错误码或状态类型时在 files 内就近共享，不提前建全项目错误框架。守卫一套（`ensure_allowed`、`in_command_span`、`with_command_identity`、`failure_with_limit`、`limit_for`）与失败形状 `NativeFailure` 归 `files/ipc.rs`——它们是 IPC 适配的一部分；`files/pdf.rs` 对 crate 根可见（注册表要在命令自己那层找宏生成的隐藏符号，access 与 io 仍私有），它向 `files/ipc.rs` 要守卫是"专用的向共用的要"、不是循环、守卫只有一份。文件通道那层叫 `ipc.rs` 不叫 `commands.rs`：crate 根已有 `commands.rs`（中性契约），不能两个同名模块干两件事。跨子模块只开放必要的 pub(super)/pub(crate)；全局实例、队列、限流器与 span 表保持原有实例数量及生命周期。

### 5A.3 收口结论（归档 2026-12-02）

- 单例 **8 个**（`HEALTH`、`SENDER`、`RUN_SPAN`、`RUN_SPAN_ID`、`LOG_SPAN`、`EMITTER`、`RUN_ID`、`PROBE_INSTANCES`）——不增不减、生命周期不变、没有重复实例。
- 全 crate 生产代码里，平台 `cfg` **只在** `platform.rs`（5 处）与 `lib.rs` 模块声明（2 处），业务文件零处；打印走 `platform::silent_print`——平台只回答"能不能印"，不回答授权怎么算。
- 三条写路径（通用写、原文件写回、打印）同走 `access.path_for_write`；守卫一处定义、十处调用；错误码与失败形状逐行未变；日志 schema 未动（`SCHEMA_VERSION` 仍为 1）。
- 接口基线：crate 内实际用到的名字一个没变，只有注册表里的 Rust 路径加了模块前缀（`files::ipc::`、`files::pdf::`）；前端与 IPC 契约一个字没变。
- pdf-probe 两形状 × 两目标都有人编：macOS/Linux 走 `cargo test/clippy --all-features`，Windows 走交叉检查夹具 `--features pdf-probe`——没有"没人编的形状"。

### 5A.4 源码解析型检查的两条规则

布局变化时须同步调整检查并保留错误检出能力，不把"移动后找不到"当成没有命令或没有影响：

- `scripts/check-command-admission.ts` **扫全部原生源码**：守卫入口在哪个文件里都行，搬文件不用改它；注册表读 `lib.rs`、枚举读 `commands.rs`（中性契约在 crate 根）；守卫锚点是 `in_command_span(WebCommand::X`——少一条守卫当场报出来。
- `scripts/check-message-vocabulary.ts` 的锚点是**宏名**（`web_error_categories!` / `export_formats!`），从宏调用处解析、不误读定义；缺文件或无法解析时明确失败，不会静默通过。

### 5A.5 暂缓项与退出条件

暂缓项（独立任务，不是本节的隐含后半段）：日志技术栈替换（不含已采用的 tracing-appender）、手写 JSON/记录日期算法替代、阻塞池迁移、文件引用映射回收、跨进程锁协议、日志新功能（不含前置 LS1–LS3）。完成条件：职责归属明确、原有业务/平台接口保持、证据齐备或明确阻塞，不以拆分文件本身宣布成功；每步提交可独立定位，回退以最小相关提交为单位，不以回退顺带丢弃用户改动。

原生侧结构事实以 `src-tauri/src/` 实际代码为准，本节是归属约束不是行数快照。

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

来源：ADR HTML-001（决策已并入本节，源档 git 历史可回溯）。

**HTML-001 决策**（原 ADR HTML-001，随批删除、git 历史可回溯）：H1 采用既定 unified 路线（remark-parse/gfm/math → remark-rehype/raw → 受控 HTML），由解析位置构建源码锚点、统一清理——避免继续在手写正则上叠加 HTML 语法（围栏、公式、分页与链接属性顺序已产生无法可靠组合的边界）；保持 `parseMarkdownToHtml` / `extractOutline` 公开入口兼容。CSS 单独成文件供预览、独立 HTML 与分页共用；先用命名空间宿主，禁止任意作者 CSS/JS；分页用 Paged.js 适配器（既有选型）、不自研增量分页；DOMPurify 管标记，CSS 语法树与 URL 校验独立处理，不将 iframe 隔离扩展为当前任务。回退：本地逐步骤提交可分别回退，schema 导入保持 v1 兼容；不移动 0.9、不推送。样例与实际浏览器验证未通过前不升级支持状态（当前总体 unverified，见册B B3）。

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
| D04 编辑器迁移（CodeMirror 6）                                                                        | 原重构方案 L309                                | **活跃**：分支 feat/cm6-editor；本节 8A                                                                 |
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

本节是全仓未来规划的汇总索引；各条以册内章为事实源，此处只指路不复制规则。

### 8A 编辑器迁移（CodeMirror 6）

事实源：cm6 可行性档 §0（2026-12-18 决定，分支 `feat/cm6-editor`；§1–§8 是当初的可行性讨论、已被 §0 取代，不迁，git 历史可回溯）。对应 §8 表内 D04 行。

| 编号 | 决定                                                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| D1   | Vim 不进首版 ⇒⇒ 迁移完成后再做 ⇒⇒ 工具栏按钮切换，按钮兼作模式指示（NORMAL / INSERT / VISUAL）                                                |
| D2   | 文件设置不进撤销 ⇒⇒ 纸张尺寸、公式模式、图片质量改了就是改了 ⇒⇒ 撤销只管文字                                                                  |
| D3   | 行内样式用 CM6 自带 markdown 解析（lezer）⇒⇒ 另加一组方言对照用例比对 lezer 与引擎 remark 的样式范围 ⇒⇒ 引擎那份仍是唯一权威映射（AR02 不变） |
| D4   | 每个 Tab 保留自己的 `EditorState` ⇒⇒ 共用一个 `EditorView` ⇒⇒ 切 Tab 换状态、关 Tab 释放                                                      |
| D5   | 首版范围：编辑、撤销分组、行号、软换行、中文 IME、搜索替换、围栏代码高亮 ⇒⇒ 行内样式放第二步                                                  |

由决定带出的规则：**文字历史归 CM6**、会话的整份快照历史退役（业务 revision 照样单调递增，一次撤销是一次新修订）；**装饰不改字号与行高**——几何只经 CM6 读，上层仍只经端口拿读数（`INV-WB-10`）；**组合期不重绘**组合中的那段（CM6 自身行为，待实测）；**测量层例外**——CM6 只排视口附近的行，视口外行高是估计值，**视口内的读数是实量的、照常进事实，视口外的读数只用来滚动**，滚到之后重读再定位、不写回事实（迁移时写进《测量层》契约）；接缝是读数端口 `EditorReadings`（`src/application/layout/readings.ts`）。

顺序（每步一个补丁，检查全绿再下一步）：第 0 步（端到端测试对象脱离 textarea 直碰，门禁 `check-e2e-editor.ts`）与第 1 步（编辑命令端口 `EditorCommands`，App 不再持有 textarea ref）**已做（2026-12-18）**；待做：第 2 步试做（WebView2 下中文 IME、大文档与长行、包体、`startup_timing`）、第 3 步替换编辑器（D5 范围）、第 4 步行内样式（D3）、第 5 步 Vim（D1）。

### 8B 预览链路优化（V1/V2）

事实源：预览优化方案（§1 现状描述与 §8 修订记录不迁，git 历史可回溯；V1/V2 工程实施排入下方 **§8H P1**）。

- **V1 减少作废渲染**：在现有预览入口合并内容变更；尾沿静默窗口初试约 300 ms、可调；**IME 组合期间不提交**渲染需求；切换 Tab、流式/A4 或渲染配置立即处理并取消旧计时器；沿用现有角色队列、任务身份和缓存规则。
- **V2 复用一次语法解析**：渲染器内由同一份语法树提取带源码位置的公式，再走既有转换步骤生成 HTML，每次渲染少一次全文解析；语义不等价或端到端收益不足以覆盖复杂度则保留现有路径。
- **产物接收边界**：局部诊断仍可发布（产物完整、净化通过、失败隔离在有明确位置的占位内）；净化或完整性失败、源映射无法对应、A4 分页未完成整份拒收；可展示的诊断不等同于导出成功。
- **启动门槛**：DOT 替换独立评估、块级渲染、通用 WASM 渲染器都以实测瓶颈为启动条件（V1/V2 不依赖它们）；markdown-it 对照须以通过验证的 V2 构建为基线、实测定位出可删工作后才启动（§5 选型表与 §6 对照方案全文见源档）。

### 8C 多平台输出

- macOS/Linux 原生 PDF：Future **F-PDF-Mac**（WKWebView 多页 PDF PoC）与 **F-PDF-Linux**（WebKitGTK PDF 文件输出 PoC），排在当前 Windows/Web 路线收口之后——路线行见册B B1 §4.1 与 §8。
- H2—H4：HTML 能力未实施（0.9 标签不变），契约承接于 `docs/contracts/html-capabilities.md`——§8 表内 H2—H4 行同指此。
- EPUB/PPT 等后续格式：不在本轮范围；仍从冻结 HTML 提取所需结构、不另建绕过 HTML 的内容模型——册B B1 §1；§8 表内 EPUB 行同指此。

### 8D 文档与桌面待办

- **M5-b4 真机写回证据**：桌面端跑一次、六条各留一份证据（e2e 跑不了原生，没有自动证据能替代）——册A A4（里程碑表 M5-b4 行与手动验收摘要）；操作说明 `docs/acceptance/m5-b4-desktop-verification-2026-11-10.md`。
- **outline 搜索大纲（Future）**：册A A5 未迁正文（册头来源注记"按分册分工未吸收"）——设计要点见 git 历史 outline-collapse §13，待排期重立。
- **CM6 迁移的测量层例外挂账**：视口外读数只用于滚动、不写回事实——迁移第 3 步落地时写进《测量层》契约（cm6 档 §0.3；落点册A A6 测量层）。

### 8E 结构性解耦路线（分步实施计划）

继状态显示台解耦（`src/application/status/`）与共享渲染层解耦（`src/application/rendering/` + `src/platform/rendering.ts` + `src/platform/tauri/rendering.ts`）之后，仓库剩余六处跨层/跨端耦合按架构收益排定为 **S1–S6** 六步实施；**每步独立提交并生成一个补丁，静态门禁、相关单测与构建全绿后暂停等待确认，再推进下一步**。

| 批次   | 主题                                                                                   | 现状耦合点                                                                                                                                                                                                                                                                  | 目标边界与端口落点                                                                                                                                                                                                                                                                                                                                                                                                                            | 验收与门禁要求                                                                                                                                                                                                                                                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S1** | 导出弹窗编排与平台路由解耦（**✓ 已落地**）                                             | `ExportModal.tsx`（822 行）原直引 `platform/web/exportService`、`platform/tauri/exportService`、`platform/exportRoot`、`platform/web/diagnostics` 与 `@marklflow/engine`，混杂平台根选择、5 卡 × 10 产物选项状态与 UI 呈现                                                  | 纯层 `src/application/exports/exportDialog.ts` 承接导出目标模型、选项状态、DOCX 同意指纹、原生 PDF 阻断判定与导出结果归类；`src/platform/exportService.ts` 暴露统一的已解析导出会话入口（`defaultExportSession` / `resolveExportSession`）；`ExportModal.tsx` 退回薄展示与交互壳，不再直接感知 Web/Native 两个导出服务                                                                                                                        | `check-module-boundaries.ts` 禁止 `src/components/**` 直引 `platform/web/exportService` 与 `platform/tauri/exportService`；`export-dialog-model.test.ts` 覆盖纯度、5 卡 × 10 产物、`INV-IMG-2`/`INV-IMG-8`、DOCX 预同意与原生 PDF 阻断；既有导出单测全绿                                                                                                         |
| **S2** | 窗口外框（Window Chrome）契约中立化（**✓ 已落地**）                                    | `FrameBar.tsx`、`TopBar.tsx`、`WindowControls.tsx`、`WorkbenchEmpty.tsx`、`useWindowChrome.ts` 五个通用外壳文件原直接从 `src/platform/tauri/windowChrome` 引入类型与布局规则                                                                                                | 纯类型、schema 与布局计算（`ChromeLayout`、`WindowStyle`、`WindowChromeActions`、`WindowChromePort`、`chromeLayout`）上提至 `src/application/workbench/windowChrome.ts`；中立入口 `src/platform/windowChrome.ts` 承接外框读取与 Web 只读默认适配；`src/platform/tauri/windowChrome.ts` 仅保留 Tauri 注入读取与窗口 IPC 动作                                                                                                                   | `check-module-boundaries.ts` 禁止 `src/components/**` 直引任何 `src/platform/tauri/**`；`window-chrome.test.ts`、`window-chrome-layout.test.ts`、`workbench-empty.test.ts`、`tauri-capability.test.ts` 全绿；桌面三模式（custom/overlay/native）行为零变化                                                                                                       |
| **S3** | 文档持久化与用户偏好端口化（**✓ 已落地**）                                             | `documentStore.ts` / `documentRepository.ts`（IndexedDB）、`editorPreferences.ts`、`splitPreferences.ts`（`localStorage`）原固化在 `src/platform/web/`，并由 `App.tsx` 与 `ResizablePanes.tsx` 直调                                                                         | 纯应用层定义 `DocumentStorePort`（`src/application/workspace/documentStorePort.ts`）与 `PreferencesPort` / `SplitPreferencePort`（`src/application/workbench/preferencesPort.ts`）及纯内存桩；共享平台入口 `src/platform/documentStore.ts` 与 `src/platform/preferences.ts` 装配默认后端，Web 端保留 IndexedDB / `localStorage` 适配，为桌面端存储后端决策预留单一替换落点；`ResizablePanes.tsx` 改为经 `splitPreferences` 端口注入           | `check-module-boundaries.ts` 禁止 `src/components/**` 直引 `platform/web/{splitPreferences,editorPreferences,documentStore,documentRepository}`；`storage-preferences-ports.test.ts` 覆盖纯度、内存桩与 `ResizablePanes` 零 `localStorage` 注入；`architecture-storage.test.ts`、`startup-read.test.ts`、`editor-preferences.test.ts`、`pane-split.test.ts` 全绿 |
| **S4** | 宿主能力抽象层（`HostPlatform`）与 `App.tsx` / 命令层去 `desktop` 分支（**✓ 已落地**） | `App.tsx` 原直引 10 个具体宿主适配模块并用 `desktop` 做 12 处条件分支；`writeBackCommands.ts` 原在应用层直判 `startup.desktop`                                                                                                                                              | 纯应用层 `src/application/workspace/hostCapabilities.ts` 定义 `HostCapabilities` 与 `resolveHostCapabilities`；中立装配根 `src/platform/host.ts` 统一封装 `HostPlatform`（磁盘端口路由、Web/原生导入服务、原生打开/拖放/释放、Web 目录授权、资源集与日志目录）；`writeBackCommands.ts` 改注 `supportsDiskWriteBack` 能力回调；`App.tsx` 仅消费 `HostPlatform` 与声明式 `HostCapabilities`，不再引入 `platform/tauri/*` 或并发装配两套磁盘端口 | `check-module-boundaries.ts` 禁止 `App.tsx` 直引 `platform/tauri/**` 及 `platform/web/{filePorts,sourceImport,directoryGrants,directoryDrop}`，并禁止命令层读取 `.desktop` 标志；`check-layout-readings` 的 `appRefNames` 以 `host` 替代 `directoryGrants`；`host-platform.test.ts`、`write-back-commands.test.ts` 与写回/导入单测全绿                           |
| **S5** | 表现层直调引擎与 `platform/web` 通用原语清理（**✓ 已落地**）                           | `RoadmapModal.tsx` 原直调引擎 `renderDocument` / `assertArtifact`；`ErrorBoundary.tsx`、`Sidebar.tsx`、`usePreviewPlacement.ts`、`ExportModal.tsx`、`App.tsx` 与 `main.tsx` 原直引 `platform/web/{capture,diagnostics,textMetrics,layout/*,startupTiming,beginStartupRead}` | 纯渲染编排层新增 `src/application/rendering/selfCheck.ts`（`runRenderSelfCheck`）并由 `PreviewRenderOutput.diagnosticCount` 与 `src/platform/rendering.ts`（`defaultPreviewRenderer`）承接，`RoadmapModal` 改经 `PreviewRendererPort` 执行自检；新增跨端中立入口 `src/platform/{capture,diagnostics,layout,startupTiming,beginStartupRead}.ts`，`platform/{web,tauri}/**` 彻底收口为平台层私有实现                                            | `check-module-boundaries.ts` 统一禁止 UI 壳（`App.tsx`/`main.tsx`）、`src/components/**` 与 `src/presentation/**` 直引任何 `platform/{web,tauri}/**`，并禁止绕过共享渲染层直引 `renderDocument`/`paginateDocument`/`assertArtifact`；`presentation-boundaries.test.ts` 与 `roadmap-modal.test.ts` 全绿                                                           |
| **S6** | 引擎层 DOM 绑定域收窄（**✓ 已落地**）                                                  | `scripts/check-module-boundaries.ts` 中 `ENGINE_DOM_BOUND` 原有 12 个文件直读 `window` / `document`；`mathRender.ts` 原直读 `window.MathJax`，`documentRenderer.ts` 原直用 `document.createElement` / `HTMLElement` 组装诊断与节点                                          | `EnginePorts.ensureMathJax()` 改为返回宿主公式运行时句柄，`src/platform/web/mathJaxRuntime.ts` 统一交付运行时对象，`mathRender.ts` 不再读 `window.MathJax`；`DomElement` 补齐最小结构化成员（`removeAttribute`/`innerHTML`/`parentElement`/`closest`/`querySelectorAll`），`documentRenderer.ts` 经 `EnginePorts.dom.parseHtml`、结构化 `SvgScopeRoot` 与纯 HTML 诊断拼装完全脱离 DOM 全局，`ENGINE_DOM_BOUND` 由 12 项收缩至 10 项           | `ENGINE_DOM_BOUND` 名单严格收缩（移除 `mathRender.ts` 与 `documentRenderer.ts`）；`engine-dom-boundary.test.ts`、`check:engine-package`、`engine-bundle-nodom.test.ts`、公式与渲染单测全绿；不升级 MathJax 3.2.2、不替换 Paged.js 0.4.3（守 §6 选型锁定）                                                                                                        |

执行纪律：

1. **行为不变量零退化**：每步仅做结构解耦，不改变 IPC 契约、日志 schema、文件读写上限、缓存键规则（AR05）与既有 `INV-*` 领域语义。
2. **门禁同步收紧**：每步落地后同步更新 `scripts/check-module-boundaries.ts`（及本档 §1–§3），把新建立的边界转化为机器门禁，防止后续回流。
3. **验证与交付节奏**：每步必须通过 `bun run lane:static`、相关单元测试与 `bun run build`，独立 commit 并导出 `git format-patch`，停下等待确认后再进入下一批次（真机 e2e 与 Rust `lane:native` 如遇无 Chromium/Cargo 容器环境则如实标注待真机补验）。

### 8F 导出格式插件化路线（E1–E4，模块级内建插件）

在 S1–S6 收口之后，导出链路已确立 **AR02（统一冻结 HTML 源）** 与 **S1（弹窗编排解耦）**，但格式知识仍分散在 `ExportService.run()` 的格式 `switch`、`ExportPorts` 专有方法、双端组合根以及 `exportDialog.ts` / `ExportModal.tsx` 的格式分支中。为便于后续扩展新格式（如 EPUB / PPTX 等）而不牵动导出内核与其他格式，采用**模块级内建插件（`ExportRegistry` 注册表，非运行时第三方动态加载）**路线，完整保留 `EXPORT_FORMATS` ↔ `docs/contracts/export-artifacts.json` ↔ Rust `export_formats!` 三方契约门禁与可观测性机器码校验。

**核心分界**：

- **导出内核（`ExportService`）**：只管通用不变量——单一 `busy` 锁（AR07）、同步 `resources.freeze()`（M6c）、`documentSchema.parse()`、按插件声明决定是否执行规范 HTML 制备 `prepare()`（AR02）、统一字节落盘 `deliverBytes()` 与 `ExportResult` 包装；不认识具体格式名。
- **格式插件（`ExportFormatPlugin`）**：每个格式族（`html`、`pdf`、`docx`、`markdown`、`image` 及后续新格式）独立成自包含模块，声明自身支持的 `formats`、输入形态（`source` 或 `prepared-html` + 可选 `mathMode` 覆写）、卡片元数据与选项解析、可选预检（`preflight`）/审查（`review`）钩子、执行逻辑及本格式私有错误归类。
- **UI 扩展槽（`ExportModal`）**：弹窗外壳仅承载文件名、横向目标轨、通用远端资源开关与提交/审查生命周期，各格式族的选项面板与兼容性提示经 UI 插件映射按选中的卡片渲染。

| 批次   | 主题                                                 | 现状耦合点                                                                                                                                                        | 目标边界与落点                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 验收与门禁要求                                                                                                                                                                                                                                                                     |
| ------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **E1** | 导出插件契约、注册表与导出内核收口（**✓ 已落地**）   | `ExportPorts` 暴露 10+ 个格式专用方法；`ExportService.run()` 原通过 `switch (format)` 硬编码各格式执行与错误归类，缺乏统一插件契约与注册表                        | 纯应用层新增 `src/application/exports/plugin.ts`（`ExportFormatPlugin`、`ExportKernelHost`、`ExportPluginContext`、`ExportRegistry`、`createExportRegistry`）；`ExportService` 收口为注册表驱动内核并保留既有 `ExportPorts` 过渡构造兼容，守住 `busy`/冻结不变量                                                                                                                                                                                                                 | 新增 `tests/unit/export-plugin-registry.test.ts` 验证重复注册拒收、未知格式报错、内核不变量与独立测试插件零改内核接入；既有 `export-service.test.ts` 与静态门禁全绿                                                                                                                |
| **E2** | 五大内置格式族独立插件化（**✓ 已落地**）             | 5 个格式族的执行逻辑、DOCX 降级审查、PDF 回执映射与 4 类图片错误归类原耦合在 `ExportService.ts`；`platform/{web,tauri}/exportService.ts` 原重复拼接格式级端口     | 新增 `src/application/exports/plugins/{markdown,html,docx,pdf,image}Plugin.ts` 五个独立插件模块、`builtInPlugins.ts` 装配表及共享平台装配 `src/platform/exportPlugins.ts`；`ExportService.ts` 彻底清除格式名硬编码、`switch` 与图片错误表，双端仅注入 `selectSave`/`deliverPdf`/`generateImage` 原语                                                                                                                                                                             | `export-builtin-plugins.test.ts` 守护内核零格式名硬编码与 10/10 产物覆盖；`export-service.test.ts`、`export-artifacts` 及导出相关单测全绿                                                                                                                                          |
| **E3** | 弹窗元数据、格式解析与预检钩子插件化（**✓ 已落地**） | `exportDialog.ts` 原硬编码 5 张卡描述、标题/说明/产物 `switch` 与 DOCX/图片/原生 PDF 专属判定；`ExportService` 原挂有独立 `countPages` / `previewDocxIssues` 逻辑 | 新增零 DOM 纯描述符契约 `src/application/exports/descriptor.ts` 与内置静态描述符 `src/application/exports/plugins/descriptors.ts`（附于五大插件 `meta`），承接卡片元数据、标题/说明/产物、`resolveFormat`、目标选择、平台阻断 `blockReason` 与提交准入 `canSubmit`；`ExportFormatPlugin` 与 `ExportService` 统一提供 `preflight` / `supportsPreflight` 钩子（DOCX 兼容性审计与图片分页计数下沉至对应插件），`exportDialog.ts`、`exportFile.ts` 与 `ExportModal.tsx` 委托插件驱动 | `export-plugin-dialog.test.ts` 守护 `exportDialog.ts`/`exportFile.ts` 零格式 `switch` 与硬编码、自定义描述符注入与统一预检分派；`export-dialog-model.test.ts`、`export-file.test.ts` 与既有导出单测全绿；5 卡 × 10 产物、`INV-IMG-2`/`INV-IMG-8`、DOCX 预同意与原生 PDF 阻断零退化 |
| **E4** | 导出弹窗 UI 扩展槽与防回流门禁（**✓ 已落地**）       | `ExportModal.tsx` 原内联 5 套格式图标、`targetOptions` 控件与 `selectedFormat === 'docx'` 兼容性区块，新增格式仍需改写主弹窗                                      | 新增 `src/components/export/plugins/`（`plugin.ts`、`{html,pdf,docx,markdown,image}UiPlugin.tsx`、`builtInUiPlugins.ts`）按格式族提供图标、`OptionsPanel` 与 `ReviewPanel` 扩展槽，`ExportModal.tsx` 退回纯通用容器；`scripts/check-module-boundaries.ts` 新增防回流 AST 门禁，禁止导出内核、`exportDialog.ts` 与 `ExportModal.tsx` 回流具体格式名字面量、`switch` 分发与格式专有辅助函数                                                                                        | `check:boundaries`、`check:export-artifacts`、`check:vocabulary`、`export-module-boundaries.test.ts`、`export-ui-plugins.test.ts` 与既有导出单测及生产构建全绿                                                                                                                     |

新增内置格式最小接入清单（E1–E4 已全部落地）：

1. **引擎生成器与三方契约**：在 `engine/src/export/` 实现格式生成器并经 `@marklflow/engine` 门面导出；同步在 `engine/src/model/exportFormats.ts`、`docs/contracts/export-artifacts.json` 与 `src-tauri/` `export_formats!` 登记封闭产物（守 `check:export-artifacts` 与 `check:vocabulary`）。
2. **纯层格式插件与描述符**：在 `src/application/exports/plugins/` 新增独立格式插件模块（实现 `ExportFormatPlugin`，含 `inputMode`、可选 `preflight` 钩子、`execute` 与本格式私有错误归类），在 `src/application/exports/plugins/descriptors.ts` 补充静态 `ExportPluginDescriptor`（含卡片文案、`resolveFormat`、可选 `blockReason`/`canSubmit`），并在 `src/application/exports/plugins/builtInPlugins.ts` 与 `src/platform/exportPlugins.ts` 登记装配。
3. **弹窗 UI 扩展槽**：在 `src/components/export/plugins/` 新增一个 `ExportUiPlugin` 模块（声明图标及可选 `OptionsPanel` / `ReviewPanel`），加入 `src/components/export/plugins/builtInUiPlugins.ts`。
4. **零改动保证（机器门禁守护）**：`ExportService` 内核、`exportDialog.ts` 纯编排模型、`exportFile.ts`、`ExportModal.tsx` 主壳、`platform/{web,tauri}/exportService.ts` 与其余已有格式插件均无需修改。

### 8G 工作界面主题解耦与独立色系表路线（T1–T4）

现状诊断表明，顶栏主题按钮虽已连通 `preference.dark` 与根元素 `.dark` / `color-scheme` / `--mf-app-bg` 切换，但工作界面几乎无视觉变化，根因有三：

1. **硬编码深色中性色**：`src/components/**` 共 26 个界面文件存在约 199 处硬编码深色 Tailwind 类（`bg-neutral-950/900/800`、`border-neutral-800/700`、`text-neutral-100/200/300/400`），而 `dark:` 条件类仅 3 处。
2. **语义令牌体系缺失**：`src/index.css` 仅定义了面向暗底标定的 `--color-primary*` 青绿主色，缺少面向深/浅双态及未来多主题的表面、边框、文字、编辑器槽位与状态色语义令牌表。
3. **偏好未持久化且缺系统跟随**：`preferences.dark` 仅存于内存（未接入 `PreferencesPort`），且只支持布尔二态，尚无 `system`（跟随系统）与多主题 `themeId` 扩展位。

为同时解决当前深浅切换失效问题并为后续多主题管理打好结构基础，按以下边界分 **T1–T4** 四步落地（沿用每步单提交、单补丁、静态门禁与构建全绿后暂停确认的节奏）：

**核心分界（工作界面主题 vs 预览文档纸面）**：

- **工作界面主题（UI Theme）**：统一管辖工作台外壳、顶栏、侧栏（大纲视图与文档工作区列表）、标签栏、编辑器视图（行号沟槽/正文/选区/工具栏，专设 `--mf-editor-*` 语义令牌，平滑服务当前 `<textarea>` 与未来 §8A CodeMirror 6）、状态栏、全部弹窗/对话框、消息浮层（`messages.css` 承接 `color-scheme`）以及预览栏外围衬底与工具条（`HtmlToolbar`、纸张背后的画布衬底）。
  - **独立色系表**：所有工作界面颜色收口到纯应用层独立语义色系表（`src/application/theme/`），以 `ThemeMode`（`'system' | 'light' | 'dark'`）与 `themeId`（默认 `'default'`）双维度解析；默认 `dark`（守住 `startup-background.test.ts` 的首帧暗色防闪契约），支持顶栏小弹层切换（`浅色 / 深色 / 跟随系统`，预留未来主题列表扩展位）并在偏好/设置中可配置、经 `PreferencesPort` 持久化。
  - **不变量**：界面主题属于纯工作台偏好，不改动文档 `revision`、不影响导出产物（AR02/AR07）与测量层契约。
- **预览文档纸面（Document Theme）**：与工作界面主题**严格正交**，不追随工作台深浅切换；`.mf-document-shell` / `.mf-doc` / `.pagedjs_sheet` 始终保持独立浅色纸面（由文档排版表现层 `ThemeSpec` + `document.css` 控制），纸面底色配置及代码块等局部内容主题留待后续结合渲染改进统筹演进，不在 T1–T4 中改动 `document.css` 或 `documentPresentation.ts`。

| 批次   | 主题                                                       | 现状耦合点                                                                                                                                                | 目标边界与落点                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 验收与门禁要求                                                                                                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **T1** | 纯层主题模型、独立色系表、持久化与平台适配（**✓ 已落地**） | `preferences.dark` 仅存内存布尔值；`WorkbenchLayout.tsx` 内联写 DOM `.dark` / `--mf-app-bg`；尚无独立色系表、`system` 模式监听与持久化端口                | 纯应用层新增 `src/application/theme/`（`types.ts` 定义 `ThemeMode` / `ResolvedColorScheme` / `ThemePreference` / `UiThemeTokens` / `UiThemeDefinition`；`palettes/default.ts` 独立存放默认深/浅两套完整语义色系表；`registry.ts` 提供 `ThemeRegistry` 与 `resolveTheme`）；扩展 `PreferencesPort` 持久化 `ThemePreference`（默认 `{ mode: 'dark', themeId: 'default' }`）；新增共享平台适配 `src/platform/theme.ts`（监听 `prefers-color-scheme`，统一向根元素写入 `data-theme` / `data-color-scheme` / `.dark` / `color-scheme` / `--mf-app-bg` 及语义 CSS 变量，预留桌面窗口外观同步钩子）；`WorkbenchLayout.tsx` 移除直接 DOM 样式写入                     | `scripts/check-module-boundaries.ts` 将 `src/application/theme/` 纳入纯层域（零 React / 零 DOM / 零 platform / 零 `console`）；新增 `tests/unit/theme-model.test.ts` 与 `theme-preferences.test.ts` 覆盖默认 `dark`、`system` 解析、非法存储值兜底、独立色系表完整性与注册表防重复；既有单测与静态门禁全绿 |
| **T2** | CSS 语义令牌桥接与顶栏小弹层切换（**✓ 已落地**）           | `src/index.css` 仅定义暗底 `--color-primary*`，无表面/边框/文字/编辑器/状态语义类；顶栏按钮仅为二态直接点击，无法选择 `system` 或承载未来多主题           | 在 `src/index.css` `@theme` 注册语义色类（表面层级 `canvas` / `surface` / `surface-subtle` / `surface-elevated` / `surface-hover` / `surface-active` / `preview-backdrop`；编辑器槽位 `editor-bg` / `editor-gutter` / `editor-ink` / `editor-muted` / `editor-selection`；文字 `ink` / `ink-secondary` / `ink-muted` / `ink-subtle`；边框 `edge` / `edge-strong`；深浅各自标定的 `primary*` 与 `warning` / `danger` / `success` 语义色），同步提供暗色根兜底值以守 `startup-background.test.ts` 与 `messages.css`；顶栏主题按钮升级为紧凑小弹层（浅色 / 深色 / 跟随系统，预留未来色系主题切换槽位与设置入口）；工作台偏好面板/交互接入 `ThemePreference` 配置 | `startup-background.test.ts` 持续通过（默认首帧 `#0a0a0a` 无退化）；新增顶栏主题弹层交互单测（展开/选择三态/键盘 Escape 关闭/外部点击关闭/持久化写回）；静态门禁与构建全绿                                                                                                                                 |
| **T3** | 全界面 26 个组件迁移至语义色系表（**✓ 已落地**）           | 26 个界面组件内 199 处硬编码 `bg-neutral-*` / `border-neutral-*` / `text-neutral-*` 与暗底状态色导致浅色模式下界面失真或无响应                            | 将工作台外壳、顶栏、窗口外框、侧栏（大纲视图 + 文档列表）、标签栏、编辑器视图、工具栏、状态栏、预览栏外围衬底与 `HtmlToolbar`、全部对话框与弹窗统一迁至 T2 语义色类；暗色模式保持既有深色视觉基线，浅色模式达到高对比度清晰可用（青绿主色与琥珀/红/绿状态色在浅底独立标定，预览衬底采用柔和浅灰以衬托白色纸张）；严格不修改 `.mf-document-shell` / `.mf-doc` / `document.css`                                                                                                                                                                                                                                                                                 | 全部现有组件单测全绿；验证切换工作台 `light` / `dark` / `system` 时预览纸面样式与渲染产物零变化；界面视觉与交互在深/浅两态均无低对比度或硬编码残留                                                                                                                                                         |
| **T4** | 色板防回流门禁与验收收口（**✓ 已落地**）                   | `scripts/check-interface-palette.ts` 仅校验 `src/index.css` 中 `--color-primary*` 与禁止 `teal-*`，尚未守住独立色系表对账与禁止组件回流硬编码 `neutral-*` | 升级 `scripts/check-interface-palette.ts`：暗色默认主色对账独立色系表（与 `src/index.css` 首帧兜底一致），并禁止 `src/components/**` 与 `src/App.tsx` 回流硬编码 `neutral-*` / `slate-*` / `zinc-*` / `teal-*`（仅文档纸面样式表例外）；补齐色板门禁红测（造坏样本断言变红）与端到端主题切换验证；在本文 §8G 标记 T1–T4 落地状态并收口                                                                                                                                                                                                                                                                                                                        | `check:palette`、`check:boundaries`、`bun run lane:static`、新增 `tests/unit/interface-palette-gate.test.ts` 与全量单元测试、生产构建全绿                                                                                                                                                                  |

新增工作界面主题最小接入清单（T1–T4 完成后）：

1. **新增独立色系表**：在 `src/application/theme/palettes/` 新增一个实现 `UiThemeDefinition` 的色系表文件（声明 `id`、`label` 以及 `light` / `dark` 完整 `UiThemeTokens` 映射）。
2. **注册到主题表**：在 `src/application/theme/palettes/builtInThemes.ts` 注册该色系表。
3. **零改动保证**：全部 26 个界面组件、`src/index.css`、`WorkbenchLayout.tsx`、`PreferencesPort`、`src/platform/theme.ts` 与预览文档纸面渲染均无需修改。

### 8H 预览链路优化与文档呈现主题路线（P1–P5）

在工作界面主题与预览文档纸面彻底正交（§8G T1–T4 已收口）之后，预览视图的改进结合渲染管线与内容呈现统筹规划，避免做成与渲染/导出脱节的孤立皮肤。现状关键事实如下：

1. **渲染链存在可省开销（§8B V1/V2）**：编辑输入每次变更即直接触发预览激活，尚未合并 300ms 尾沿静默窗口与 IME 组合期挂起；同时 `renderDocument` 先调用 `mathExpressions(markdown, true)` 再调用 `parseMarkdownDocument(markdown, ...)`，每次渲染重复做了一次全文 remark 语法解析。
2. **文档主题半成品且样式硬编码**：`ThemeSpec` 虽已有 `paperTheme`（原含不协调的 `dark-slate`），但界面未暴露切换入口；`src/styles/document.css` 中 `.mf-document-shell` 底色、引用块、表格表头与边框、分割线、行内代码、代码块与图注均写死色值，无法随浅色纸面或局部代码块主题联动。
3. **代码块无语法高亮且 Mermaid 主题写死**：`markdownHtml.ts` 对代码块仅做纯文本转义输出 `<pre class="mf-code"><code>`；`mermaidRender.ts` 忽略入参并写死 `theme: 'default'`。

为兼顾输入流畅度、离线包体、安全净化边界与预览/导出所见即所得，按以下核心约束分 **P1–P5** 五步推进（沿用每步单提交、单补丁、静态门禁与构建全绿后暂停确认的节奏）：

**核心分界与不变量**：

- **纸面始终保持浅色系**：文档纸面收敛为独立可扩展的**浅色纸面色系表**（默认 `clean-white` 纯白，内置 `warm-paper` 暖纸、`soft-gray` 柔灰、`soft-sage` 护眼微青）；不追随工作界面深浅切换。历史存储文档若残留 `dark-slate`，读入与渲染时向后兼容并归一化为浅色系（`clean-white`）。
- **局部内容独立主题**：代码块与 Mermaid 图表支持独立主题，与浅色纸面自由组合：
  - 代码块采用**轻量纯 JS 词法高亮**（零 WASM、离线导出无额外包体负担），直接产出 `<span class="mf-tok-*">` 语义节点——**不放宽 `sanitizeDocumentHtml` 既有 `^(mf-|markflow-|language-)` 类名白名单**；代码块色系通过 `--mf-code-*` CSS 变量注入，默认**浅色清爽**（`light-clean`），内置**深色代码卡片**（`dark-card`）可选。
  - Mermaid 图表支持主题选择（默认 `default`，内置 `neutral` / `forest` / `dark`），并维持现有 SVG 计算属性内联与自包含校验不变量。
- **配置归属与导出一致**：纸面色系、代码块主题与 Mermaid 图表主题统一归属文档 `ThemeSpec`（缺省字段向后兼容默认：`paperTheme: 'clean-white'`、`codeTheme: 'light-clean'`、`mermaidTheme: 'default'`），使流式预览、A4 分页预览与 HTML / PDF / 图片导出保持单一事实源、所见即所得；改动文档呈现主题不进入文字撤销栈（守 §8A D2），并通过 `RenderConfigVersion` 自动联动 AR05 缓存键失效。

| 批次   | 主题                                                              | 现状问题 / 耦合点                                                                                                                                         | 目标边界与落点                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 验收与门禁要求                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P1** | 预览链路优化（§8B V1 尾沿防抖/IME + V2 单次解析）（**✓ 已落地**） | 每次编辑变更直调 `previewRuntime.activate`，无尾沿合并与 IME 组合期抑制；`renderDocument` 经 `mathExpressions` + `parseMarkdownDocument` 重复解析两次全文 | **V1**：在共享渲染编排层 `src/application/rendering/` 新增纯调度/去抖协调（默认 300ms 尾沿静默窗口、经 `TaskClock` 注入可确定性单测；IME 组合期间挂起内容提交，组合结束按最新内容刷出；切 Tab、切流式/A4、改文档主题/渲染配置时取消旧计时器并立即提交），不改既有角色队列、任务身份与缓存规则；**V2**：`engine/src/parse/markdown.ts` 与 `markdownHtml.ts` / `documentRenderer.ts` 复用单次 `parseMarkdownSyntax` 产出的 MDAST（同时提取带源码位置的公式节点并完成 HAST 转换），HTML 与源映射输出完全等价                        | 新增 `tests/unit/preview-debounce.test.ts` 与 V2 单次解析等价单测（覆盖 300ms 合并、IME 组合挂起、切 Tab/模式立即刷出、单次解析计数与公式/源映射输出逐字节等价）；既有预览、滚动同步与渲染单测及 `lane:static` / `build` 全绿 |
| **P2** | 浅色纸面独立色系表与 `document.css` 语义变量化（**✓ 已落地**）    | `documentStyle` 仅输出 7 个变量，`document.css` 中壳底色、引用块、表格、分割线、行内代码与图注写死硬编码浅色；`paperTheme` 含不协调的 `dark-slate`        | 在引擎表现层新增独立浅色纸面色系表（`engine/src/render/documentPalettes.ts`），收敛 `clean-white` / `warm-paper` / `soft-gray` / `soft-sage` 完整浅色语义令牌（`--mf-paper` / `--mf-ink` / `--mf-doc-border` / `--mf-doc-muted` / `--mf-doc-quote-bg` / `--mf-doc-quote-ink` / `--mf-doc-table-head` / `--mf-doc-inline-code-bg` 等），旧值 `dark-slate` 归一化回落 `clean-white`；将 `src/styles/document.css` 内部装饰色全面迁至上述 `--mf-*` 变量，`.mf-document-shell` 不再写死 `#fff`                                       | `themeSchema` 兼容历史 `dark-slate` 文档加载不报错且渲染自动归入浅色系；新增文档浅色纸面色系表与 `documentStyle` 对账单测；流式、A4 与导出单测全绿                                                                            |
| **P3** | 轻量纯 JS 代码语法高亮与独立代码块主题（**✓ 已落地**）            | `markdownHtml.ts` 对围栏代码仅输出纯转义文本；`pre` 样式写死 `#f1f5f9` / `#1e293b`，无语法高亮与独立代码主题                                              | 在引擎新增零 WASM 纯 JS 词法高亮模块（`engine/src/render/codeHighlight.ts`）与独立代码块色系表（`engine/src/render/codePalettes.ts`）：支持常见主流语言（JS/TS/JSX/TSX/JSON/Python/Rust/Go/C/C++/Java/Shell/Bash/SQL/HTML/CSS/YAML/TOML/Markdown），未知语言平滑退回纯文本；高亮仅输出 `<span class="mf-tok-*">`（天然通过现有 `sanitizeDocumentHtml` 白名单、不修改安全过滤策略）；`ThemeSpec` 扩展可选 `codeTheme`（默认 `light-clean`，内置 `dark-card`），由 `documentStyle` 注入 `--mf-code-*` 变量并在 `document.css` 消费 | 新增 `tests/unit/code-highlight.test.ts` 覆盖多语言分词、XSS/HTML 转义安全、通过 `sanitizeDocumentHtml` 无剥离、浅/深代码卡片变量注入及 HTML 导出包含高亮与变量；零新增 WASM/重型依赖                                         |
| **P4** | Mermaid 图表主题接入与缓存版本联动（**✓ 已落地**）                | `mermaidRender.ts` 写死 `theme: 'default'`，忽略入参；`ThemeSpec` 缺少图表主题字段                                                                        | `ThemeSpec` 与 `themeSchema` 扩展可选 `mermaidTheme`（默认 `'default'`，支持 `'default'` / `'neutral'` / `'forest'` / `'dark'`，缺省兼容旧文档）；`documentRenderer.ts` 将 `mermaidTheme` 透传给 `renderMermaidDiagram`，`mermaidRender.ts` 按入参初始化并在清理资源时恢复默认；确认 `RenderConfigVersion` 包含完整 `doc.theme`，切换 Mermaid 主题自动按 AR05 规则失效旧缓存并重绘，SVG 属性内联与自包含校验零退化                                                                                                               | 新增 `tests/unit/mermaid-theme.test.ts` 验证主题透传、`RenderConfigVersion` 缓存键递增、资源清理恢复与自包含 SVG 校验；既有 Mermaid 与导出单测全绿                                                                            |
| **P5** | 预览呈现配置入口、防回流门禁与验收收口（**✓ 已落地**）            | 界面缺少浅色纸面、代码块主题与 Mermaid 主题的切换入口；缺少文档呈现色板与净化兼容的自动化防回流检查                                                       | 在预览区工具栏（`HtmlToolbar` 旁新增紧凑「纸面与内容样式」弹层，与顶栏工作界面主题弹层清晰分离、互不串扰）接入浅色纸面、代码块主题与 Mermaid 图表主题切换（不污染文字撤销栈，实时刷新流式/A4 预览并随文档持久化与导出）；补齐文档色板对账检查与端到端/组件验收单测；在本文 §8H 标记 P1–P5 落地状态并收口                                                                                                                                                                                                                         | `lane:static`、全量单元测试、生产构建全绿；验证工作界面主题切换与文档纸面/代码/Mermaid 主题两套体系严格正交互不串扰                                                                                                           |

新增文档纸面或代码块色系最小接入清单（P1–P5 完成后）：

1. **新增浅色纸面或代码色系**：在 `engine/src/render/documentPalettes.ts` 或 `engine/src/render/codePalettes.ts` 注册一份完整语义令牌表并在 `themeSchema` 放行其 ID。
2. **零改动保证**：`document.css`、净化器 `htmlPolicy.ts`、流式/A4 预览组件及 HTML/PDF/图片导出管线均自动承接，无需逐处改样式或分支。
