/**
 * **编辑器那几个快捷键的判法** ✓ ⇒⇒ **纯规则** ✓ ⇒⇒ 没有替身 ✓ ⇒⇒⇒④
 *
 * **为什么不在组件里判** ✓ ⇒⇒ **界面不自己判** ✓ ⇒⇒ 派生好 ✓ ⇒⇒ 组件只照着做 ✓ ⇒⇒⇒④
 * （与[保存那个快捷键](saveShortcut.ts)同形 ✓ ⇒⇒ 两处各有一份判法不是办法 ✓ ⇒⇒⇒④）
 *
 * **为什么比小写** ✓ ⇒⇒ **按住 Shift 时那个键是大写的** ✓ ⇒⇒
 * 判 `key === 'z'` ⇒⇒ **重做那个键在真浏览器里是死的** ✓ ⇒⇒
 * ⇒⇒ 而**测试台的合成事件给的是小写** ✓ ⇒⇒ 端到端**看不出来** ✓ ⇒⇒
 * ⇒⇒ 所以这条规则要有单测 ✓ ⇒⇒⇒④
 */

/**
 * **一个键的样子** ✓ ⇒⇒ 只取判法要的那几样 ✓ ⇒⇒⇒④
 *
 * **为什么不给整个事件** ✓ ⇒⇒ 判法只认这几样 ✓ ⇒⇒ 别的字段进不来 ✓ ⇒⇒⇒④
 */
export interface EditorKeyEvent {
  /** 那个键叫什么 ✓ ⇒⇒ **按住 Shift 或 CapsLock 时是大写的** ✓ ⇒⇒⇒④ */
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** **判法认的那几个动作** ✓ ⇒⇒⇒④ */
export type EditorShortcut = 'undo' | 'redo' | 'bold' | 'italic' | 'link' | 'table';

/**
 * **那个键是哪个动作** ✓ ⇒⇒ 没有就是没有 ✓ ⇒⇒⇒④
 *
 * **撤销与重做** ✓ ⇒⇒ `Ctrl/Cmd+Z` 是撤销 ✓ ⇒⇒ 加上 Shift 是重做 ✓ ⇒⇒
 * ⇒⇒ **Windows 习惯的重做是 `Ctrl+Y`** ✓ ⇒⇒ 那个键在那儿也要能用 ✓ ⇒⇒
 * ⇒⇒ **只给 Ctrl** ✓ ⇒⇒ macOS 那边是 `Cmd+Shift+Z` ✓ ⇒⇒ 不改它的行为 ✓ ⇒⇒⇒④
 *
 * **插入那几个** ✓ ⇒⇒ 粗体 ✓ 斜体 ✓ 链接 ✓ 表格 ✓ ⇒⇒ 与工具栏**共用一条规则** ✓ ⇒⇒⇒④
 */
export function editorShortcut(event: EditorKeyEvent): EditorShortcut | undefined {
  const command = event.ctrlKey || event.metaKey;
  // **单字符才比小写** ✓ ⇒⇒ `Home` ✓ `End` ✓ 那些多字符的键名不动 ✓ ⇒⇒⇒④
  const letter = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (command && letter === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (event.ctrlKey && letter === 'y') return 'redo';
  if (command && letter === 'b') return 'bold';
  if (command && letter === 'i') return 'italic';
  if (command && letter === 'k') return 'link';
  // **表格那两个** ✓ ⇒⇒ `Ctrl/Cmd+Shift+T` ✓ 与 `Alt+T` ✓ ⇒⇒ 与工具栏一样 ✓ ⇒⇒⇒④
  if ((command && event.shiftKey && letter === 't') || (event.altKey && letter === 't'))
    return 'table';
  return undefined;
}
