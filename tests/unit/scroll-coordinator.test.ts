import {it, expect} from 'vitest';
import {createScrollCoordinator} from '../../src/application/sync/scrollCoordinator';

/**
 * 滚动同步的协调器 ✓。
 *
 * **它只管一件事** ✓ ⇒ ⇒ 用户动作的序号 ✓ ⇒ ⇒ 一次放置还作不作数 ✓ ⇒ ⇒ ⇒④
 */

it('刚造出来时意图序号是零', () => {
  expect(createScrollCoordinator().intent).toBe(0);
});

it('用户动一次，序号加一', () => {
  const coordinator = createScrollCoordinator();
  expect(coordinator.noteUserAction('editor')).toBe(1);
  expect(coordinator.noteUserAction('preview')).toBe(2);
  expect(coordinator.intent).toBe(2);
});

it('目标面板没有更新的用户动作，这次放置作数', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  expect(coordinator.accepts('preview', action)).toBe(true);
});

it('目标面板有更新的用户动作，这次放置作废', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  // 用户在预览上又动了一下 ⇒⇒ 那一下更新 ⇒⇒ 编辑器那次的放置作废 ✓
  coordinator.noteUserAction('preview');
  expect(coordinator.accepts('preview', action)).toBe(false);
});

it('目标面板自己的动作不影响它的序号比较', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('preview');
  coordinator.noteUserAction('editor');
  expect(coordinator.accepts('preview', action)).toBe(true);
});

it('清空之后，上一份的动作都不算数', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.reset();
  expect(coordinator.intent).toBe(0);
  expect(coordinator.accepts('preview', action)).toBe(true);
});
