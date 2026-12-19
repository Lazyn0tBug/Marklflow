import {expect, it} from 'vitest';
import contract from '../../docs/contracts/paper-sizes.json';
import {PAPER_SIZES, PAPER_SIZE_NAMES, paperCssSize} from '@marklflow/engine/model';

/**
 * **纸张尺寸** ✓ ⇒⇒
 *
 * **这一组量的是"那张纸有多大"** ✓ ⇒⇒⇒④
 * ⇒⇒ 这一层是**纯数据** ⇒⇒ 没有替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒⇒④
 *
 * **为什么重要** ⇒⇒ 纸张尺寸决定**分页**、**导出产物**、**打印设置** ⇒⇒⇒④
 * ⇒⇒⇒④ 三个地方各写一份 ⇒⇒ 改了一处就漂 ⇒⇒⇒④
 *
 * **出处**：`docs/contracts/paper-sizes.json` ✓ ⇒⇒⇒④
 */

it('INV-PAPER-1 takes the sizes from the shared contract', () => {
  // **页面侧持常量 ✓（2026-12-19 起契约 JSON 不进交付物）** ⇒⇒ 与契约的对齐由本用例盯住 ✓ ⇒⇒⇒④
  expect(PAPER_SIZES).toEqual(contract.sizes);
  // **名字那一列手写** ⇒⇒ 但**键必须与契约一致** ⇒⇒⇒④
  expect([...PAPER_SIZE_NAMES].sort()).toEqual(Object.keys(contract.sizes).sort());
  // **A4 就是 A4** ⇒⇒ 毫米换算交给浏览器 ⇒⇒⇒④
  expect(paperCssSize('A4')).toEqual({width: '210mm', height: '297mm'});
  expect(paperCssSize('A3')).toEqual({width: '297mm', height: '420mm'});
  expect(paperCssSize('B5')).toEqual({width: '176mm', height: '250mm'});
});
