import {it, expect} from 'vitest';
import {parseSpec, joinSpec, specOf} from '../../scripts/lib/specs';

/**
 * **段级语义操作的对拍** ✓（[specs](../../scripts/lib/specs.ts) ✓）：
 * 句法分类 ✓、链式剥段三态 ✓、序列化往返 ✓——门禁脚本据此替换裸 startsWith + slice ✓。
 */

it('classifies the five syntactic kinds', () => {
  expect(parseSpec('@/src/core/storage/storage')).toEqual({
    kind: 'alias',
    head: '@/',
    segments: ['src', 'core', 'storage', 'storage'],
    query: null,
  });
  expect(parseSpec('@marklflow/engine/src/model/document').kind).toBe('package');
  expect(parseSpec('@marklflow/engine/src/model/document').head).toBe('@marklflow/engine/');
  expect(parseSpec('../core/model/document').kind).toBe('relative');
  expect(parseSpec('/src/platform/web/capture.ts').kind).toBe('root');
  expect(parseSpec('src/core/parse/markdown').kind).toBe('bare');
});

it('keeps query and dot segments as data', () => {
  const css = parseSpec('../../styles/document.css?raw');
  expect(css.query).toBe('?raw');
  expect(css.segments).toEqual(['..', '..', 'styles', 'document.css']);
  expect(parseSpec('@marklflow/engine').segments).toEqual([]);
});

it('chains segment descent: hit, rest, exactly', () => {
  const c = specOf('src/core/engine/ports.ts');
  expect(c.after('src').hit).toBe(true);
  expect(c.after('src').after('core').after('engine').rest).toEqual(['ports.ts']);
  expect(specOf('src/core/engine').after('src').after('core').exactly).toBe(false);
  expect(specOf('src/core/engine').after('src').after('core').after('engine').exactly).toBe(true);
});

it('dead chains stay dead and never throw', () => {
  const dead = specOf('srcx/core').after('src'); // 段级：'srcx' 不误配 'src' ✓
  expect(dead.hit).toBe(false);
  expect(dead.after('core').hit).toBe(false);
  expect(dead.after('core').rest).toBeNull();
  expect(dead.exactly).toBe(false);
});

it('rejects slashes in segments (segment ops, not prefix strings)', () => {
  expect(() => specOf('src/core/x').after('src/core')).toThrow();
});

it('joinSpec round-trips every kind', () => {
  for (const spec of [
    '@/src/core/storage/storage',
    '@marklflow/engine/src/model/document',
    '../core/model/document',
    './sibling',
    '/src/platform/web/capture.ts',
    'src/core/parse/markdown',
    '../../styles/document.css?raw',
  ]) {
    expect(joinSpec(parseSpec(spec))).toBe(spec);
  }
});
