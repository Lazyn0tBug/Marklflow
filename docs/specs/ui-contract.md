# UI 交互与视觉契约（UI Contract）

本文规范界面层的实现语义：状态契约矩阵、配方与令牌出处、主题治理、证据规则。
**唯一事实源在代码**（本文只链接出处、不复制值 ✓）——值改了以代码为准，本文改链接与规则。
文档外的细则不成规范；给代理的原则性要求见 [AGENTS.md](../../AGENTS.md) §2/§3。

## §1 状态契约矩阵

| 控件类                                    | rest                        | hover                                 | focus-visible      | active / checked                 | disabled        |
| ----------------------------------------- | --------------------------- | ------------------------------------- | ------------------ | -------------------------------- | --------------- |
| 按钮面（`mf-button`）                     | 变体底色                    | **反色**（`.mf-button:hover`）        | outline 2px 强调墨 | 有状态钮 = **`mf-invert`**       | 半透明·不可命中 |
| 主操作钮（`mf-primary`）                  | `bg-primary` 白字           | **提亮** `primary-bright`（不反转）   | 同上               | —                                | 同上            |
| 破坏钮（`mf-danger`）                     | 危险浅底                    | 补满 `danger-surface`（保持危险身份） | 同上               | —                                | 同上            |
| 表单行（勾选行 / 下拉框）                 | 中性面                      | **反色**（`mf-hover-invert`）         | ring 强调墨        | 勾选 = `primary-bright` 填充白勾 | 同上            |
| 选中 chip（主题卡 / 视图开关 / 设置导航） | 中性面                      | 反色（按钮面契约）                    | 同上               | **`mf-invert`**                  | —               |
| 坞中心盘                                  | `shadow-glow-rest` 静息光晕 | 反色（契约）                          | 同上               | —                                | —               |

特殊面：品牌徽章 = `shadow-raised-accent`；侧栏当前项 = `primary-ink-current` 字 + `shadow-pulse-live` 活点。
尺寸契约：勾选行内边距 `px-2 py-1.5 gap-2.5` 在 `Checkbox` 基类 ⇒⇒ 全仓勾选行同尺寸；
调用方只表达一个语义——`-mx-2`（反色面向外扩、文字与分区对齐）。

## §2 配方与令牌唯一出处

- 反色配方与按钮悬停契约：`src/styles/workbench.css`（`@layer utilities` 段 ✓）。
- 投影令牌（三令牌两族色：光晕 = `--color-primary-ink`、垫底 = `--color-primary-surface-deep`）：`src/styles/tokens.css` 投影段注释。
- 勾选框组件：`src/components/controls/Checkbox.tsx`；按钮变体：`src/components/controls/Button.tsx`。
- **禁止**：手拼 `shadow-<色>/<透明度>` 组合；组件内自写反色三件套（用 `mf-invert` 族 ✓）；
  无名 `group-data-*` 变体配具名组（Tailwind 静默不编译 ✗）。

## §3 主题治理（`INV-UI-1`）

- 配方消费**令牌**而非值 ⇒⇒ 主题切换 = 根上换令牌 = 所有配方自动跟随 ✓ 组件零调整 ✓。
- 每套主题在 `src/application/theme/palettes/` 一处定义**完整强调族**，且必须**当一组配对来定义**
  （面 ↔ 字 ↔ 边协调 ✓ 深浅互为镜像 ✓：深色 = 深青面 + 亮青字，浅色 = 近白青面 + 深青字）。
- 门：`scripts/check-ui-theme-contract.ts`（`bun run check:ui-theme-contract` ✓）——
  每份 scheme 的反色配对（`primarySurfaceDeep` × `primaryInkHighlight`）≥ **4.5:1**（WCAG AA）；
  现役实测深色 **9.84** / 浅色 **7.23** ✓。
- 实现注意：对比度的亮度必须用**线性 sRGB** ✓（gamma 编码后的值算对比度会虚低 ✗——已实锤的快算坑 ✓）。

## §4 样式证据规则

样式改动（类名 / CSS / 令牌）的证据必须出自样式本身：浏览器 computed style 断言或构建产物 CSS 的选择器核对；
状态与事件断言（`aria-checked`、`toBeChecked` 等）不证明样式。
细则见 [AGENTS.md §2](../../AGENTS.md)（代理侧原则 ✓）。
