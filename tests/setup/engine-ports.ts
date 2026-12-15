import {installWebEnginePorts} from '../../src/core/platform/web/enginePorts';

/**
 * **测试里的引擎端口装配** ✓（[引擎抽取方案](../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）：
 * 与应用启动（`App.tsx`）装的是**同一套** ✓ ⇒⇒ 测试不发明自己的宿主 ✓。
 */
installWebEnginePorts();
