import {readFile} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {ranDirectly, walkFiles} from './lib/paths';
import {DEFAULT_DARK_TOKENS} from '@/src/application/theme/palettes/default';
import {themeTokensToCssVars, type UiThemeTokens} from '@/src/application/theme/types';

/**
 * **界面层的色板** ✓ ⇒⇒ 四条断言 ✓ ⇒⇒⇒④
 *
 * 1. **角色 token 与 Tailwind 那一档逐值相等** ✓ ⇒⇒ 换过去**不改像素** ✓ ⇒⇒⇒④
 * 2. **默认深色独立色系表（`DEFAULT_DARK_TOKENS`）与 `src/index.css` 首帧兜底及 `@theme inline` 桥接逐项一致** ✓（§8G T4 ✓）
 * 3. **界面层不直写 `teal-N` / `neutral-N` / `slate-N` / `zinc-N` / `gray-N` / `stone-N`** ✓ ⇒⇒ 只用语义色类 ✓ ⇒⇒⇒④
 * 4. **界面层不回流 `dark:` 条件工具类** ✓ ⇒⇒ 深浅切换完全由语义变量驱动 ✓ ⇒⇒⇒④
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

/** 界面层 ✓ ⇒⇒ 工具外壳的那些地方 ✓ ⇒⇒ 核心与应用层、文档纸面样式不在其中 ✓ ⇒⇒⇒④ */
export const INTERFACE_ROOTS = ['src/components', 'src/App.tsx'];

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
 * - `DEFAULT_DARK_TOKENS` 的每一项都必须在 `src/index.css` 有同值首帧兜底；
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
      failures.push(`src/index.css 缺少默认深色色系表首帧兜底：${cssVar}`);
      continue;
    }
    if (normalizeColor(actualValue) !== normalizeColor(expectedValue)) {
      failures.push(
        `${cssVar} 在 src/index.css 与 DEFAULT_DARK_TOKENS 不一致：${actualValue} vs ${expectedValue}`,
      );
    }

    if (cssVar.startsWith('--mf-') && !NON_UTILITY_THEME_VARS.has(cssVar)) {
      const colorAlias = `--color-${cssVar.slice('--mf-'.length)}`;
      const aliasValue = cssVars.get(colorAlias);
      const expectedAlias = `var(${cssVar})`;
      if (aliasValue !== expectedAlias) {
        failures.push(
          `src/index.css 缺少语义桥接 ${colorAlias}: ${expectedAlias}（实际：${aliasValue ?? '缺失'}）`,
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
  const css = await readFile(join(root, 'src/index.css'), 'utf8');
  const theme = await readFile(join(root, 'node_modules/tailwindcss/theme.css'), 'utf8');
  const files = await interfaceFiles(root);
  const failures = [
    ...checkPalette(css, theme),
    ...checkDefaultDarkPaletteSync(css),
    ...checkRawPaletteClasses(files),
  ];
  if (failures.length) {
    console.error('界面层的色板不成立：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else
    console.log(
      '界面层色板：角色 token 与默认深色色系表逐值对账 ✓；界面层无直写原始中性色 / teal-N / dark: ✓',
    );
}
