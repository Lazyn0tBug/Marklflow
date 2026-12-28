import {createHash} from 'node:crypto';

/**
 * **脚本层的指纹语义操作** ✓（[通用操作清单](../../docs/development/shared-operations-inventory-2026-12-15.md) ✓）：
 * 收编 5 处内联的 `createHash('sha256')…digest('hex')` 样板 ✓。
 *
 * **两种口径各有正当理由 ✓，不是二选一** ✓：源码指纹要**跨平台一致**（Windows checkout 的 CRLF
 * 归一成 LF ✓）；夹具校验按**原字节**（manifest 记录的就是存储字节 ✓）⇒⇒ 两个显式函数，不静默归一 ✓。
 */

/** **字节指纹** ✓：按原字节（夹具校验口径 ✓）。 */
export function sha256Hex(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** **文本指纹（跨平台口径）** ✓：`\r\n` 归一为 `\n` ⇒⇒ 同一源文件在任何 checkout 方式下指纹一致 ✓。 */
export function sha256HexText(text: string): string {
  return sha256Hex(text.replaceAll('\r\n', '\n'));
}
