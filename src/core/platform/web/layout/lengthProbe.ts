/**
 * **探针：把长度表达式交给浏览器解析** ⇒⇒ 测量层平台半边的一个原语 ⇒⇒ ⇒④（测量层 §6 L2，`INV-WB-10`）
 *
 * **模型** ⇒⇒ 每个表达式写进一个零高的子元素的 `inline-size` ⇒⇒ 浏览器解析 `var()`、`calc()`、`clamp()`、任意单位 ⇒⇒
 * 读它的盒子宽度 ⇒⇒ JS 里不解析单位、不乘加 ⇒⇒ ⇒④
 *
 * **探针常驻** ⇒⇒ 第一次读时建、之后复用 ⇒⇒ 不在观察器回调里增删 DOM ⇒⇒ ⇒④
 * ⇒⇒ 增删 DOM 会打乱那一帧的时序 ⇒⇒ 实测：会与"浏览器把光标滚进视口"撞车 ⇒⇒ ⇒④
 *
 * **为什么挂在宿主里** ⇒⇒ 表达式里的自定义属性按宿主的层叠取值 ⇒⇒ 宿主换了主题或密度，读数跟着变 ⇒⇒ ⇒④
 *
 * **不归它管** ⇒⇒ 何时重读（调用方的观察器叫醒）⇒⇒ 读数的含义（调用方的端口）⇒⇒ ⇒④
 */

/**
 * **建一个探针，返回读它的函数** ⇒⇒ 读不到（探针不在、宽度不是有限数）返回 null ⇒⇒ ⇒④
 */
export function lengthProbe<K extends string>(
  host: Element,
  id: string,
  expressions: Readonly<Record<K, string>>,
): () => Record<K, number> | null {
  const keys = Object.keys(expressions) as K[];
  const ensure = (): HTMLElement => {
    const found = host.querySelector<HTMLElement>(':scope > #' + id);
    if (found) return found;
    const probe = document.createElement('div');
    probe.id = id;
    probe.setAttribute('aria-hidden', 'true');
    // **固定定位** ⇒⇒ 不占布局、不撑出滚动条 ⇒⇒
    probe.style.cssText =
      'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;';
    for (const key of keys) {
      const child = document.createElement('div');
      child.dataset.mfProbe = key;
      child.style.cssText = 'height:0;inline-size:' + expressions[key] + ';';
      probe.append(child);
    }
    host.append(probe);
    return probe;
  };
  return () => {
    const probe = ensure();
    const result = {} as Record<K, number>;
    for (const key of keys) {
      const node = probe.querySelector<HTMLElement>('[data-mf-probe="' + key + '"]');
      // **量的是盒子不是字符串** ⇒⇒ 给的就是数 ⇒⇒ 不必 parseFloat ⇒⇒
      const width = node?.getBoundingClientRect().width;
      if (width === undefined || !Number.isFinite(width)) return null;
      result[key] = width;
    }
    return result;
  };
}
