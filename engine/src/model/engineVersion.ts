/**
 * **引擎行为契约版本** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1 第 2 件 ✓）。
 *
 * **升版即行为变更** ✓：渲染/分页/资产组织/产物字节、诊断码表、格式注册表——任何产物可见的
 * 行为变化都要升这个号 ⇒⇒ 宿主据此 pin（§3.1 ✓）。**已并入产物指纹** ✓（2026-12-16 ✓）：
 * `ExportHtmlArtifact.source.engineVersion`（HTML 产物的结构化源头 ✓）与
 * Markdown 资源包 `manifest.json` 的 `engineVersion`（打包产物字节 ✓）。
 *
 * **包内模块引它、门面 re-export 它** ✓——包内代码不倒挂引门面 ✓。
 */
export const ENGINE_VERSION = 1;
