import type {EnginePorts} from '@marklflow/engine/ports';
import {createSharedEnginePorts, installSharedEnginePorts} from '../enginePorts';

/**
 * **Web 宿主那一套引擎端口** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3 ✓）。
 *
 * 实现已收敛到共享的 `src/platform/enginePorts.ts`（Web 与 Tauri WebView 共用 ✓），
 * 此处保留 Web 根的稳定导出面供测试与探针按既有入口调用 ✓。
 */
export function webEnginePorts(overrides: Partial<EnginePorts> = {}): EnginePorts {
  return createSharedEnginePorts(overrides);
}

/** **装配 Web 宿主引擎端口** ✓（幂等 ✓）。 */
export function installWebEnginePorts(overrides: Partial<EnginePorts> = {}): void {
  installSharedEnginePorts(overrides);
}
