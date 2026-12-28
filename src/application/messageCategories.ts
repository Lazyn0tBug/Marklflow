/**
 * 消息类别（封闭）✓：**页面侧与应用侧共用这一份** ✓。
 *
 * **为什么单独一个模块** ✓ ⇒⇒ 它**没有依赖** ✓ ⇒⇒
 * ⇒⇒ 纯模块（导出层 ✓）要用这个类型 ⇒⇒ 所以不能引 `messages.ts`（那个引了非纯的 `limits` ✓）⇒⇒
 */

/**
 * **一族一种拼写** ✓ ⇒⇒ 全是 kebab ✓ ⇒⇒ 同一个字段里不会混着两种写法 ✓
 * ⇒⇒ 线上名字只有一处事实 ✓（Rust 侧的同一个枚举 ✓，
 * 见 [日志基座设计](../../docs/design/output-delivery-observability-2026-12-20.md) §5.2 ✓）。
 *
 * **四族** ✓：
 * - **通道类** ✓：页面到原生的**通道自己**的问题 ✓（基座原有 ✓，探针在用 ✓）；
 * - **原生文件类** ✓：由 `files/` 与 `source_guard.rs` 给出 ✓，拼写与那边一致 ✓；
 * - **应用自身类** ✓：应用自己的失败 ✓；
 * - **捕获类** ✓：**未捕获的错误从哪来** ✓（渲染期、脚本、拒绝、启动、后台）✓。
 */
export const MESSAGE_CATEGORIES = [
  // 通道类（基座原有 ✓，探针在用 ✓）
  'no-tauri-internals',
  'invoke-rejected',
  'invalid-payload',
  'rate-limited',
  'timeout',
  'unknown',
  // 原生文件类（`files/` 与 `source_guard.rs` 给出 ✓）
  'native-source-denied',
  'native-target-missing',
  'native-permission-denied',
  'native-io-failed',
  'native-dialog-failed',
  'file-too-large',
  'invalid-utf8',
  'not-a-file',
  'not-a-regular-target',
  'unknown-file-key',
  'print-failed',
  // 内部失活（不是用户的错）
  'file-capability-mismatch',
  'native-internal-failed',
  'invalid-file-name',
  'invalid-target',
  // 应用自身的失败
  'app-internal-failed',
  'document-open-failed',
  'export-failed',
  'export-blocked',
  // **被挡住的两种** ✓ ⇒⇒ 各给一个码 ✓ ⇒⇒ 分得开才查得出 ✓ ⇒⇒
  // ⇒⇒ "超过上限、换个目标就能成" ⇒⇒ 与"这个环境根本编不出"是两回事 ✓ ⇒⇒
  'export-page-limit',
  'export-avif-unsupported',
  // **捕获没成的四种** ✓ ⇒⇒ 各给各的码 ⇒⇒ 日志里分得开是哪一种 ✓ ⇒⇒⇒④
  'export-image-rejected',
  'export-image-blank',
  'export-image-pagination-timeout',
  'export-image-canvas-unavailable',
  // **编码层与组装层各有各的码** ⇒⇒ 机器码指得到层 ⇒⇒⇒④
  'export-image-encode-failed',
  'export-image-assemble-failed',
  'save-failed',
  'storage-corrupted',
  'storage-unreadable',
  'storage-write-failed',
  // 启动降级警告（旧位置不可读、保留原后端等 ✓，2026-12-16 ✓）：横幅已展示 ⇒⇒ 不进通知面 ⇒⇒ 日志补一条 ⇒⇒
  // "用户看到了、日志里没有"不成立 ✓。
  'storage-degraded',
  'preview-unavailable',
  // 引擎在跑、产物没出来（渲染/分页失败 ✓）：与"引擎起不来"分得开 ✓（2026-12-16 ✓）。
  'preview-failed',
  'import-rejected',
  'input-too-large',
  // 捕获类（未捕获的错误从哪来 ✓）
  'render',
  'unhandled',
  'rejection',
  'startup',
  'worker',
] as const;

export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];
