/**
 * **字节与 `data:` URI 的编码家** ✓（[本地资源支持](../../../docs/design/workbench-and-document-2026-12-20.md) §8.1 ✓）。
 *
 * **模型**：base64 编解码循环与 data URI 拼装各自**只有这一份实现** ✓ ⇒⇒ 其余地方只许
 * 调用、不许散抄（`scripts/check-character-operations.ts` 的名单管着 ✓）。
 *
 * **住在 model 层的原因** ✓：桌面适配器（`src/platform/tauri/files.ts`）要把原生同遍产出的
 * base64 事实接成产物 `dataUri` ⇒⇒ 门面断言拦 platform → `engine/src/export` ⇒⇒ 这组
 * 纯函数的家必须在两侧都合法可达的 model 层 ✓；`btoa` / `atob` 不在 pure 层的 domGlobals
 * 名单 ✓。`localResource.ts` 保持纯类型 ✓ ⇒⇒ 无 DOM 的 worker 图不被这里波及 ✓。
 */

/** **字节 → base64** ✓（分块，任意大小 ✓）：仓库唯一的编码循环 ✓——取代 `btoa(unescape(encodeURIComponent(...)))` 那类废弃技法 ✓（清单 P0-1 ✓）。 */
export function base64Bytes(bytes: Uint8Array): string {
  let value = '';
  for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}

/** **base64 → 字节** ✓：仓库唯一的解码循环 ✓——取代各处手抄的 `atob + charCodeAt` ✓（清单 P0/P2 ✓）。 */
export function bytesFromBase64(encoded: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
}

/** **现成 base64 → `data:` URI** ✓（§8.1 ✓）：读取侧已经编好的那份**直接接上** ⇒⇒ 省掉
 * 把 10MiB 的图再解成字节又编回 base64 的两个大循环 ✓。`'data:' + mime + ';base64,'`
 * 的字面拼装**只有这一处** ✓。 */
export function dataUriFromBase64(base64: string, mime: string): string {
  return 'data:' + mime + ';base64,' + base64;
}

/** **字节 → `data:` URI** ✓：mime + base64 的**唯一拼装点** ✓——取代散在各处的 `'data:' + mime + ';base64,' + …` ✓。 */
export function dataUri(bytes: Uint8Array, mime: string): string {
  return dataUriFromBase64(base64Bytes(bytes), mime);
}

/** **`data:` URI 的载荷段** ✓（首个逗号之后 ✓）：与 [`dataUri`] 族同家——载荷提取不再散抄 `split(',')` ✓。 */
export function dataUriPayload(uri: string): string {
  const at = uri.indexOf(',');
  return at < 0 ? '' : uri.slice(at + 1);
}
