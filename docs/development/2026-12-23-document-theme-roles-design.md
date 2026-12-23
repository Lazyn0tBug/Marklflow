# 设计：文档呈现主题的三角色模型（公式 / 代码 / 图示）

> 状态：设计定稿，待实施。原则已确认——呈现按**角色**分类：公式、代码、图示；
> 图像是用户内容，不参与主题。导出遵循 html 映射：**看到的才能导出**。

## 1. 背景与问题

现状：文档呈现主题有三个维度——纸面 `paperTheme`、代码 `codeTheme`、Mermaid `mermaidTheme`。两个问题：

1. **引擎耦合**：主题字段以渲染器命名（`mermaidTheme`）。Graphviz 的配色目前写死在
   `graphvizRender.ts`（节点填充 `#f8fafc`/`#f0fdfa`、描边 `#64748b`、连线 `#0d9488`、
   标签墨 `#475569`、标签底 `white@0.9`），不随主题；将来 PlantUML 等每来一个引擎
   就要加一个 `xxxTheme` 字段加一张词表，模型随引擎数线性膨胀。
2. **公式缺位**：公式无任何主题表达（MathJax 继承正文墨色是现状，但模型里没有这个角色的位置）。

## 2. 目标与非目标

**目标**

- `ThemeSpec` 以角色表达：`paperTheme`（纸面）/ `codeTheme`（代码）/
  `diagramTheme`（图示，替代 `mermaidTheme`）/ `formulaTheme`（公式，v1 单档"跟随正文"）。
- 一张**图示观感表**，多引擎映射：Mermaid、Graphviz 落地，PlantUML 预留挂点。
- 存量归一：旧 `mermaidTheme` 值读入迁移为 `diagramTheme`
  （沿用 `paperThemes.ts` 的 `StoredPaperThemeId` / 归一函数模式）。

**非目标**

- 不做图像主题化（内容保真——图像是素材，主题化等于篡改）；
- 公式 v1 不引入真实调色（继承正文墨色即现状），字段占位并在浮层如实标注；
- 不新增 PlantUML 渲染器。

## 3. 模型设计

### 3.1 词表叶子模块 `engine/src/model/diagramThemes.ts`（替代 `mermaidThemes.ts`）

- `DIAGRAM_THEME_IDS = ['default', 'neutral', 'forest', 'dark']`——**与现有 Mermaid 四值同名同义**；
- `DIAGRAM_THEME_OPTIONS`（浮层文案：默认 / 中性灰 / 森林绿 / 深色）；
- `normalizeDiagramTheme`（未识别回落 `default`，与既有口径一致）；
- 每个观感定义**可映射的完整色组**：`{nodeFill, nodeEdge, nodeInk, nodeSubInk, edgeStroke, labelInk, labelBg}`（必须包含节点主副文字色，否则深色节点配硬编码 `#0f172a` 不可读）。

初值（真机验收可再调）：

| id      | nodeFill | nodeEdge | nodeInk | nodeSubInk | edgeStroke | labelInk | labelBg | 说明                                           |
| ------- | -------- | -------- | ------- | ---------- | ---------- | -------- | ------- | ---------------------------------------------- |
| default | #f0fdfa  | #0d9488  | #0f172a | #475569    | #0d9488    | #475569  | #ffffff | 沿用既有青绿观感                               |
| neutral | #f5f5f5  | #737373  | #171717 | #525252    | #737373    | #404040  | #ffffff | 中性灰系                                       |
| forest  | #ecfdf5  | #047857  | #064e3b | #065f46    | #047857    | #064e3b  | #ffffff | 森林绿系                                       |
| dark    | #1f2937  | #9ca3af  | #f9fafb | #d1d5db    | #9ca3af    | #e5e7eb  | #111827 | 深底浅墨（修掉现状写死深字与白底标签的对比度） |

### 3.2 引擎映射与导出同源约束

- **Mermaid**：观感 id 与既有四值同名 → 映射是恒等，`mermaidRender` 收到的仍是这四个词 ⇒ **Mermaid 行为零变化**；`dark` 观感继续给外层 `.mf-diagram` 附带 `.mf-diagram-dark`。
- **Graphviz**（修复现有三处代码缺口）：
  1. `parseDotToGraph` 不再在解析阶段把未声明的 `fillcolor` / `color` 预填为硬编码默认值，保持 `undefined`，由 `renderDotToSVG(dotSource, diagramTheme)` 在渲染阶段按色组兜底，确保**作者 DOT 属性（含 `node [...]` / `edge [...]`）显式声明绝对优先**；
  2. `<marker>` 箭头色跟随 `edgeStroke` 并使用唯一 `id`（避免同页多张 DOT 图 ID 冲突），节点主/副文本跟随 `nodeInk` / `nodeSubInk`；
  3. 外层容器移除残留的 Tailwind 工具类（`bg-neutral-50/50 dark:bg-neutral-800/20 ...`），统一改为语义类 `<div class="mf-diagram">`（`dark` 观感附带 `mf-diagram-dark`），确保离线 HTML / PDF / 图片导出与预览完全一致，且工作台深色模式不穿透文档纸面。
- **代码**：明确分工——**围栏代码块（`.mf-doc pre`）遵循 `codeTheme`**（`--mf-code-*`）；**行内代码（`.mf-doc code`）继续遵循 `paperTheme`**（`--mf-doc-inline-code-bg`），避免浅色纸面配深色代码块时行内代码突兀。
- **公式**：模型新增叶子词表 `engine/src/model/formulaThemes.ts`（`FORMULA_THEME_IDS = ['document-ink']`、`normalizeFormulaTheme`），文档样式预留 `--mf-formula-ink`（默认继承正文墨色），`mathRender` 行为不变。

### 3.3 ThemeSpec 与存量归一

- `mermaidTheme: MermaidThemeId` → `diagramTheme: DiagramThemeId`；新增 `formulaTheme: FormulaThemeId`（默认 `'document-ink'`）；
- Stored 形态放行旧 `mermaidTheme` 字段，读入自动归一到 `diagramTheme`（若两者同时存在以 `diagramTheme` 为准，模式同 `StoredPaperThemeId` / `normalizePaperTheme`）；
- 未识别值一律回落默认（既有口径）。

## 4. 缓存与失效

`configVersionOf` 把**整个 theme 对象**纳入 `RenderConfigVersion` 指纹（canonical JSON）
⇒ 字段更名 / 新增自动换代，旧缓存自然失效，**无需额外代码**；
补一条单测钉住 `diagramTheme` / `formulaTheme` 变化 → `configVersion` 递增。

## 5. UI（PreviewStylePopover）

- 节次：浅色纸面 / 代码块 / 图示主题（**v1 不在紧凑弹层中渲染不可操作的单档“公式”分区**，遵循概念裁剪原则；待未来引入第二个真实公式样式预设时再进入弹层）；
- “Mermaid 图表”文案改为“图示主题”；
- 涉及全部 `mermaidTheme` 消费点改名（`App.tsx`、`platform/rendering.ts`、`HtmlToolbar.tsx`、`PreviewStylePopover.tsx`、`documentOptions.ts`、`documentSessions.ts`，engine 侧 `themeSchema` / `document` / `mermaidRender` / `graphvizRender` / `documentRenderer` / `documentPaginator` / `exportContent` / `model.ts`）。

## 6. 契约面与测试

- `themeSchema`：新枚举 + Stored 归一单测（旧 `mermaidTheme` 迁移、同时存在时优先级、未识别回落）；
- `graphvizRender`：四观感各自产出断言（`nodeFill` / `nodeEdge` / `nodeInk` / `edgeStroke` / `labelBg` / 唯一箭头 `marker` + `.mf-diagram` 语义容器无 Tailwind 类）+ 作者 DOT 覆盖优先断言；
- 缓存联动断言（`diagramTheme` 变化 → `configVersion` 递增）；
- `preview-style-popover.test` 文案与选项更新；
- 既有 Mermaid 主题测试改名对齐，行为零回归。

## 7. 触点清单（实施范围）

- `engine`：`diagramThemes.ts`（新）、`formulaThemes.ts`（新）、`themeSchema`、`document`、`mermaidRender`、`graphvizRender`、`documentRenderer`、`documentPaginator`、`exportContent`、`model.ts`、`index.ts`；
- `src`：`App.tsx`、`platform/rendering.ts`、`HtmlToolbar.tsx`、`PreviewStylePopover.tsx`、`documentOptions.ts`、`documentSessions.ts`、`styles/document.css`；
- 测试：`themeSchema` 归一、Graphviz 四观感与作者覆盖优先、缓存联动、`preview-style-popover`、既有 `mermaid-theme` 与 `image-missing-placeholder` 测试对齐。

## 8. 设计内建议值（实施时可微调）

1. **公式**：先落模型位与 CSS 变量 `--mf-formula-ink`，不往浮层塞无操作假选项；
2. **命名**：图示（diagram），避免与用户内容图像（image）混淆；
3. **Graphviz 四观感色值**：按 §3.1 完整色组落地，真机验收再微调。
