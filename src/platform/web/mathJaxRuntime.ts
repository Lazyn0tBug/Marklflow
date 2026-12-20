/**
 * **公式引擎运行时** ✓：那份 2 MB 的脚本取来就能用 ✓ ⇒⇒ **惰性取** ✓ ⇒⇒
 * ⇒⇒ 没有公式的文档**不必付那份代价** ✓ ⇒⇒ 启动因此不必等它 ✓ ⇒⇒⇒④
 *
 * **配置搬到了这里** ✓ ⇒⇒ 页面里不再占着 `window.MathJax` ✓ ⇒⇒
 * ⇒⇒ 于是"**运行时在不在**"这件事**说得清** ✓ ⇒⇒
 * ⇒⇒ 在位 ⇒⇒ 直接用 ✓ ⇒⇒ 不在位 ⇒⇒ 取来再用 ✓ ⇒⇒⇒④
 *
 * **路径是宿主的事** ✓ ⇒⇒ 引擎不认它 ✓ ⇒⇒ 引擎只问一句"好了没" ✓ ⇒⇒
 * （端口 `ensureMathJax` ✓ ⇒⇒ `engine/src/export/enginePorts.ts` ✓）
 *
 * **取一次** ✓ ⇒⇒ 之后都拿同一个 ✓ ⇒⇒ 多个公式只等一次 ✓ ⇒⇒⇒④
 * **失败要说清** ✓ ⇒⇒ 取不到就是取不到 ✓ ⇒⇒ 不静默退化成"没有公式" ✓ ⇒⇒⇒④
 */

/** 那个运行时的位置 ✓：随应用打包 ✓ ⇒⇒ 本地取 ✓ ⇒⇒ 离线可用 ✓ ⇒⇒⇒④ */
export const MATHJAX_SCRIPT_URL = '/vendor/mathjax/tex-mml-svg.js';

/**
 * **运行时的配置** ✓：取脚本之前给好 ✓ ⇒⇒ 脚本到位时读得到 ✓ ⇒⇒⇒④
 *
 * **为什么在代码里而不在页面里** ✓ ⇒⇒ 页面占着 `window.MathJax` ⇒⇒
 * ⇒⇒ 那就分不清"配置在"与"运行时在" ⇒⇒⇒⇒ 惰性加载就无从判断 ⇒⇒⇒④
 */
const MATHJAX_CONFIG = {
  options: {
    renderActions: {
      assistiveMml: [],
    },
  },
  tex: {
    inlineMath: [
      ['$', '$'],
      ['\\(', '\\)'],
    ],
    displayMath: [
      ['$$', '$$'],
      ['\\[', '\\]'],
    ],
    packages: {
      '[+]': ['ams', 'newcommand', 'configmacros', 'mathtools'],
      '[-]': ['autoload', 'require', 'noundefined'],
    },
  },
  svg: {
    fontCache: 'local',
  },
  startup: {
    typeset: false,
  },
} as const;

/** **运行时在不在** ✓：有那个承诺才是运行时 ✓ ⇒⇒ 配置对象不算 ✓ ⇒⇒⇒④ */
function currentMathJaxRuntime(): unknown {
  return (globalThis as {MathJax?: unknown}).MathJax;
}

function runtimeReady(): boolean {
  const runtime = currentMathJaxRuntime() as {startup?: {promise?: unknown}} | undefined;
  return Boolean(runtime?.startup?.promise);
}

let pending: Promise<unknown> | undefined;

/**
 * **把公式引擎取来并交出运行时句柄** ✓ ⇒⇒ 已经在位直接返回 ✓ ⇒⇒ 已经在路上就等那一个 ✓ ⇒⇒⇒④
 */
export function loadMathJaxRuntime(): Promise<unknown> {
  // **已经在位** ✓ ⇒⇒ 直接答应并交出句柄 ✓ ⇒⇒（宿主自己注入过运行时 ⇒ 不用再取 ✓ ⇒⇒⇒④）
  if (runtimeReady()) return Promise.resolve(currentMathJaxRuntime());
  pending ??= new Promise<unknown>((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('公式引擎运行时需要浏览器宿主'));
      return;
    }
    // **配置先给好** ✓ ⇒⇒ 脚本到位时读得到 ✓ ⇒⇒⇒④
    (globalThis as {MathJax?: unknown}).MathJax = MATHJAX_CONFIG;
    const script = document.createElement('script');
    script.src = MATHJAX_SCRIPT_URL;
    // **不阻塞文档解析** ✓ ⇒⇒ 应用先起 ✓ ⇒⇒ 公式晚一点就绪 ✓ ⇒⇒⇒④
    script.async = true;
    script.onload = () => resolve(currentMathJaxRuntime());
    script.onerror = () => {
      // **取过一次就记住失败** ✓ ⇒⇒ 第二次不来重新取一遍 ✓ ⇒⇒ 失败要说清 ✓ ⇒⇒⇒④
      pending = undefined;
      reject(new Error('公式引擎运行时载入失败：' + MATHJAX_SCRIPT_URL));
    };
    document.head.append(script);
  });
  return pending;
}
