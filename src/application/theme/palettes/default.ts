import {DEFAULT_THEME_ID, type UiThemeDefinition, type UiThemeTokens} from '../types';

/**
 * 默认工作界面独立色系表（深/浅双态）。
 *
 * - **灰阶全部 oklch** ✓（逐值经 hex↔OKLab 回转验证，8bit 逐位相等 ✓）；
 *   其中 11 个值与 Tailwind v4 `neutral-*` 阶原文重合 ✓（`#a3a3a3` 例外：v4 阶 0.708
 *   回转是 `#a1a1a1` ✗ ⇒⇒ 用算得的 `oklch(0.715 0 0)` ✓）。
 * - **`appBg` 保持 hex** ✓：它要喂**原生窗口** `backgroundColor` 与 `<meta theme-color>`
 *   （hex 契约 ✓），且深色值与 `index.html` 首帧、`tauri.conf.json` 三处被
 *   `startup-background` 钉住相等 ✓。
 * - 主色族 `primary*` 逐值对齐 Tailwind v4 `teal-*` oklch 色值 ✓。
 * - 浅色表提供清晰高对比度工作台界面，预览衬底采用柔和浅灰以衬托独立浅色文档纸面。
 */

export const DEFAULT_DARK_TOKENS: UiThemeTokens = {
  appBg: '#0a0a0a',
  canvas: 'oklch(0.145 0 0)',
  surface: 'oklch(0.205 0 0)',
  surfaceSubtle: 'oklch(0.182 0 0)',
  surfaceElevated: 'oklch(0.268 0 0)',
  surfaceHover: 'oklch(0.268 0 0)',
  surfaceActive: 'oklch(0.371 0 0)',
  previewBackdrop: 'oklch(0.205 0 0)',
  editorBg: 'oklch(0.145 0 0)',
  editorGutter: 'oklch(0.205 0 0)',
  editorInk: 'oklch(0.97 0 0)',
  editorMuted: 'oklch(0.556 0 0)',
  editorSelection: 'oklch(0.386 0.063 188.416 / 0.6)',
  ink: 'oklch(0.97 0 0)',
  inkSecondary: 'oklch(0.87 0 0)',
  inkMuted: 'oklch(0.715 0 0)',
  inkSubtle: 'oklch(0.556 0 0)',
  edge: 'oklch(0.268 0 0)',
  edgeStrong: 'oklch(0.371 0 0)',
  // **窗体外框那一圈** ✓：旧视觉的实测混合值 ✓（neutral-300 @50% 叠在 #0a0a0a 上 ≈ #6e6e6e ✓）
  // ⇒⇒ 压在 canvas 与顶栏两种底色上都读得出 ✓ ⇒⇒④（hex→oklch：`oklch(0.538 0 0)` 回转相等 ✓）。
  frameEdge: 'oklch(0.538 0 0)',
  primary: 'oklch(0.6 0.118 184.704)',
  primaryBright: 'oklch(0.704 0.14 182.503)',
  primaryDeep: 'oklch(0.511 0.096 186.391)',
  primaryInk: 'oklch(0.777 0.152 181.912)',
  primaryInkHighlight: 'oklch(0.855 0.138 181.071)',
  primaryInkCurrent: 'oklch(0.91 0.096 180.426)',
  primaryInkBright: 'oklch(0.953 0.051 180.801)',
  primarySurface: 'oklch(0.386 0.063 188.416)',
  primarySurfaceDeep: 'oklch(0.277 0.046 192.524)',
  primarySurfaceEdge: 'oklch(0.437 0.078 188.216)',
  warningInk: 'oklch(0.879 0.169 91.605)',
  warningSurface: 'oklch(0.279 0.077 45.635)',
  warningEdge: 'oklch(0.473 0.137 46.201)',
  dangerInk: 'oklch(0.808 0.114 19.571)',
  dangerSurface: 'oklch(0.258 0.092 26.042)',
  dangerEdge: 'oklch(0.444 0.177 26.899)',
  successInk: 'oklch(0.845 0.143 164.978)',
  successSurface: 'oklch(0.262 0.051 172.552)',
  successEdge: 'oklch(0.432 0.095 166.913)',
};

export const DEFAULT_LIGHT_TOKENS: UiThemeTokens = {
  appBg: '#f5f5f5',
  canvas: 'oklch(0.97 0 0)',
  surface: 'oklch(1 0 0)',
  surfaceSubtle: 'oklch(0.985 0 0)',
  surfaceElevated: 'oklch(1 0 0)',
  surfaceHover: 'oklch(0.952 0 0)',
  surfaceActive: 'oklch(0.922 0 0)',
  previewBackdrop: 'oklch(0.922 0 0)',
  editorBg: 'oklch(1 0 0)',
  editorGutter: 'oklch(0.985 0 0)',
  editorInk: 'oklch(0.205 0 0)',
  editorMuted: 'oklch(0.556 0 0)',
  editorSelection: 'oklch(0.91 0.096 180.426 / 0.55)',
  ink: 'oklch(0.205 0 0)',
  inkSecondary: 'oklch(0.371 0 0)',
  inkMuted: 'oklch(0.439 0 0)',
  inkSubtle: 'oklch(0.556 0 0)',
  edge: 'oklch(0.922 0 0)',
  edgeStrong: 'oklch(0.87 0 0)',
  // **窗体外框那一圈** ✓：旧视觉的实测混合值 ✓（neutral-400 @70% 叠在 #f5f5f5 上 ≈ #bbbbbb ✓
  // hex→oklch：`oklch(0.792 0 0)` 回转相等 ✓）。
  frameEdge: 'oklch(0.792 0 0)',
  primary: 'oklch(0.511 0.096 186.391)',
  primaryBright: 'oklch(0.6 0.118 184.704)',
  primaryDeep: 'oklch(0.437 0.078 188.216)',
  primaryInk: 'oklch(0.511 0.096 186.391)',
  primaryInkHighlight: 'oklch(0.437 0.078 188.216)',
  primaryInkCurrent: 'oklch(0.386 0.063 188.416)',
  primaryInkBright: 'oklch(0.277 0.046 192.524)',
  primarySurface: 'oklch(0.953 0.051 180.801)',
  primarySurfaceDeep: 'oklch(0.984 0.014 180.72)',
  primarySurfaceEdge: 'oklch(0.855 0.138 181.071)',
  warningInk: 'oklch(0.555 0.163 48.998)',
  warningSurface: 'oklch(0.987 0.022 95.277)',
  warningEdge: 'oklch(0.879 0.169 91.605)',
  dangerInk: 'oklch(0.505 0.213 27.518)',
  dangerSurface: 'oklch(0.971 0.013 17.38)',
  dangerEdge: 'oklch(0.808 0.114 19.571)',
  successInk: 'oklch(0.508 0.118 165.612)',
  successSurface: 'oklch(0.979 0.021 166.113)',
  successEdge: 'oklch(0.845 0.143 164.978)',
};

export const DEFAULT_UI_THEME: UiThemeDefinition = {
  id: DEFAULT_THEME_ID,
  label: '默认',
  description: '青绿强调色的中性工作界面',
  schemes: {
    dark: DEFAULT_DARK_TOKENS,
    light: DEFAULT_LIGHT_TOKENS,
  },
};
