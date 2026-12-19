# Markdown 引擎抽取方案

- 日期：2026-12-15
- 状态：**主体已实施**（R1—R3 ✓、R4 批 A/批 B/面收口轮 ✓，执行记录见 §6；本文其余状态行以 §6 记录为准）
- **定位修订（2026-12-15，同日第二次）**：引擎不是"Markdown 处理模块的抽取"，是**文档编译器**——`parse → resolve（资产组织）→ render → paginate → emit（产物）`。**导出（emit）是引擎的一等公民输出**，不是渲染的消费者。原计划把导出只当归层问题（哪些文件进 `engineRoots`），修订补上设计面：统一入口与事务边界、产物契约、诊断码表、能力×端口矩阵、会话资产集入公开面、格式注册表（§3.1）。
- 目标：把 Markdown 处理模块（解析、渲染、分页、资产组织、净化）独立为一个**引擎**——只认输入输出与端口，**不知道应用**（无 application 依赖、无平台适配依赖、无宿主全局）。应用侧保留装配（端口安装、绑定、原生接线、文案词表）。
- 依据：模块边界已有门禁（`scripts/check-module-boundaries.ts` 的 `pureRoots`）；Rust 取舍过[判据](../development/rust-feature-criteria.md)三问（§4）。

---

## 1. 不变量

- **引擎不知道应用**：不 import `application/**`、不 import 平台适配（`platform/tauri`、`platform/web` 的装配物）、不引用宿主全局（`location`、`fetch`、`document`、`DOMParser`……）。宿主能力**经端口进来**（§3）。
- **统一的是契约，不是机制**：端口后面是 Web 宿主、jsdom 还是原生实现，引擎不感知。
- **判法不搬**：本次只动"依赖方向"，不动 Markdown 渲染、分页、资产判型、净化的行为语义——每轮退出依据都是全量单测绿。
- 现有的分层纪律不变：`model / parse / policy` 已在 `pureRoots` 里；`render / export` 的纯化是本方案的终局门（§6 R3）。

## 2. 现状普查（2026-12-15，16 处 import + 全局）

| 类别                                                                         | 位置                                                                                          | 处置                                                                            | 轮次 |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---- |
| 哈希 `sha256Hex`                                                             | `documentAssets.ts`、`exportContent.ts`、`sourceAttachment.ts`、`markdownHtml.ts`（nonce 同） | 端口表                                                                          | R1   |
| 失败语义 `FileFailure`（→ application/messages 词表）                        | `documentAssets.ts`                                                                           | 结构化判型（读 `error.code`，不 import 类）；`FileFailure` 构造留在应用层       | R1   |
| `location.href` / `location.origin`                                          | `documentAssets.ts`（远端归类的基准）                                                         | `selfOrigin()` 端口                                                             | R1   |
| `fetch`                                                                      | `documentAssets.ts`（`readRemoteAsset`）                                                      | `remoteFetch()` **惰性 getter** 端口（`vi.spyOn(globalThis,'fetch')` 仍可拦截） | R1   |
| DOM 全局（`document.createElement`、`DOMParser`、`XMLSerializer`）           | `documentAssets.ts`                                                                           | 宿主 DOM 端口（结构化类型，不在引擎里点名全局）                                 | R2   |
| DOM 绑定模块的宿主全局（`document.*`、`location.href` 作 Paged.js 样式 key） | `htmlPaginator.ts`（R1 普查补录 ✓）                                                           | 随 R3 的 DOM 宿主（SharedDom 入引擎）一起收口——它们与 `sharedDom` 同属一个集群  | R3   |

**处置对账（2026-12-15，R3 结构部分收口 ✓）**：哈希/nonce ✓（R1，端口 ✓）；失败语义 ✓（R1，结构化判型 ✓）；`location`/`fetch` ✓（R1，`selfOrigin`/`remoteFetch` ✓）；`documentAssets` 的 DOM 全局 ✓（R2，`dom()` 端口 ✓）；`externalApi` ✓（R2，入 render 层 ✓）；DOM 绑定模块的 `document.*` ✓（R3，**engineTier：DOM 是引擎声明的宿主要求**，`domGlobals` 检查仍只管 model/parse/policy ✓）；`sharedDom` 单例 ✓（R3，类与 `CleanupList` 入 `render/domScheduling`，期限自引契约 JSON，单例装配留平台层，引擎经 `enginePorts().scheduler` 取**同一实例** ✓）；`pagedJsAdapter` 的类型依赖 ✓（R3，引擎侧同形声明，application/contracts 原样 ✓）；npm 白名单 ✓（R3，`engineAllowed` **只对引擎层放行**，纯层 `allowed` 不扩 ✓）；`render ↔ export` 互引 ✓（R3，`engineRoots` 两层一起受管 ✓）。附带：`@/` 仓库根锚点约定落地（§6.1 working-practices ✓），门禁按 `aliasTarget()` 解析（`slice(2)`——剥 `@/` 两字符，剥错一位全部前缀静默失配 ✓）。

**分域显性化（2026-12-16 ✓，"解耦 DOM 与非 DOM"轮）**：R3 的"engineTier 允许 DOM 全局"从政策注释**升为门禁名单**——`check-module-boundaries` 的 domGlobals 检查扩到 engineTier，配 `ENGINE_DOM_BOUND` 白名单（12 员：截图/栅格化、测量挂载/打印等待、适配器三员、渲染容器、Paged.js 宿主、检查域二员 ✓；首跑即抓出人工普查漏掉的 mathRender/documentPrint/pagedJsAdapter ✓）；名单外的一切引擎代码 = **非 DOM 半**：解析类操作走 `dom.parseHtml` 端口（storage 的源载荷提取 ✓、htmlPolicy 的作者检查 ✓ 均已出域），净化器实例经 `createPurifier` 端口（window 绑定在宿主、钩子与允许集策略在引擎 ✓；dompurify 依赖随迁根侧 ✓）。`outputCapabilities`/`mathmlToOoml` 定性**检查域**：消费活 DOM API（matches/closest/namespaceURI/childNodes ✓）、无无头消费方 ⇒⇒ 端口化会重建 DOM 镜像，不做 ✓。

> **结构注记（2026-12-20 复查）**：下方数行表行游离于表体外，系"处置对账/分域显性化"两段记录插入所致；这些行的处置结论已全部由那两段记录承接（externalApi ✓、sharedDom ✓、类型依赖随 R3 ✓、npm 白名单 ✓、render↔export ✓）。本表为普查历史，不重建。

| `externalApi`（35 行动态 API 收窄包装） | `mathJaxAdapter.ts`、`pagedJsAdapter.ts` 引 `platform/externalApi` | **文件搬进引擎**（纯包装，本不属于平台层） | R2 |
| `sharedDom` 单例（DomScheduling） | `htmlPaginator`、`diagramRender`、`mathRender`、`mermaidRender`、`docxExporter`、`documentRenderer`（type）、`documentPaginator`（type） | `SharedDom` 类本体在 `application/tasks/sharedDom`——**类搬进引擎**、platform/web 只留装配单例 | R3 |
| 类型依赖 | `pagedJsAdapter.ts` → `application/tasks/contracts`（`ExecutionResources`） | 随 R3 的 SharedDom 搬迁一并处理（类型搬引擎或 contracts 化） | R3 |
| npm 白名单 | `file-type`、`dompurify`、pagedjs/mathjax 等不在 pureRoots 的 `allowed` 集 | 门禁白名单按引擎依赖清单扩容 | R3 |
| `render ↔ export` 互相 import | `exportContent` → `documentRenderer`；`documentPaginator` → `documentAssets` | 两层**一起**进 `pureRoots`，不能单边 | R3 |

## 3. 端口表（引擎对宿主的全部要求）

装配一次的端口表（`enginePorts`：安装于宿主启动与测试 setup，**未安装 ⇒ 明确报错**，不静默猜）：

| 端口                  | 形状                                              | 用途                    |
| --------------------- | ------------------------------------------------- | ----------------------- |
| `sha256Hex(bytes)`    | `(bytes: Uint8Array) => Promise<string>`          | 资产摘要                |
| `createRenderNonce()` | `() => string`                                    | 渲染 nonce              |
| `selfOrigin()`        | `() => string`                                    | 远端同源判定            |
| `remoteFetch()`       | `() => typeof fetch`（惰性）                      | 远端资源读取            |
| `dom()`（R2）         | 工厂：模板解析 / XML 解析序列化（**结构化类型**） | 资产走查与 SVG 净化内联 |
| 调度（R3）            | `DomScheduling` 随 SharedDom 类入引擎             | 渲染调度                |

**为什么是装配一次的端口表，不是每个签名加参数**：`collectAssets` 的调用面（测试、四条管线）很宽，逐签名搬参数的翻新成本全部落在与解耦无关的地方；端口表把"宿主是谁"收敛到一处装配点，签名翻新留给 R4 公开面重构。

**装配本身有两条钉住的语义** ✓（层用例 `tests/unit/engine-ports.test.ts` ✓）：装配点存在（应用与测试各一处，静态断言兜"装配被静默删掉" ✓）；未安装明确报错（不静默猜宿主 ✓）。

## 3.1 引擎契约：从"抽取"到"立身"（定位修订 2026-12-15）

抽取解决"代码在哪"；契约解决"引擎是什么"。六件事：

1. **统一入口与事务边界**：`freeze()` 即**事务开始**——产物从冻结输入确定性产出。应用只知道"何时开始"（接受操作那一刻），引擎知道"如何冻结"（拷缓存 + 锚定在途，M6c 已实现）。编排（busy、确认流、回执分类）留在应用。
2. **产物契约清单**：每种产物一份（输入、不变量 `INV-ART-*`、确定性来源）。引擎有自己的**版本身份**（`renderConfigVersion` 是雏形），行为变更即升版，宿主可 pin。**版本身份已并入指纹（2026-12-16 ✓）**：`ENGINE_VERSION` 之家移入包内（`engine/src/model/engineVersion.ts` ✓，门面 re-export、包内不倒挂 ✓）；HTML 产物在 `ExportHtmlArtifact.source.engineVersion`（结构化源头 ✓、不动产物字节⇒金样稳 ✓）；资源包在 `manifest.json` 的 `engineVersion`（打包字节 ✓）；契约新列 `INV-ART-VER-1`（挂 editable/reading-html 与 markdown-bundle ✓，checkedBy 两单测真引用编号 ✓）。产物契约清单本体即 `docs/contracts/export-artifacts.json`（契约是数据 ✓，`check:export-artifacts` 与 `check:contracts` 双门对账 ✓）。
3. **诊断码表归引擎**：现在四套（render diagnostics、`OutputIssue`、pending/unavailable 14 码、image capture 码）。分层不变——应用只翻译（`RESOURCE_REASON_TEXTS` 是对的形态）——但**码表的归属与版本化**是引擎契约：宿主不读引擎内部也能渲染错误状态。**已完成（2026-12-16 ✓）**：机器码两族归位——资源 14 码 + 图片三族 8 码入 `engine/src/model/diagnosticCodes.ts`（`EngineDiagnosticCode` 总表随 `ENGINE_VERSION` 版本化 ✓、门面导出 ✓、产码点类型钉联合 ✓、读端口错误码过谓词、表外码显式收口到 `resource-read-failed` ✓）；应用 `RESOURCE_REASON_TEXTS` 改 `Record<ResourceReadReason, string>` ⇒⇒ 漏翻译编译红 ✓（翻译仍留应用 ✓）；render 诊断与 `OutputIssue` 的身份是 `nodeId + message`（人话即契约 ✓），作为族登记在码表模块头、不强行编号 ✓。
4. **能力 × 宿主端口矩阵**（R4 实测修订 ✓）：parse 零端口；render 要 dom + 调度；**渲染的导出档还要 MathJax 接口与 SVG 测宽**（语料实测：math/diagrams 样本 jsdom 供不动 ⇒⇒ 导出对拍归真宿主 e2e ✓）；资产组织要 dom + remoteFetch；**Markdown 打包要 sha256 + 结构化 dom 端口**（html 走访 ✓）——但**无需任何 DOM 全局**（parse5 第二实现已证 ✓，R4 验收 ⑤ ✓；worker / CLI / 将来 Rust 化 ✓）。矩阵是部分嵌入与替换实现路线图的依据（§4）。
5. **会话资产集进公开面**：`ResourceSet`（`organize` / `freeze`）是引擎的事务接口；`enginePublicModules` 白名单特批已随 R4 门面落地移除（`check-module-boundaries` 的门面断言接管 ✓）。
6. **格式注册表**：引擎声明"能产什么、各要什么"（mathMode 约束、是否需捕获）；交付要求（纸张、mime、建议名）由产物元数据携带（`presentation.page.size` 是雏形）。**已完成（2026-12-16 ✓）**：运行期注册表 `EXPORT_FORMAT_SPECS` 落 `engine/src/model/exportFormats.ts`（后缀/mime/needsCapture/mathModes 一格式一格 ✓、门面导出 ✓）；应用 `exportFile` 的重复映射已删、改消费注册表（运行期事实唯一 ✓）；`check:export-artifacts` 新增 `registryGaps` 第四方对账（注册表 ↔ 契约 JSON 逐字对齐 + 捕获声明只落图片族 ✓），单测同步扩展；可用性（AVIF 编码器有无）与文件名清洗明确不归注册表 ✓。
7. **门面族，不是单个文件**（R4 实施教训 ✓）：逻辑上**一个门面契约**，物理上是 `src/core/engine/` 门面族——`index` 聚合（给有 DOM 的宿主 ✓）+ 域子门面（`scheduling`、`ports`，给受限编译图与装配链 ✓）。两条钉住的纪律：
   - **受限编译图按需引子门面**：聚合 `index` 的 re-export 会把整个引擎拉进消费方的**类型编译图**（`tsconfig.worker` 无 DOM lib ⇒⇒ 163 个类型错，2026-12-15 实测 ✓）。
   - **装配链（tests/setup → 平台装配）不走聚合门面**：聚合门面会在 `vi.mock` 注册前把引擎拉进模块注册表 ⇒⇒ 单测对已加载模块的内部绑定失效（8 个测试文件 mock 失灵，同日实测 ✓）。装配按最小面引子门面或直引 ✓。

**负边界不变**（R4 裁定修订 ✓）：交付（保存/打印/下载）、**捕获的宿主接线**（对话框、宿主窗口侧）、UI、用户时机（何时冻结、确认什么）永远在宿主。**捕获的编排与不变量留在引擎**（`imageCapture` ✓：页数上限、空白判定、良构 XML 是产物契约 `INV-IMG-*` 的一部分 ✓——搬走等于把不变量搬出引擎 ✓；原文"捕获（canvas）"的措辞过宽，与归置相矛盾，2026-12-15 核对时收窄 ✓）。

## 4. 实现语言与运行形态：Rust 与 WASM 判读（按本仓库自己的判据）

"尽可能 Rust 化 / WASM 化"**不采纳为引擎的目标**，理由都来自[判据](../development/rust-feature-criteria.md)本身：

1. **引擎的主体绑定在 DOM 与 JS 库上**：渲染净化（DOMPurify）、数学（MathJax）、图（Mermaid）、分页（Paged.js）都要 JS+DOM 运行时。换掉这些 = 换库 = 行为漂移——那是**引入一类新错误**，判据三问一条都不过。
2. **没有基准证明瓶颈**：判据 §5 明文"没有基准证明它是瓶颈之前，不换安全性/结构"；渲染已走 worker（不在主线程），典型文档（<100KB）的解析不是实测瓶颈；逐击键走 IPC 进 Rust 再序列化回来，很可能**更慢**。
3. **Rust 的正确落点在本仓库已经有模式**：原生侧按**特性**过判据引入（AVIF 编码、文件 IO、sha2 留证）——"语义在 TS、机制按平台"。引擎抽取不改这个分工。
4. **能为"完全 Rust 引擎"带走的只有端口、契约与对拍语料**——中途 Rust 化的零碎一件都带不走。端口是窄面，哪天有基准证明某段（如解析）是瓶颈，在端口后面换实现而不动应用，**那时候再过一次判据三问**。

**WASM 判读**（2026-12-15 补）：WASM 是端口后面的**实现选择之一**，与 TS、原生并列，不是目标——判据同上。

- **比原生多一条真实优势**：Web 与桌面**两个形态都能用**（原生命令只在桌面），且跑在 markdown worker 内、不加 IPC。若将来换核心，WASM 是比原生更现实的承载。
- **现在无收益的段**：哈希已原生（WebCrypto 即浏览器原生实现 ✓）；DOM 绑定的段（净化 / 分页 / 数学 / 图）从 WASM 回调 JS 的胶水税通常吃掉收益。
- **唯一像样的将来候选是解析**（纯文本、无 DOM，comrak-WASM 一类）——同样等两样东西再动手：基准证据 + 对拍语料（评估行为差异）；并计入 Web 包体（约 1–2 MiB）与实例化成本，小文档场景可能反而更慢。
- **现在做的准备就两件**：窄端口（R1 ✓）与对拍语料（R3 ✓）——任何候选实现（TS / WASM / 原生）都靠它们被评估与替换。

**执行拓扑**（2026-12-15 裁定 ✓，引擎解耦后"计算放哪"的定论）：

- **三条判据**：①**数据第一落点**——文件读取及其第一次加工（sha256 / base64 / mime 嗅探 / 尺寸）在 Rust 顺手完成，字节不出原生侧即完成加工（消除 web 端 IPC 二进制→Uint8Array→base64 的三段转换 ✓）；②**DOM/排版依赖**——渲染（MathJax / Mermaid 是 JS 生态）、分页（浏览器排版）、DOCX 栅格化（canvas）**永远 web**；③**纯字节变换**——理论可下沉。
- **近期只做一件**（有证据 ✓）：读取加工顺路（判据①）——设计修订见《本地资源支持》读取侧产物扩形一节。
- **打包下沉已裁定不做**（用户 2026-12-15 ✓）：markdown 打包虽零 DOM 依赖（R4 无 DOM 宿主已证 ✓），但 25MiB 是**防御上限不是常态**——常态文档的 zip 组包在 web 端是毫秒级 ⇒⇒ 下沉省的是不存在的痛点，付的是双实现与对拍维护的成本 ⇒⇒ **web 端完成，维持现状**。HTML/DOCX/PDF 生产链锁死 web（判据②），其写盘本就经原生。
- **parse 的 Rust/WASM 化维持远期条件触发**：基准证据 + 对拍语料两样齐了再过判据三问（本节上文不变 ✓）。

## 5. 下一轮里不做的

- 不把 `render`/`export` 提前加进 `pureRoots`（依赖未清完，加进去就是恒红；R3 一次加两层）。
- 不动 Markdown 渲染行为、不动资产判法语义（每轮全量单测必须绿）。
- 不做独立包目录（R4 的事，物理搬家）。
- 不为"准备"而 Rust 化或 WASM 化任何无基准证据的段（§4）——能带走的是端口、契约与对拍语料，不是中途换写的代码。

## 6. 轮次与退出依据

| 轮                    | 内容                                                                                                                                                                                                                    | 退出依据                                                                                                                                                                                                                                                                                                                                                                                                                                | 状态                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **R1 非宿主端口**     | §2 表前四行：哈希/nonce、失败语义、`selfOrigin`、`remoteFetch`；测试 setup 一处装配                                                                                                                                     | lint + 全量单测绿；`src/core/{render,parse,model,policy,export}` 无 `platform/crypto`、`platform/fileFailure` import，无 `location`/`fetch` 全局引用                                                                                                                                                                                                                                                                                    | **已完成（2026-12-15）**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **R2 DOM 依赖收口**   | `dom()` 端口（结构化类型）接管 `documentAssets` 的 DOM 全局；`externalApi` 搬进引擎                                                                                                                                     | lint + 全量单测绿；`documentAssets` 源码无 `document`/`DOMParser`/`XMLSerializer` 标识符                                                                                                                                                                                                                                                                                                                                                | **已完成（2026-12-15）**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **R3 纯化与门禁扩容** | `SharedDom` 类与 `ExecutionResources` 类型入引擎；npm 白名单扩容；`render`+`export` 一起进 `pureRoots`；**渲染对拍语料**（文档夹具 + 期望产物，作为引擎公开面的一部分——任何候选实现 TS / WASM / 原生都可 A/B 对拍，§4） | ① `check-module-boundaries` 绿（**新规则**，不是存量绿）；② **审查**：§2 普查表逐行对账（每处有"已处置"的证据，不留"应该没了"）；③ 对拍语料**有测试消费**（不是摆设）；④ `SharedDom` 搬迁直接动分页 ⇒⇒ 分页/渲染的定向 e2e 冒烟（不是只跑存量全量）                                                                                                                                                                                     | **已完成（2026-12-15）**：①②③④ 全 ✓（①②见 §2 对账；③语料 `tests/fixtures/engine-corpus/` + `tests/unit/engine-corpus.test.ts`；④`pagination-shared-dom` + `paginated-preview-parity` 冒烟 4/4 ✓）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **R4 包化与门面**     | 独立 workspace member（`engine/`）；**门面 = 契约的物化**（一个入口 = API + 类型 + 诊断码表 + 版本，§3.1），公开面 = 渲染/分页/资产集（organize/freeze）/净化/产物；应用只 import 门面并装配端口                        | ① 引擎包**独立**构建与测试跑通（新 CI 档，不是应用里的跑法）；② **审查**：应用侧无引擎内部路径 import 的静态断言（新检查）；③ 公开面导出清单审查（只导 §3.1 设计的那些，不多导）；④ Web 包体 before/after 对照（打包方式变了，存量 e2e 答不了包体问题）；⑤ **无 DOM 宿主能产 Markdown 打包**（能力×端口矩阵的可执行证据，§3.1）；⑥ **任意产物可对拍**：对拍语料从渲染 html 扩到导出产物（html / 打包清单）——也是 §4 候选实现 A/B 的前提 | **部分完成（2026-12-15）**：② ✓（门面断言入 `check:boundaries` ✓，`enginePublicModules` 特批已删 ✓）；③ ✓（44 导出对账消费面，撤 `enginePorts()` 取回函数——类型面与 `ENGINE_VERSION` 是设计内契约 ✓）；⑤ ✓（`tests/unit/engine-bundle-nodom.test.ts`：node 环境 + parse5 版 `DomHost` 第二实现产打包，scheduler/parseXml 抛错占位全程未碰 ✓）；⑥ **单测面 ✓**（语料扩 `.expected-export.html` 两样本 + 宿主边界如实登记：math/diagrams/author-html 样本的导出对拍已落 e2e 真宿主（`tests/e2e/engine-corpus-export.spec.ts` ✓，金样同一份 ✓，2026-12-16 ✓））；④ **before 基线已记**（dist 10319 KB；Top：mathjax 2072K / index 1972K / elk 1432K——after 待包化后对照）；**① 批 A 完成（2026-12-16 ✓）**：物理迁移 + 全仓 import 重写 + 配置 + 四链绿（详见 §6.1 执行记录）；④ 的 after 对照与 CI 档 = 批 B 完成（2026-12-16 ✓，见 §6.1 批 B 执行记录） |

### 6.1 R4：包化迁移方案（批 A/批 B/面收口轮已于 2026-12-16 完成 ✓）

- **目录映射**：`src/core/{model,parse,policy,render,export,storage}` → `engine/src/`；`src/core/platform` 留应用（宿主适配 ✓）；`src/core/engine/` 门面族随包走（包的公开面）。`docs/contracts/` 被引擎读取的几份契约随包（判据"留给未来的是端口、契约、语料" ✓），应用侧脚本读的那份保持不动或双读——实施时按 `check:contracts` 的调用方清点定归属。
- **import 策略**：包内一律相对（包自包含 ✓）；应用 → `@marklflow/engine`（workspace 名 ✓）；`@/` 锚点保留给应用自身的 src/tests/scripts ✓。存量 `@/src/core/...` 的 909 静态与 12 动态（census 已入档 ✓）随迁移一次清——**census 数字是入档时快照，执行轮开头重跑一次**（门面化与 scripts 迁移已使它漂移 ✓）；**迁移工具走 AST 重写**（今天三次字符层事故在案 ⇒⇒ 门禁 `check:character-operations` 已立 ✓）。
- **配置清单**：vitest/vite alias、tsconfig×4 的 include 与 `paths`、`tsconfig.worker`（lib 只有 WebWorker——引擎包的 DOM 类型靠包内结构化类型 ✓ 门面族纪律不变 ✓）、探针 12 页与 `measure-architecture-baseline`/`pdf-probe-sample` 的 `new URL('/src/core/...')`（dev-server 路径全变）、`check:boundaries` 的 pureRoots/engineRoots/isEngineFacade 前缀、CI 工作流（新 CI 档：`engine/` 独立构建 + 测试 + 包体对照 ✓）。
- **分批与回滚点**：每批一个可验证终点（①目录搬移+包声明 → ②应用侧 import 重写 → ③配置与探针 → ④CI 档与包体 after 对照），批间跑 `bun run check:sync` 与定向 e2e（探针页是第三类宿主 ✓）。
- **批 A 执行记录（2026-12-16 完成 ✓）**：① 物理迁移（六域 → `engine/src/`、门面族 → `engine/` 根、`src/core/platform` → `src/platform`，`git mv` 保历史；子门面新增 `engine/model.ts`/`engine/parse.ts`）；② import 重写（codemod 一次收口 import / `vi.mock` 路径 / dev-server URL 字面量；**storage 拆分**：持久化五函数 → `src/platform/web/documentStore.ts`，引擎纯编码留包内，`createRenderNonce` 改经端口、新增 `reportFailure` 端口由 web 装配器接线——应用与测试统一 `@marklflow/engine/src/*` deep import，**面收口后置**到重构优化轮 ✓）；③ 配置（workspaces + 根依赖 `workspace:*` + engine 依赖清单如实声明；三条实录坑：**TS7 对 exports 恒等模式不补 `.ts`** ⇒⇒ 类型检查走 tsconfig paths；**tsconfig 子级 `paths` 整体覆盖 base** ⇒⇒ integration 重抄引擎映射；**`@` 锚点指仓库根** ⇒⇒ 应用引用是 `@/src/platform/...`；门禁四脚本路径常量与 walk 根同步，boundaries 目录判定全量换 `scripts/lib/specs.ts` 段链）；④ worker 入口相对 URL 随 platform 上移修正。验证：lint ✓ / typecheck 4 project ✓ / unit 182 文件 1296 用例 ✓ / e2e:probe ✓。（批 B 的"待做"清单已由下一条执行记录完成 ✓：引擎包独立 CI 档 ✓、包体 after 对照 ✓、验收基线裁定无需重生成 ✓）
- **批 B 执行记录（2026-12-16 完成 ✓）**：① 引擎独立档 `check:engine-package` 落地——engine 本位 `engine/tsconfig.json` 单独编（依赖两份环境声明：`vite/client` 的 `*?raw` ✓、`src/types` 的 pagedjs ✓）+ 消费方解析冒烟 `scripts/check-engine-package.ts`（exports 全部入口解析在包内 ✓、聚合门面裸导入关键导出在 ✓）；挂进 `check` 链（typecheck 之后 ✓）与 CI 步骤，`verification-gates` 清单测试同步登记，`docs/ci.md` 记档。② 包体 after：dist 10319 → **9950 KB（−3.6% ✓）**——Top 持平（mathjax 2071K / elk 1429K），index 1972 → 1815K 系引擎源码拆为独立 chunk（`src-*.js` 498K ✓）：**分块变化，非体积回归** ✓。③ 基线项定性修正：`architecture-a0-baseline.json` 是**冻结证据**（`measurementOutput` 明拒覆写 ✓），比对 schema 只含环境/夹具/时序预算、不涉路径——`src/core` 键在 schema 外的溯源区，比对链不依赖 ⇒⇒ **无需重生成**（批 A 时"会红"的判断有误，此处更正 ✓）。
- **面收口轮执行记录（2026-12-16 完成 ✓，四提交）**：① 门面补面——`model` 子门面补 4 文件（diagnosticCodes/encoding/engineVersion/localResource ✓）、新增第五子门面 `engine/policy.ts`（聚合不收纯层 ✓）、聚合补消费面符号；② src/+scripts 64 文件收敛（model/parse→子门面，storage/render/export/policy 域→聚合；受限 worker 图只达子门面 ✓ 163 错案不复发 ✓）；③ tests/ 116 文件收敛（import 全走门面 230→139 条；`vi.mock`/`vi.importActual` 改**相对路径**保模块 ID 与引擎内部一致——拦截语义不变 ✓；`engine-ports.test` 取 getter 的动态 import 走相对（门面故意不导 getter ✓）；`spec-ops.test` 逐字保留（测 parseSpec 本体 ✓）；checker 用例串改门面形态镜像新现实 ✓）；④ 门禁+物理收口——boundaries 增"包命名空间直捣 `engine/src` 一律红"、exports 删 `"./src/*"`、tsconfig paths 通配改六个显式门面路径、`check-engine-package` 增封口断言（deep 子路径解析必须抛 ✓）。验证：五链 + e2e:probe ×2 全绿。

## 7. 相关文档

- [Rust 侧技术选型判据](../development/rust-feature-criteria.md)：§4 判读的出处。
- [本地资源支持设计](local-resource-support-2026-11-09.md)：`ResourceSet` 是引擎 I/O 面的既成事实（组织修订 2026-12-15）。
- [工程最佳实践](../development/working-practices.md)：每轮"验证走 `package.json` 脚本、先 lint 后测试"。
