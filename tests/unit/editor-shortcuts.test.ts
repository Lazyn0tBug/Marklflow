import {expect, it} from 'vitest';
import {editorShortcut, type EditorKeyEvent} from '../../src/application/workspace/editorShortcuts';

/**
 * **编辑器那几个快捷键的判法** ✓ ⇒⇒ **这一层是纯规则** ✓ ⇒⇒ 没有替身 ✓ ⇒⇒⇒④
 * **为什么重要** ⇒⇒ **重做那个键此前在真浏览器里是死的** ✓ ⇒⇒
 * ⇒⇒ 而**测试台的合成事件给的是小写** ⇒⇒ 端到端看不出来 ⇒⇒ ⇒④
 * ⇒⇒⇒④ 只有这条单测能钉住它 ⇒⇒④
 * **出处**：`docs/design/contracts/editor-shortcuts.json` ✓ ⇒⇒⇒④
 */

/** 一个键 ✓ ⇒⇒ 只给判法要的那几样 ✓ ⇒⇒⇒④ */
const key = (overrides: Partial<EditorKeyEvent>): EditorKeyEvent => ({
  key: '',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
});

it('INV-EDIT-1 Ctrl/Cmd+Z 是撤销', () => {
  expect(editorShortcut(key({key: 'z', ctrlKey: true}))).toBe('undo');
  expect(editorShortcut(key({key: 'z', metaKey: true}))).toBe('undo');
  // **没按修饰键** ⇒⇒ 那个键就是那个字母 ⇒⇒ ⇒④
  expect(editorShortcut(key({key: 'z'}))).toBeUndefined();
});

it('INV-EDIT-2 按住 Shift 的时候那个键是大写的，重做照样认', () => {
  // **真浏览器里按住 Shift 那个键是大写的 `Z`** ✓ ⇒⇒ 判 `key === 'z'` ⇒⇒
  // 那一条**永远不成立** ⇒⇒ **重做那个快捷键是死的** ✓ ⇒⇒ ⇒④
  expect(editorShortcut(key({key: 'Z', ctrlKey: true, shiftKey: true}))).toBe('redo');
  expect(editorShortcut(key({key: 'Z', metaKey: true, shiftKey: true}))).toBe('redo');
  // **大小写都认** ✓ ⇒⇒ CapsLock 开着也一样 ✓ ⇒⇒⇒④
  expect(editorShortcut(key({key: 'z', ctrlKey: true, shiftKey: true}))).toBe('redo');
});

it('INV-EDIT-3 Windows 上重做也是 Ctrl+Y', () => {
  expect(editorShortcut(key({key: 'y', ctrlKey: true}))).toBe('redo');
  expect(editorShortcut(key({key: 'Y', ctrlKey: true}))).toBe('redo');
  // **macOS 那边是 Cmd+Shift+Z** ⇒⇒ Cmd+Y 不给重做 ⇒⇒ 不改那边的行为 ⇒⇒⇒④
  expect(editorShortcut(key({key: 'y', metaKey: true}))).toBeUndefined();
});

it('插入那几个动作的键', () => {
  expect(editorShortcut(key({key: 'b', ctrlKey: true}))).toBe('bold');
  expect(editorShortcut(key({key: 'i', ctrlKey: true}))).toBe('italic');
  expect(editorShortcut(key({key: 'k', ctrlKey: true}))).toBe('link');
  expect(editorShortcut(key({key: 'T', ctrlKey: true, shiftKey: true}))).toBe('table');
  expect(editorShortcut(key({key: 't', altKey: true}))).toBe('table');
  // **多字符的键名不动** ✓ ⇒⇒ `Home` ✓ `End` ✓ 不是那几个动作 ✓ ⇒⇒⇒④
  expect(editorShortcut(key({key: 'Home', ctrlKey: true}))).toBeUndefined();
});
