# 原生执行器端口与双端边界契约

本规格定义 MarkFlow 在**保持 Web 与 Tauri 桌面双端功能对等**前提下的原生侧边界、Rust 线程模型与 IPC 执行器端口契约。

---

## 1. 架构定位、三档线程模型与受保护编码边界

### 1.1 双端职责分层

为避免同一套核心业务在 TS 与 Rust 中双写漂移，全仓能力按职责划分为三类：

| 类别                             | 适用范围                                                                                                                             | 执行分工                                                                                                                                                      |
| :------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. 契约统一 + 原生 IPC 加速**  | 原生窗口外观与主题同步、流式 ZIP 导出与本地资源直装、纯 Rust AVIF 编码、本机 PlantUML/Graphviz 进程桥接、系统字体枚举、静默 PDF 打印 | 规则与清单由 `@marklflow/engine` 或中立端口唯一定义；桌面端由 `src-tauri/` 经受保护 IPC 接管 OS 能力、重 I/O 与二进制组装；Web 端走浏览器原生能力或懒加载实现 |
| **B. 唯一纯逻辑核心（TS）**      | Markdown 解析与行号映射、HTML 净化、语法高亮、三角色文档呈现模型、DOCX 文档树构建、SVG 对比度自适应                                  | 维持 `@marklflow/engine` 单一 TS 事实源，确保 Web 与桌面逻辑零漂移                                                                                            |
| **C. 浏览器物理边界（WebView）** | React 工作台 UI、CodeMirror 6 编辑与 IME 门控、DOM 几何读数与滚动同步、Mermaid SVG 布局测量、Paged.js 分页与截图栅格化               | 强依赖实时字体度量、帧级输入响应或浏览器 CSS/SVG 引擎，留在 WebView 执行                                                                                      |

### 1.2 原生命令三档线程模型与受保护编码边界

为避免阻塞 UI 主线程或饿死 Tokio 异步 worker，桌面端受保护原生命令按负载性质分为三档执行（`src-tauri/src/files/ipc.rs`）：

1. **轻内存态同步（`in_command_span`）**：仅操作进程内内存表或轻窗口属性的命令（如 `release_native_file`、`sync_window_theme`）。
2. **重 I/O、子进程与 CPU 编码（`in_blocking_command_span`）**：经 `tauri::async_runtime::spawn_blocking` 卸载到阻塞线程池，覆盖文件读写/授权/同步、流式 ZIP 组装、原生工作区落盘、系统字体枚举、本机图形进程与 AVIF 编码。
3. **非阻塞异步回调（`in_async_command_span`）**：系统文件打开/保存对话框先在命令 span 内同步完成来源守卫判定，再退出 span 作用域异步等待平台回调，避免跨 `.await` 持 span 或阻塞主线程。

此外，`encode_avif`（`WebCommand::EncodeAvif`）受 `source_guard` 来源守卫与阻塞线程池保护，在全量解码前按 PNG IHDR 头校验体积（`<= 50 MiB`）与像素上限（单边 `<= 32768px`、总像素 `<= 64 MP`），且 `image` crate 关闭无关默认编解码器（`default-features = false, features = ["png", "avif"]`）。

---

## 2. 原生窗口外观与主题同步（`sync_window_theme`）

### 2.1 中立端口（前端）

挂接于平台宿主窗口能力（`src/platform/windowChrome.ts` / `HostPlatform`），业务层不直接调用 `@tauri-apps/*`：

```ts
export interface WindowAppearanceSpec {
  readonly scheme: 'light' | 'dark';
  /** 与当前工作台画布底色一致的标准 #rrggbb 十六进制色值。 */
  readonly backgroundHex: string;
  /** 非最大化状态下请求 OS 级圆角外框（仅在支持的桌面平台生效）。 */
  readonly roundedCorners: boolean;
}

export interface WindowAppearancePort {
  syncAppearance(spec: WindowAppearanceSpec): Promise<void>;
}
```

- **Web 端**：同步 `<meta name="theme-color">`，`roundedCorners` 静默忽略。
- **桌面端**：转发至受守卫原生命令 `sync_window_theme`。

### 2.2 原生命令与平台契约（`src-tauri/src/chrome.rs`）

- **命令与校验**：注册为 `WebCommand::SyncWindowTheme`，受 `source_guard` 保护；`scheme` 仅接受 `"light" | "dark"`，`background_hex` 严格校验 `^#[0-9a-fA-F]{6}$`。
- **Windows（`ChromeMode::Custom`）**：复用既有 `windows` crate 增开 `Win32_Graphics_Dwm`，经 `DwmSetWindowAttribute` 同步 `DWMWA_WINDOW_CORNER_PREFERENCE`（常规态 `DWMWCP_ROUND`，最大化态 `DWMWCP_DONOTROUND`）与 `DWMWA_USE_IMMERSIVE_DARK_MODE`，并同步 `window.set_theme` 与 `window.set_background_color`；保留 `conf/markflow.toml` 中 `window.style = "windows"` 惯例外观选项。
- **macOS（`ChromeMode::Overlay`）与 Linux**：调用 `window.set_theme` 与 `window.set_background_color` 同步原生标题栏/菜单明暗与窗口底色。

---

## 3. 流式导出打包与本地资源直装执行器（`write_native_zip_manifest`）

### 3.1 中立打包清单契约（`@marklflow/engine` 唯一产出）

归档目录结构、相对路径重写、文件名清洗与清单内容统一由 `engine/` 生成，平台层仅负责底层执行：

```ts
export type ArchiveEntrySource =
  | {readonly kind: 'utf8'; readonly text: string}
  | {readonly kind: 'bytes'; readonly data: Uint8Array}
  | {
      /** 仅桌面原生执行器可用：按已授权文档句柄在原生层直接读盘装包，字节不跨 IPC。 */
      readonly kind: 'authorized-resource';
      readonly documentKey: string;
      readonly relativePath: string;
    };

export interface ArchiveManifestEntry {
  /** 归一化后的 POSIX 相对归档路径（禁止前导 `/`、冒号 `:` 与 `..` 段）。 */
  readonly archivePath: string;
  readonly source: ArchiveEntrySource;
}

export interface ArchiveWriteRequest {
  readonly entries: readonly ArchiveManifestEntry[];
  readonly targetKey?: string;
  readonly suggestedName: string;
}
```

- **桌面端（`WebCommand::WriteNativeZipManifest` / `src-tauri/src/zip_writer.rs`）**：由 Rust 在阻塞线程池中直接流式组装 ZIP 并原子写入目标句柄；遇到 `authorized-resource` 条目时复用 `src-tauri/src/files/` 的授权目录与路径守卫直接读盘写入，导出 `markdown-bundle` 与多页图片包时**不再触发前端 `jszip` 动态导入**。
- **Web 端**：消费同一清单，按需动态导入 `jszip` 生成 Blob 下载。

### 3.2 安全与资源红线

1. **路径不出原生层**：`targetKey` 与 `documentKey` 延续短期授权句柄模型，不接收任意原始文件系统路径。
2. **归档路径双端同步收紧**：引擎 `validateArchivePath` 与 Rust `zip_writer::validate_archive_path` 保持 1:1 规则对齐，独立复核每条 `archivePath`，拒绝绝对路径、反斜杠、**任意路径段中的冒号 `:`**（统一拦截 Windows 盘符、协议前缀与 NTFS ADS 流名）、空段、`.`/`..`、控制字符及重名条目。
3. **原子落盘与上限**：复用单文件与导出总字节上限；任一条目失败时回滚临时文件并返回结构化失败码，不留半成品。

---

## 4. 本机图形引擎受控适配器（`render_native_diagram`）

### 4.1 端口与运行期配置

`@marklflow/engine` 提供 `DiagramRendererRegistry` 与 `DiagramEngineAdapter` 契约，内置 Mermaid 与轻量 Graphviz DOT。桌面端通过 `render_native_diagram` 为 `plantuml` / `puml` 与可选完整 `graphviz` / `dot` 提供受控本机执行器。

为避免 `PATH` 劫持与不可控子进程调用，本机图形工具**默认关闭且必须显式配置**（见 `conf/markflow.toml` 及 [runtime-and-ui.md](runtime-and-ui.md) §1）：

| 字段                    | 类型   | 默认值  | 说明                                                           |
| :---------------------- | :----- | :------ | :------------------------------------------------------------- |
| `diagrams.enabled`      | bool   | `false` | 显式总开关；为 `false` 时原生命令直接拒绝，零进程探测开销      |
| `diagrams.plantuml_bin` | string | `""`    | 可选本机 PlantUML 可执行文件绝对路径（需真实存在且为常规文件） |
| `diagrams.graphviz_bin` | string | `""`    | 可选本机 Graphviz `dot` 可执行文件绝对路径                     |
| `diagrams.timeout_ms`   | int    | `10000` | 单次渲染进程超时上限（范围 `1000..30000` 毫秒）                |

### 4.2 原生进程沙箱与渲染单一事实源（`src-tauri/src/diagrams.rs`）

- **命令与非阻塞执行**：注册为 `WebCommand::RenderNativeDiagram`，经 `with_command_identity` 来源守卫并在 `spawn_blocking` 中运行；子进程超时强杀，退出后对 stdout/stderr 管道排空施加宽限超时（`PIPE_DRAIN_TIMEOUT = 1s`），防止孙进程继承管道挂死，绝不拖滞编辑输入与 3 秒自动写回。
- **零 Shell、零临时文件**：仅通过 `stdin` 传源码、`stdout` 读回 UTF-8 SVG（PlantUML 用 `-tsvg -pipe -charset UTF-8`，Graphviz 用 `-Tsvg`），强制输入上限（`<= 256 KiB`）与输出上限（`<= 4 MiB`）。
- **后处理单一事实源**：原生命令只返回原始 SVG 文本（非致命配置/执行失败以结构化诊断返回，不冒充文件 I/O 失败码）；前端统一流经 `sanitizeDocumentHtml` 安全净化与 `adaptDarkDiagramSvgContrast` 深色 WCAG 对比度自适应。未启用或失败时平滑降级并保留源码，不阻断预览与导出。

---

## 5. 跨平台静默 PDF 打印现状与后续齐平

- 统一使用 `PrintNativePdf` 命令与冻结 HTML 输入协议（`engine/src/export/pdfExporter.ts`）。
- **Windows（已实现）**：基于 WebView2 `PrintToPdf`（已启用 `SetShouldPrintBackgrounds(true)`，完整保留浅色纸面色系与深色公式/图形卡片）。
- **macOS / Linux（1.0 后规划）**：后续分别对接 `WKWebView` 与 WebKitGTK 静默 PDF 后端，保持与预览像素级一致，不引入异构排版引擎。

---

## 6. 实机验收范围与 1.0 后演进边界

### 6.1 自动化覆盖与真机验收清单

全部已落地执行器（`sync_window_theme`、`write_native_zip_manifest`、`commit_bytes` 零空写、`encode_avif`、`render_native_diagram`、`list_system_fonts`）均已纳入 `bun run check`、`bun run check:rust`、`check:commands` 与 `check:native` 自动化门禁。以下项需结合目标真机完成发布前核验：

- **Windows 11**：无边框窗口 DWM 圆角（无 1px 白边、弹窗遮罩与浅/深切换无闪角）、WebView2 静默 PDF 实机打印、Markdown 呈现变更自动同步不改磁盘 `mtime`。
- **macOS / Windows**：含大图 `markdown-bundle` 与多页图片包的流式 ZIP 内存占用与产物完整性；实机 `plantuml` / `dot` 渲染、深色自适应与离线导出一致性。

### 6.2 1.0 后可选演进预留

所有原生执行器均遵循「薄 Tauri 命令壳 + 独立纯 Rust 模块」结构。后续若需将纯计算核收归单一 Rust 源码（`crates/markflow-core`），可在不推翻前端中立端口契约的前提下平滑选择按需局部 WASM（纯静态 Web）或同构 RPC 服务（零 WASM）路径。
