import type {GateInput, GateView} from './inputGate';

/**
 * **浏览器事件的字段 ⇒⇒ 门限的输入** ✓ ⇒⇒ 纯映射 ⇒⇒ ⇒④
 *
 * **为什么单独成模块** ✓ ⇒⇒ 字段怎么读是规则 ⇒⇒ 规则要能单测 ⇒⇒ ⇒④
 * ⇒⇒ ⇒⇒ 读 DOM 的是接线那一层 ⇒⇒ 这里只做形状的翻译 ⇒⇒ ⇒④
 */

/** **键盘事件的字段** ✓ ⇒⇒ ⇒④ */
export interface KeyEventFields {
  /** **物理键** ✓ ⇒⇒ 按下与抬起一致 ⇒⇒ ⇒④ */
  readonly code: string;
  /** **平台标明的自动重复** ✓ ⇒⇒ 区分滚键与同时按住全靠它 ⇒⇒ ⇒④ */
  readonly repeat: boolean;
}

/** **指针事件的字段** ✓ ⇒⇒ ⇒④ */
export interface PointerEventFields {
  readonly pointerId: number;
  /**
   * **按着的按钮位掩码** ✓ ⇒⇒ 为 0 表示没有任何按钮被按下 ⇒⇒ ⇒④
   */
  readonly buttons: number;
}

/** **滚轮事件的字段** ✓ ⇒⇒ ⇒④ */
export interface WheelEventFields {
  /**
   * **平台标明的惯性** ✓ ⇒⇒ 读不到就不填 ⇒⇒ ⇒④
   *
   * **为什么读不到就不填** ⇒⇒ macOS 的 WKWebView 不给这个字段 ⇒⇒ ⇒④
   */
  readonly momentum?: boolean | undefined;
}

/** **一次按下** ✓ ⇒⇒ ⇒④ */
export function toKeyDown(view: GateView, fields: KeyEventFields): GateInput {
  return {kind: 'key-down', view, code: fields.code, repeat: fields.repeat};
}

/** **一次指针按下** ✓ ⇒⇒ ⇒④ */
export function toPointerDown(view: GateView, fields: PointerEventFields): GateInput {
  return {kind: 'pointer-down', view, pointerId: fields.pointerId, buttons: fields.buttons};
}

/** **一次滚轮** ✓ ⇒⇒ ⇒④ */
export function toWheel(view: GateView, fields: WheelEventFields): GateInput {
  return fields.momentum === undefined
    ? {kind: 'wheel', view}
    : {kind: 'wheel', view, momentum: fields.momentum};
}
