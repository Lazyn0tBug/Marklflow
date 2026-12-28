/**
 * **引擎诊断码表** ✓（[引擎抽取方案](../../../docs/design/engine-extraction-plan-2026-12-15.md) §3.1 第 3 件事 ✓，2026-12-16 归位）。
 *
 * **模型**：机器码的**归属与版本化是引擎契约** ✓ ⇒⇒ 宿主不读引擎内部也能渲染错误状态 ✓；
 * 分层不变 ⇒⇒ **应用只翻译**（`RESOURCE_REASON_TEXTS` 的形态是对的 ✓）⇒⇒ 漏翻译由
 * `Record<ResourceReadReason, string>` 在编译期红 ✓。
 * **版本化**：本表任何增删改 = 行为变更 = `ENGINE_VERSION` 升版（门面上的版本 ✓）。
 *
 * **四套现状与归位范围**：资源判由 14 码（本表收编 ✓，原表住在应用侧 messages.ts——归属颠倒已纠正 ✓）；
 * 图片三族（capture 4 / encode 2 / assembly 2，本表命名空间化并入 ✓）；render 诊断与 DOCX `OutputIssue`
 * **不在机器码化范围**——它们的身份是 `nodeId + message`（人话即契约 ✓），作为族登记在案、不强行编号 ✓。
 * **出处**：资源码出自设计 §8.6（[本地资源支持](../../../docs/design/workbench-and-document-2026-12-20.md) ✓）；
 * 图片码出自 [导出错误模型](./exportErrors.ts) ✓。
 *
 * **不归它管** ✓：翻译（应用 ✓）、恢复动作（码只带判据 ✓）、HTTP/日志通道（消息端口的事 ✓）。
 */

/**
 * **资源判由的 14 稳定码** ✓（设计 §8.6 ✓）。
 * 产码点：引擎资产组织（documentAssets ✓）与宿主读取器（`LocalResourceReader` 的实现 ✓——原生侧交事实、
 * 判定留 collectAssets ✓）；两端都按本联合钉字面量 ⇒⇒ 漂移 = 编译红 ✓。
 */
export type ResourceReadReason =
  | 'resource-out-of-bounds'
  | 'resource-link-rejected'
  | 'resource-read-unavailable'
  | 'remote-not-allowed'
  | 'resource-type-disallowed'
  | 'resource-signature-mismatch'
  | 'file-too-large'
  | 'resource-too-large'
  | 'resource-budget-exceeded'
  | 'resource-count-exceeded'
  | 'use-external-unsupported'
  | 'not-a-file'
  | 'native-target-missing'
  | 'resource-read-failed';

/** **资源码清单** ✓：与联合一一对应（单测对账 ✓）。 */
export const RESOURCE_READ_REASONS = [
  'resource-out-of-bounds',
  'resource-link-rejected',
  'resource-read-unavailable',
  'remote-not-allowed',
  'resource-type-disallowed',
  'resource-signature-mismatch',
  'file-too-large',
  'resource-too-large',
  'resource-budget-exceeded',
  'resource-count-exceeded',
  'use-external-unsupported',
  'not-a-file',
  'native-target-missing',
  'resource-read-failed',
] as const satisfies readonly ResourceReadReason[];

/** **码表成员判定** ✓：读端口的错误码过谓词 ⇒⇒ 表外码（契约违规或外来词表）显式收口 ✓。 */
export function isResourceReadReason(code: unknown): code is ResourceReadReason {
  return typeof code === 'string' && (RESOURCE_READ_REASONS as readonly string[]).includes(code);
}

import type {ImageAssemblyFailure, ImageCaptureFailure, ImageEncodeFailure} from './exportErrors';

/** **图片三族的命名空间码** ✓：层前缀指得到是哪一层没成（exportErrors 的判据原文 ✓）。 */
export type ImageCaptureCode = `image-capture:${ImageCaptureFailure}`;
export type ImageEncodeCode = `image-encode:${ImageEncodeFailure}`;
export type ImageAssemblyCode = `image-assembly:${ImageAssemblyFailure}`;

/** **引擎机器码总表** ✓：资源 14 + 图片 8 = 22 码，随 `ENGINE_VERSION` 版本化 ✓。 */
export type EngineDiagnosticCode =
  | ResourceReadReason
  | ImageCaptureCode
  | ImageEncodeCode
  | ImageAssemblyCode;

const IMAGE_CAPTURE_CODES: readonly ImageCaptureCode[] = [
  'image-capture:rejected',
  'image-capture:blank',
  'image-capture:pagination-timeout',
  'image-capture:canvas-unavailable',
];
const IMAGE_ENCODE_CODES: readonly ImageEncodeCode[] = [
  'image-encode:invalid-bytes',
  'image-encode:encoder-unavailable',
];
const IMAGE_ASSEMBLY_CODES: readonly ImageAssemblyCode[] = [
  'image-assembly:no-pages',
  'image-assembly:pack-failed',
];

/** **总表本体** ✓：单测钉数量与内容（增删改 = 升 ENGINE_VERSION ✓）。 */
export const ENGINE_DIAGNOSTIC_CODES: readonly EngineDiagnosticCode[] = [
  ...RESOURCE_READ_REASONS,
  ...IMAGE_CAPTURE_CODES,
  ...IMAGE_ENCODE_CODES,
  ...IMAGE_ASSEMBLY_CODES,
];
