/**
 * 应用的读取与写回上限 ✓（**应用政策，归应用** ✓——2026-12-19 自 engine 迁出 ✓：
 * 引擎管内容与渲染 ✓，I/O 上限是宿主政策 ✓ ⇒⇒ 不从另一个应用读数据 ✓）。
 *
 * **常量在代码里** ✓ ⇒⇒ `tests/unit/file-read-cases.test.ts` 直接对照原生侧 `src-tauri/src/files/mod.rs` 常量 ✓
 * ⇒⇒ 共享 UTF-8/BOM 测试向量在 `tests/fixtures/file-read-cases.json` ✓ ⇒⇒⇒④
 */

/**
 * 导入的字节上限 ✓：**两端刻意一致** ✓（设计 §5.1 ✓）
 * ⇒⇒ 同一批文件在哪儿打开都一样 ✓ ⇒⇒ 可导入的集合与来源无关 ✓。
 */
export const IMPORT_BYTE_LIMIT = 52_428_800;

/**
 * 原生写入的字节上限 ✓：应用侧提前拦一道 ✓ ⇒⇒ 免得把超大的东西送过 IPC ✓。
 *
 * **与原生侧的 `WRITE_LIMIT` 一致** ✓ ⇒⇒ 这里是一份**刻意对齐的镜像** ✓
 * ⇒⇒ 原生侧改动时两边一起改 ✓（两侧测试都盯契约 ✓）。
 */
export const NATIVE_WRITE_BYTE_LIMIT = 104_857_600;

/** 字节数 ⇒ 人读的 ✓：整 MiB 就写整数 ✓ ⇒⇒ 不是就留一位小数 ✓。 */
export function formatBytes(bytes: number): string {
  const mib = bytes / (1024 * 1024);
  return `${Number.isInteger(mib) ? mib : Math.round(mib * 10) / 10}MiB`;
}
