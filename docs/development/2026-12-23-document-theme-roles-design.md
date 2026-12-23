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

### 3.1 词表叶子模块 `engine/src/model/diagramThemes.ts`（与 mermaidThemes.ts 同构）

- `DIAGRAM_THEME_IDS = ['default', 'neutral', 'forest', 'dark']`——**与现有 Mermaid 四值同名同义**；
- `DIAGRAM_THEME_OPTIONS`（浮层文案：默认 / 中性灰 / 森林绿 / 深色）；
- `normalizeDiagramTheme`（未识别回落 `default`，与既有口径一致）；
- 每个观感定义**可映射的三色组**：`{nodeFill, nodeEdge, edgeStroke, labelInk, labelBg}`。

初值（真机验收可再调）：

| id      | nodeFill | nodeEdge | edgeStroke | labelInk | labelBg | 说明                                           |
| ------- | -------- | -------- | ---------- | -------- | ------- | ---------------------------------------------- |
| default | #f0fdfa  | #0d9488  | #0d9488    | #475569  | #ffffff | 即现状（Graphviz 现写死值）                    |
| neutral | #f5f5f5  | #737373  | #737373    | #404040  | #ffffff | 中性灰系                                       |
| forest  | #ecfdf5  | #047857  | #047857    | #064e3b  | #ffffff | 森林绿系                                       |
| dark    | #1f2937  | #9ca3af  | #9ca3af    | #e5e7eb  | #111827 | 深底浅墨（修掉现状写死白底标签在暗纸下的问题） |

### 3.2 引擎映射

- **Mermaid**：观感 id 与 `MERMAID_THEME_IDS` 同名 → 映射是恒等，
  `mermaidRender` 收到的仍是这四个词 ⇒ **Mermaid 行为零变化**；
- **Graphviz**：`graphvizRender.ts` 的写死默认值改从观感三色组取；
  **作者 DOT 属性显式声明仍优先**（`fillcolor` / `color` 保真规则）；
- **公式**：`formulaTheme: 'document-ink'` 唯一档，`mathRender` 不变。

### 3.3 ThemeSpec 与存量归一

- `mermaidTheme: MermaidThemeId` → `diagramTheme: DiagramThemeId`；
  新增 `formulaTheme: FormulaThemeId`（默认 `'document-ink'`）；
- Stored 形态放行旧 `mermaidTheme` 字段，读入归一到 `diagramTheme`
  （模式照抄 `StoredPaperThemeId` / `normalizePaperTheme`）；
- 未识别值一律回落默认（既有口径）。

## 4. 缓存与失效

`configVersionOf` 把**整个 theme 对象**纳入 `RenderConfigVersion` 指纹（canonical JSON）
⇒ 字段更名 / 新增自动换代，旧缓存自然失效，**无需额外代码**；
补一条单测钉住"diagramTheme 变化 → configVersion 递增"。

## 5. UI（PreviewStylePopover）

- 节次：纸面 / 代码 / 图示（/ 公式——见 §8①）；
- "Mermaid 主题"文案改"图示主题"；
- 涉及全部 `mermaidTheme` 消费点改名（清单已核：`App.tsx`、`platform/rendering.ts`、
  `HtmlToolbar.tsx`、`PreviewStylePopover.tsx`、`documentOptions.ts`、`documentSessions.ts`，
  engine 侧 `themeSchema` / `document` / `mermaidRender` / `documentRenderer` / `documentPaginator` / `model.ts`）。

## 6. 契约面与测试

- themeSchema：新 enum + Stored 归一单测（旧值迁移、未识别回落）；
- graphvizRender：四观感各自产出断言（fill / stroke / label 色）+ 作者 DOT 覆盖优先断言；
- 缓存联动断言（diagramTheme 变化 → configVersion 递增）；
- preview-style-popover.test 文案与选项更新；
- 既有 Mermaid 主题 e2e 因恒等映射**行为不变**。

## 7. 触点清单（实施范围）

- `engine`：themeSchema / document / diagramThemes.ts（新）/ mermaidRender /
  documentRenderer / documentPaginator / graphvizRender；
- `src`：App / platform/rendering / HtmlToolbar / PreviewStylePopover /
  documentOptions / documentSessions；
- 测试：themeSchema 归一、graphviz 观感、缓存联动、popover、既有 mermaid-theme 测试改名对齐。

## 8. 设计内建议值（实施时可微调）

1. **公式**：进模型做空档（v1 单档"跟随正文"，如实标注当前无操作）；
2. **命名**：图示（diagram），避免与图像混淆；
3. **Graphviz 四观感色值**：按 §3.1 初值，真机验收再调。
