# 原生执行器端口与双端演进契约

本规格定义 MarkFlow 在**近期保持 Web 与 Tauri 桌面双端功能对等、暂不全盘 WASM 化**前提下的原生侧扩展边界与 Rust IPC 端口契约。本文档为规划与设计契约，未在 `CHANGELOG.md` 标注交付的条目不代表已实现。

---

## 1. 架构定位与单一事实源原则

为避免“同一套核心业务在 TS 与 Rust 中双写并持续漂移”，全仓能力按是否依赖浏览器 DOM/排版与是否引入双份业务规则分为三类：

| 类别                                                 | 适用范围                                                                                                                               | 执行分工                                                                                                                                                                                                    |
| :--------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. 契约统一 + 桌面 Rust IPC 加速（近期优先落地）** | 原生窗口外观与主题同步、导出流式打包与本地资源直装、本机 PlantUML/Graphviz 进程桥接、跨平台静默 PDF 齐平                               | 规则与清单由 `@marklflow/engine` 或中立端口唯一定义；桌面端由 `src-tauri/` 经 Tauri IPC 接管 OS 能力、重 IO 与二进制组装；Web 端走浏览器原生能力或按需懒加载轻量实现（沿用 `image_encode.rs` 的 AVIF 模式） |
| **B. 唯一纯逻辑核心（近期保持单份 TS）**             | Markdown 解析与行号映射、HTML 净化、语法高亮、三角色文档呈现模型、DOCX 文档树构建、SVG 对比度自适应                                    | 近期维持 `@marklflow/engine` 单一 TS 事实源，不在静态 Web 缺运行时前提下复制一份并行 Rust 实现                                                                                                              |
| **C. 浏览器物理边界（永久留在 WebView）**            | React 工作台 UI、编辑器输入与 IME 门控（含未来 CodeMirror 6）、DOM 几何读数与滚动同步、Mermaid SVG 布局测量、Paged.js 分页与截图栅格化 | 强依赖实时字体度量、帧级输入响应或浏览器 CSS/SVG 引擎，严禁跨 IPC 迁移                                                                                                                                      |

### 原生命令三档线程模型与受保护编码边界

为避免阻塞 UI 主线程或饿死 Tokio 异步 worker，桌面端受保护原生命令按负载性质分为三档执行（`src-tauri/src/files/ipc.rs`）：

1. **轻内存态同步（`in_command_span`）**：仅操作进程内内存表或轻窗口属性的命令（如 `release_native_file`、`sync_window_theme`）。
2. **重 I/O、子进程与 CPU 编码（`in_blocking_command_span`）**：经 `tauri::async_runtime::spawn_blocking` 卸载到阻塞线程池，覆盖文件读写/授权/同步、流式 ZIP 组装、原生工作区落盘、系统字体枚举与 AVIF 编码。
3. **非阻塞异步回调（`in_async_command_span`）**：系统文件打开/保存对话框先在命令 span 内同步完成来源守卫判定，再退出 span 作用域异步等待平台回调，避免跨 `.await` 持 span 或阻塞主线程。

此外，`encode_avif`（`WebCommand::EncodeAvif`）已纳入 `source_guard` 来源守卫与阻塞线程池，在全量解码前按 PNG IHDR 头校验体积（`<= 50 MiB`）与像素上限（单边 `<= 32768px`、总像素 `<= 64 MP`），且 `image` crate 关闭无关默认编解码器（`default-features = false, features = ["png", "avif"]`）。

### 向单一 Rust 核心（`crates/markflow-core`）平滑演进的预留门

本契约下所有新增 Rust 能力均按“薄 Tauri 命令壳 + 独立纯 Rust 模块”组织（与 `image_encode.rs` 同构）。后续若决定将 B 类纯计算核整体收归单一 Rust 源码，可无缝选择以下任一路径而无需推翻前端端口契约：

1. **局部按需 WASM（保持纯静态 Web）**：仅将无 OS/DOM 依赖的 `crates/markflow-core` 编译为按需加载 WASM 供 Web 端消费，桌面端继续直连原生机器码，UI/DOM/Mermaid/Paged.js 均不引入 WASM。
2. **同构 RPC 服务（服务化 Web）**：为同一个 `crates/markflow-core` 增加薄 HTTP/WebSocket 接口，桌面端走 Tauri IPC、Web 端走同契约 RPC，全仓零 WASM。

---

## 2. 契约一：原生窗口外观与主题同步

### 2.1 目标与痛点

当前 Windows 自定义无边框窗口（`src-tauri/src/chrome.rs`，`ChromeMode::Custom`）仅在 WebView 内部以 CSS `--mf-window-radius` 模拟圆角，且 `src-tauri/tauri.conf.json` 硬编码深色底色 `#0a0a0a`。切换浅色工作台、缩放窗口或触发原生菜单时，OS 窗口外框与底色仍停留深色或直角。

### 2.2 中立端口（前端）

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

- **Web 端实现**：同步 `<meta name="theme-color">`，`roundedCorners` 静默忽略。
- **桌面端实现**：转发至原生命令 `sync_window_theme`。

### 2.3 原生命令与平台契约（Rust）

- **命令注册**：加入 `src-tauri/src/commands.rs` 的 `WebCommand::SyncWindowTheme`（日志名 `"sync_window_theme"`），受 `source_guard` 准入保护。
- **输入校验**：`scheme` 仅接受 `"light" | "dark"`；`background_hex` 严格校验 `^#[0-9a-fA-F]{6}$`，非法值直接拒收。
- **Windows（`ChromeMode::Custom`）**：
  - 复用既有 `windows = "=0.62.2"`，仅增开 `Win32_Graphics_Dwm` feature，**不新增第三方 crate**。
  - 通过 `DwmSetWindowAttribute` 同步 `DWMWA_WINDOW_CORNER_PREFERENCE`（常规态 `DWMWCP_ROUND`，最大化态 `DWMWCP_DONOTROUND`，随窗口最大化状态变化自动更新）与 `DWMWA_USE_IMMERSIVE_DARK_MODE`。
  - 同步调用 Tauri `window.set_theme(...)` 与 `window.set_background_color(...)`。
  - 保留 `conf/markflow.toml` 中 `window.style = "windows"` 系统标题栏回退路径。
  - **实机验收项**：必须在 Windows 11 真机验证无边框窗口启用 DWM 圆角后不重现 `shadow(true)` 的 1px 白边，且弹窗遮罩、缩放、最大化还原与浅/深主题切换无闪角。
- **macOS（`ChromeMode::Overlay`）**：保留系统原生圆角与红绿灯，调用 `window.set_theme(...)` 与 `window.set_background_color(...)` 同步原生标题栏与右键菜单明暗。
- **Linux**：调用 `window.set_theme(...)` 与 `window.set_background_color(...)`，不依赖 Win32 DWM。

---

## 3. 契约二：流式导出打包与本地资源直装执行器

### 3.1 目标与痛点

当前导出 `markdown-bundle`（ZIP）、多页图片包或内联本地资源的离线文档时，桌面端需将本地图片经 `磁盘 -> Rust -> IPC(base64) -> JS 内存拼接 -> IPC(Vec<u8>) -> Rust -> 磁盘` 双倍拷贝，内存峰值高且需加载前端 `jszip` 分包。

### 3.2 中立打包清单契约（由 `@marklflow/engine` 唯一产出）

业务逻辑（目录结构、相对路径重写、文件名清洗、manifest 内容）仍保留在 `engine/` 单一事实源；平台层仅提供底层执行器：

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
  /** 归一化后的 POSIX 相对归档路径（禁止前导 `/`、盘符与 `..` 段）。 */
  readonly archivePath: string;
  readonly source: ArchiveEntrySource;
}

export interface ArchiveWriteRequest {
  readonly entries: readonly ArchiveManifestEntry[];
  /** 已由系统保存框授予的目标写入句柄（桌面）或建议文件名（Web）。 */
  readonly targetKey?: string;
  readonly suggestedName: string;
}
```

- **桌面端执行器（`WebCommand::WriteNativeZipManifest` / `write_native_zip_manifest`）**：
  - 由 Rust 在原生层直接流式组装 ZIP 并原子写入目标句柄；遇到 `authorized-resource` 条目时复用 `src-tauri/src/files/` 的授权目录解析与路径守卫直接读盘写入。
  - 桌面端导出 `markdown-bundle` 与多页图片包时**不再触发前端 `jszip` 动态导入**。
- **Web 端执行器**：消费同一份清单（浏览器端无 `authorized-resource`，由已读取的 `bytes` 条目提供），按需动态导入 `jszip` 生成 Blob 下载。

### 3.3 安全与资源红线

1. **路径不出原生层**：`targetKey` 与 `documentKey` 延续既有短期授权句柄模型，不接收任意原始文件系统路径。
2. **归档路径校验（双端同步收紧）**：引擎 `validateArchivePath` 与 Rust `zip_writer::validate_archive_path` 保持 1:1 规则对齐，独立复核每条 `archivePath`，拒绝绝对路径、反斜杠、**任意路径段中的冒号 `:`**（统一拦截 Windows 盘符、协议前缀与 NTFS ADS 流名）、空段、`.`/`..`、控制字符及重名条目。
3. **原子落盘与上限**：复用既有单文件与导出总字节上限；任一条目读取或压缩失败时回滚临时文件并向前端返回结构化失败码，不留半成品文件。

---

## 4. 契约三：本机图形引擎受控适配器

### 4.1 目标与端口对接

`@marklflow/engine` 已提供多引擎图形注册表（`DiagramRendererRegistry`）与 `DiagramEngineAdapter` 契约，并内置 Mermaid、轻量 Graphviz DOT 与 `diagramThemeToPlantUmlSkinparams()`。桌面端可通过原生命令为 `plantuml` / `puml`（及可选完整 `graphviz` / `dot`）注入本地执行器，同时不增加浏览器端包体积。

### 4.2 运行期显式配置（`conf/markflow.toml` 规划段）

为避免 `PATH` 环境变量劫持与不可控子进程调用，本机图形工具**默认关闭且必须显式配置**：

| 字段                    | 类型   | 默认值  | 说明                                                           |
| :---------------------- | :----- | :------ | :------------------------------------------------------------- |
| `diagrams.enabled`      | bool   | `false` | 显式总开关；为 `false` 时原生命令直接拒绝，零进程探测开销      |
| `diagrams.plantuml_bin` | string | `""`    | 可选本机 PlantUML 可执行文件绝对路径（需真实存在且为常规文件） |
| `diagrams.graphviz_bin` | string | `""`    | 可选本机 Graphviz `dot` 可执行文件绝对路径                     |
| `diagrams.timeout_ms`   | int    | `10000` | 单次渲染进程超时上限（范围 `1000..30000` 毫秒）                |

### 4.3 原生命令与进程沙箱契约（Rust）

- **命令注册**：`WebCommand::RenderNativeDiagram`（日志名 `"render_native_diagram"`），走 `with_command_identity` 来源守卫与独立日志 span。
- **非阻塞与自动同步隔离**：Rust 侧通过异步阻塞池（`spawn_blocking` / 独立后台线程）拉起外部进程并严格执行超时强杀，且在进程退出后对 stdout/stderr 管道排空施加宽限超时（`PIPE_DRAIN_TIMEOUT = 1s`），防止孙进程继承管道句柄导致无限挂起；前端挂载于既有渲染取消/版本号门控链路，绝不拖滞编辑输入与 3 秒自动写回（见 [runtime-and-ui.md](runtime-and-ui.md) §6）。
- **调用方式**：
  - 仅通过 `stdin` 写入图形源码、`stdout` 读回 UTF-8 SVG 文本（PlantUML 使用 `-tsvg -pipe`，Graphviz 使用 `-Tsvg`），**不经 Shell 拼接参数、不创建临时源码文件**。
  - 校验配置路径为真实存在的绝对常规文件（拒绝相对路径、目录或仅靠 `PATH` 隐式解析），设置输入上限（`<= 256 KiB`）与输出上限（`<= 4 MiB`），超时立即终止子进程。
- **渲染后处理单一事实源**：
  - 原生命令只返回原始 SVG 文本（非致命配置/执行失败以结构化诊断载荷返回，不冒充文件 I/O 失败码），**不在 Rust 重复实现主题色板或深色对比度逻辑**。
  - 前端适配器收到 SVG 后，统一流经 `sanitizeDocumentHtml` 安全净化与 `adaptDarkDiagramSvgContrast` 深色 WCAG 对比度自适应，确保与内置 Mermaid/DOT 及所有导出格式完全一致。
- **降级契约**：未启用、未配置或执行失败时返回明确诊断信息，前端沿用 `DiagramRendererRegistry` 现有降级机制（状态板/消息区提示 + 原码保留），不阻断预览与导出。

---

## 5. 契约四：跨平台静默 PDF 齐平（后续阶段）

- 维持现有 `PrintNativePdf` 命令与冻结 HTML 输入协议不变（`engine/src/export/pdfExporter.ts`）。
- Windows 延续 WebView2 `PrintToPdf`（已启用背景打印 `SetShouldPrintBackgrounds(true)`，完整保留浅色纸面色系与深色公式/图形卡片）。
- 后续按平台补齐 macOS `WKWebView` 静默 PDF 与 Linux WebKitGTK 静默 PDF 后端，保持与预览像素级一致，不引入与 HTML/CSS 分裂的异构排版引擎。

---

## 6. 渐进实施阶段与验收门禁

| 阶段         | 状态                | 交付范围                                                                                      | 必过本地门禁                                                                                  | 需实机验收项                                                                        |
| :----------- | :------------------ | :-------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| **Phase 1**  | 已入库，待实机验收  | 原生窗口圆角与浅/深主题同步（`sync_window_theme`）                                            | `bun run check` + `bun run check:rust` + `check:command-admission` + `check:native-isolation` | Windows 11 无边框圆角与无 1px 白边、弹窗遮罩、浅/深切换；macOS 标题栏与右键菜单明暗 |
| **Phase 2**  | 已入库，待实机验收  | 流式 ZIP 清单执行器（`write_native_zip_manifest`）                                            | 同上 + 导出产物单测与归档路径穿越/回滚单测                                                    | Windows/macOS 大图 `markdown-bundle` 与多页图片包导出内存与产物完整性               |
| **Phase 2a** | 已入库，待实机验收  | 原生 `commit_bytes` 无变更跳过物理落盘（对齐 [runtime-and-ui.md](runtime-and-ui.md) §6.5）    | `bun run check:rust`（含 `mtime` 不变与冲突/缺失守卫单测）                                    | 桌面端切换 Markdown 纸面/三主题后自动同步不触发磁盘 `mtime` 变更                    |
| **Phase 2b** | 已入库，待 E2E 复核 | 修复切换 `mathMode` 后流式预览 `data-preview-reference` 未失效（清零 `runtime-and-ui.md` §5） | `bun run check` + `bun run test:e2e:scroll`（或对应 E2E 用例）                                | 切换 MathML/SVG 后流式与分页缓存独立失效验证                                        |
| **Phase 3**  | 已入库，待实机验收  | 本机 PlantUML/Graphviz 受控适配器（`render_native_diagram`）                                  | `bun run check` + `bun run check:rust` + 超时/大小上限/禁用态单测                             | 实机本机 `plantuml` / `dot` 渲染、深色主题文字自适应与离线 HTML/PDF 导出一致性      |
| **Phase 4**  | 远期（按需触发）    | macOS/Linux 静默 PDF 齐平与 `crates/markflow-core` 演进评估                                   | 对应平台 `bun run check:full`                                                                 | 各桌面平台真实 PDF 输出与实体打印验收                                               |
