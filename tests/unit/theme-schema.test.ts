import {expect, it} from 'vitest';
import {themeSchema} from '@marklflow/engine/src/model/themeSchema';
import {DEFAULT_THEME} from '@marklflow/engine/src/model/document';
import paperSizes from '../../docs/contracts/paper-sizes.json';

/**
 * **文档的主题** ✓ ⇒⇒
 * **这一层是什么** ⇒⇒ 主题那份规格 ⇒⇒ 什么样的值算数 ⇒⇒⇒④
 * ⇒⇒ 这一层是**纯规则** ⇒⇒ 没有替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒⇒④
 * **为什么重要** ⇒⇒ 主题决定**字号、行高、页边距** ⇒⇒⇒④
 * ⇒⇒⇒④ 它们决定**分页** ⇒⇒⇒④ 越界 分页就不对了
 * **出处**：`docs/contracts/document-theme.json` ✓ ⇒⇒⇒④
 */

it('INV-THEME-1 keeps every numeric value inside its range', () => {
  const base = DEFAULT_THEME;
  expect(themeSchema.safeParse(base).success).toBe(true);
  expect(themeSchema.safeParse({...base, fontSize: 8}).success).toBe(false);
  expect(themeSchema.safeParse({...base, fontSize: 41}).success).toBe(false);
  expect(themeSchema.safeParse({...base, lineHeight: 0.9}).success).toBe(false);
  expect(themeSchema.safeParse({...base, lineHeight: 3.1}).success).toBe(false);
  expect(themeSchema.safeParse({...base, margins: {...base.margins, top: 61}}).success).toBe(false);
  expect(themeSchema.safeParse({...base, margins: {...base.margins, top: -1}}).success).toBe(false);
  // **边界值算数** ⇒⇒⇒④
  expect(themeSchema.safeParse({...base, fontSize: 9}).success).toBe(true);
  expect(themeSchema.safeParse({...base, fontSize: 40}).success).toBe(true);
});

it('INV-THEME-2 takes only HEX and RGB for the primary colour', () => {
  const base = DEFAULT_THEME;
  expect(themeSchema.safeParse({...base, primaryColor: '#0d9488'}).success).toBe(true);
  expect(themeSchema.safeParse({...base, primaryColor: 'rgb(1,2,3)'}).success).toBe(true);
  expect(themeSchema.safeParse({...base, primaryColor: 'red'}).success).toBe(false);
  expect(themeSchema.safeParse({...base, primaryColor: 'oklch(50% .1 2)'}).success).toBe(false);
  expect(themeSchema.safeParse({...base, primaryColor: 'rgb(var(--x))'}).success).toBe(false);
});

it('INV-THEME-3 takes only the listed fonts and paper themes', () => {
  const base = DEFAULT_THEME;
  expect(themeSchema.safeParse({...base, fontFamily: 'serif'}).success).toBe(true);
  expect(themeSchema.safeParse({...base, fontFamily: 'comic'}).success).toBe(false);
  expect(themeSchema.safeParse({...base, paperTheme: 'warm-paper'}).success).toBe(true);
  expect(themeSchema.safeParse({...base, paperTheme: 'sepia'}).success).toBe(false);
});

it('INV-THEME-4 takes the paper sizes the shared contract lists', () => {
  const base = DEFAULT_THEME;
  for (const size of Object.keys(paperSizes.sizes))
    expect(themeSchema.safeParse({...base, paperSize: size}).success).toBe(true);
  expect(themeSchema.safeParse({...base, paperSize: 'A9'}).success).toBe(false);
});
