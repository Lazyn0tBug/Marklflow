# MarkFlow 架构说明

MarkFlow 是一个面向 Web 与 Tauri 桌面端的本地 Markdown 写作与多格式排版工具。架构围绕**纯逻辑引擎、应用编排层、平台适配层、桌面原生壳**四层边界组织，并通过 21 项静态与契约门禁持续守护。

---

## 1. 分层与模块地图

```text
engine/                     独立工作区包 @marklflow/engine（纯模型、解析、渲染、导出与存储）
  src/model/                文档模型、纸张尺寸、10 种导出格式注册表、运行预算、预览主题与色板
  src/parse/                unified / remark / rehype 解析与 YAML Front Matter 提取
  src/policy/               外来 HTML 净化规则、URL/样式白名单与安全策略
  src/render/               Markdown 渲染、语法高亮、MathJax、Mermaid/DOT、Paged.js 分页、DOM 调度
  src/export/               统一冻结导出源与内建格式导出核心（HTML / DOCX OMML / PDF / Markdown ZIP）
  src/storage/              纯文档序列化、版本校验与损坏恢复模型

src/                        Web / 桌面共享前端应用（React 19 + TypeScript + Tailwind CSS v4）
  application/              用例编排、文档会话、撤销栈、串行命令通道、草稿防抖、版面读数端口、四维主题与三域字体、双 Worker 调度
  platform/                 中立平台接口与 Web / Tauri 实现（文件 I/O、原子工作区、通知、窗口外框、本地资源、截图捕获）
  components/               React 工作台 UI（CodeMirror 6 编辑器、流式/分页预览、大纲、统一设置弹窗、导出弹窗）
  styles/                   模组化工作台样式（tokens / workbench / editor / preview）与独立文档纸面样式（document.css）

src-tauri/                  Tauri 2 桌面原生壳（Rust）
  src/app_root.rs           开发期仓库根与发布期可执行文件目录解析
  src/chrome.rs             自绘无边框窗口、DWM 圆角与原生明暗主题同步
  src/config.rs             conf/markflow.toml 基线 + <app_root>/markflow.toml 用户覆写加载
  src/diagrams.rs           受控本机 PlantUML / Graphviz 渲染执行器（默认关闭、超时强杀）
  src/files/                受守卫原生文件句柄、读写上限、原子写回、持久化文件绑定账本
  src/fonts.rs              本机系统已安装字体家族名枚举（零路径泄露）
  src/image_encode.rs       受来源守卫与头校验保护的纯 Rust AVIF 编码器
  src/logging/              便携优先按日轮转文件日志与前端单向 web_event 接收通道
  src/paper.rs              纸张毫米常量（与 engine/src/model/paperSizes.ts 直接对账）
  src/pdf_print.rs          Windows WebView2 静默 PDF 打印链（print_com / print_host / output_host）
  src/platform.rs           跨平台机制隔离模块
  src/window_state.rs       桌面窗口几何持久化与多显示器越界保护
  src/workspace_store.rs    纯 Rust 原子工作区（<app_local_data_dir>/workspace/）与首帧 bootstrap 注入
  src/zip_writer.rs         原生流式 ZIP 组装器（支持授权本地资源直装与归档路径守卫）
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

### 2.2 四维外观主题、三域字体与 CSS 模组化

- **工作台界面主题（Workbench Theme）**：独立的语义 CSS Token 体系（唯一出处 `src/styles/tokens.css`），支持深色、浅色与跟随系统切换，并经 `sync_window_theme` 同步桌面原生窗口外观与圆角；界面层禁止硬编码颜色值与 `dark:` 工具类（`scripts/check-interface-palette.ts` 强制）。
- **编辑区主题、CM6 语法高亮与三域字体**：源码编辑区基于 CodeMirror 6，支持跟随工作台或 6 套内置深/浅主题、8 槽自定义配色微调及实时 WCAG AA 对比度提示；工作台界面、源码编辑区与文档逻辑字体槽（`sans` / `serif` / `mono`）三域隔离配置，桌面端通过 `list_system_fonts` 提供本机字体候选，文档首选字体同步透传至预览、HTML 与 DOCX 导出（详见 [编辑区主题与字体规格](specs/editor-theme-and-typography.md)）。
- **文档呈现主题（纸面 + 三角色模型）与统一设置**：独立于界面主题的浅色**纸面**（`paperTheme`）与并列的三类内容呈现角色——**代码块**（`codeTheme`）、**公式**（`formulaTheme`，兼顾 MathML 与 SVG 渲染及导出）与**图形**（`diagramTheme`，统一覆盖 Mermaid、Graphviz、PlantUML 等图形引擎，含深色观感下的 WCAG 对比度自适应）。工作台偏好、文档呈现与纸张导出配置统一收口于 `SettingsDialog` 三分区设置弹窗。
- **CSS 分层与模组化**：`src/index.css` 显式声明层序 `@layer theme, base, mf-message, components, utilities;` 并限定 Tailwind v4 仅扫描 `src/` 与 `index.html`，按职责拆分 `tokens.css`、`workbench.css`、`editor.css`、`preview.css`；`src/styles/document.css` 与 `src/presentation/messages/messages.css` 保持零 Tailwind 依赖、可独立加载与离线导出复用。

### 2.3 预览管线、双 Worker 调度与构建分包

- **输入与防抖**：CodeMirror 6 编辑输入经 IME 合成态门控与尾随防抖，避免中文输入法组合态触发无效重排或自动写回；撤销/重做与修订号仍由应用会话作为唯一事实源管理。
- **缓存与失效**：预览缓存以「文档 ID + 预览模式 + Markdown 哈希 + 渲染配置版本」为身份键，按字节 LRU 淘汰。
- **共享 DOM 属主**：分页与导出捕获通过 `domScheduling.ts` 串行占用共享 DOM 舞台（优先级 `export > foreground > background`），保证宿主清理不留残骸。
- **按需加载与分包**：`mermaid`、`jszip`、`pagedjs`、`ExportModal`（含 `docx` 导出链）均按需动态导入；`vite.config.ts` 通过 Rolldown `codeSplitting` 稳定切分 `vendor-react`、`vendor-editor`、`vendor-css-data`、`vendor-css-tree`、`vendor-markdown`、`vendor-utils`、`vendor-ui` 与 `vendor-docx`，控制入口包体积。

### 2.4 原生侧安全边界、便携定位与 Rust 规范

- **路径不出原生层与三档执行模型**：原生文件选择只向前端发放短期授权句柄 `key`，所有读写、流式 ZIP、AVIF 编码、本机图形渲染与系统字体枚举均经受守卫命令执行（`scripts/check-commands` 强制），并按轻内存同步 / 重 I/O 与编码阻塞池 / 对话框非阻塞回调三档分离（详见 [原生执行器端口契约](specs/native-executor-ports.md)）。
- **便携配置与原生工作区存储**：桌面端运行期配置覆写（`<app_root>/markflow.toml`）与发布版运行日志（`<app_root>/log/`，只读安装目录回退 `<app_local_data_dir>/log/`）采用便携优先策略；文档本体、损坏恢复槽、偏好、会话与文件关联账本收敛于 `<app_local_data_dir>/` 原子存储，首帧经 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 零闪烁注入（详见 [数据、存储与配置规格](specs/data-and-storage.md)）。
- **单向日志与零文件系统接触**：Web 端只负责单向发射受控日志，不感知也不操作本地日志目录；级别门禁、诊断锚点与优雅退出规则详见 [日志与可观测性规格](specs/logging-and-observability.md)。
- **TS ↔ Rust 常量直连对账**：无独立 JSON 契约中间层——消息词表、导出产物、原生失败码、纸张尺寸与读写字节上限全部以代码为唯一事实源，由静态脚本或单测直接解析两端源码校验。
- **Rust 工程红线**：全量 `cargo clippy --all-targets -- -D warnings` 与 `--all-features` 零警告；优先使用 `#[expect(..., reason = "...")]` 而非宽泛 `#[allow(...)]`；生产路径避免无依据的 `unwrap()`；同步维护 `Cargo.lock`。

---

## 3. 发布前验收边界与 1.0 后展望

- **v1.0 真机验收边界**：自动化 CI 已完整覆盖前端静态门禁、单元测试、Linux/Windows 浏览器 E2E 与三平台 Rust 编译/测试；Windows 静默 PDF 实机打印、Windows 11 DWM 无边框圆角观感、Microsoft Word / WPS 原生 OMML 公式与自定义字体渲染以及桌面安装包签名分发需结合目标真机独立核验。
- **1.0 后可选演进**：
  - 补齐 macOS（`WKWebView`）与 Linux（WebKitGTK）静默 PDF 打印后端；
  - 视实际跨端计算需求评估文档纯计算核心收归 `crates/markflow-core` 的路径（见 [原生执行器端口契约](specs/native-executor-ports.md) §1）。
