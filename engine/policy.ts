/**
 * **策略子门面** ✓（[引擎抽取方案](../docs/design/engine-extraction-plan-2026-12-15.md) §6.1 ✓）：`policy`
 * 纯层（无 DOM、无端口 ✓）给一个稳定入口 ✓——与 `model` / `parse` 同形 ✓（聚合门面不收纯层 ✓，§3.1 ✓）。
 *
 * **面收口后置** ✓：同 `engine/model` ✓——`export *` 全量，最小公开面随后续轮收 ✓。
 */

export * from './src/policy/htmlRules';
export * from './src/policy/sourceFormat';
