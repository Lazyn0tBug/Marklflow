/**
 * **输入门限** ✓ ⇒⇒ 纯模块 ⇒⇒ 不碰 DOM ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 用户的输入分两路：**键盘**（按着的非修饰键、输入法合成）与**指针**（按着的指针）⇒⇒
 * 滚轮这类没有"按着"状态的输入是**瞬时输入** ⇒⇒ ⇒④
 *
 * **必须成立** ⇒⇒ 任一时刻只有一个用户操作（`INV-SYNC-16`）⇒⇒ 一路还在进行时来了另一路，
 * 或瞬时输入撞上进行中的任一路 ⇒⇒ 判为**冲突** ⇒⇒ 应用弹对话框打断用户 ⇒⇒ 打断之后到 `resume` 之前不再接受输入 ⇒⇒ ⇒④
 * ⇒⇒ 同一路里的连续输入不算冲突（打字时前一个键还没抬起就按下一个键；组合键）⇒⇒ ⇒④
 * ⇒⇒ **另一个指针**按下是另一个操作（触屏上两根手指）⇒⇒ 判为冲突 ⇒⇒ 同一个指针换按钮不会发新的按下 ⇒⇒ ⇒④
 * ⇒⇒ **一串滚轮只算一个输入** ⇒⇒ 只在开头那一下判冲突 ⇒⇒ 惯性滚动在手指离开后还会发一阵滚轮 ⇒⇒
 * 那不是新的用户输入 ⇒⇒ 用户这时开始打字不该被打断 ⇒⇒ 间隔超过 `WHEEL_STREAM_GAP_MS` 才算新的一串 ⇒⇒ ⇒④
 *
 * **输入视图** ⇒⇒ 最近一次被接受的输入落在哪个视图 ⇒⇒ 位置同步只认这个视图上的视口变化（`INV-SYNC-7`）⇒⇒
 * 程序放置视口之后由应用清空，只有新的输入事件重新设定它 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 不与任何组件交互 ⇒⇒ 不判断当下在做什么、不区分视图、不合并或排序两路输入 ⇒⇒
 * 打断了用户，两路交织的状态就不存在，下游不必为它设计状态 ⇒⇒ ⇒④
 *
 * **依据** ⇒⇒ 总体设计 §4.3.1「单一操作与顶层门限」⇒⇒ ⇒④
 */

/** **三个视图** ⇒⇒ 输入落在哪里 ⇒⇒ ⇒④ */
export type GateView = 'editor' | 'preview' | 'outline';

/**
 * **门限看到的输入** ⇒⇒ 应用把浏览器事件翻译成这几种 ⇒⇒ ⇒④
 *
 * **按键用 `code` 不用 `key`** ⇒⇒ 输入法合成时按下报 `key = 'Process'`，抬起报的却是真实的键 ⇒⇒
 * 用 `key` 记账会留下抬不起来的键 ⇒⇒ `code` 是物理键，按下与抬起一致 ⇒⇒ ⇒④
 */
export type GateInput =
  | {readonly kind: 'key-down'; readonly view: GateView; readonly code: string}
  | {readonly kind: 'key-up'; readonly code: string}
  | {readonly kind: 'composition-start'; readonly view: GateView}
  | {readonly kind: 'composition-end'}
  | {
      readonly kind: 'pointer-down';
      readonly view: GateView;
      readonly pointerId: number;
      /** **按着的按钮** ⇒⇒ 为 0 时不算按住，按瞬时输入处理 ⇒⇒ ⇒④ */
      readonly buttons: number;
    }
  | {readonly kind: 'pointer-up'; readonly pointerId: number}
  | {readonly kind: 'wheel'; readonly view: GateView}
  /** **窗口失去焦点** ⇒⇒ 这期间的抬起事件收不到 ⇒⇒ 按着的状态全部作废 ⇒⇒ ⇒④ */
  | {readonly kind: 'blur'};

/**
 * **门限的判定** ⇒⇒ ⇒④
 *
 * `accepted` ⇒⇒ 接受 ⇒⇒ `conflict` ⇒⇒ 这一次撞上了，应用要弹对话框 ⇒⇒
 * `interrupted` ⇒⇒ 已经打断、对话框还开着，这次输入不受理 ⇒⇒ ⇒④
 */
export type GateVerdict = 'accepted' | 'conflict' | 'interrupted';

export interface InputGate {
  /** **收一次输入** ⇒⇒ 返回判定 ⇒⇒ 抬起类输入永远是 `accepted` ⇒⇒ ⇒④ */
  accept(input: GateInput): GateVerdict;
  /** **输入视图** ⇒⇒ 没有就是 `null` ⇒⇒ ⇒④ */
  inputView(): GateView | null;
  /** **程序放置视口之后调用** ⇒⇒ 放置引起的滚动不落在输入视图上 ⇒⇒ ⇒④ */
  clearInputView(): void;
  /** **是否处于打断中** ⇒⇒ ⇒④ */
  interrupted(): boolean;
  /** **对话框关闭之后调用** ⇒⇒ 按着的状态与输入视图全部清零 ⇒⇒ ⇒④ */
  resume(): void;
}

/**
 * **修饰键** ⇒⇒ 它们修饰另一路输入，自己不算一路 ⇒⇒ ⇒④
 * ⇒⇒ 按着 Shift 滚动、按着 Ctrl 滚动是**一个**操作 ⇒⇒ 不能因此打断用户 ⇒⇒ ⇒④
 */
const MODIFIER_CODES: ReadonlySet<string> = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Fn',
  'FnLock',
]);

/** **这个物理键是修饰键吗** ⇒⇒ ⇒④ */
export function isModifierCode(code: string): boolean {
  return MODIFIER_CODES.has(code);
}

/**
 * **两个滚轮事件间隔多久算新的一串** ⇒⇒ 连续滚动与惯性滚动的事件间隔在一帧左右 ⇒⇒
 * 150ms 足以把它们连成一串，又短于用户停下再滚的间隔 ⇒⇒ ⇒④
 */
export const WHEEL_STREAM_GAP_MS = 150;

/** **造一个门限** ⇒⇒ 纯函数 ⇒⇒ 时钟注入 ⇒⇒ 可单测 ⇒⇒ ⇒④ */
export function createInputGate(now: () => number = () => Date.now()): InputGate {
  const keys = new Set<string>(),
    pointers = new Set<number>();
  let composing = false,
    view: GateView | null = null,
    stopped = false,
    lastWheel = Number.NEGATIVE_INFINITY;

  const keyboardActive = () => keys.size > 0 || composing;
  const pointerActive = () => pointers.size > 0;

  /**
   * **这一路能不能进来** ⇒⇒ 另一路在进行就是冲突 ⇒⇒ 瞬时输入撞上任一路都是冲突 ⇒⇒ ⇒④
   */
  const admit = (path: 'keyboard' | 'pointer' | 'instant', target: GateView): GateVerdict => {
    if (stopped) return 'interrupted';
    const clash =
      path === 'keyboard'
        ? pointerActive()
        : path === 'pointer'
          ? keyboardActive()
          : pointerActive() || keyboardActive();
    if (clash) {
      stopped = true;
      return 'conflict';
    }
    view = target;
    return 'accepted';
  };

  return {
    accept(input: GateInput): GateVerdict {
      switch (input.kind) {
        case 'key-down': {
          if (isModifierCode(input.code)) return stopped ? 'interrupted' : 'accepted';
          const verdict = admit('keyboard', input.view);
          if (verdict === 'accepted') keys.add(input.code);
          return verdict;
        }
        case 'composition-start': {
          const verdict = admit('keyboard', input.view);
          if (verdict === 'accepted') composing = true;
          return verdict;
        }
        case 'pointer-down': {
          if (input.buttons === 0) return admit('instant', input.view);
          // **另一个指针按下 ⇒⇒ 另一个操作** ⇒⇒ 当作瞬时输入判：撞上按着的指针就是冲突 ⇒⇒ ⇒④
          if (pointers.size > 0 && !pointers.has(input.pointerId))
            return admit('instant', input.view);
          const verdict = admit('pointer', input.view);
          if (verdict === 'accepted') pointers.add(input.pointerId);
          return verdict;
        }
        case 'wheel': {
          const at = now(),
            continuing = at - lastWheel <= WHEEL_STREAM_GAP_MS;
          lastWheel = at;
          if (stopped) return 'interrupted';
          // **同一串里的后续滚轮** ⇒⇒ 不是新的输入 ⇒⇒ 不判冲突，也不改输入视图 ⇒⇒ ⇒④
          if (continuing) return 'accepted';
          return admit('instant', input.view);
        }
        // **抬起类永远接受** ⇒⇒ 打断期间也要记账 ⇒⇒ 否则 resume 之前的状态会烂掉 ⇒⇒ ⇒④
        case 'key-up':
          keys.delete(input.code);
          return 'accepted';
        case 'composition-end':
          composing = false;
          return 'accepted';
        case 'pointer-up':
          pointers.delete(input.pointerId);
          return 'accepted';
        case 'blur':
          keys.clear();
          pointers.clear();
          composing = false;
          return 'accepted';
      }
    },
    inputView: () => view,
    clearInputView(): void {
      view = null;
    },
    interrupted: () => stopped,
    resume(): void {
      keys.clear();
      pointers.clear();
      composing = false;
      view = null;
      stopped = false;
      lastWheel = Number.NEGATIVE_INFINITY;
    },
  };
}
