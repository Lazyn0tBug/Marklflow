/**
 * **编辑命令的端口** ⇒⇒ 应用对编辑器做的几件事：取选区、放回选区、把光标放到某处并聚焦 ⇒⇒ 纯类型 ⇒⇒⇒④
 *
 * **为什么要有这个端口**（《CM6 可行性》§0.4 第 1 步）⇒⇒ 原来 App 拿着 textarea 的 ref ⇒⇒
 * 直接读 `selectionStart`、调 `setSelectionRange`、`focus` ⇒⇒ 换成 CM6 时这几处都要跟着改 ⇒⇒
 * 收进端口后 ⇒⇒ App 只经编辑器的把手说"要什么" ⇒⇒ 换编辑器时只换实现（`Editor.tsx`）⇒⇒⇒④
 *
 * **与读数端口的分工** ⇒⇒ 行与像素、滚动是版面读数（`application/layout/readings.ts`）⇒⇒
 * 选区与光标是编辑命令（这里）⇒⇒ 两者合成编辑器的把手 ⇒⇒⇒④
 *
 * **偏移的单位** ⇒⇒ 全文的 UTF-16 下标 ⇒⇒ 与 textarea 的 `selectionStart`、CM6 的 `state.selection` 一致 ⇒⇒⇒④
 *
 * **方法名不与 DOM 同名** ⇒⇒ 不叫 `select`、`focus`、`setSelectionRange` ⇒⇒ 读代码时一眼分得清是端口还是元素 ⇒⇒⇒④
 */

/** **一段选区** ⇒⇒ `start ≤ end` ⇒⇒ 相等即光标 ⇒⇒ */
export interface EditorSelection {
  readonly start: number;
  readonly end: number;
}

export interface EditorCommands {
  /** **此刻的选区** ⇒⇒ 编辑器不在场返回 null ⇒⇒ */
  selection(): EditorSelection | null;
  /**
   * **放回选区** ⇒⇒ 不抢焦点 ⇒⇒ 会话恢复位置时用 ⇒⇒ 编辑器不在场就不放 ⇒⇒⇒④
   * ⇒⇒ 超出全文的偏移由实现夹到末尾 ⇒⇒⇒④
   */
  restoreSelection(selection: EditorSelection): void;
  /** **把光标放到 offset 并聚焦** ⇒⇒ 插入之后接着打字用 ⇒⇒ 编辑器不在场就不放 ⇒⇒⇒④ */
  caretAt(offset: number): void;
  /** **此刻在输入法组合中吗** ⇒⇒ 自动同步据此推迟落盘（半截拼音不是内容）⇒⇒ 编辑器不在场答 false ⇒⇒⇒④ */
  isComposing(): boolean;
  /**
   * **放选区并滚到可见** ⇒⇒ **查找跳转用** ⇒⇒ 编辑器不在场就不放 ⇒⇒⇒④
   * ⇒⇒ **不抢焦点** ✓（与 `restoreSelection` 同款 ✓）⇒⇒ 连续 Enter 跳转时焦点留在查找条 ✓
   * ⇒⇒ 选区变化经同步链带预览与大纲 ✓（`INV-SYNC-10`：导航是命令 ✓）。
   */
  revealSelection(selection: EditorSelection): void;
  /** **设查找的高亮层** ⇒⇒ 空数组即清除 ✓（装饰不是状态 ✓）⇒⇒ 编辑器不在场就不设 ✓ */
  setFindMatches(matches: readonly EditorSelection[]): void;
  /** **把焦点还给编辑器** ⇒⇒ 查找条关闭时用 ⇒⇒（不叫 `focus` ⇒⇒ 与 DOM 同名就分不清端口还是元素 ✓） */
  focusEditor(): void;
}
