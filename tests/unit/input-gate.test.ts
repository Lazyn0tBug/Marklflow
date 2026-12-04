import {it, expect} from 'vitest';
import {
  inputConflictNotice,
  positionSyncAllowedByInput,
} from '../../src/application/sync/inputGate';

/**
 * 输入冲突的闸门 ✓ ⇒⇒ 纯规则 ✓ ⇒⇒ 单测即可 ✓ ⇒⇒ ⇒④
 */

it('合成期间不放行位置同步', () => {
  expect(positionSyncAllowedByInput({composing: true})).toBe(false);
  expect(positionSyncAllowedByInput({composing: false})).toBe(true);
});

it('合成期间撞上滚动要说一声', () => {
  expect(inputConflictNotice({composing: true, scrolled: true})).toBe('scroll-while-composing');
});

it('没有合成时不拦，没有滚动时也不说', () => {
  expect(inputConflictNotice({composing: false, scrolled: true})).toBeUndefined();
  expect(inputConflictNotice({composing: true, scrolled: false})).toBeUndefined();
});
