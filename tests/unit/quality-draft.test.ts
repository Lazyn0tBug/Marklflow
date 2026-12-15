import {expect, it} from 'vitest';
import {qualityChanged} from '@marklflow/engine/src/model/qualityDraft';

/**
 * **图片质量那一条草稿** ✓ ⇒⇒
 * **这一层是什么** ⇒⇒ 草稿与已提交的那个 ⇒⇒ 提交不提交 ⇒⇒⇒④
 * ⇒⇒ 这一层是**纯规则** ⇒⇒ 没有替身 ⇒⇒ 跑的就是真实现 ✓ ⇒⇒⇒④
 * **为什么重要** ⇒⇒ 拖一次经过很多格 ⇒⇒ 但那是**一个**意图 ⇒⇒⇒④
 * ⇒⇒⇒④ 若每格都提交 ⇒⇒ 撤销要按几十次 ⇒⇒⇒④
 * **出处**：`docs/contracts/image-quality.json` ✓ ⇒⇒⇒④
 */

it('INV-QUALITY-4 commits only when the value actually changed', () => {
  expect(qualityChanged(90, 80)).toBe(true);
  expect(qualityChanged(70, 80)).toBe(true);
  // **没变就不提交** ✓ ⇒⇒ 那是同一次意图 ✓ ⇒⇒⇒④
  expect(qualityChanged(80, 80)).toBe(false);
});
