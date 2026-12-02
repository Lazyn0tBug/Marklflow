import {it, expect} from 'vitest';
import {createScrollCoordinator} from '../../src/application/sync/scrollCoordinator';

/**
 * 滚动同步的协调器 ✓。
 *
 * **它只管规则** ✓ ⇒ ⇒ 意图序号 ✓ ⇒ ⇒ 一次放置作不作数 ✓ ⇒ ⇒ ⇒④
 */

it('刚造出来时意图序号是零', () => {
  expect(createScrollCoordinator().intent).toBe(0);
});

it('用户动一次，序号加一', () => {
  const coordinator = createScrollCoordinator();
  expect(coordinator.noteUserAction()).toBe(1);
  expect(coordinator.noteUserAction()).toBe(2);
  expect(coordinator.intent).toBe(2);
});

it('派生出来的放置带着当时的序号', () => {
  const coordinator = createScrollCoordinator();
  coordinator.noteUserAction();
  const request = coordinator.request('editor', 75);
  expect(request.pane).toBe('editor');
  expect(request.line).toBe(75);
  expect(request.intent).toBe(1);
});

it('期间没有新的用户动作，这次放置作数', () => {
  const coordinator = createScrollCoordinator();
  coordinator.noteUserAction();
  expect(coordinator.accepts(coordinator.request('preview', 75))).toBe(true);
});

it('派生之后用户又动了，这次放置作废', () => {
  const coordinator = createScrollCoordinator();
  coordinator.noteUserAction();
  const request = coordinator.request('preview', 75);
  coordinator.noteUserAction();
  expect(coordinator.accepts(request)).toBe(false);
});

it('作废的是那一笔，不是后来的放置', () => {
  const coordinator = createScrollCoordinator();
  const stale = coordinator.request('preview', 75);
  coordinator.noteUserAction();
  expect(coordinator.accepts(stale)).toBe(false);
  expect(coordinator.accepts(coordinator.request('preview', 75))).toBe(true);
});

it('应用自己的放置不推进意图序号', () => {
  const coordinator = createScrollCoordinator();
  coordinator.noteUserAction();
  // 应用写滚动位置时只报告来源，不算"用户又动了一次"。
  const request = coordinator.request('preview', 75);
  expect(coordinator.accepts(request)).toBe(true);
  expect(coordinator.intent).toBe(1);
});
