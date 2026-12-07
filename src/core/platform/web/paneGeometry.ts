/**
 * 面板几何的取值口 ✓：**唯一的出处是 CSS 自定义属性** ✓。
 *
 * **让浏览器解析** ✓ ⇒⇒ 探针元素 ⇒⇒ 读它的盒子 ⇒⇒ 不在 JS 里解析单位 ⇒⇒ ⇒④
 * ⇒⇒ 旧做法把 token 当字符串解析（只认 px 与 rem）⇒⇒ `calc()` / `clamp()` / `em` 一来就**静默算错** ⇒⇒ ⇒④
 *
 * **探针常驻** ⇒⇒ 不在观察器回调里增删 DOM ⇒⇒ ⇒④
 * ⇒⇒ 增删 DOM 会打乱那一帧的时序 ⇒⇒ 实测：会与"浏览器把光标滚进视口"撞车 ⇒⇒ ⇒④
 */
import type {PaneGeometry} from '../../model/paneSplit';

const PANE_MIN_TOKEN = '--mf-pane-min';
const SPLIT_HANDLE_TOKEN = '--mf-split-handle';

const PROBE_ID = 'mf-pane-geometry-probe';

type ProbeKey = 'minimum' | 'handle' | 'threshold';

/**
 * **每个数对应的表达式** ⇒⇒ 全部交给浏览器解析 ⇒⇒ ⇒④
 *
 * **窄屏阈值写成 `calc()`** ⇒⇒ 它的含义就是"两个面板的下限加上分隔条" ⇒⇒ ⇒④
 * ⇒⇒ 让浏览器算这个式子 ⇒⇒ 应用里不再自己乘 2 再加 ⇒⇒ ⇒④
 */
const EXPRESSIONS: ReadonlyArray<readonly [ProbeKey, string]> = [
  ['minimum', 'var(' + PANE_MIN_TOKEN + ')'],
  ['handle', 'var(' + SPLIT_HANDLE_TOKEN + ')'],
  ['threshold', 'calc(var(' + PANE_MIN_TOKEN + ')*2 + var(' + SPLIT_HANDLE_TOKEN + '))'],
];

function ensureProbe(host: Element): HTMLElement | null {
  const found = host.querySelector<HTMLElement>('#' + PROBE_ID);
  if (found) return found;
  const probe = document.createElement('div');
  probe.id = PROBE_ID;
  probe.setAttribute('aria-hidden', 'true');
  /**
   * **固定定位 ⇒ 不占布局、不撑出滚动条** ⇒⇒ ⇒④
   */
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;';
  for (const [key, expression] of EXPRESSIONS) {
    const child = document.createElement('div');
    child.dataset.mfProbe = key;
    child.style.cssText = 'height:0;inline-size:' + expression + ';';
    probe.append(child);
  }
  host.append(probe);
  return probe;
}

/**
 * **量一次** ⇒⇒ 三个数都是浏览器解析出来的 ⇒⇒ ⇒④
 *
 * **量的是盒子不是字符串** ⇒⇒ `getBoundingClientRect` 给的是数 ⇒⇒ 不必 `parseFloat` ⇒⇒ ⇒④
 */
export function readPaneGeometry(element: Element): PaneGeometry {
  const probe = ensureProbe(element);
  const read = (key: ProbeKey): number => {
    const node = probe?.querySelector<HTMLElement>('[data-mf-probe="' + key + '"]');
    if (!node) return 0;
    const width = node.getBoundingClientRect().width;
    return Number.isFinite(width) ? width : 0;
  };
  return {
    minimumPaneWidth: read('minimum'),
    splitHandleWidth: read('handle'),
    narrowThreshold: read('threshold'),
  };
}
