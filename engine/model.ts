/**
 * **模型子门面** ✓（[引擎抽取方案](../docs/design/engine-extraction-plan-2026-12-15.md) §6.1 ✓）：`model` 纯层是
 * **应用与引擎共用的领域模型** ✓（聚合门面不收它 ✓，§3.1 ✓）⇒⇒ 这里给一个稳定入口 ✓。
 *
 * **面收口后置** ✓：`export *` 全量先保证迁移可回滚 ✓ ⇒⇒ 最小公开面（哪些名字算契约）
 * 随重构优化轮（格式注册表、诊断码表归引擎）再收 ✓。
 */

export * from './src/model/document';
export * from './src/model/documentSchema';
export * from './src/model/documentRepository';
export * from './src/model/diagnosticCodes';
export * from './src/model/encoding';
export * from './src/model/engineVersion';
export * from './src/model/runtimeBudget';
export * from './src/model/exportDiagnostics';
export * from './src/model/exportErrors';
export * from './src/model/exportFormats';
export * from './src/model/exportHtml';
export * from './src/model/localResource';
export * from './src/model/codeThemes';
export * from './src/model/diagramThemes';
export * from './src/model/formulaThemes';
export * from './src/model/paperSizes';
export * from './src/model/paperThemes';
export * from './src/model/paneSplit';
export * from './src/model/qualityDraft';
export * from './src/model/recoveryEncoding';
export * from './src/model/archiveManifest';
export * from './src/model/sourceInsert';
export * from './src/model/sourceLayout';
export * from './src/model/themeSchema';
