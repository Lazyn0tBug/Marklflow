import type {DragEventHandler, ReactNode} from 'react';
import type {PaneGeometry} from '@marklflow/engine/model';

/**
 * **工作台的内容列** ✓：编辑器与预览住在这一列 ✓ 分栏的**落位策略**归它管 ✓
 * （App 只声明"现在哪些面板显示" ✓ 规则与样式进组件 ✓ App 不写定位 ✓）。
 *
 * **什么时候整列让位** ✓：侧栏独占（`sidebarTakesAll`）⇒⇒ 隐藏 ✓；
 * 两个面板都不显示 ⇒⇒ 隐藏 ✓（没有内容就不占地方 ✓）。
 *
 * **列宽的下限** ✓：下限取自量出来的数 ✓（`PaneGeometry` ✓ 探针交给浏览器解析 ✓）
 * ⇒⇒ 双栏并排用"两个面板的下限加分隔条"那个阈值 ✓，单栏用面板自己的下限 ✓。
 * 为什么不再自己乘加：`calc()` 的意思由浏览器算，应用只挑用哪个数 ✓（测量层 §3 ✓）。
 *
 * **拖放授权的落点** ✓：委托到这一层 ✓ ⇒⇒ 预览列内**不垫包装层** ✓
 * ⇒⇒ `[data-view=html] > .mf-view` 的 e2e 定位契约不破 ✓。
 */
export interface PanesColumnProps {
  readonly editorShown: boolean;
  readonly previewShown: boolean;
  readonly sidebarTakesAll: boolean;
  /** 面板几何读数 ✓：观察器的快照 ✓（测量层 §2.1 ✓ 读数不存 ✓ 由调用方传入 ✓）。 */
  readonly geometry: PaneGeometry;
  /** 目录授权的拖放落点 ✓（App 的接线 ✓ 组件不认识授权 ✓）。 */
  readonly onDragOver?: DragEventHandler;
  readonly onDrop?: DragEventHandler;
  readonly children: ReactNode;
}

export function PanesColumn(props: PanesColumnProps) {
  const hidden = props.sidebarTakesAll || (!props.editorShown && !props.previewShown);
  const minWidth =
    props.editorShown && props.previewShown
      ? props.geometry.narrowThreshold
      : props.editorShown || props.previewShown
        ? props.geometry.minimumPaneWidth
        : 0;
  return (
    <div
      className="flex-1 flex flex-col overflow-hidden min-h-0"
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
      style={{display: hidden ? 'none' : undefined, minWidth}}
    >
      {props.children}
    </div>
  );
}
