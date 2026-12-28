import {describe, it, expect} from 'vitest';
import {
  checkPalette,
  checkRawTeal,
  INTERFACE_ROOTS,
  normalizeColor,
  ROLE_SOURCES,
} from '../../scripts/check-interface-palette';

/**
 * **界面层的色板那道门** ✓ ⇒⇒ 它决定那条规则会不会被绕过 ✓ ⇒⇒⇒④
 *
 * **两个断言各自能听出坏处** ✓ ⇒⇒ 颜色不等 ✓ 直写 teal ✓ ⇒⇒⇒④
 */

const THEME = `
:root {
  --color-teal-100: oklch(95.3% 0.051 180.801);
  --color-teal-200: oklch(91% 0.096 180.426);
  --color-teal-300: oklch(85.5% 0.138 181.071);
  --color-teal-400: oklch(77.7% 0.152 181.912);
  --color-teal-500: oklch(70.4% 0.14 182.503);
  --color-teal-600: oklch(60% 0.118 184.704);
  --color-teal-700: oklch(51.1% 0.096 186.391);
  --color-teal-800: oklch(43.7% 0.078 188.216);
  --color-teal-900: oklch(38.6% 0.063 188.416);
  --color-teal-950: oklch(27.7% 0.046 192.524);
}
`;

const CSS = `
@theme {
  --color-primary: oklch(0.6 0.118 184.704);
  --color-primary-bright: oklch(0.704 0.14 182.503);
  --color-primary-deep: oklch(0.511 0.096 186.391);
  --color-primary-ink: oklch(0.777 0.152 181.912);
  --color-primary-ink-highlight: oklch(0.855 0.138 181.071);
  --color-primary-ink-current: oklch(0.91 0.096 180.426);
  --color-primary-ink-bright: oklch(0.953 0.051 180.801);
  --color-primary-surface: oklch(0.386 0.063 188.416);
  --color-primary-surface-deep: oklch(0.277 0.046 192.524);
  --color-primary-surface-edge: oklch(0.437 0.078 188.216);
}
`;

describe('角色 token 与那一档是不是同一个颜色', () => {
  it('同一个色相的两种写法算相等', () => {
    expect(normalizeColor('oklch(85.5% 0.138 181.071)')).toBe(
      normalizeColor('oklch(0.855 0.138 181.071)'),
    );
  });

  it('不一样的写法不算相等', () => {
    expect(normalizeColor('oklch(0.855 0.138 181.071)')).not.toBe(
      normalizeColor('oklch(0.777 0.152 181.912)'),
    );
  });

  it('色板里的每个角色都对得上它那一档', () => {
    expect(checkPalette(CSS, THEME)).toEqual([]);
  });

  it('角色写成别的颜色就当场说出来', () => {
    const wrong = CSS.replace(
      '--color-primary: oklch(0.6 0.118 184.704);',
      '--color-primary: #0d9488;',
    );
    const failures = checkPalette(wrong, THEME);
    expect(failures.join('\n')).toContain('--color-primary');
    expect(failures.join('\n')).toContain('--color-teal-600');
  });

  it('少一个角色就当场说出来', () => {
    const missing = CSS.replace('  --color-primary-ink: oklch(0.777 0.152 181.912);\n', '');
    expect(checkPalette(missing, THEME).join('\n')).toContain('--color-primary-ink');
  });

  it('角色与那一档的对应是全的', () => {
    expect(Object.keys(ROLE_SOURCES).length).toBe(10);
  });
});

describe('界面层有没有直写 teal-N', () => {
  it('直写了一个就指出是哪个文件', () => {
    const failures = checkRawTeal([
      {path: 'src/components/x.tsx', source: 'className="bg-teal-500"'},
    ]);
    expect(failures.join('\n')).toContain('src/components/x.tsx');
    expect(failures.join('\n')).toContain('bg-teal-500');
  });

  it('还没迁完的文件先放过', () => {
    const failures = checkRawTeal(
      [{path: 'src/App.tsx', source: 'className="text-teal-300"'}],
      ['src/App.tsx'],
    );
    expect(failures).toEqual([]);
  });

  it('换个前缀也算直写', () => {
    // **`outline-` 那些前缀** ✓ ⇒⇒ 漏掉一个就等于门有洞 ✓ ⇒⇒⇒④
    for (const usage of ['outline-teal-400', 'focus-visible:outline-teal-400', 'divide-teal-500']) {
      const failures = checkRawTeal([
        {path: 'src/components/x.tsx', source: `className="${usage}"`},
      ]);
      expect(failures.join('\n'), usage).toContain(usage.replace(/^focus-visible:/, ''));
    }
  });

  it('角色类不算直写', () => {
    expect(
      checkRawTeal([
        {path: 'src/components/x.tsx', source: 'className="bg-primary text-primary-ink"'},
      ]),
    ).toEqual([]);
  });

  it('扫描根覆盖 src/components、src/presentation 与 src/App.tsx', () => {
    expect(INTERFACE_ROOTS).toEqual(['src/components', 'src/presentation', 'src/App.tsx']);
  });
});
