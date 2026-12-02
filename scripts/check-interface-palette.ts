import {readFile, readdir} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * **界面层的色板** ✓ ⇒ ⇒ 两个断言 ✓ ⇒ ⇒ ⇒④
 *
 * 1. **角色 token 与 Tailwind 那一档逐值相等** ✓ ⇒ ⇒ 换过去**不改像素** ✓ ⇒ ⇒ ⇒④
 * 2. **界面层不直写 `teal-N`** ✓ ⇒ ⇒ 只用角色类 ✓ ⇒ ⇒ ⇒④
 *
 * **它是规则的执行形态** ✓ ⇒ ⇒ 没有它 ⇒ ⇒ 那条规则只是文档里的一句话 ✓ ⇒ ⇒ ⇒④
 */

/** 角色 token 与 Tailwind 那一档的对应 ✓ ⇒ ⇒ **一个事实一处** ✓ ⇒ ⇒ ⇒④ */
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
 * **还没迁完的文件** ✓ ⇒ ⇒ 迁完一个划掉一个 ✓ ⇒ ⇒ 最后这份清单空掉 ✓ ⇒ ⇒ ⇒④
 * ⇒ ⇒ **清单空着** ⇒ ⇒ 断言就是**绝对的** ✓ ⇒ ⇒ 界面层一处 `teal-N` 都不许有 ✓ ⇒ ⇒ ⇒④
 */
export const PENDING_RAW_TEAL: readonly string[] = [];

/** 界面层 ✓ ⇒ ⇒ 工具外壳的那些地方 ✓ ⇒ ⇒ 核心与应用层不在其中 ✓ ⇒ ⇒ ⇒④ */
export const INTERFACE_ROOTS = ['src/components', 'src/App.tsx'];

/** 取出一份 CSS 里的颜色变量 ✓ ⇒ ⇒ ⇒④ */
export function parseColorValues(source: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const match of source.matchAll(/(--color-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    values.set(match[1]!, match[2]!.trim());
  }
  return values;
}

/**
 * **同一个颜色两种写法** ✓ ⇒ ⇒ `85.5%` 与 `0.855` 是一个 ✓ ⇒ ⇒ ⇒④
 * ⇒ ⇒ 百分比与小数归一到小数 ✓ ⇒ ⇒ 数值相等才算相等 ✓ ⇒ ⇒ ⇒④
 */
export function normalizeColor(value: string): string {
  const match = value.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/);
  if (!match) return value.replace(/\s+/g, ' ').toLowerCase();
  const lightness =
    match[2] === '%' ? (Number(match[1]) / 100).toFixed(6) : Number(match[1]).toFixed(6);
  return `oklch(${lightness} ${Number(match[3]).toFixed(6)} ${Number(match[4]).toFixed(6)})`;
}

/** **角色 token 与那一档是不是同一个颜色** ✓ ⇒ ⇒ ⇒④ */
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

/** **界面层有没有直写 `teal-N`** ✓ ⇒ ⇒ ⇒④ */
export function checkRawTeal(
  files: readonly {path: string; source: string}[],
  pending: readonly string[] = PENDING_RAW_TEAL,
): string[] {
  const failures: string[] = [];
  const allowed = new Set(pending);
  for (const file of files) {
    if (allowed.has(file.path)) continue;
    // **任何前缀都算** ✓ ⇒ ⇒ `outline-` ✓ `divide-` ✓ `decoration-` ✓ 那些也算直写 ✓ ⇒ ⇒ ⇒④
    const matches = file.source.match(/\b[a-z-]+-teal-\d+/g);
    if (matches) failures.push(`${file.path} 直写了 ${[...new Set(matches)].join(' ')}`);
  }
  return failures;
}

async function interfaceFiles(root: string): Promise<{path: string; source: string}[]> {
  const files: {path: string; source: string}[] = [];
  const walk = async (path: string): Promise<void> => {
    const entries = await readdir(path, {withFileTypes: true});
    for (const entry of entries) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await walk(child);
      else if (/\.tsx?$/.test(entry.name))
        files.push({path: relative(root, child), source: await readFile(child, 'utf8')});
    }
  };
  for (const target of INTERFACE_ROOTS) {
    const path = join(root, target);
    // **根也可以是一个文件** ✓ ⇒ ⇒ `src/App.tsx` 那样 ✓ ⇒ ⇒ ⇒④
    if (/\.tsx?$/.test(target))
      files.push({path: relative(root, path), source: await readFile(path, 'utf8')});
    else await walk(path);
  }
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const root = process.cwd();
  const css = await readFile(join(root, 'src/index.css'), 'utf8');
  const theme = await readFile(join(root, 'node_modules/tailwindcss/theme.css'), 'utf8');
  const failures = [...checkPalette(css, theme), ...checkRawTeal(await interfaceFiles(root))];
  if (failures.length) {
    console.error('界面层的色板不成立：\n' + failures.join('\n'));
    process.exitCode = 1;
  } else console.log('界面层色板：角色 token 与那一档逐值相等 ✓；界面层没有直写的 teal-N ✓');
}
