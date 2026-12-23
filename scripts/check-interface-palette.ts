import {readFile} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {ranDirectly, walkFiles} from './lib/paths';
import {DEFAULT_DARK_TOKENS} from '@/src/application/theme/palettes/default';
import {themeTokensToCssVars, type UiThemeTokens} from '@/src/application/theme/types';
import {LIGHT_PAPER_THEME_IDS} from '../engine/src/model/paperThemes';
import {CODE_THEME_IDS} from '../engine/src/model/codeThemes';
import {FORMULA_THEME_IDS} from '../engine/src/model/formulaThemes';
import {
  DOCUMENT_PAPER_CSS_VARS,
  DOCUMENT_PAPER_PALETTES,
} from '../engine/src/render/documentPalettes';
import {CODE_PALETTE_CSS_VARS, CODE_PALETTES} from '../engine/src/render/codePalettes';
import {FORMULA_PALETTE_CSS_VARS, FORMULA_PALETTES} from '../engine/src/render/formulaPalettes';

/**
 * **界面层与文档呈现的色板门禁** ✓ ⇒⇒ 五条断言 ✓ ⇒⇒⇒④
 *
 * 1. **角色 token 与 Tailwind 那一档逐值相等** ✓ ⇒⇒ 换过去**不改像素** ✓ ⇒⇒⇒④
 * 2. **默认深色独立色系表（`DEFAULT_DARK_TOKENS`）与 `src/styles/tokens.css` 首帧兜底及 `@theme inline` 桥接逐项一致** ✓（§8G T4 ✓）
 * 3. **界面层不直写 `teal-N` / `neutral-N` / `slate-N` / `zinc-N` / `gray-N` / `stone-N`** ✓ ⇒⇒ 只用语义色类 ✓ ⇒⇒⇒④
 * 4. **界面层不回流 `dark:` 条件工具类** ✓ ⇒⇒ 深浅切换完全由语义变量驱动 ✓ ⇒⇒⇒④
 * 5. **文档呈现色板与 `src/styles/document.css` 严守浅色纸面、纯十六进制与工作台隔离** ✓（§8H P5 ✓）
 *
 * **它是规则的执行形态** ✓ ⇒⇒ 没有它 ⇒⇒ 那条规则只是文档里的一句话 ✓ ⇒⇒⇒④
 */

/** 角色 token 与 Tailwind 那一档的对应 ✓ ⇒⇒ **一个事实一处** ✓ ⇒⇒⇒④ */
export const ROLE_SOURCES: Record<string, string> = {
  '--color-primary': '--color-teal-600',
  '--color-primary-bright': '--color-teal-500',
  '--color-primary-deep': '--color-teal-700',
  '--color-primary-ink': '--color-teal-400',
  '--color-primary-ink-highlight': '--color-teal-300',
  '--color-primary-ink-current': '--color-teal-200',
  '--color-primary-ink-bright': '--color-teal-100',
  '--color-primary-surface': '--color-teal-900',
  '--color-primary-surface-deep': '--color-teal-950',
  '--color-primary-surface-edge': '--color-teal-800',
};

/**
 * **还没迁完的文件** ✓ ⇒⇒ 迁完一个划掉一个 ✓ ⇒⇒ 最后这份清单空掉 ✓ ⇒⇒⇒④
 * ⇒⇒ **清单空着** ⇒⇒ 断言就是**绝对的** ✓ ⇒⇒ 界面层一处 `teal-N` 都不许有 ✓ ⇒⇒⇒④
 */
export const PENDING_RAW_TEAL: readonly string[] = [];

/** 界面层禁止直写的原始色阶家族 ✓（§8G T4 ✓）：文档纸面（`src/styles/document.css`）不在界面层范围内 ✓。 */
export const FORBIDDEN_RAW_PALETTE_FAMILIES = [
  'teal',
  'neutral',
  'slate',
  'zinc',
  'gray',
  'stone',
] as const;

/** 界面层 ✓ ⇒⇒ 工具外壳与表现层的那些地方 ✓ ⇒⇒ 核心与应用层、文档纸面样式不在其中 ✓ ⇒⇒⇒④ */
export const INTERFACE_ROOTS = ['src/components', 'src/presentation', 'src/App.tsx'];

/** 仅用于根底色而不暴露为 Tailwind `@theme inline` 工具类的变量 ✓。 */
const NON_UTILITY_THEME_VARS = new Set(['--mf-app-bg']);

/** 取出一份 CSS 里的 `--color-*` 变量 ✓ ⇒⇒⇒④ */
export function parseColorValues(source: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of source.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    values.set(match[1]!, match[2]!.trim());
  }
  return values;
}

/** 取出一份 CSS 里的全部自定义属性声明 ✓ ⇒⇒⇒④ */
export function parseCssCustomProperties(source: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of source.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    values.set(match[1]!, match[2]!.trim());
  }
  return values;
}

/**
 * **同一个颜色两种写法** ✓ ⇒⇒ `85.5%` 与 `0.855` 是一个 ✓ ⇒⇒⇒④
 * ⇒⇒ 百分比与小数归一到小数 ✓ ⇒⇒ 数值相等才算相等 ✓ ⇒⇒⇒④
 */
export function normalizeColor(value: string): string {
  const match = value.match(
    /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/,
  );
  if (!match) return value.replace(/\s+/g, ' ').toLowerCase();
  const lightness =
    match[2] === '%' ? (Number(match[1]) / 100).toFixed(6) : Number(match[1]).toFixed(6);
  const base = `oklch(${lightness} ${Number(match[3]).toFixed(6)} ${Number(match[4]).toFixed(6)}`;
  if (!match[5]) return `${base})`;
  const alpha =
    match[6] === '%' ? (Number(match[5]) / 100).toFixed(6) : Number(match[5]).toFixed(6);
  return `${base} / ${alpha})`;
}

/** **角色 token 与那一档是不是同一个颜色** ✓ ⇒⇒⇒④ */
export function checkPalette(css: string, tailwindTheme: string): string[] {
  const failures: string[] = [];
  const roles = parseColorValues(css);
  const palette = parseColorValues(tailwindTheme);
  for (const [role, source] of Object.entries(ROLE_SOURCES)) {
    const actual = roles.get(role);
    const expected = palette.get(source);
    if (!actual) {
      failures.push(`色板里没有 ${role}`);
      continue;
    }
    if (!expected) {
      failures.push(`Tailwind 那边没有 ${source}`);
      continue;
    }
    if (normalizeColor(actual) !== normalizeColor(expected))
      failures.push(`${role} 与 ${source} 不是同一个颜色：${actual} vs ${expected}`);
  }
  return failures;
}

/**
 * **独立色系表对账** ✓（§8G T4 ✓）：
 * - `DEFAULT_DARK_TOKENS` 的每一项都必须在 `src/styles/tokens.css` 有同值首帧兜底；
 * - 每一个语义 `--mf-*`（除 `--mf-app-bg` 外）都必须经 `--color-<name>: var(--mf-<name>)` 桥接到 Tailwind 工具类。
 */
export function checkDefaultDarkPaletteSync(
  css: string,
  darkTokens: UiThemeTokens = DEFAULT_DARK_TOKENS,
): string[] {
  const failures: string[] = [];
  const cssVars = parseCssCustomProperties(css);
  const expectedVars = themeTokensToCssVars(darkTokens);

  for (const [cssVar, expectedValue] of Object.entries(expectedVars)) {
    const actualValue = cssVars.get(cssVar);
    if (!actualValue) {
      failures.push(`src/styles/tokens.css 缺少默认深色色系表首帧兜底：${cssVar}`);
      continue;
    }
    if (normalizeColor(actualValue) !== normalizeColor(expectedValue)) {
      failures.push(
        `${cssVar} 在 src/styles/tokens.css 与 DEFAULT_DARK_TOKENS 不一致：${actualValue} vs ${expectedValue}`,
      );
    }

    if (cssVar.startsWith('--mf-') && !NON_UTILITY_THEME_VARS.has(cssVar)) {
      const colorAlias = `--color-${cssVar.slice('--mf-'.length)}`;
      const aliasValue = cssVars.get(colorAlias);
      const expectedAlias = `var(${cssVar})`;
      if (aliasValue !== expectedAlias) {
        failures.push(
          `src/styles/tokens.css 缺少语义桥接 ${colorAlias}: ${expectedAlias}（实际：${aliasValue ?? '缺失'}）`,
        );
      }
    }
  }

  return failures;
}

/** **界面层有没有直写 `teal-N`** ✓ ⇒⇒⇒④ */
export function checkRawTeal(
  files: readonly {path: string; source: string}[],
  pending: readonly string[] = PENDING_RAW_TEAL,
): string[] {
  const failures: string[] = [];
  const allowed = new Set(pending);
  for (const file of files) {
    if (allowed.has(file.path)) continue;
    // **任何前缀都算** ✓ ⇒⇒ `outline-` ✓ `divide-` ✓ `decoration-` ✓ 那些也算直写 ✓ ⇒⇒⇒④
    const matches = file.source.match(/\b[a-z-]+-teal-\d+/g);
    if (matches) failures.push(`${file.path} 直写了 ${[...new Set(matches)].join(' ')}`);
  }
  return failures;
}

const RAW_PALETTE_CLASS_RE = new RegExp(
  `\\b[a-z-]+-(?:${FORBIDDEN_RAW_PALETTE_FAMILIES.join('|')})-\\d+`,
  'g',
);
const DARK_VARIANT_CLASS_RE = /\bdark:[a-z0-9-]+/g;

/**
 * **界面层禁止回流硬编码中性色 / `teal-N` / `dark:` 工具类** ✓（§8G T4 ✓）：
 * 工作界面所有表面、边框、文字与主色必须走独立语义色系表，不回退到硬编码中性色或 `dark:` 分支。
 */
export function checkRawPaletteClasses(
  files: readonly {path: string; source: string}[],
  pending: readonly string[] = [],
): string[] {
  const failures: string[] = [];
  const allowed = new Set(pending);
  for (const file of files) {
    if (allowed.has(file.path)) continue;
    const rawPaletteMatches = file.source.match(RAW_PALETTE_CLASS_RE);
    if (rawPaletteMatches) {
      failures.push(
        `${file.path} 直写了禁止的原始色阶类：${[...new Set(rawPaletteMatches)].join(' ')}`,
      );
    }
    const darkVariantMatches = file.source.match(DARK_VARIANT_CLASS_RE);
    if (darkVariantMatches) {
      failures.push(
        `${file.path} 直写了禁止的 dark: 条件工具类：${[...new Set(darkVariantMatches)].join(' ')}`,
      );
    }
  }
  return failures;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const FORBIDDEN_DOC_UI_VARS = [
  '--mf-canvas',
  '--mf-surface',
  '--mf-editor-bg',
  '--mf-preview-backdrop',
] as const;

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * **文档呈现色板与 `src/styles/document.css` 防回流门禁** ✓（§8H P5 ✓）：
 * - 全部浅色纸面色系表与代码块色系表只使用 `#rrggbb` 十六进制（零 `oklch()`），且纸面底色亮度 > 0.85、正文墨色亮度 < 0.15；
 * - `src/styles/document.css` 零 `oklch()`、不泄漏工作界面变量、消费全部纸面与代码块 `--mf-*` 变量，且不在 `.mf-document-shell` 写死浅色背景。
 */
export function checkDocumentPresentationPalettes(documentCss: string): string[] {
  const failures: string[] = [];

  for (const id of LIGHT_PAPER_THEME_IDS) {
    const palette = DOCUMENT_PAPER_PALETTES[id];
    if (!palette) {
      failures.push(`浅色纸面色系表缺少 ${id}`);
      continue;
    }
    for (const [key, value] of Object.entries(palette.tokens)) {
      if (!HEX_COLOR_RE.test(value)) {
        failures.push(`浅色纸面 ${id}.${key} 不是 #rrggbb 十六进制色值：${value}`);
      }
    }
    if (
      HEX_COLOR_RE.test(palette.tokens.paper) &&
      relativeLuminance(palette.tokens.paper) <= 0.85
    ) {
      failures.push(`浅色纸面 ${id}.paper 亮度未达到浅色基线（>0.85）：${palette.tokens.paper}`);
    }
    if (HEX_COLOR_RE.test(palette.tokens.ink) && relativeLuminance(palette.tokens.ink) >= 0.15) {
      failures.push(`浅色纸面 ${id}.ink 亮度未达到深墨基线（<0.15）：${palette.tokens.ink}`);
    }
  }

  for (const id of CODE_THEME_IDS) {
    const palette = CODE_PALETTES[id];
    if (!palette) {
      failures.push(`代码块色系表缺少 ${id}`);
      continue;
    }
    for (const [key, value] of Object.entries(palette.tokens)) {
      if (!HEX_COLOR_RE.test(value)) {
        failures.push(`代码块色系 ${id}.${key} 不是 #rrggbb 十六进制色值：${value}`);
      }
    }
  }

  for (const id of FORMULA_THEME_IDS) {
    const palette = FORMULA_PALETTES[id];
    if (!palette) {
      failures.push(`公式色系表缺少 ${id}`);
      continue;
    }
    for (const key of ['ink', 'inlineInk'] as const) {
      const value = palette.tokens[key];
      if (!HEX_COLOR_RE.test(value)) {
        failures.push(`公式色系 ${id}.${key} 不是 #rrggbb 十六进制色值：${value}`);
      }
    }
    for (const key of ['blockBg', 'blockBorder'] as const) {
      const value = palette.tokens[key];
      if (value !== 'transparent' && !HEX_COLOR_RE.test(value)) {
        failures.push(`公式色系 ${id}.${key} 必须是 transparent 或 #rrggbb：${value}`);
      }
    }
  }

  if (/\boklch\s*\(/i.test(documentCss)) {
    failures.push(
      'src/styles/document.css 禁止出现 oklch()，须保持标准十六进制或 CSS 变量兼容导出',
    );
  }

  for (const uiVar of FORBIDDEN_DOC_UI_VARS) {
    if (documentCss.includes(uiVar)) {
      failures.push(`src/styles/document.css 不得引用工作界面变量 ${uiVar}`);
    }
  }

  for (const cssVar of Object.values(DOCUMENT_PAPER_CSS_VARS)) {
    if (!documentCss.includes(cssVar)) {
      failures.push(`src/styles/document.css 缺少浅色纸面语义变量引用：${cssVar}`);
    }
  }

  for (const cssVar of Object.values(CODE_PALETTE_CSS_VARS)) {
    if (!documentCss.includes(cssVar)) {
      failures.push(`src/styles/document.css 缺少代码块语义变量引用：${cssVar}`);
    }
  }

  for (const cssVar of Object.values(FORMULA_PALETTE_CSS_VARS)) {
    if (!documentCss.includes(cssVar)) {
      failures.push(`src/styles/document.css 缺少公式语义变量引用：${cssVar}`);
    }
  }

  for (const match of documentCss.matchAll(/\.mf-document-shell\s*\{([^}]*)\}/g)) {
    const body = match[1] ?? '';
    if (/\bbackground(?:-color)?\s*:\s*(?:#|rgb|hsl|white\b)/i.test(body)) {
      failures.push(
        'src/styles/document.css 的 .mf-document-shell 不得写死背景色（应保持 transparent，由 .mf-doc 消费 --mf-paper）',
      );
    }
  }

  return failures;
}

async function interfaceFiles(root: string): Promise<{path: string; source: string}[]> {
  const files: {path: string; source: string}[] = [];
  for (const target of INTERFACE_ROOTS) {
    const path = join(root, target);
    // **根也可以是一个文件** ✓ ⇒⇒ `src/App.tsx` 那样 ✓ ⇒⇒⇒④
    if (/\.tsx?$/.test(target))
      files.push({path: relative(root, path), source: await readFile(path, 'utf8')});
    else
      for (const child of walkFiles(path, {ext: ['.ts', '.tsx']}))
        files.push({path: relative(root, child), source: await readFile(child, 'utf8')});
  }
  return files;
}

if (ranDirectly(import.meta.url)) {
  const root = process.cwd();
  const css = await readFile(join(root, 'src/styles/tokens.css'), 'utf8');
  const documentCss = await readFile(join(root, 'src/styles/document.css'), 'utf8');
  const theme = await readFile(join(root, 'node_modules/tailwindcss/theme.css'), 'utf8');
  const files = await interfaceFiles(root);
  const failures = [
    ...checkPalette(css, theme),
    ...checkDefaultDarkPaletteSync(css),
    ...checkRawPaletteClasses(files),
    ...checkDocumentPresentationPalettes(documentCss),
  ];
  if (failures.length) {
    console.error('界面层与文档呈现色板不成立：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else
    console.log(
      '界面层与文档呈现色板：角色 token、默认深色表、界面零硬编码与文档浅色/代码变量全部对账通过 ✓',
    );
}
