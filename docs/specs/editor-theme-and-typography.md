# 编辑区主题、语法高亮与全应用字体管理规格

本规格定义 MarkFlow 编辑区独立主题、基于 CodeMirror 6（CM6）的 Markdown 语法高亮，以及覆盖「工作台界面 / 源码编辑区 / 文档呈现与导出」三域的全应用字体管理架构与分步实施契约。本文档为演进规划与架构契约，未在 `CHANGELOG.md` 标注交付的阶段条目不代表已实现。

---

## 1. 目标与架构原则

### 1.1 四维正交外观模型

MarkFlow 的视觉配置拆分为四个相互正交的维度，避免单一开关牵一发动全身：

| 维度             | 作用对象                                 | 事实源归属                         |
| :--------------- | :--------------------------------------- | :--------------------------------- |
| 工作台界面主题   | 顶栏、侧栏、标签栏、弹窗、状态台、底衬   | `WorkbenchPreferences.theme`       |
| 编辑区主题与高亮 | 编辑区背景、行号栏、选区、光标与语法配色 | `WorkbenchPreferences.editorTheme` |
| 全应用字体管理   | 界面字体、编辑区排版、文档默认字体映射   | `WorkbenchPreferences.typography`  |
| 文档纸面与呈现   | 流式/A4 预览纸面、代码块、公式、图形     | `DocumentRecord.theme`（单文档）   |

### 1.2 核心红线

1. **CSS 变量驱动与零硬编码色**：所有工作台、编辑区画布与语法高亮颜色均通过纯层令牌表映射为 CSS 自定义属性注入根元素；组件与样式层严禁硬编码原始色阶与 `dark:` 工具类（由 `scripts/check-interface-palette.ts` 强制）。
2. **首帧零闪烁**：新增的 `editorTheme` 与 `typography` 均并入 `WorkbenchPreferencesSnapshot`（复用 Web `markflow_preferences_v1` 与桌面 `<app_local_data_dir>/workspace/preferences.json` + 首帧 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 注入，详见 [数据、存储与配置汇聚规格](data-and-storage.md)）。
3. **编辑区单层渲染（CM6 路线）**：在开放自定义中英文/非等宽字体与自由字号行高的前提下，采用 CodeMirror 6 替代 `<textarea>`，不引入透明 `<textarea>` 叠加层，从根源避免跨平台 DPI 缩放与中文 IME 下的光标错位与重影。
4. **安全与宿主隔离**：
   - 任意自定义字体名在进入 CSS 前必须经过严格字符白名单校验与安全引号包裹，杜绝 CSS 注入；
   - 桌面端系统字体枚举经受保护原生命令返回去重后的字体家族名列表，**严禁向前端暴露任何本地字体文件路径**（与 `INV-SELECT-1` 同口径）。

---

## 2. 编辑区主题与语法高亮契约

### 2.1 配置模型

```ts
export interface EditorThemePreference {
  /** `'follow-workbench'` 跟随当前工作台明暗自动匹配内置编辑区主题，或显式指定独立主题 ID。 */
  readonly themeId: string;
  /** Phase 3 预留：基于所选预设微调的局部色值覆写（Phase 1–2 默认不启用，只读透传）。 */
  readonly customOverrides?: Readonly<Partial<EditorSurfaceTokens & EditorSyntaxTokens>>;
}
```

- **默认行为**：`themeId = 'follow-workbench'`，自动根据当前已解析的工作台明暗（`dark` / `light`）映射到对应的默认深色或浅色编辑区画布与语法色板，保证既有用户升级后零突兀变化。
- **独立预设**：支持「深色外壳 + 暖白专注写作区」或「浅色外壳 + 深色夜间编辑区」自由组合；内置预设覆盖默认深/浅、护眼暖纸、低饱和暗墨、高对比冷灰与经典代码风格（如 Nord / Solarized 风格），全部驻留纯层 `src/application/theme/editorPalettes/`。
- **未知主题回退**：持久化中出现已移除或非法 `themeId` 时，静默回落至 `'follow-workbench'`，不抛错、不阻断启动。

### 2.2 双层语义令牌（画布层 + 语法层）

为了做到「数据契约一次成型、Phase 1 先落主题与字体、Phase 2 接入 CM6 语法高亮零迁移」，编辑区主题定义统一包含两层令牌：

#### 画布与交互层（`EditorSurfaceTokens` → `--mf-editor-*`）

| 令牌键         | CSS 变量                    | 用途                                     |
| :------------- | :-------------------------- | :--------------------------------------- |
| `bg`           | `--mf-editor-bg`            | 编辑区画布底色                           |
| `gutter`       | `--mf-editor-gutter`        | 行号栏底色                               |
| `gutterActive` | `--mf-editor-gutter-active` | 当前光标所在行的行号文字色               |
| `ink`          | `--mf-editor-ink`           | 默认正文墨色                             |
| `muted`        | `--mf-editor-muted`         | 行号、占位符、弱化标记符（如 `#` / `*`） |
| `selection`    | `--mf-editor-selection`     | 文本选区底色                             |
| `caret`        | `--mf-editor-caret`         | 光标颜色                                 |
| `activeLine`   | `--mf-editor-active-line`   | 当前活动行微弱底衬                       |
| `border`       | `--mf-editor-border`        | 行号栏分隔线与编辑区边框                 |

#### 语法高亮层（`EditorSyntaxTokens` → `--mf-syntax-*`）

与预览端代码块色板（`engine/src/render/codePalettes.ts`）保持同一套命名语义，覆盖 Markdown 结构与嵌套围栏代码：

- **Markdown 结构令牌**：`heading`、`strong`、`emphasis`、`quote`、`link`、`url`、`listMarker`、`codeBg`、`codeInk`、`math`（`$...$` / `$$...$$`）、`directive`（`---pagebreak---` 与 YAML Frontmatter）。
- **围栏代码通用令牌**：`comment`、`keyword`、`string`、`number`、`type`、`function`、`operator`、`punctuation`。

> 对比度护栏：所有内置编辑区预设须通过单测校验正文 `ink` 与画布 `bg` 达到 WCAG AA（`>= 4.5:1`）；Phase 3 开放自定义色值覆写时，在设置面板实时计算并提示低对比度风险。

---

## 3. 全应用字体管理（三域分层契约）

### 3.1 数据结构

```ts
export type UiFontScale = 'compact' | 'default' | 'comfortable';

export interface FontSelection {
  /** 内置预设 ID（如 `'system-sans'`、`'jetbrains-mono'`）或 `'custom'`。 */
  readonly presetId: string;
  /** 当 `presetId === 'custom'` 时生效的用户指定系统字体家族名（单名称，不含回退链）。 */
  readonly customFamily?: string;
}

export interface TypographyPreferences {
  readonly ui: {
    readonly font: FontSelection;
    readonly scale: UiFontScale;
  };
  readonly editor: {
    readonly font: FontSelection;
    /** 编辑区字号（px），受界范围 12–24，默认 14。 */
    readonly fontSize: number;
    /** 编辑区行高倍数，受界范围 1.3–2.2，默认 1.65。 */
    readonly lineHeight: number;
  };
  readonly document: {
    /** 新建文档默认采用的逻辑字体槽。 */
    readonly defaultFamily: 'sans' | 'serif' | 'mono';
    /** 应用级三逻辑槽对应的具体字体选型，用于渲染默认映射与导出对齐。 */
    readonly sans: FontSelection;
    readonly serif: FontSelection;
    readonly mono: FontSelection;
    /** 新建文档默认正文字号（px，12–24，默认 15）与行高（1.3–2.2，默认 1.75）。 */
    readonly defaultFontSize: number;
    readonly defaultLineHeight: number;
  };
}
```

### 3.2 三域作用机制与既有不变量对齐

1. **工作台界面字体（`ui`）**：
   - 映射为根元素 `--mf-ui-font` 与 `--mf-ui-scale`（`compact: 0.9375` / `default: 1` / `comfortable: 1.0625`），替换 `src/styles/tokens.css` 中写死的 `body { font-family: ... }`。
   - **图标光学对齐联动**：界面字体或缩放档位变更后，须重新触发 `src/platform/web/textMetrics.ts` 计算并更新 `--mf-icon-optical-offset`，确保侧栏与工具栏图标基线不偏移。
2. **源码编辑区排版（`editor`）**：
   - 映射为 `--mf-editor-font`、`--mf-editor-font-size`（同步驱动 `--mf-code-size`）与 `--mf-editor-line-height`。
   - **修复固定行高**：`src/styles/editor.css` 将写死的 `line-height: 1.5rem` 改为相对倍数 `line-height: var(--mf-editor-line-height, 1.65)`，避免大字号下文字行间挤压。
   - **守住 `1ch` 顶部通道间距契约（[runtime-and-ui.md](runtime-and-ui.md) §2）**：`src/styles/preview.css` 中 `.mf-doc.mf-reading-document::before` 与编辑器 `.mf-source-text` 共享同一对 `--mf-editor-font` 与 `--mf-code-size`，确保无论用户如何调节编辑区字体与字号，双栏首行留白通道始终逐像素相等。
   - **几何重测联动**：字体、字号、行高任一变化（以及异步字体触发 `document.fonts` `loadingdone`）时，Phase 1 须置 `stale.current = true` 刷新替身几何并通知 `onGeometryChange()`；Phase 2 须调用 CM6 `view.requestMeasure()` 刷新行盒与同步滚动。
3. **文档呈现与导出字体（`document`）**：
   - 保持与工作台 UI / 编辑区字体严格解耦：新建文档从 `typography.document` 读取默认 `fontFamily` / `fontSize` / `lineHeight`，已有文档仍保留各自 `DocumentRecord.theme`。
   - 渲染文档时将应用级 `sans` / `serif` / `mono` 字体栈映射为 `--mf-font` 与文档代码块 `--mf-doc-code-font`；DOCX 导出（Phase 3）改为消费结构化首选字体名，消除对 CSS 字符串子串匹配的脆弱依赖。

### 3.3 字体名安全校验与跨平台回退链

- **白名单规则**：自定义字体名经 `trim()` 后长度须在 `1..64` 内，仅允许 ASCII 字母数字、常用汉字/CJK 字符、空格、连字符 `-`、下划线 `_` 与点号 `.`；拒绝 `;`、`{`、`}`、`"`、`'`、`\`、`()`、`/*` 等任何可能破坏 CSS 语法或触发 `url(...)` 请求的字符。非法输入回落对应域的默认预设。
- **中英文混排回退链**：所有内置预设与自定义字体序列化后统一采用「首选西文/用户字体 → 跨平台高质量中文字体（`PingFang SC` / `Microsoft YaHei` / `Noto Sans CJK SC` 或对应衬线体）→ 通用族名（`sans-serif` / `serif` / `monospace`）」顺序拼接，避免中英混排时标点与数字字重失衡。

---

## 4. CodeMirror 6 编辑区升级与语法高亮设计（Phase 2）

### 4.1 边界与依赖控制

- **复用既有端口，不向 `App.tsx` 泄漏编辑器实现**：`Editor.tsx` 对外仍保持现有 `EditorHandle = EditorReadings & EditorCommands`（`src/application/layout/readings.ts`、`src/application/workspace/editorCommands.ts`）与 `EditorProps` 契约不变。
- **最小依赖集合**：仅引入 `@codemirror/state`、`@codemirror/view`、`@codemirror/language`、`@codemirror/commands`、`@codemirror/lang-markdown`、`@lezer/highlight` 及常用围栏代码轻量语言支持；在 `vite.config.ts` 单独拆出稳定分包（如 `vendor-editor`），避免拖大首屏主包。

### 4.2 四大不变量衔接方案

| 既有不变量 / 机制           | CM6 接入方式                                                                                                                                                                  |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **版面读数与同步滚动**      | 用 CM6 `view.lineBlockAt` / `view.lineBlockAtHeight` 替换隐藏替身测量；同步更新 `src/application/layout/readings.ts` 与 `docs/specs/layout-readings.md` 第 1 条               |
| **撤销栈与文档 `revision`** | 工作台继续作为撤销/重做与修订号的唯一事实源；禁用 CM6 内置 `history()`，将快捷键 `Mod-z` / `Mod-y` / `Mod-Shift-z` 桥接至 `onUndo` / `onRedo`                                 |
| **中文 IME 合成保护**       | 监听 CM6 `compositionstart` / `compositionend` 并对接 `view.composing` 到 `onComposition`，合成期间暂缓提交修订与触发防抖同步写回                                             |
| **主题与字体零重建热切**    | `EditorView.theme(...)` 与 `HighlightStyle.define(...)` 仅引用 `--mf-editor-*` / `--mf-syntax-*` / `--mf-editor-font*` 变量，配置变更只写根变量并调用 `view.requestMeasure()` |

### 4.3 Markdown 与扩展语法高亮覆盖范围

- **基础 CommonMark + GFM**：标题分级（H1–H6 色彩与字重区分，保持等高行盒不破坏行号节奏）、粗体/斜体/删除线、引用块、列表与任务列表标记、链接与 URL 区分、表格分隔线、行内代码、围栏代码块及常见语言（JS/TS/JSON/HTML/CSS/Rust/Python/Bash 等）。
- **MarkFlow 扩展语法装饰**：轻量 `ViewPlugin` 识别行内公式 `$...$`、块级公式 `$$...$$`、YAML Frontmatter 与分页指令 `---pagebreak---`，使用 `--mf-syntax-math` 与 `--mf-syntax-directive` 渲染高亮。
- **测试对象收口**：同步更新 `tests/e2e/editor.ts`（`sourceEditor`）与 `scripts/check-e2e-editor.ts` 例外清单，使端到端滚动、分栏与标签恢复用例继续作为回归闸门。

---

## 5. 持久化与设置面板契约

### 5.1 `WorkbenchPreferencesSnapshot` 向前兼容扩展

- 保持 `version: 1` 不变，新增可选字段 `editorTheme` 与 `typography`；旧快照缺失新字段时逐字段补齐默认值，任意子字段损坏仅回退该子字段。
- 将 `WORKBENCH_PREFERENCES_RAW_MAX_LEN` 由 `1024` 放宽至 `4096`（远低于桌面原生 `MAX_KV_BYTES = 16 KiB` 护栏）。
- Web 端继续落盘 `localStorage['markflow_preferences_v1']`；桌面端自动随现有 `desktopPreferencesPort` 落盘 `<app_local_data_dir>/workspace/preferences.json` 并在下次启动首帧通过 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 同步注入。

### 5.2 `SettingsDialog.tsx` 信息架构

沿用现有两栏设置弹窗，不新增顶层弹窗入口：

- **「工作台」分区**：
  1. 界面主题（既有深/浅/跟随系统 + 主题色板）；
  2. 编辑区主题（新增：跟随工作台 + 独立编辑区预设色卡 + 内嵌 4 行 Markdown 语法实时预览条）；
  3. 应用与编辑区字体（新增：UI 字体与界面缩放、编辑区字体/字号/行高调节，均即时生效）。
- **「文档呈现」分区**：
  - 在纸面/代码块/公式/图形四项之上/之下补充「文档默认字体映射」（`sans` / `serif` / `mono` 与新建文档默认字号/行高），并明确标注「仅影响新建文档默认 / 逻辑字体映射，不覆盖已有文档自定义字号」。

---

## 6. 分步实施路线（每步独立 patch）

| 阶段          | 范围                       | 核心交付                                                                                                                                                                  | 验证档位                                                                    |
| :------------ | :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------- |
| **Doc Patch** | 统一架构规格               | 新增本规格文档，登记至 `docs/README.md` 并在 `docs/architecture.md` 建链                                                                                                  | `oxfmt --check`、`bun run lint`、`bun run lane:unit`                        |
| **Phase 1**   | 主题与字体底座（零新依赖） | 纯层 `editorTheme`（含完整 `syntax` 色板）与三域 `typography` 契约、扩展 `PreferencesPort`、CSS 变量桥接、编辑区行高/字号重测与 `textMetrics` 刷新、`SettingsDialog` 接入 | 偏好编解码/字体安全校验/对比度单测、`bun run check` 全绿                    |
| **Phase 2**   | CM6 升级与语法高亮         | 接入轻量 CodeMirror 6 内核与 Markdown/公式/分页指令/代码围栏高亮，保持 `EditorHandle` 契约，消费 `--mf-syntax-*` 变量，同步 `layout-readings.md` 与 `tests/e2e/editor.ts` | 编辑器单测、`bun run check`、具 Chromium 环境加跑 `bun run test:e2e:scroll` |
| **Phase 3**   | 桌面字体枚举与导出对齐     | Tauri 受控原生命令 `list_system_fonts`（只返字体族名，零路径泄露）、自定义编辑区色值微调与对比度提示、文档逻辑字体栈与 DOCX/PDF 导出对齐                                  | Rust 命令准入与单测（`bun run check:rust`）、DOCX 导出单测与桌面真机验收    |

---

## 7. 验证与支持边界

- **自动化覆盖**：编辑区主题令牌完整度与 WCAG 对比度校验、字体白名单防 CSS 注入单测、`PreferencesPort` 向前兼容与单字段损坏回退单测、`check:palette` / `check:boundaries` / `check:layout-readings` / `check:e2e-editor` / `check:commands` 全量静态门禁，以及 CM6 迁移后的滚动与 IME 行为测试。
- **需按真实环境独立验收**：各操作系统本地中文字体渲染与回退观感、中文输入法（Windows 微软拼音 / macOS 拼音 / Linux Fcitx）在 CM6 中的组合态与光标跟随体验、桌面端系统字体枚举性能以及 Word/WPS 对导出 DOCX 自定义字体的实际匹配效果。
