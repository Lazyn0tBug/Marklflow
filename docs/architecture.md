# MarkFlow 架构说明

MarkFlow 是一个面向 Web 与 Tauri 桌面端的本地 Markdown 写作与多格式排版工具。架构围绕**纯逻辑引擎、应用编排层、平台适配层、桌面原生壳**四层边界组织，并通过静态边界门禁持续守护。

---

## 1. 分层与模块地图

```text
engine/                     独立工作区包 @marklflow/engine（纯模型、渲染、导出插件与策略）
  src/model/                文档模型、纸张尺寸、导出格式清单、运行预算、预览主题与色板
  src/policy/               外来 HTML 净化规则与安全策略
  src/render/               Markdown 解析、语法高亮、MathJax、Mermaid、Paged.js 分页、DOM 调度
  src/export/               统一冻结导出源与内建格式插件注册表（ExportRegistry）
  src/storage/              纯文档存储模型与序列化

src/                        Web / 桌面共享前端应用
  application/              用例编排、文档会话、撤销栈、串行命令通道、草稿防抖、版面读数端口、双 Worker 调度
  platform/                 中立平台接口与 Web / Tauri 实现（文件 I/O、通知、窗口外框、本地资源、截图捕获）
  components/               React 工作台 UI（编辑器、流式/分页预览、大纲、统一设置弹窗、导出弹窗）
  styles/                   模组化工作台样式（tokens / workbench / editor / preview）与独立文档纸面样式（document.css）

src-tauri/                  Tauri 2 桌面原生壳（Rust）
  src/files/                受守卫的原生文件句柄、读写上限、原子写回、静默 PDF 打印
  src/logging/              UTC 按日轮转文件日志与前端结构化日志通道
  src/config.rs             conf/markflow.toml 运行期配置加载
  src/paper.rs              纸张毫米常量（与 TS engine/src/model/paperSizes.ts 直接对账）
  src/image_encode.rs       原生 AVIF 编码支持
```

### 核心依赖规则（由 `scripts/check-module-boundaries.ts` 强制）

1. **`@marklflow/engine` 零反向依赖**：`engine/` 不得引用 `src/`、`docs/` 或平台宿主实现；应用层通过包门面（`@marklflow/engine` 或子门面 `@marklflow/engine/model` 等）消费引擎，受限编译环境（如 Worker）仅引入无 DOM 子门面。
2. **宿主隔离**：所有 Tauri IPC 调用集中在 `src/platform/tauri/`；业务与组件层面向中立的 `HostPlatform` 能力接口编程，不直接导入 `@tauri-apps/*`（`scripts/check-native-isolation.ts` 强制）。
3. **版面读数隔离**：组件与同步层只通过 `src/application/layout/readings.ts` 读取版面几何（`scripts/check-layout-readings.ts` 强制）。

---

## 2. 核心子系统

### 2.1 导出插件注册表（`ExportRegistry`）

- 导出链路统一先冻结当前文档修订与排版快照（`prepareExportContent`），确保所有导出格式与预览内容一致。
- 内建 5 组导出插件（覆盖全部 10 种封闭产物：`editable-html`、`reading-html`、`docx`、`print-pdf`、`markdown`、`markdown-bundle`、`image-png`、`image-avif`、`image-pages-png`、`image-pages-avif`），统一通过 `ExportRegistry` 登记格式元数据、弹窗配置槽位与执行器。
- `EXPORT_FORMATS` / `EXPORT_FORMAT_SPECS`（TS）与 Rust `export_formats!` 宏由 `scripts/check-export-artifacts.ts` 与 `scripts/check-message-vocabulary.ts` 直接对账。

### 2.2 界面主题、文档呈现三角色模型、统一设置与 CSS 模组化

- **工作台界面主题（Workbench Theme）**：独立的语义 CSS Token 体系（唯一出处 `src/styles/tokens.css`），支持默认深色、浅色与跟随系统切换，界面层禁止硬编码颜色值与 `dark:` 工具类（`scripts/check-interface-palette.ts` 强制）。窗口自绘圆角边框与弹窗遮罩共享 `--mf-window-radius` / `--mf-frame-inset` 同心内缩令牌，确保弹窗遮罩期间窗口圆角边框始终清晰。
- **CSS 分层与模组化**：`src/index.css` 作为薄入口显式声明层序 `@layer theme, base, mf-message, components, utilities;` 并限定 Tailwind v4 仅扫描 `src/` 与 `index.html`，按职责拆分 `tokens.css`、`workbench.css`、`editor.css`、`preview.css`；`src/styles/document.css`（文档纸面）与 `src/presentation/messages/messages.css`（消息区）保持零 Tailwind 依赖、可独立加载与离线导出复用。
- **文档呈现主题（纸面 + 三角色模型）与统一设置**：独立于界面主题的**纸面**（`paperTheme`）与并列的三类内容呈现角色——**代码块**（`codeTheme`，纯 JS 语法高亮，行内代码仍跟随纸面）、**公式**（`formulaTheme`，提供「跟随正文」「学术蓝墨」「浅灰卡片」「深色板书」四档呈现色板，`--mf-formula-inline-ink` 保障浅色纸面行内公式始终深墨可读，兼顾 MathML 与 SVG 渲染及导出）、**图形**（`diagramTheme`，面向 Mermaid、Graphviz、PlantUML 及可扩展图形引擎的统一四档观感词表、跨引擎色板与 `DiagramRendererRegistry` 适配器契约；深色观感下经 `themeVariables`、宿主色隔离与 WCAG 对比度自适应，保证节点/画布文字与连线在深色底板或作者自定义浅色节点上均清晰可读，并向后兼容读入历史 `mermaidTheme` 字段）；图像属于用户内容不参与主题化。工作台偏好、文档呈现与纸张导出配置统一收口于 `SettingsDialog` 两栏设置弹窗，预览工具栏仅保留直达「文档呈现」分区的快捷入口。

### 2.3 预览管线、双 Worker 调度与构建分包

- **输入与防抖**：编辑输入经过 IME 合成态门控与尾随防抖，避免中文输入法组合态触发无效重排。
- **缓存与失效**：预览缓存以「文档 ID + 预览模式 + Markdown 哈希 + 渲染配置版本」为身份键，按字节 LRU 淘汰。
- **共享 DOM 属主**：分页与导出捕获通过 `domScheduling.ts` 串行占用共享 DOM 舞台（优先级 `export > foreground > background`），保证宿主清理不留残骸。
- **按需加载与分包**：`mermaid`、`jszip`、`pagedjs`、`ExportModal`（含 `docx` 导出链）与 `RoadmapModal` 均按需动态导入；`vite.config.ts` 通过 Rolldown `codeSplitting` 稳定切分 `vendor-react`、`vendor-css-data`、`vendor-css-tree`、`vendor-markdown`、`vendor-utils`、`vendor-ui` 与 `vendor-docx`，控制入口包与依赖分包体积。

### 2.4 原生侧安全边界与 Rust 规范

- **路径不出原生层与三档执行模型**：原生文件选择只向前端发放短期授权句柄 `key`，所有读写、编码与目标状态检测均经受守卫命令执行（`scripts/check-command-admission.ts` 强制），并按轻内存同步 / 重 I/O 与编码阻塞池 / 对话框非阻塞回调三档分离（详见 [原生执行器端口契约](specs/native-executor-ports.md)）。
- **单向日志与零文件系统接触**：Web 端只负责单向发射受控日志，不感知也不操作本地日志目录；级别门禁、诊断锚点与优雅退出规则详见 [日志与可观测性规格](specs/logging-and-observability.md)。
- **TS ↔ Rust 常量直连对账**：无独立 JSON 契约中间层——消息词表、导出产物、原生失败码、纸张尺寸与读写字节上限全部以代码为唯一事实源，由静态脚本或单测直接解析两端源码校验。
- **Rust 工程红线**：
  - 全量 `cargo clippy --all-targets -- -D warnings` 与 `--all-features` 零警告。
  - 优先使用 `#[expect(..., reason = "...")]` 而非宽泛 `#[allow(...)]`；生产路径避免无依据的 `unwrap()`。
  - 仅在明确解决安全、正确性或平台能力缺口时引入新 crate，且须同步维护 `Cargo.lock`。

---

## 3. 演进方向（非已交付声明）

以下事项处于路线规划或分阶段验证状态，未在 `CHANGELOG.md` 标注完成前不代表已交付：

- **编辑器引擎升级、编辑区主题与字体管理**：按 [编辑区主题、语法高亮与全应用字体管理规格](specs/editor-theme-and-typography.md) 分阶段推进编辑区双层主题令牌、三域全应用字体管理与 CodeMirror 6 语法高亮迁移（已先行抽象编辑命令端口与测试替身）。
- **原生执行器端口演进**：在双端对等与单一事实源原则下，按 [原生执行器端口契约](specs/native-executor-ports.md) 分阶段推进原生窗口圆角与明暗主题同步、流式导出打包执行器及本机 PlantUML/Graphviz 受控适配器。
- **数据、存储与配置汇聚**：按 [数据、存储与配置汇聚规格](specs/data-and-storage.md) 分阶段推进统一偏好收口、工作区会话恢复、桌面端写入根统一及原生 `workspace.db` 汇聚。
- **跨平台桌面验收**：Windows 静默 PDF 导出、Word/WPS 原生 OMML 公式编辑以及 macOS/Linux 桌面安装包需按各自真实平台完成端到端实测验收。
