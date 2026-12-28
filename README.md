# MarkFlow (墨流)

> 面向文档排版、技术写作与多格式出版的 Markdown 桌面与 Web 工作台。

[![License: MIT](https://img.shields.io/badge/License-MIT-0d9488.svg)](./LICENSE)
[![React](https://img.shields.io/badge/React-19-149eca.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178c6.svg)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8.svg)](https://tailwindcss.com/)
[![CodeMirror](https://img.shields.io/badge/CodeMirror-6-d30707.svg)](https://codemirror.net/)
[![Tauri](https://img.shields.io/badge/Tauri-2-ffc131.svg)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-1.94-ea580c.svg)](https://www.rust-lang.org/)

> **发布前说明**：当前仓库处于 **v1.0 发布前准备阶段**（应用版本 `0.9.9`）。前端类型检查、21 道静态/契约门禁、单元测试、生产浏览器 E2E 与三平台 Rust 构建检查均已接入自动化 CI；Word/WPS 公式实机排版、Windows 静默 PDF 实机打印与桌面安装包验收仍以真机核验为准。变更明细见 [CHANGELOG.md](./CHANGELOG.md)。

---

## 核心特性

### 1. 现代双栏写作工作台

- **CodeMirror 6 源码编辑**：内置 Markdown 与多语言代码块语法高亮、软换行切换、自定义编辑区主题与实时对比度检测，支持应用级独立撤销/重做栈。
- **三栏可调布局与双向滚动同步**：文件与大纲侧边栏、源码编辑区、实时预览区可自由组合显隐；大纲支持深度折叠（`≥ 3` 级默认收起）与全文搜索过滤；基于单一位置事实模型提供编辑区与预览区双向同步滚动。
- **流式与分页双视图**：支持自由滚动的 HTML 流式预览（可选 `800 / 1024 / 1280 / 1440px` 或 `100% 铺满`）与基于 Paged.js 的 A4 / A3 / B5 纸张分页预览，预览分页、PDF 打印与图片导出共用同一份分页基线。

### 2. 四维主题与三域字体系统

- **四维独立主题**：工作界面外观（深色 / 浅色 / 跟随系统）、源码编辑区主题（跟随工作台或 6 套内置深/浅主题 + 8 槽自定义配色微调 + WCAG AA 对比度提示）、文档纸面主题（纯白 / 暖纸 / 柔灰 / 微青，与界面明暗严格解耦）以及代码块 / 公式 / 图形独立色板。
- **三域字体隔离管理**：工作台界面（含紧凑 / 标准 / 宽松缩放）、源码编辑区（字号 `12–24px`、行高 `1.30–2.20`）与文档呈现（`sans` / `serif` / `mono` 逻辑字体槽及新建文档默认值）互不干扰；桌面端自动枚举本机已安装字体，自定义字体名内置防 CSS 注入白名单校验。

### 3. 学术公式、工程图表与 Front Matter

- **YAML Front Matter**：支持文档顶部 `---` 块解析 `title`、`author`、`date`、`lang`，自动同步至导出默认文件名、HTML/PDF 元信息与 Word 文档属性。
- **数学公式引擎**：集成 MathJax 3.2.2，支持行内 `$...$` 与块级 `$$...$$` LaTeX 语法，提供 MathML 与 SVG 双模式，导出 DOCX 时原生生成 Word 可编辑 OMML 公式。
- **多引擎图表渲染**：原生支持 Mermaid 12（流程图、时序图、甘特图、类图等）与内置 Graphviz `dot` 渲染；桌面端可在 `markflow.toml` 的 `[diagrams]` 中按需开启受控本机 PlantUML 与 Graphviz 执行器（默认关闭、零 Shell 拼接、超时强杀）。
- **显式分页符**：独立一行输入 `---pagebreak---` 即可在分页预览、PDF、图片导出与 DOCX 中插入换页。

### 4. 十种导出产物（五组导出目标）

通过统一导出对话框提供 5 组目标、10 种落盘产物：

- **HTML 组**：可编辑单文件 HTML（`.markflow.html`，内嵌源载荷支持无损还原）与纯净静态阅读 HTML（`.html`，离线自包含）。
- **Word 文档**：原生生成 `.docx`（保留标题层级、表格、代码块、图片、显式分页、字体槽对齐及原生 OMML 数学公式，导出前自动进行兼容性预检）。
- **PDF 打印**：与分页预览共用同一纸张与样式基线；桌面端支持配置 Windows 静默 PDF 路径或浏览器打印对话框。
- **Markdown 组**：原始 `.md` 文件与含图片/资源清单的 Markdown 资源包（`.zip`，桌面端由原生流式打包）。
- **图片导出组**：支持**整篇一张**（超 5 页自动保护拦截）或**每页一张（ZIP 打包）**，可选 PNG / AVIF 编码（桌面端内置纯 Rust AVIF 编码器）与 `0–100` 质量调节。

### 5. 本地优先、便携桌面与数据安全

- **桌面原生存储与 Web 离线存储**：桌面端工作区采用 `<app_local_data_dir>/workspace/` 原子写盘（`.tmp` + 替换）与独立元数据；Web 端基于 IndexedDB 持久化。编辑去抖 `700ms` 自动落盘，坏记录自动隔离并提供原始字节恢复下载，绝不静默丢数据。
- **桌面文件关联与草稿隔离**：支持打开本地 `.md` 文件并建立关联（自动解析相对路径图片资源、保留原始 CRLF/LF 行尾、变更后 3 秒自动同步或手动 `Ctrl/Cmd+S` 写回）；支持草稿安全模式，避免误写回磁盘原件。
- **便携配置与隐私日志**：桌面发布版支持在应用目录旁放置手写 `markflow.toml` 覆写配置，运行日志优先落盘至 `<app_root>/log/`（只读安装目录自动回退至 `<app_local_data_dir>/log/`）；Web 端仅单向发射结构化日志事件，严禁记录文档正文与用户本机绝对路径。

---

## 快速开始

### 环境要求

- **Bun** `>= 1.4`（仓库统一包管理与脚本入口，见 [CONTRIBUTING.md](./CONTRIBUTING.md)）
- **Rust** `1.94.0`（仅桌面端构建或运行原生测试时需要，见 `src-tauri/rust-toolchain.toml`）

### 安装与运行

```bash
# 1. 安装依赖
bun install

# 2. 启动 Web 开发服务器（默认 http://localhost:3000）
bun run dev

# 3. 启动 Tauri 桌面端开发模式（需本地 Rust 工具链与对应平台系统依赖）
bun run tauri dev
```

### 构建与验证

```bash
# 生产构建（Web 静态产物输出至 dist/）
bun run build

# 本地日常全量静态检查 + 单元测试 + 生产构建
bun run check

# 桌面原生侧格式、单测与 clippy（含默认与 --all-features）
bun run check:rust

# 完整 6 条验证 lane（与 CI 完全一致）
bun run check:full
```

---

## 项目结构

```text
Marklflow/
├── engine/                 # 独立无 UI 核心引擎工作区包（@marklflow/engine）
│   └── src/
│       ├── model/          # 文档模型、纸张尺寸、主题词表与 10 种导出产物注册表
│       ├── parse/          # unified / remark / rehype 解析与 YAML Front Matter
│       ├── policy/         # 外来 HTML 净化边界、资产哈希与安全策略
│       ├── render/         # MathJax 公式、Mermaid/DOT 图表、色板与 Paged.js 分页
│       ├── export/         # HTML / DOCX (OMML) / Markdown 资源包导出核心
│       └── storage/        # 文档序列化、校验与存储版本兼容
├── src/                    # React 19 应用壳层
│   ├── application/        # 纯应用逻辑（工作区会话、同步滚动、导出服务、四维主题与三域字体）
│   ├── components/         # 工作台 UI（CodeMirror 6 编辑器、预览、侧边栏、设置/导出对话框）
│   ├── platform/           # 宿主隔离层（web/ 浏览器适配与 tauri/ 唯一原生 IPC 出口）
│   ├── presentation/       # 视图投影与辅助格式化
│   ├── styles/             # 语义色板 Token、界面样式与文档纸张样式
│   └── workers/            # 异步渲染 Worker
├── src-tauri/              # Tauri 2 Rust 桌面宿主
│   └── src/                # 原生文件访问、原子工作区、流式 ZIP、AVIF、本机图表、系统字体、日志与自绘窗口
├── conf/markflow.toml      # 桌面运行期只读基线配置
├── docs/                   # 架构、CI 与专题技术规格（入口见 docs/README.md）
├── scripts/                # 静态门禁、双端契约对账与开发态日志服务
└── tests/                  # 单元测试、Playwright 浏览器 E2E 与共享测试夹具
```

---

## 文档导航

- **[使用教程（TUTORIAL.md）](./TUTORIAL.md)**：界面操作、Markdown / 公式 / 图表语法、主题字体与 10 种导出指南。
- **[工程文档索引（docs/README.md）](./docs/README.md)**：架构说明、CI 门禁与 7 份核心技术规格（存储、主题字体、原生执行器、日志可观测性、版面读数、132 条核心不变量）。
- **[协作指南（CONTRIBUTING.md）](./CONTRIBUTING.md)** 与 **[开发规则（AGENTS.md）](./AGENTS.md)**：环境搭建、验证档位与分层红线。
- **[更新日志（CHANGELOG.md）](./CHANGELOG.md)** 与 **[第三方许可声明（THIRD_PARTY_NOTICES.md）](./THIRD_PARTY_NOTICES.md)**。

---

## 当前边界与后续方向

- **v1.0 实机验收范围**：自动化 CI 已覆盖前端静态门禁、单元测试、Linux/Windows 浏览器 E2E 及 Linux/macOS/Windows Rust 编译检查；Word/WPS 中 OMML 公式排版细节、Windows 真机静默 PDF 打印及桌面安装包签名/分发流程需结合目标真机环境完成最终核验。
- **1.0 后规划**：macOS / Linux 静默 PDF 打印路径补齐、视实际需求评估文档引擎独立 Rust Core 共享层（`crates/markflow-core`）及更多出版级排版模板。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。部分派生组件与第三方许可声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
