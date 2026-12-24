import {expect, it} from 'vitest';
import {isQuitShortcut, isSaveShortcut} from '../../src/application/workspace/saveShortcut';

/**
 * 那两个快捷键 ✓（设计 §6.3 ✓）。
 *
 * **`Ctrl/Cmd+S`** ✓ ⇒⇒ 两端同一个键 ✓ ⇒⇒ 别的键不管 ✓。
 * **`Ctrl/Cmd+Q`** ✓ ⇒⇒ 桌面退出 ✓ ⇒⇒ 与窗口 X 同一扇门 ✓。
 */

it('Ctrl+S 与 Cmd+S 都是那一个键', () => {
  expect(isSaveShortcut({key: 's', metaKey: false, ctrlKey: true})).toBe(true);
  expect(isSaveShortcut({key: 's', metaKey: true, ctrlKey: false})).toBe(true);
  expect(isSaveShortcut({key: 'S', metaKey: true, ctrlKey: false})).toBe(true);
});

it('没有那个修饰键就不是', () => {
  expect(isSaveShortcut({key: 's', metaKey: false, ctrlKey: false})).toBe(false);
});

it('别的键不是，哪怕带着那个修饰键', () => {
  expect(isSaveShortcut({key: 'p', metaKey: false, ctrlKey: true})).toBe(false);
  expect(isSaveShortcut({key: 'o', metaKey: true, ctrlKey: false})).toBe(false);
  expect(isSaveShortcut({key: 'Enter', metaKey: true, ctrlKey: false})).toBe(false);
});

it('Ctrl+Q 与 Cmd+Q 是退出键', () => {
  expect(isQuitShortcut({key: 'q', metaKey: false, ctrlKey: true})).toBe(true);
  expect(isQuitShortcut({key: 'q', metaKey: true, ctrlKey: false})).toBe(true);
  expect(isQuitShortcut({key: 'Q', metaKey: false, ctrlKey: true})).toBe(true);
});

it('退出键不吃没有修饰键或别的键', () => {
  expect(isQuitShortcut({key: 'q', metaKey: false, ctrlKey: false})).toBe(false);
  expect(isQuitShortcut({key: 'w', metaKey: false, ctrlKey: true})).toBe(false);
  // **S 仍是保存** ✓：两个判断不串 ✓。
  expect(isQuitShortcut({key: 's', metaKey: false, ctrlKey: true})).toBe(false);
});
