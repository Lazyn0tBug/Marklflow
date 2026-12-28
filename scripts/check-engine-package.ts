/**
 * **引擎包独立档** ✓（[引擎抽取方案](../docs/design/engine-extraction-plan-2026-12-15.md) §6.1 批 B ✓）。
 *
 * **模型**：证明 `@marklflow/engine` 作为 workspace 包**离开应用的编译图仍然成立** ✓——
 * ① 类型自洽由 `engine/tsconfig.json` 单独编（`check:engine-package` 先跑它，不在四个应用
 * project 的 include 里 ✓）；② **出包解析冒烟**：从消费方位置经运行时解析命中 exports 的
 * 每个入口 ✓，聚合门面可被裸导入且关键导出在 ✓ ⇒⇒ 不是"应用构建图里恰好能跑" ✓。
 * **不归它管** ✓：引擎行为对拍（engine-corpus ✓）、无 DOM 打包证据（engine-bundle-nodom ✓）、
 * 包体对照（构建产物测量，见设计文档 §6.1 ✓）。
 */
import {fileURLToPath} from 'node:url';
import {portable, ranDirectly} from './lib/paths';

/** **exports 的全部入口** ✓（与 engine/package.json 一一对应 ✓）：改 exports 就同步这里 ✓。 */
const ENTRIES = [
  '@marklflow/engine',
  '@marklflow/engine/scheduling',
  '@marklflow/engine/ports',
  '@marklflow/engine/model',
  '@marklflow/engine/parse',
  '@marklflow/engine/policy',
] as const;

/**
 * **解析结果落在 engine 目录里吗** ✓ ⇒⇒ 按**路径分段**判 ✓ ⇒⇒ 两边的分隔符都认 ✓。
 *
 * **为什么不能比字面量** ✓：`path.normalize` 在 Windows 上把分隔符换成 `\` ✓
 * ⇒⇒ 比 `/engine/` 那个字面量 ⇒⇒ 在发布目标上永远不成立 ✓ ⇒⇒ 那道门到了那边必红 ✓
 * ⇒⇒ 而它在 ubuntu 上一直是绿的 ⇒⇒ **没人知道** ✓（见[故障档案](../docs/ci-incidents.md) CI-27 ✓）。
 */
export function resolvesInsideEngine(resolved: string): boolean {
  return /(^|[/\\])engine([/\\]|$)/.test(resolved);
}

async function main(): Promise<string[]> {
  const failures: string[] = [];
  for (const name of ENTRIES) {
    // **解析得到** ✓：消费方拿到的就是 node 解析的结果 ⇒⇒ exports 映射错 = 这里红 ✓。
    const resolved = portable(fileURLToPath(import.meta.resolve(name)));
    if (!resolvesInsideEngine(resolved)) failures.push(`${name} 解析出包外：${resolved}`);
  }
  // **聚合门面裸导入** ✓：引擎模块顶层零宿主全局（R4 纪律 ✓）⇒⇒ 无 DOM 运行时也该导入成功 ✓。
  const facade = await import('@marklflow/engine');
  if (facade.ENGINE_VERSION !== 1) failures.push('ENGINE_VERSION 不在门面上');
  if (typeof facade.prepareExportContent !== 'function')
    failures.push('门面缺产物入口 prepareExportContent');
  const scheduling = await import('@marklflow/engine/scheduling');
  if (typeof scheduling.SharedDom !== 'function') failures.push('子门面缺 SharedDom');
  const model = await import('@marklflow/engine/model');
  if (typeof model.deriveDocumentTitle !== 'function')
    failures.push('子门面缺 deriveDocumentTitle');
  // **面收口封口断言** ✓（2026-12-16 ✓）：deep 子路径不再可解析 ⇒⇒ 物理收口成立 ✓。
  try {
    import.meta.resolve('@marklflow/engine/src/model/document');
    failures.push('deep import 仍可解析：exports 未收口');
  } catch {
    /* 不可解析才是对的 ✓ */
  }
  return failures;
}

if (ranDirectly(import.meta.url)) {
  const failures = await main();
  if (failures.length) {
    console.error('引擎包独立档不成立：\n' + failures.join('\n'));
    process.exitCode = 1;
  }
}
