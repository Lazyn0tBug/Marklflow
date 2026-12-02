import {it, expect} from 'vitest';
import {createScrollCoordinator} from '../../src/application/sync/scrollCoordinator';

/**
 * 滚动同步的协调器 ✓。
 *
 * **它只管规则** ✓ ⇒ ⇒ 用户动作的序号 ✓ ⇒ ⇒ 一次放置作不作数 ✓ ⇒ ⇒ ⇒④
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

it('目标面板没有动过，这次放置作数', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  expect(coordinator.accepts('preview', action, 800)).toBe(true);
});

it('目标面板有更新的用户动作，这次放置作废', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  // 用户在预览上又动了一下 ⇒⇒ 那一下更新 ⇒⇒ 编辑器那次的放置作废 ✓
  coordinator.noteUserAction('preview');
  expect(coordinator.accepts('preview', action, 800)).toBe(false);
});

it('目标面板的位置对不上，是还没上报的用户滚动，这次放置作废', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  // 预览已经被用户挪到 1200，那一下还没派发 ⇒⇒ 放 800 会把它抹掉 ⇒⇒
  expect(coordinator.accepts('preview', action, 1200)).toBe(false);
});

it('目标面板的用户滚动已经上报过，位置对不上也不作废', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  // 用户在预览上滚了 ⇒⇒ 已上报 ⇒⇒ 序号变了 ⇒⇒ 那一版规则按序号判 ⇒⇒
  coordinator.noteUserAction('preview');
  const later = coordinator.noteUserAction('editor');
  expect(coordinator.accepts('preview', later, 1200)).toBe(true);
});

it('没有放置过，就没什么可被覆盖的', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  expect(coordinator.accepts('preview', action, 1200)).toBe(true);
});

it('应用自己的放置不推进意图序号', () => {
  const coordinator = createScrollCoordinator();
  coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  expect(coordinator.intent).toBe(1);
});

it('清空之后，上一份的放置与动作都不算数', () => {
  const coordinator = createScrollCoordinator();
  const action = coordinator.noteUserAction('editor');
  coordinator.notePlacement('preview', 800);
  coordinator.reset();
  expect(coordinator.intent).toBe(0);
  expect(coordinator.accepts('preview', action, 1200)).toBe(true);
});
