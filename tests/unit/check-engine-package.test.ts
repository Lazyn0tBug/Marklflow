// @vitest-environment node
import {expect, it} from 'vitest';
import {resolvesInsideEngine} from '../../scripts/check-engine-package';

/**
 * **引擎包那道门的路径判定** ✓ ⇒⇒ **两个平台都要成立** ✓。
 *
 * **为什么要有这条测试** ✓：上一版比的是字面量 `/engine/` ✓ ⇒⇒
 * 而 `path.normalize` 在 Windows 上把分隔符换成 `\` ✓ ⇒⇒ 那个字面量在发布目标上
 * **永远不成立** ✓ ⇒⇒ 那道门到了那边必红 ✓ ⇒⇒ 而它在 ubuntu 上一直是绿的 ✓
 * ⇒⇒ **没人知道** ✓ ⇒⇒ 这就是"平台盲的期望"那一族（见[故障档案](../../../docs/ci-incidents.md) CI-27 ✓）。
 *
 * **两边各钉一条** ✓ ⇒⇒ 分隔符换一种就红 ✓ ⇒⇒ 以后没人能再写回那个字面量 ✓。
 */
it('recognises the engine directory with either separator', () => {
  // **Unix 那一边** ✓。
  expect(resolvesInsideEngine('/repo/engine/index.ts')).toBe(true);
  expect(resolvesInsideEngine('/repo/engine/src/model/document.ts')).toBe(true);
  // **Windows 那一边** ✓ ⇒⇒ `path.normalize` 出来的就是这个样子 ✓。
  expect(resolvesInsideEngine('C:\\repo\\engine\\index.ts')).toBe(true);
  expect(resolvesInsideEngine('C:\\repo\\engine\\src\\model\\document.ts')).toBe(true);
});

it('does not mistake a directory that merely starts with engine for the package', () => {
  // **名字里带着 engine 的别的目录** ✓ ⇒⇒ 不是包 ✓ ⇒⇒ 拒 ✓。
  expect(resolvesInsideEngine('/repo/engine-extra/index.ts')).toBe(false);
  expect(resolvesInsideEngine('/repo/engines/index.ts')).toBe(false);
  // **包外面** ✓ ⇒⇒ 拒 ✓。
  expect(resolvesInsideEngine('/repo/src/engine.ts')).toBe(false);
  expect(resolvesInsideEngine('C:\\repo\\src\\engine.ts')).toBe(false);
});
