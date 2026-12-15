/**
 * **面板读数的浏览器实现**（测量层第 3 条 `pane-geometry`）⇒⇒ 端口 `PaneReadings` ⇒⇒⇒④（测量层 §6 L2）
 *
 * **模型** ⇒⇒ 唯一的取值出处是 CSS 自定义属性（`--mf-pane-min`、`--mf-split-handle`）⇒⇒ 全部经探针交给浏览器解析 ⇒⇒⇒④
 * ⇒⇒ 窄屏阈值写成 `calc()` ⇒⇒ 含义就是"两个面板的下限加上分隔条" ⇒⇒ 应用里不再自己乘 2 再加 ⇒⇒⇒④
 * ⇒⇒ 窄不窄 ⇒⇒ 读工作台的盒子宽度与阈值比 ⇒⇒ 两个数都是浏览器给的 ⇒⇒⇒④
 *
 * **两个用户共用一个探针** ⇒⇒ 面板下限（分栏拖动的边界）与窄屏阈值 ⇒⇒ 同一个原语（`lengthProbe`）⇒⇒⇒④
 *
 * **读数不存** ⇒⇒ 每次调用现量 ⇒⇒ 何时重量由调用方的观察器决定 ⇒⇒⇒④（`INV-WB-9`）
 */
import type {PaneReadings} from '../../../application/layout/readings';
import type {PaneGeometry} from '@marklflow/engine/src/model/paneSplit';
import {lengthProbe} from './lengthProbe';

const PANE_MIN = 'var(--mf-pane-min)';
const SPLIT_HANDLE = 'var(--mf-split-handle)';

/** **工作台的面板读数** ⇒⇒ 探针挂在工作台里 ⇒⇒ 自定义属性按工作台的层叠取值 ⇒⇒ */
export function createPaneReadings(workbench: Element): PaneReadings {
  const read = lengthProbe(workbench, 'mf-pane-geometry-probe', {
    minimum: PANE_MIN,
    handle: SPLIT_HANDLE,
    threshold: 'calc(' + PANE_MIN + '*2 + ' + SPLIT_HANDLE + ')',
  });
  const geometry = (): PaneGeometry | null => {
    const lengths = read();
    return lengths
      ? {
          minimumPaneWidth: lengths.minimum,
          splitHandleWidth: lengths.handle,
          narrowThreshold: lengths.threshold,
        }
      : null;
  };
  return {
    geometry,
    narrow() {
      const current = geometry();
      return current ? workbench.getBoundingClientRect().width < current.narrowThreshold : null;
    },
  };
}
