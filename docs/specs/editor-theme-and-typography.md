# 编辑区主题、语法高亮与全应用字体管理规格

本规格定义 MarkFlow 编辑区独立主题、基于 CodeMirror 6（CM6）的 Markdown 语法高亮，以及覆盖「工作台界面 / 源码编辑区 / 文档呈现与导出」三域的全应用字体管理架构与现行契约。

---

## 1. 目标与架构原则

### 1.1 四维正交外观模型

MarkFlow 的视觉配置拆分为四个相互正交的维度，避免单一开关牵一发动全身：

| 维度             | 作用对象                                 | 事实源归属                         |
| :--------------- | :--------------------------------------- | :--------------------------------- |
| 工作台界面主题   | 顶栏、侧栏、标签栏、弹窗、状态栏、底衬   | `WorkbenchPreferences.theme`       |
| 编辑区主题与高亮 | 编辑区背景、行号栏、选区、光标与语法配色 | `WorkbenchPreferences.editorTheme` |
| 全应用字体管理   | 界面字体、编辑区排版、文档默认字体映射   | `WorkbenchPreferences.typography`  |
| 文档纸面与呈现   | 流式/分页预览纸面、代码块、公式、图形    | `DocumentRecord.theme`（单文档）   |

### 1.2 核心红线

1. **CSS 变量驱动与零硬编码色**：所有工作台、编辑区画布与语法高亮颜色均通过纯层令牌表映射为 CSS 自定义属性注入根元素；组件与样式层严禁硬编码原始色阶与 `dark:` 工具类（由 `scripts/check-interface-palette.ts` 强制）。
2. **首帧零闪烁**：`editorTheme` 与 `typography` 均并入 `WorkbenchPreferencesSnapshot`（复用 Web `markflow_preferences_v1` 与桌面 `<app_local_data_dir>/workspace/preferences.json` + 首帧 `window.__MARKFLOW_WORKSPACE_BOOTSTRAP__` 注入，详见 [数据、存储与配置规格](data-and-storage.md)）。
3. **编辑区单层渲染（CodeMirror 6）**：采用 CodeMirror 6 单层编辑画布，避免透明 `<textarea>` 叠加层在跨平台 DPI 缩放、自定义字体与中文 IME 下的光标错位与重影。
4. **安全与宿主隔离**：
   - 任意自定义字体名在进入 CSS 前必须经过严格字符白名单校验与安全引号包裹，杜绝 CSS 注入；
   - 桌面端系统字体枚举（`list_system_fonts`）经受保护原生命令返回去重后的字体家族名列表，**严禁向前端暴露任何本地字体文件路径**（与 `INV-SELECT-1` 同口径）。

---

## 2. 编辑区主题与双层令牌契约

### 2.1 配置模型与内置预设

```ts
export interface EditorThemePreference {
  /** `'follow-workbench'` 跟随当前工作台明暗自动匹配内置编辑区主题，或显式指定独立主题 ID。 */
  readonly themeId: string;
  /** 基于所选预设微调的局部十六进制色值覆写（支持设置面板实时调整与一键恢复默认）。 */
  readonly customOverrides?: Readonly<Partial<EditorSurfaceTokens & EditorSyntaxTokens>>;
}
```

- **默认与独立组合**：默认 `themeId = 'follow-workbench'`，按当前工作台明暗自动匹配 `default-dark` / `default-light`；同时提供 6 套内置深/浅主题（`default-dark` 默认深墨、`default-light` 默认浅纸、`obsidian-night` 深海夜蓝、`nord-slate` 北欧冷灰、`paper-warm` 米白护眼、`solarized-light` 日光羊皮），全部驻留纯层 `src/application/theme/editorPalettes/builtInEditorThemes.ts`。
- **未知主题回退**：持久化中出现未知或非法 `themeId` 时静默回落至 `'follow-workbench'`，不抛错、不阻断启动；`customOverrides` 逐槽校验 `#rrggbb` 格式，非法色值丢弃。
- **WCAG AA 对比度护栏**：全部内置预设均经单测保证正文 `ink` 与画布 `bg` 满足 WCAG AA（`>= 4.5:1`）；设置面板提供 8 个关键颜色槽微调并实时计算对比度，低于 `4.5:1` 时显式提示风险。

### 2.2 双层语义令牌（画布层 + 语法层）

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

- **Markdown 结构令牌**：`heading`、`strong`、`emphasis`、`quote`、`link`、`url`、`listMarker`、`codeBg`、`codeInk`、`math`（`$...$` / `$$...$$`）、`directive`（`---pagebreak---` 与 YAML Front Matter）。
- **围栏代码通用令牌**：`comment`、`keyword`、`string`、`number`、`type`、`function`、`operator`、`punctuation`。

---

## 3. 全应用字体管理（三域分层契约）

### 3.1 数据结构（`src/application/theme/typography.ts`）

```ts
export type UiFontScale = 'compact' | 'default' | 'comfortable';

export interface FontSelection {
  /** 内置预设 ID（如 `'plus-jakarta'`、`'jetbrains-mono'`）或 `'custom'`。 */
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
   - 映射为根元素 `--mf-ui-font` 与 `--mf-ui-scale`（`compact: 0.9375` / `default: 1` / `comfortable: 1.0625`）。
   - **图标光学对齐联动**：界面字体或缩放档位变更后自动重算 `src/platform/web/textMetrics.ts` 并更新 `--mf-icon-optical-offset`，确保侧栏与工具栏图标基线不偏移。
2. **源码编辑区排版（`editor`）**：
   - 映射为 `--mf-editor-font`、`--mf-editor-font-size`（同步驱动 `--mf-code-size`）与 `--mf-editor-line-height`。
   - **守住 `1ch` 顶部通道间距契约（[runtime-and-ui.md](runtime-and-ui.md) §2）**：流式预览顶部伪元素与编辑器共享同一对 `--mf-editor-font` 与 `--mf-code-size`，确保任意字体/字号配置下双栏首行留白一致。
   - **几何重测联动**：字体、字号、行高变化或异步字体加载完成（`document.fonts` `loadingdone`）时调用 CM6 `view.requestMeasure()` 刷新行盒度量与同步滚动。
3. **文档呈现与导出字体（`document`）**：
   - 与工作台 UI / 编辑区字体严格解耦：新建文档读取 `typography.document` 作为默认字体族/字号/行高，已有文档保留各自 `DocumentRecord.theme`。
   - 逻辑字体槽（`sans` / `serif` / `mono`）实时映射至 `--mf-doc-sans-font` / `--mf-doc-serif-font` / `--mf-doc-mono-font`；导出阶段通过 `toDocumentFontOverrides()` 向引擎传递结构化字体栈与首选字体名，实现预览、HTML 与 DOCX 导出字体一致。

### 3.3 字体名安全校验与跨平台回退链

- **白名单规则**：自定义字体名经 `trim()` 后长度须在 `1..64` 内，仅允许 Unicode 字母、数字、空格、连字符 `-`、下划线 `_` 与点号 `.`（`/^[\p{L}\p{N} ._-]+$/u`）；拒绝引号、分号、花括号、括号、反斜杠与控制字符，彻底阻断 CSS 注入。非法输入回落对应域默认预设。
- **中英文混排回退链**：所有内置预设与自定义字体序列化后统一按「首选西文/用户字体 → 跨平台中文字体回退 → 通用族名（`sans-serif` / `serif` / `monospace`）」拼接。

---

## 4. CodeMirror 6 编辑区与语法高亮实现

### 4.1 边界与分包

- **端口封装**：`Editor.tsx` 对外暴露统一 `EditorHandle = EditorReadings & EditorCommands`（`src/application/layout/readings.ts`、`src/application/workspace/editorCommands.ts`），不向 `App.tsx` 泄漏 CM6 实例细节。
- **独立分包**：`@codemirror/*` 与 `@lezer/highlight` 经 `vite.config.ts` 拆入稳定分包 `vendor-editor`，避免拖大入口主包。

### 4.2 四大不变量衔接

| 核心机制                    | CM6 接入方式                                                                                                                                                                  |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **版面读数与同步滚动**      | 由 `src/components/editor/cm6Measure.ts` 封装 CM6 行块度量（与 `docs/specs/layout-readings.md` 第 1 条逐行对账）                                                              |
| **撤销栈与文档 `revision`** | 工作台会话作为撤销/重做与修订号的唯一事实源；不启用 CM6 内置 `history()`，由快捷键规则（`editorShortcuts.ts`）桥接至 `onUndo` / `onRedo`                                      |
| **中文 IME 合成保护**       | 监听 `compositionstart` / `compositionend` 并对接 `view.composing` 至 `onComposition`，合成期间暂缓提交修订与触发防抖写回                                                     |
| **主题与字体零重建热切**    | `EditorView.theme(...)` 与 `HighlightStyle.define(...)` 仅引用 `--mf-editor-*` / `--mf-syntax-*` / `--mf-editor-font*` 变量，配置变更只写根变量并调用 `view.requestMeasure()` |

### 4.3 语法高亮覆盖范围

- **CommonMark + GFM + 嵌套代码块**：标题分级（保持等高行盒）、粗体/斜体/删除线、引用、列表与任务列表、链接/URL 区分、表格、行内代码与常见围栏语言（JS/TS/JSON/HTML/CSS/Python/Rust 等）。
- **MarkFlow 扩展语法**：轻量 `ViewPlugin` 装饰行内/块级公式（`$...$` / `$$...$$`）、YAML Front Matter 与分页符 `---pagebreak---`。
- **端到端测试桥接**：`tests/e2e/editor.ts` 统一封装编辑器读写与行定位操作，由 `scripts/check-e2e-editor.ts` 门禁守护。

---

## 5. 持久化、系统字体枚举与设置面板契约

- **偏好持久化**：`editorTheme` 与 `typography` 随 `WorkbenchPreferencesSnapshot`（`version: 1`）统一落盘 Web `localStorage` 与桌面 `<app_local_data_dir>/workspace/preferences.json`，旧快照缺省字段自动补齐默认值。
- **桌面系统字体枚举（`list_system_fonts`）**：由 `src-tauri/src/fonts.rs` 在阻塞线程池中枚举本机已安装字体并经白名单净化去重后返回家族名列表（零路径暴露），在 `SettingsDialog` 中以 `<datalist>` 候选形式供自定义字体输入框选用。
- **设置面板布局**：收口于 `SettingsDialog.tsx` 的「工作台」（界面外观、内容宽度、软换行、编辑区主题与 4 行语法预览条、8 槽自定义配色微调、界面/编辑区字体）与「文档呈现」（纸面、代码块、公式、图形、文档逻辑字体槽与新建默认）分区。

---

## 6. 验证与支持边界

- **自动化覆盖**：编辑区主题令牌完整度与 WCAG AA 对比度单测、字体安全白名单防 CSS 注入单测、`PreferencesPort` 向前兼容与单字段损坏回退单测、DOCX 字体槽对齐单测、`list_system_fonts` Rust 单测，以及 `check:palette` / `check:boundaries` / `check:layout-readings` / `check:e2e-editor` / `check:commands` 全量静态门禁与 CM6 E2E 回归。
- **需按真实环境独立验收**：各操作系统本地中文字体渲染与回退观感、中文输入法（Windows 微软拼音 / macOS 拼音 / Linux Fcitx）在 CM6 中的组合态光标跟随体验、桌面端系统字体枚举性能以及 Word/WPS 对导出 DOCX 自定义字体的实际匹配效果。
