// @vitest-environment node
import {it, expect} from 'vitest';
import {
  createPreviewRestoration,
  createPreviewVerifier,
} from '../../src/components/preview/previewRestoration';

/**
 * **预览自己放回自己** ✓ ⇒⇒ 排版变了按事实放回 ⇒⇒ ⇒④
 *
 * **它只决定"要不要放回去"** ⇒⇒ 位置由事实给 ⇒⇒ ⇒④
 */
it('INV-PREVIEW-1 排版变了：按事实给的那一行放回去', () => {
  const restoration = createPreviewRestoration();
  const placed: number[] = [];
  const restored = restoration.restore(
    'md-1',
    () => ({line: 201}),
    (line) => {
      placed.push(line);
      return true;
    },
  );
  expect(restored).toBe(true);
  expect(placed).toEqual([201]);
});

it('INV-PREVIEW-2 事实给不出那一行（同步关着）：不放，预览待在自己的地方', () => {
  const restoration = createPreviewRestoration();
  const placed: number[] = [];
  const restored = restoration.restore(
    'md-1',
    () => undefined,
    (line) => {
      placed.push(line);
      return true;
    },
  );
  expect(restored).toBe(false);
  expect(placed).toEqual([]);
});

it('INV-PREVIEW-3 内容变了：那一行已经不是那一行，不放；由事实重新对齐', () => {
  const restoration = createPreviewRestoration();
  const placed: number[] = [];
  const place = (line: number) => {
    placed.push(line);
    return true;
  };
  expect(restoration.restore('md-1', () => ({line: 201}), place)).toBe(true);
  expect(restoration.restore('md-2', () => ({line: 201}), place)).toBe(false);
  expect(placed).toEqual([201]);
  /**
   * **新内容上再排版变了：那是新内容的事** ⇒⇒ 放得回去 ⇒⇒ ⇒④
   */
  expect(restoration.restore('md-2', () => ({line: 210}), place)).toBe(true);
  expect(placed).toEqual([201, 210]);
});

it('INV-PREVIEW-4 产物还没到（内容身份为空）：那不是内容变了，放得回去', () => {
  const restoration = createPreviewRestoration();
  const placed: number[] = [];
  const place = (line: number) => {
    placed.push(line);
    return true;
  };
  expect(restoration.restore('', () => ({line: 12}), place)).toBe(true);
  expect(restoration.restore('md-1', () => ({line: 12}), place)).toBe(true);
  expect(placed).toEqual([12, 12]);
});

/**
 * **位置的核对** ✓ ⇒⇒ 补观察器看不见的那一类位移 ⇒⇒ ⇒④
 *
 * **判据来自探针** ⇒⇒ 替换全部子节点而总高不变时偏移永久保持 ⇒⇒ 那一类必须有人管 ⇒⇒ ⇒④
 */
it('没动：继续看', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  expect(verifier.verify({scrollTop: 5390, blockTop: 5390})).toBe('hold');
  /** **分数像素的抖动不算动** ⇒⇒ 半像素以内 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5390.3, blockTop: 5390.2})).toBe('hold');
});

it('INV-PREVIEW-7 内容动了而视口没动：再放一次', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  expect(verifier.verify({scrollTop: 5390, blockTop: 5384})).toBe('replace');
});

it('INV-PREVIEW-5 别人动了视口（读者滚了、应用放了）：收手，不跟他抢', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  expect(verifier.verify({scrollTop: 5600, blockTop: 5390})).toBe('stop');
  /** **内容同时也在动** ⇒⇒ 仍然是读者优先 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5600, blockTop: 5384})).toBe('stop');
});

/**
 * **浏览器自己的滚动锚定挪了视口** ⇒⇒ 那不是读者 ⇒⇒ 不能因此收手 ⇒⇒ ⇒④
 *
 * **为什么单列** ⇒⇒ 锚定会替内容移位挪视口 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ 把它当成"别人动了视口" ⇒⇒ 那个差值就永久停着** ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ **⇒⇒ ⇒⇒ 那正是 CI-26 的机制** ⇒⇒ ⇒④
 */
it('INV-PREVIEW-6 浏览器锚定补满了：差是零，继续看', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  /** **内容挪了 16、视口也补了 16** ⇒⇒ 差是零 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5406, blockTop: 5406})).toBe('hold');
});

it('INV-PREVIEW-6/INV-PREVIEW-7 浏览器锚定只补了一半：差还在，再放一次', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  /** **内容挪了 22、视口只补了 16** ⇒⇒ 差 6 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5406, blockTop: 5412})).toBe('replace');
});

it('锚定补满之后读者又滚了：仍然是读者优先', () => {
  const verifier = createPreviewVerifier();
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  /** **先补满** ⇒⇒ 基线挪到当下 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5406, blockTop: 5406})).toBe('hold');
  /** **读者往回滚一点** ⇒⇒ 内容没挪 ⇒⇒ 收手 ⇒⇒ ⇒④ */
  expect(verifier.verify({scrollTop: 5401, blockTop: 5406})).toBe('stop');
});

it('INV-PREVIEW-8 没放过、收手之后：不再核对', () => {
  const verifier = createPreviewVerifier();
  expect(verifier.verify({scrollTop: 0, blockTop: 0})).toBe('stop');
  verifier.record({scrollTop: 5390, blockLine: 201, blockTop: 5390});
  verifier.clear();
  expect(verifier.placed()).toBeUndefined();
  expect(verifier.verify({scrollTop: 5390, blockTop: 5384})).toBe('stop');
});
