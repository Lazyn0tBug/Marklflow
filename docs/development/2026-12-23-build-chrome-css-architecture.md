# 设计：前端构建拆包、窗口圆角遮罩与 CSS 模组化架构

> 状态：设计定稿，按 Patch 0029 → 0032 分步实施（与 `2026-12-23-document-theme-roles-design.md` 配套）。

## 1. 前端构建与打包优化（Vite 8 / Rolldown + Tailwind v4）

### 1.1 问题根因

1. **`[INEFFECTIVE_DYNAMIC_IMPORT]`（`hash.js`）**：`src/application/tasks/previewIdentity.ts` 静态导入 `hash.js`，而 `src/platform/crypto.ts` 对同一包使用动态 `import('hash.js')`，导致动态导入无法分包。
2. **入口包 `index-*.js` 约 2.2 MB（超 500 kB 告警）**：`mermaid`（`engine/src/render/mermaidRender.ts`）、`docx`（`engine/src/export/docxExporter.ts` / `mathmlToOoml.ts`）与 `jszip`（`markdownBundle.ts` / `imageExport.ts`）被静态打入主入口，未渲染图表或未执行导出时也全部解析。
3. **`@tailwindcss/vite:generate:build` 扫描范围过宽**：`@import 'tailwindcss'` 默认扫描全仓根目录（包括 `tests/`、`docs/`、`scripts/`、夹具与未忽略文件），叠加多份 CSS 入口拖慢构建。

### 1.2 方案

- **消除 `hash.js` 无效动态导入**：`src/platform/crypto.ts` 与 `previewIdentity.ts` 共享同步回落逻辑（静态引入 `hash.js` 或共享 helper），彻底消除 Rolldown 告警。
- **按需动态加载重型依赖**（沿用 `pagedJsAdapter.ts` 的 `() => import('pagedjs')` 模式）：
  - `mermaidRender.ts`：首次调用 `renderMermaidDiagram` 时 `await import('mermaid')` 并缓存模块 promise；
  - `exportContent.ts` / `docxPlugin`：`docx` 导出器在触发 DOCX 导出时按需 `await import('./docxExporter')`（仅类型保持 `import type`）；
  - `markdownBundle.ts` 与 `platform/{web,tauri}/imageExport.ts`：在真正打包 ZIP 时 `await import('jszip')`。
- **显式分包（`vite.config.ts`）**：通过 `build.rolldownOptions.output.codeSplitting` 将稳定运行期依赖分组（`react`、`markdown`、`zod-ui` 等），确保入口 `index-*.js` 明显小于 500 kB（非导出/图表按需 chunk 独立加载）。
- **收窄 Tailwind v4 扫描源**：在 `src/index.css` 使用 `@import 'tailwindcss' source('./');` 并显式 `@source '../index.html';`（配合清掉 `engine/src/render/graphvizRender.ts` 残留的 Tailwind 类），让 Oxide 扫描器仅扫描 `src/` 与 `index.html`。

---

## 2. 弹窗遮罩期间始终保持窗口圆角与清晰外框

### 2.1 问题根因

1. `WorkbenchLayout` 带有 `isolate`，把 `<FrameEdge />`（`z-50`、`border-2 border-frame-edge`）锁在 `#root` 层叠上下文内；
2. `DialogShell` 通过 `createPortal(..., document.body)` 渲染在 `#root` 之外且同为 `z-50`，其 `bg-black/60 backdrop-blur-xs` 覆在 2px 圆角边框之上，把刚修复对比度的 `#6e6e6e` 边框重新压暗模糊；
3. `TopBar.tsx` 的「工作台设置」使用原生 `<dialog>`，其 top-layer `::backdrop` 未设置圆角与 2px 内缩，打开时整个主窗口退回直角黑底（同时需保留 `<dialog>` 挂载状态以兼容现有 E2E 对已关闭滑块值的断言）。

### 2.2 方案

- **单一窗口圆角与内缩令牌**（定义在 `tokens.css` / `:root`）：
  - `--mf-window-radius: 0.5rem;`（桌面自绘圆角外壳与所有遮罩共用）；
  - `--mf-frame-inset: 0px;`（无自绘边框时默认 `0px`；挂载 `FrameEdge` 的桌面自绘外壳将其同步为 `2px`）。
- **`FrameEdge` 提升至独立顶层 Portal**：`FrameEdge` 通过 `createPortal(..., document.body)` 渲染为 `fixed inset-0 z-[90] pointer-events-none rounded-[var(--mf-window-radius)] border-2 border-frame-edge no-print`，且在挂载期间同步根元素 `--mf-frame-inset: 2px`（卸载还原为 `0px`），彻底脱离 `WorkbenchLayout` 的 `isolate`，始终清晰锐利地浮于 `DialogShell`（`z-50`）之上。
- **`DialogShell` 与原生 `<dialog>` 遮罩统一内缩圆角**：
  - `DialogShell` 遮罩使用语义类 `.mf-dialog-backdrop`：`inset: var(--mf-frame-inset); border-radius: max(0px, calc(var(--mf-window-radius) - var(--mf-frame-inset))); overflow: hidden;`；
  - `TopBar.tsx` 原生 `<dialog>` 加上 `.mf-native-dialog`（设置 `::backdrop` 同样使用 `inset: var(--mf-frame-inset); border-radius: max(0px, calc(var(--mf-window-radius) - var(--mf-frame-inset)));`），不改变 `<dialog>` DOM 挂载生命周期。

---

## 3. CSS 模组化与语义化架构

### 3.1 目标结构

保留 `src/styles/document.css`（文档纸面，离线导出共用）与 `src/presentation/messages/messages.css`（独立消息系统）完全自包含、零 Tailwind 依赖；将原 `src/index.css`（393 行混杂 6 类职责）拆分为清晰模块，所有工作台规则统一纳入显式 CSS `@layer`：

```text
src/
  index.css                     薄入口：声明 @layer 次序、Tailwind source('./') 与模块导入
  styles/
    tokens.css                  工作台语义色首帧兜底、@theme / @theme inline、窗口圆角与面板几何令牌
    workbench.css               @layer components：窗口外壳、遮罩/浮层/按钮语义原语、面板与容器查询、滚动条、打印
    editor.css                  @layer components：源码编辑区 .mf-source-inset 与 .mf-source-text[data-wrap]
    preview.css                 @layer components：仅作用于工作台预览容器的流式顶部通道与分页页间阴影
    document.css                独立文档纸面样式（去重 .mf-columns / .mf-math，补充 --mf-formula-ink / --mf-diagram-dark-*）
  presentation/messages/
    messages.css                独立消息样式（保持原状，@layer mf-message）
```

### 3.2 层级与语义化约束

- **显式层序**：`@layer theme, base, mf-message, components, utilities;` 写在 `src/index.css` 首行，确保 Tailwind 工具类（`utilities`）始终可局部微调 `components` 原语，不再出现 unlayered 规则锁死工具类的问题。
- **语义化边界**：一次性布局/间距继续使用 Tailwind 工具类；跨组件共享的视觉契约（窗口外壳 `.mf-window-shell`、弹窗遮罩 `.mf-dialog-backdrop`、按钮 `.mf-button`、浮层面板 `.mf-popover`、工具栏分段槽 `.mf-segment`）沉淀为 `@layer components` 原语。
- **门禁同步**：同步更新 `scripts/check-interface-palette.ts`、`scripts/check-interface-buttons.ts` 与相关单测（`interface-palette-gate`、`theme-menu`、`theme-model`、`startup-background`）指向新的规范落点（`src/styles/tokens.css` / `src/styles/workbench.css`），确保 21 项静态门禁与全量单测全绿。

---

## 4. 实施顺序与验证档位

1. **Patch 0029（本文档提交）**：定稿两份设计文档；
2. **Patch 0030**：构建优化（动态导入 + `hash.js` 去重 + `codeSplitting` + Tailwind `source('./')`）与窗口圆角/遮罩层级修复；
3. **Patch 0031**：三角色文档主题模型落地（`diagramTheme` + Graphviz 完整色组与语义容器 + `formulaTheme` 模型位）；
4. **Patch 0032**：CSS 模组化拆分与语义化整理 + `docs/architecture.md` 同步更新 + 清理已完成的设计草稿。

每个阶段完成后均跑全套容器可验门禁（`typecheck`、`check:engine-package`、`oxfmt --check`、`lint`、`lane:unit`、`lane:build`），收口提供本机 `lane:e2e` 与 `format:check:rust` 验证清单。
