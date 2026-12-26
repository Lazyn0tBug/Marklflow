import {installEnginePorts} from '@marklflow/engine/ports';
import {createSharedEnginePorts} from '@/src/platform/enginePorts';

/**
 * **测试里的引擎端口装配** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）：
 * 与应用启动（`App.tsx`）装的是**同一套** ✓ ⇒⇒ 测试不发明自己的宿主 ✓。
 *
 * **只有一条不同：公式引擎运行时** ✓ ⇒⇒ 测试宿主**不取**外部脚本 ✓ ⇒⇒
 * ⇒⇒ 那些用例自己给一个运行时替身 ✓（`window.MathJax = …` ✓）⇒⇒
 * ⇒⇒ 而 jsdom **不执行外部脚本** ⇒⇒ 宿主那一侧真去取 ⇒⇒ 那个 promise 永远不落地 ⇒⇒
 * ⇒⇒ **这里直接交出当前全局替身（无则 undefined）** ⇒⇒ 于是"没有引擎 ⇒⇒ 失败要说清是 MathJax"那条契约照旧 ✓ ⇒⇒⇒④
 */
installEnginePorts({
  ...createSharedEnginePorts(),
  ensureMathJax: async () => (globalThis as {MathJax?: unknown}).MathJax,
});
