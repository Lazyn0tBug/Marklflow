import {expect, it} from 'vitest';
import contract from '../../docs/contracts/architecture-runtime-budget.json';
import {runtimeBudget} from '@marklflow/engine/model';

/**
 * **引擎常量与冻结契约深相等** ✓（2026-12-19 起常量在代码 ✓，JSON 只当对账基准 ✓）
 * ⇒⇒ 改契约不改引擎常量 ⇒⇒ 这里红 ✓ ⇒⇒ 与 A0 冻结门禁（check-architecture-baseline）互为两侧 ✓ ⇒⇒⇒④
 */
it('the engine runtime budget matches the frozen A0 contract', () => {
  expect(runtimeBudget).toEqual(contract);
});
