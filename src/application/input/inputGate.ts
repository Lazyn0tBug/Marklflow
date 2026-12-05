/**
 * **输入门限** ✓ ⇒⇒ 纯模块 ⇒⇒ 不碰 DOM ⇒⇒ ⇒④
 *
 * **模型** ⇒⇒ 用户的输入分三路：**键盘**（按着的非修饰键、输入法合成）、**指针**（按着的指针）、**滚轮**（一串用户滚轮）⇒⇒ ⇒④
 *
 * **必须成立** ⇒⇒ 任一时刻只有一个用户操作（`INV-SYNC-16`）⇒⇒ 一路还在进行时来了另一路，
 * 或同一路里来了第二台设备 ⇒⇒ 判为**冲突** ⇒⇒ 应用弹对话框打断用户 ⇒⇒ 打断之后到 `resume` 之前不再接受输入 ⇒⇒ ⇒④
 * ⇒⇒ **同一路里的输入是串行的** ⇒⇒ 同一台设备的连续输入不算冲突（打字时同一个键的自动重复、
 * 同一个指针换按钮再按、滚轮串的下一圈）⇒⇒ 两台设备同时操作就是冲突 ⇒⇒ ⇒④
 * ⇒⇒ **滚轮串**从第一下起、到 100ms 内不再有用户滚轮为止，算"正在进行" ⇒⇒ ⇒④
 * ⇒⇒ **只有平台标明的惯性不算输入** ⇒⇒ `momentum = true` 不开始、不延续、不判冲突、不改输入视图 ⇒⇒ ⇒④
 *
 * **判断只看输入信号，不看视图** ⇒⇒ 冲突只由"哪一路、是不是第二台设备"决定 ⇒⇒
 * 视图只用来记下输入视图（给位置同步用），不参与冲突判断 ⇒⇒ ⇒④
 *
 * **输入视图** ⇒⇒ 最近一次被接受的输入落在哪个视图 ⇒⇒ 位置同步只认这个视图上的视口变化（`INV-SYNC-7`）⇒⇒
 * 程序放置视口之后由应用清空，只有新的输入事件重新设定它 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 不与任何组件交互 ⇒⇒ 不判断当下在做什么 ⇒⇒ ⇒④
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
      /**
       * **按着的按钮** ⇒⇒ Pointer Events 的位掩码（1 主键 · 2 次键 · 4 中键 · 8 后退 · 16 前进）⇒⇒
       * `pointerdown` 时它含刚按下的那个 ⇒⇒ **为 0 表示没有任何按钮被按下** ⇒⇒
       * 那不是"按着的指针" ⇒⇒ 不开始指针路 ⇒⇒ ⇒④
       */
      readonly buttons: number;
    }
  | {readonly kind: 'pointer-up'; readonly pointerId: number}
  | {
      readonly kind: 'wheel';
      readonly view: GateView;
      /**
       * **平台标明的惯性** ⇒⇒ Pointer Events 规范的 `WheelEvent.momentum` ⇒⇒
       * 平台为模拟用户结束输入后的惯性而合成的事件 ⇒⇒ 为 true 时它不是输入 ⇒⇒ ⇒④
       */
      readonly momentum?: boolean;
    }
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
  'ScrollLock',
  'Fn',
  'FnLock',
]);

/** **这个物理键是修饰键吗** ⇒⇒ ⇒④ */
export function isModifierCode(code: string): boolean {
  return MODIFIER_CODES.has(code);
}

/**
 * **两串滚轮隔多久算新的** ⇒⇒ 100ms ⇒⇒ ⇒④
 *
 * **为什么是 100ms** ⇒⇒ 取引擎自己的锁定窗口 ⇒⇒ Chromium 在手指离开后最多等 100ms 看惯性是否开始 ⇒⇒
 * WebKit 清除滚动锁定的超时也是 100ms ⇒⇒ 引擎认为还是同一次手势 ⇒⇒ 门限也认为这一路仍在进行 ⇒⇒ ⇒④
 */
export const WHEEL_STREAM_GAP_MS = 100;

/** **造一个门限** ⇒⇒ 纯函数 ⇒⇒ 时钟注入 ⇒⇒ 可单测 ⇒⇒ ⇒④ */
export function createInputGate(now: () => number = () => Date.now()): InputGate {
  const keys = new Set<string>(),
    pointers = new Set<number>();
  let composing = false,
    view: GateView | null = null,
    stopped = false,
    /** **滚轮串还在进行吗** ⇒⇒ 由时间说了算 ⇒⇒ ⇒④ */
    wheelRun = false,
    lastWheel = Number.NEGATIVE_INFINITY;

  const keyboardActive = () => keys.size > 0 || composing;
  const pointerActive = () => pointers.size > 0;
  /** **滚轮串还在进行吗** ⇒⇒ 100ms 内没有新的用户滚轮就结束 ⇒⇒ ⇒④ */
  const wheelActive = () => wheelRun && now() - lastWheel <= WHEEL_STREAM_GAP_MS;
  /** **判为冲突** ⇒⇒ 打断之后不再受理，直到 resume ⇒⇒ ⇒④ */
  const conflict = (): GateVerdict => {
    stopped = true;
    return 'conflict';
  };

  return {
    accept(input: GateInput): GateVerdict {
      switch (input.kind) {
        case 'key-down': {
          if (isModifierCode(input.code)) return stopped ? 'interrupted' : 'accepted';
          if (stopped) return 'interrupted';
          /**
           * **同一台设备** ⇒⇒ 同一个键的自动重复 ⇒⇒ 合成期间的按键也是同一台 ⇒⇒ 不算冲突 ⇒⇒ ⇒④
           * **另一台设备** ⇒⇒ 另一个键同时按着 ⇒⇒ 冲突 ⇒⇒ ⇒④
           */
          const sameDevice = keys.has(input.code) || composing;
          if ((!sameDevice && keys.size > 0) || pointerActive() || wheelActive()) return conflict();
          /**
           * **合成期的按键不进"按着的键"** ⇒⇒ 合成这一段由 `composing` 记着 ⇒⇒ ⇒④
           *
           * **为什么** ⇒⇒ 输入法吞掉的键不一定有配对的抬起 ⇒⇒ ⇒④
           * ⇒⇒ ⇒⇒ 留下来 ⇒⇒ 合成结束后键盘这一路一直被占着 ⇒⇒ 下一个键被判成第二台设备 ⇒⇒ ⇒④
           */
          if (!composing) keys.add(input.code);
          view = input.view;
          return 'accepted';
        }
        case 'composition-start': {
          if (stopped) return 'interrupted';
          /** **合成是键盘这一路 ⇒⇒ 同一台设备 ⇒⇒ 不与自己冲突 ⇒⇒ ⇒④ */
          if (pointerActive() || wheelActive()) return conflict();
          composing = true;
          view = input.view;
          return 'accepted';
        }
        case 'pointer-down': {
          if (stopped) return 'interrupted';
          /**
           * **buttons 为 0 ⇒⇒ 没有任何按钮被按下 ⇒⇒ 不是"按着的指针" ⇒⇒ 不开始指针路 ⇒⇒ ⇒④
           * ⇒⇒ 它是一次性的指针信号 ⇒⇒ 别的路在进行就冲突 ⇒⇒ 撞上已按住的指针不算（同一路）⇒⇒ ⇒④
           */
          if (input.buttons === 0) {
            if (keyboardActive() || wheelActive()) return conflict();
            view = input.view;
            return 'accepted';
          }
          /** **另一个指针 ⇒⇒ 第二台设备 ⇒⇒ 冲突** ⇒⇒ ⇒④ */
          if (pointers.size > 0 && !pointers.has(input.pointerId)) return conflict();
          /** **同一个指针再来一下 ⇒⇒ 同一台设备（换按钮）⇒⇒ 不算冲突** ⇒⇒ ⇒④ */
          if (pointers.has(input.pointerId)) {
            if (keyboardActive() || wheelActive()) return conflict();
            view = input.view;
            return 'accepted';
          }
          if (keyboardActive() || wheelActive()) return conflict();
          pointers.add(input.pointerId);
          view = input.view;
          return 'accepted';
        }
        case 'wheel': {
          /**
           * **平台标明的惯性 ⇒⇒ 不是输入** ⇒⇒ 不开始、不延续、不判冲突、不改输入视图 ⇒⇒ ⇒④
           */
          if (input.momentum) return stopped ? 'interrupted' : 'accepted';
          if (stopped) return 'interrupted';
          const at = now();
          /** **同一串 ⇒⇒ 同一台设备 ⇒⇒ 不算冲突** ⇒⇒ ⇒④ */
          const continuing = wheelRun && at - lastWheel <= WHEEL_STREAM_GAP_MS;
          if (!continuing) {
            /** **新的一串 ⇒⇒ 别的路在进行就冲突** ⇒⇒ ⇒④ */
            if (keyboardActive() || pointerActive()) return conflict();
            wheelRun = true;
          }
          lastWheel = at;
          view = input.view;
          return 'accepted';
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
          /** **焦点没了 ⇒⇒ 手势结束** ⇒⇒ 按着的与滚轮串一起作废 ⇒⇒ ⇒④ */
          keys.clear();
          pointers.clear();
          composing = false;
          wheelRun = false;
          lastWheel = Number.NEGATIVE_INFINITY;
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
      wheelRun = false;
      lastWheel = Number.NEGATIVE_INFINITY;
    },
  };
}
