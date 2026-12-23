import {fileTypeFromBuffer} from 'file-type';
import type {DocumentAsset} from '../model/document';
import {isResourceReadReason, type ResourceReadReason} from '../model/diagnosticCodes';
import {assetSchema} from '../model/documentSchema';
import {safeUrl} from '../policy/htmlRules';
import {sanitizeDocumentHtml} from '../render/htmlPolicy';
import {enginePorts} from './enginePorts';
import {parse, walk} from 'css-tree';
const MAX = 10 * 1024 * 1024,
  TOTAL = 25 * 1024 * 1024;
const mimePattern = /^image\/(png|jpeg|gif|webp|avif)$/;
/** **通用读取允许集的 SVG** ✓（设计《本地资源支持》§7.2 ✓）。 */
export const SVG_MIME = 'image/svg+xml';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
export function decodeImage(data: string): {mime: string; bytes: Uint8Array} {
  // **判形正则与 documentSchema / htmlRules 三处同步** ✓——由 check-character-operations 对账盯住 ✓。
  const match = /^data:(image\/(?:png|jpeg|gif|webp|avif|svg\+xml));base64,([a-z0-9+/=]+)$/i.exec(
    data,
  );
  if (!match?.[1] || !match[2]) throw new Error('不支持的图片类型或编码');
  const bytes = bytesFromBase64(match[2]);
  if (bytes.length > MAX) throw new Error('图片超过10MB');
  return {mime: match[1].toLowerCase(), bytes};
}
/** **编码助手的家在 model 层** ✓（§8.1 ✓）：桌面适配器也要用 ⇒⇒ 家在两侧合法可达处 ✓；这里转口保持既有调用面 ✓。 */
export {base64Bytes, bytesFromBase64, dataUri, dataUriFromBase64} from '../model/encoding';
import {bytesFromBase64, dataUri} from '../model/encoding';
// Signature consistency only: browser image decoding remains responsible for layout readiness.
async function assertImageSignature(
  bytes: Uint8Array,
  mime: string,
  source: string,
): Promise<void> {
  // **SVG 不走签名** ✓（§7.2 ✓）：文档型资源的校验是**读后净化** ✓ ⇒⇒ 位图签名对文本无意义 ✓。
  if (mime === SVG_MIME) return;
  const location = source.startsWith('data:') ? '内嵌图片' : source.slice(0, 160);
  let detected: Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try {
    detected = await fileTypeFromBuffer(bytes);
  } catch (cause) {
    throw new Error('图片签名无法识别：' + location, {cause});
  }
  const detectedMime = detected?.mime === 'image/apng' ? 'image/png' : detected?.mime;
  if (!detectedMime) throw new Error('图片签名无法识别：' + location);
  if (detectedMime !== mime) throw new Error('图片声明类型与签名不一致：' + location);
}
/** **签名一致性只判不抛** ✓ ⇒⇒ 调用方各归各的失败形态 ✓（`verifyAssets` 抛清单损坏 ✓，`collectAssets` 按引用收集 ✓）。 */
async function signatureMatches(bytes: Uint8Array, mime: string): Promise<boolean> {
  // **SVG 不走签名** ✓（§7.2 ✓）：文档型资源的校验是读后净化 ✓。
  if (mime === SVG_MIME) return true;
  try {
    const detected = await fileTypeFromBuffer(bytes),
      detectedMime = detected?.mime === 'image/apng' ? 'image/png' : detected?.mime;
    return detectedMime === mime;
  } catch {
    return false;
  }
}
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  // **摘要算法经端口进来** ✓：引擎不知道宿主给的是 WebCrypto 还是别的 ✓。
  return enginePorts().sha256Hex(bytes);
}
export async function verifyAssets(assets: DocumentAsset[] = []): Promise<void> {
  if (assets.length > 128) throw new Error('资产数量超过128');
  let total = 0;
  const sources = new Set<string>();
  for (const input of assets) {
    const a = assetSchema.parse(input);
    if (!a.source || !safeUrl(a.source, true)) throw new Error('资产来源不允许');
    const decoded = decodeImage(a.data);
    total += decoded.bytes.length;
    // **一个判定一句话** ✓（2026-12-16 用户令：日志要明确 ✓）：五合一的文案查不出是哪一条
    // ⇒⇒ 各给各的话 ⇒⇒ 失败串进 `preview-failed` 的定位串 ⇒⇒ 日志直接指出条件与资产 ✓。
    if (sources.has(a.source)) throw new Error('资产来源重复：' + a.source.slice(0, 120));
    if (total > TOTAL) throw new Error(`资产总量超过限制：${total} 字节 > ${TOTAL}`);
    if (decoded.mime !== a.mime) throw new Error('资产类型与数据不符：' + a.source.slice(0, 120));
    if (decoded.bytes.length !== a.bytes)
      throw new Error('资产大小与数据不符：' + a.source.slice(0, 120));
    if ((await hashBytes(decoded.bytes)) !== a.sha256)
      throw new Error('资产摘要与数据不符：' + a.source.slice(0, 120));
    await assertImageSignature(decoded.bytes, decoded.mime, a.source);
    sources.add(a.source);
  }
}
/**
 * **SVG 读后净化并内联** ✓（§7.2 ✓、Q3 已定 ✓）。
 *
 * **读后净化是硬前提** ✓：磁盘上的 SVG 不经过渲染时净化 ✓ ⇒⇒ 先 `sanitizeDocumentHtml`
 * 再序列化 ✓；**data URI 不是安全边界** ✓。**不依赖"img 上下文不执行脚本"当安全边界** ✓
 * ⇒⇒ 那只作纵深防御记录 ✓。
 *
 * **序列化必须自带命名空间** ✓：不带 ⇒⇒ `<img>` 解析不出图形 ✓ ⇒⇒
 * 表现为"读到了、净化过了、还是不显示" ✓。
 * 答 `undefined` = 这份字节不是可内联的 SVG ✓（不是可显示的根 ✓、不是合法 UTF-8 ✓、
 * 净化后 XML 解析失败 ✓）⇒⇒ 调用方按"资源不可用"处理 ✓。
 */
export function inlineSvgDataUri(bytes: Uint8Array): string | undefined {
  let text: string;
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    return undefined;
  }
  // **序言有界** ✓（2026-12-16）：真实导出的 SVG 常带 `<!DOCTYPE>`（Illustrator 形 ✓）或前置注释
  // （Figma 形 ✓）⇒⇒ 只认 `<svg` 之前是空白 / XML 声明 / 注释 / DOCTYPE 的形态 ✓ ⇒⇒
  // 且只在前 4KB 里找根 ⇒⇒ 超长伪装序言截住在词法层 ✓。
  const head = text.slice(0, 4096);
  const svgAt = head.search(/<svg[\s>]/i);
  if (svgAt < 0) return undefined;
  if (!/^(?:\s|<\?xml[^>]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)*$/i.test(head.slice(0, svgAt)))
    return undefined;
  const sanitized = sanitizeDocumentHtml(text);
  // **XML 解析与序列化经宿主端口** ✓：引擎不点名 `DOMParser` / `XMLSerializer` ✓（R2 ✓）。
  const dom = enginePorts().dom;
  const doc = dom.parseXml(sanitized);
  if (doc.querySelector('parsererror')) return undefined;
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') return undefined;
  let markup = dom.serializeXml(root);
  // **显式兜上命名空间** ✓：序列化器通常会给 ✓，但这一条是验收断言 ✓ ⇒⇒ 不靠"通常" ✓。
  if (!/^<svg[^>]*\sxmlns=/i.test(markup))
    markup = markup.replace(/^<svg/i, `<svg xmlns="${SVG_NAMESPACE}"`);
  return dataUri(new TextEncoder().encode(markup), SVG_MIME);
}
type ReadOutcome =
  | {
      kind: 'asset';
      mime: string;
      data: string;
      size: number;
      /** **读取侧顺手产出的摘要** ✓（§8.1 ✓）：有事实就带着，`register` 免一遍哈希 ✓。 */
      sha256?: string;
    }
  /** **失败统一带稳定码** ✓ ⇒⇒ 调用方只认 `unavailable` 一种失败形态 ✓（§2 组织修订 ✓）；
   * 码钉在引擎码表上 ✓ ⇒⇒ 字面量漂移 = 编译红 ✓（[diagnosticCodes](../model/diagnosticCodes.ts) ✓）。 */
  | {kind: 'unavailable'; reason: ResourceReadReason};
/**
 * **"MIME 声明 vs 实际字节"的通用判法** ✓（§7.2 ✓）：位图用签名 ✓、SVG 用文本 + 净化 ✓、
 * 其余不读 ✓。本地读取没有声明的 MIME（只有字节 ✓）⇒⇒ 签名与文本形态就是事实 ✓；
 * 远端读取的 content-type 是**声明** ✓ ⇒⇒ 位图之间声明与字节不符要报 ✓ ⇒⇒ 以字节为准 ✓。
 */
async function classifyInlineAsset(bytes: Uint8Array, declaredMime?: string): Promise<ReadOutcome> {
  if (bytes.length > MAX) return {kind: 'unavailable', reason: 'resource-too-large'};
  let detected: Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try {
    detected = await fileTypeFromBuffer(bytes);
  } catch {
    detected = undefined;
  }
  const bitmapMime = whitelistedBitmapMime(detected?.mime);
  if (bitmapMime) {
    if (declaredMime && mimePattern.test(declaredMime) && declaredMime !== bitmapMime)
      return {kind: 'unavailable', reason: 'resource-signature-mismatch'};
    return {kind: 'asset', mime: bitmapMime, data: dataUri(bytes, bitmapMime), size: bytes.length};
  }
  const svgData = inlineSvgDataUri(bytes);
  if (svgData) return {kind: 'asset', mime: SVG_MIME, data: svgData, size: bytes.length};
  return {kind: 'unavailable', reason: 'resource-type-disallowed'};
}

/** **位图签名的白名单判定** ✓：apng 归 png ✓；不在清单返回 `undefined`（本地与内嵌同一判法 ✓）。 */
function whitelistedBitmapMime(detected: string | undefined): string | undefined {
  const mime = detected === 'image/apng' ? 'image/png' : detected;
  return mime && mimePattern.test(mime) ? mime : undefined;
}

/**
 * **本地读取产物的判法** ✓（[本地资源支持](../../../docs/design/workbench-and-document-2026-12-20.md) §8.1 ✓）。
 *
 * **判定与 `classifyInlineAsset` 同源** ✓：超限 ✓、从字节判型（签名 ✓ 白名单 ✓ SVG 文本形态 ✓）——
 * **事实在判定通过后采纳**：位图的 `dataUri` 前缀 mime 与判定一致才直接用（省 web 端一遍 base64
 * 重编码 ✓），不一致以判定为准重建 ✓；**SVG 必经引擎净化** ⇒⇒ 事实不可采纳、恒重建 ✓；
 * `sha256` 有事实即携带（`register` 免一遍哈希 ✓）。
 */
async function classifyLocalProduct(product: LocalResourceProduct): Promise<ReadOutcome> {
  if (product.bytes.length > MAX) return {kind: 'unavailable', reason: 'resource-too-large'};
  let detected: Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try {
    detected = await fileTypeFromBuffer(product.bytes);
  } catch {
    detected = undefined;
  }
  const bitmapMime = whitelistedBitmapMime(detected?.mime);
  const fact = product.sha256 ? {sha256: product.sha256} : {};
  if (bitmapMime)
    return {
      kind: 'asset',
      mime: bitmapMime,
      data:
        product.dataUri && product.dataUri.startsWith('data:' + bitmapMime)
          ? product.dataUri
          : dataUri(product.bytes, bitmapMime),
      size: product.bytes.length,
      ...fact,
    };
  const svgData = inlineSvgDataUri(product.bytes);
  if (svgData)
    return {kind: 'asset', mime: SVG_MIME, data: svgData, size: product.bytes.length, ...fact};
  return {kind: 'unavailable', reason: 'resource-type-disallowed'};
}
/**
 * **本地读取的第一次加工产物** ✓（[本地资源支持](../../../docs/design/workbench-and-document-2026-12-20.md) §8.1 ✓）：
 * 形状定义住在 [model/localResource](../model/localResource.ts)（无 DOM 编译图可引 ✓），
 * 这里经转口保持既有导入路径兼容 ✓。
 */
export type {LocalResourceProduct} from '../model/localResource';
import type {LocalResourceProduct} from '../model/localResource';
/** 本地读取端口：**引用原文逐字传入** ✓（与资产键同源 ✓，§1.1 ✓），**携带剩余预算** ✓（M6-7 ✓）。 */
export type LocalResourceReader = (
  source: string,
  remainingBytes: number,
) => Promise<LocalResourceProduct>;
/** **带稳定码的错误就带走** ✓ ⇒⇒ 引擎不认识应用的失败类 ✓、不读文案词表 ✓（引擎抽取方案 §2 ✓）。 */
function stableErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return;
  const code = (error as {code?: unknown}).code;
  return typeof code === 'string' ? code : undefined;
}
/**
 * **远端读取** ✓（§6 ✓）：单条资源的失败**按引用归因** ✓ ⇒⇒ 不抛出 ✓ ⇒⇒
 * 预览不因一条外链整档失败 ✓，需要它的导出明确失败 ✓。
 * **声明与签名不符** ✓、**截断超限流** ✓ 都在这里归到稳定码 ✓。
 */
async function readRemoteAsset(url: URL, allowRemote: boolean): Promise<ReadOutcome> {
  // **同源判定与远端读取都经端口** ✓：引擎不读 `location` ✓、不碰全局 `fetch` ✓。
  if (!allowRemote && url.origin !== enginePorts().selfOrigin())
    return {kind: 'unavailable', reason: 'remote-not-allowed'};
  const remoteFetch = enginePorts().remoteFetch();
  let response: Response;
  try {
    response = await remoteFetch(url, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return {kind: 'unavailable', reason: 'resource-read-failed'};
  }
  if (!response.ok) return {kind: 'unavailable', reason: 'resource-read-failed'};
  if (Number(response.headers.get('content-length') || 0) > MAX)
    return {kind: 'unavailable', reason: 'resource-too-large'};
  if (!response.body) return {kind: 'unavailable', reason: 'resource-read-failed'};
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > MAX) {
        await reader.cancel();
        return {kind: 'unavailable', reason: 'resource-too-large'};
      }
      chunks.push(item.value);
    }
  } catch {
    return {kind: 'unavailable', reason: 'resource-read-failed'};
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  // **声明只是提示** ✓：归一化后交给判法 ✓ ⇒⇒ 以字节为准 ✓（§7.2 ✓）。
  const mime = (response.headers.get('content-type') || '')
    .split(';', 1)
    .join('')
    .trim()
    .toLowerCase();
  const outcome = await classifyInlineAsset(bytes, mime);
  return outcome;
}
/** **一处引用读不到** ✓：`source` 是引用原文 ✓，`reason` 是稳定码 ✓ ⇒⇒ 状态区据此给文案与计数 ✓（M6-2 ✓）。 */
export interface UnavailableAsset {
  source: string;
  reason: ResourceReadReason;
}

/**
 * **读取用解码形，资产键用原文** ✓（2026-12-16 实单 ✓）：从地址栏/工具拷来的引用常是
 * 百分号编码形（`%E8%A1%8C…png`）⇒⇒ 磁盘上的名字是解码形 ⇒⇒ 读取前解开 ✓；
 * 解不开（文件名里真有 `%`）或不含 `%` 就原样用 ✓。
 */
function readableReference(source: string): string {
  if (!source.includes('%')) return source;
  try {
    return decodeURIComponent(source);
  } catch {
    return source;
  }
}
export async function collectAssets(
  html: string,
  existing: DocumentAsset[] = [],
  allowRemote = false,
  local?: LocalResourceReader,
): Promise<{
  html: string;
  assets: DocumentAsset[];
  /** **待处理** ✓：未关联本地文件时的相对引用 ✓ ⇒⇒ 不解析 ✓，等绑定或导入 ✓（M6-3 ✓）。 */
  pending: string[];
  /** **资源不可用** ✓：读不到 / 类型不收 / 越界 / 超限 ✓ ⇒⇒ 不静默裂图 ✓（M6-2 ✓、M6-8 ✓）。 */
  unavailable: UnavailableAsset[];
}> {
  // **清单验证归边界** ✓（2026-12-16 收口 ✓）：`collectAssets` 收到什么就复用什么 ⇒⇒
  // 持久层清单（文档自带 ✓）由资产集在它进入会话时验一次（[resourceSet](./resourceSet.ts) ✓）
  // ⇒⇒ 这里不再对 existing 整体重算解码与摘要 ⇒⇒ 编辑与分页不为同一批图反复付哈希成本 ✓。
  // **HTML 走查经宿主端口** ✓：引擎不碰 `document` 全局 ✓（R2 ✓）。
  const root = enginePorts().dom.parseHtml(html);
  const found = new Map<string, DocumentAsset>();
  const pending: string[] = [];
  const unavailable: UnavailableAsset[] = [];
  // **预算基线 = 既有资产之和** ✓（2026-12-16 实单 ✓）：新读的只数新读的 ⇒⇒ 缓存与文档清单的并集
  // 不会被"每次调用从零起算"悄悄灌过 25MiB ⇒⇒ 否则下一次 organize 的 `verifyAssets` 整场炸掉
  // （"加载成功后点分页失败"即此 ✓）。**复用不重复计费** ⇒⇒ `counted` 记已计入的来源 ✓。
  const counted = new Set(existing.map((a) => a.source));
  let total = existing.reduce((sum, a) => sum + a.bytes, 0);
  const register = async (
    source: string,
    data: string,
    license?: string,
    /** **已判定的字节事实** ✓（§8.1 本地路径 ✓）：免一遍 dataUri 解码回字节；判定照跑 ✓。 */
    facts?: {bytes: Uint8Array; mime: string; sha256?: string},
  ): Promise<
    | {kind: 'asset'; asset: DocumentAsset}
    | {kind: 'unavailable'; reason: UnavailableAsset['reason']}
  > => {
    const decoded = facts ? {bytes: facts.bytes, mime: facts.mime} : decodeImage(data);
    if (!counted.has(source)) {
      total += decoded.bytes.length;
      if (total > TOTAL) {
        total -= decoded.bytes.length;
        return {kind: 'unavailable', reason: 'resource-budget-exceeded'};
      }
      counted.add(source);
    }
    // **签名不符按引用收集** ✓（§2 组织修订 ✓）：预览不因单条失败而整档失败 ✓ ⇒⇒ 需要它的导出在门禁明确失败 ✓；
    // 文档模型清单的损坏仍由 `verifyAssets` 抛出 ✓（那是持久层的完整性 ✓）。
    if (!(await signatureMatches(decoded.bytes, decoded.mime)))
      return {kind: 'unavailable', reason: 'resource-signature-mismatch'};
    const asset: DocumentAsset = {
      source,
      mime: decoded.mime,
      bytes: decoded.bytes.length,
      sha256: facts?.sha256 ?? (await hashBytes(decoded.bytes)),
      data,
      ...(license ? {license} : {}),
    };
    found.set(source, asset);
    return {kind: 'asset', asset};
  };
  // **分派只认嵌入角色** ✓（§7.1 ✓）：链接型（a[href]）不在选择器里 ✓ ⇒⇒ 不读、不进资产、不改写 ✓；
  // 片段（# 开头）沿用既有 rewriteFragments ✓，不在此列 ✓。
  for (const el of root.querySelectorAll('img,svg image')) {
    const attribute = el.hasAttribute('src')
      ? 'src'
      : el.hasAttribute('href')
        ? 'href'
        : 'xlink:href';
    const source = el.getAttribute(attribute);
    // **缺失的来源不在此拒绝** ✓：净化层剥掉坏 src 的 img 已在渲染层变成原位占位与诊断 ✓
    // ⇒⇒ 这里没有来源可组织 ✓ ⇒⇒ 跳过即可 ✓（片段引用经 `INV-HTML-4` 改写成同文档引用 ✓）
    // ⇒⇒ **伪资产的拒绝在解码校验** ✓——那是欺骗，这是缺失 ✓ ⇒⇒④。
    if (!source || source.startsWith('#')) continue;
    if (found.has(source)) {
      el.setAttribute(attribute, found.get(source)!.data);
      continue;
    }
    // **越界引用明确拒绝并记录** ✓（M6-8 ✓）⇒⇒ 不静默裂图 ✓；**项数预算同理** ✓（M6-7 ✓）。
    if (found.size >= 128) {
      unavailable.push({source, reason: 'resource-count-exceeded'});
      continue;
    }
    if (!safeUrl(source, true)) {
      unavailable.push({source, reason: 'resource-out-of-bounds'});
      continue;
    }
    const previous = existing.find((a) => a.source === source);
    // **既有资产原样复用** ✓（2026-12-16 收口 ✓）：清单在边界验过、缓存是本会话自建 ⇒⇒
    // 不再解码重算一遍（曾经每次 organize 对每张引用过的图全文解码 + sha256 ✓）⇒⇒
    // 预算记账同此（`counted` 已含既有来源 ✓）。
    if (previous) {
      found.set(source, previous);
      el.setAttribute(attribute, previous.data);
      continue;
    }
    let data: string | undefined;
    if (source.startsWith('data:')) data = source;
    if (!data) {
      // **引用原文带不带外链前缀** ✓（§2 ✓）：分派看**原文**，不看解析后的协议 ✓
      // ⇒⇒ 相对引用不会被 origin 误认成同源外链 ✓。
      if (!/^(?:https?:|blob:)/i.test(source)) {
        // **绝对形式** ✓（UNC ✓ 根斜杠 ✓）⇒⇒ 无论有无端口都明确拒绝 ✓（M6-8 ✓）；
        // 盘符那类已在上面的 safeUrl 拒掉 ✓。
        if (/^[\\/]/.test(source)) {
          unavailable.push({source, reason: 'resource-out-of-bounds'});
          continue;
        }
        // **相对引用** ✓：有本地端口 ⇒ 读 ✓；没有 ⇒ 记为待处理 ✓ ⇒⇒ 文档照常打开 ✓（M6-3 ✓）。
        if (!local) {
          pending.push(source);
          continue;
        }
        const remaining = Math.min(MAX, Math.max(0, TOTAL - total));
        let outcome: ReadOutcome = {kind: 'unavailable', reason: 'resource-read-failed'};
        let product: LocalResourceProduct | undefined;
        try {
          const decodedName = readableReference(source);
          try {
            product = await local(decodedName, remaining);
          } catch (error) {
            // **解码形读不到且原文确有编码 ⇒⇒ 回退原文再读一次** ✓（2026-12-16 复审 ✓）：
            // 文件名真含 `%XX` 字面形态（`a%20b.png` 真叫这个名字 ✓）不至于回归不可用 ✓。
            if (decodedName === source) throw error;
            product = await local(source, remaining);
          }
          outcome = await classifyLocalProduct(product);
        } catch (error) {
          // **失败语义结构化** ✓：读端口的错误带稳定码就带走 ✓（应用层 `FileFailure` 有 `code` ✓）
          // ⇒⇒ 引擎不认识应用的那个类 ✓、不知道文案词表 ✓（引擎抽取方案 §2 ✓）。
          // **码过引擎码表的谓词** ✓：资源通道的词汇是引擎 14 码 ✓ ⇒⇒ 表外码显式收口到
          // `resource-read-failed`（不装作它在词表里 ✓，[diagnosticCodes](../model/diagnosticCodes.ts) ✓）。
          const code = stableErrorCode(error);
          outcome = {
            kind: 'unavailable',
            reason: isResourceReadReason(code) ? code : 'resource-read-failed',
          };
        }
        if (outcome.kind === 'unavailable') {
          unavailable.push({source, reason: outcome.reason});
          continue;
        }
        // **事实捷径只对位图成立** ✓（2026-12-16 实单 ✓）：位图的 `data` 就是从 `product.bytes`
        // 编出来的 ⇒⇒ bytes / sha256 直接采纳、免重算 ✓（§8.1 ✓）；**SVG 的 `data` 是净化
        // 重序列化的另一份字节**（序言被剥、命名空间被补 ⇒⇒ 与原文件不等长 ✓）⇒⇒ 沿用原始
        // bytes / sha256 会天生"大小与数据不符" ⇒⇒ 第二次 organize 被 `verifyAssets` 整场
        // 炸掉（"流式成功、点分页失败"即此 ✓）⇒⇒ SVG 恒不带 facts、按 data 重算 ✓。
        const registered = await register(
          source,
          outcome.data,
          undefined,
          product && outcome.mime !== SVG_MIME
            ? {
                bytes: product.bytes,
                mime: outcome.mime,
                ...(outcome.sha256 ? {sha256: outcome.sha256} : {}),
              }
            : undefined,
        );
        if (registered.kind !== 'asset') {
          unavailable.push({source, reason: registered.reason});
          continue;
        }
        el.setAttribute(attribute, registered.asset.data);
        continue;
      }
      // **远端也按引用归因** ✓（§6 ✓、§2 组织修订 ✓）：单条失败不抛出 ✓。
      // 绝对引用自带基准 ✓ ⇒⇒ 不需要宿主的 base URL ✓。
      const outcome = await readRemoteAsset(new URL(source), allowRemote);
      if (outcome.kind !== 'asset') {
        unavailable.push({source, reason: outcome.reason});
        continue;
      }
      const registered = await register(source, outcome.data);
      if (registered.kind !== 'asset') {
        unavailable.push({source, reason: registered.reason});
        continue;
      }
      el.setAttribute(attribute, registered.asset.data);
      continue;
    }
    // **data: 引用** ✓：签名不符与超限同样**按引用收集** ✓（§2 组织修订 ✓）——源文本里的引用
    // 与远端引用同地位 ✓ ⇒⇒ 预览不因单条失败而整档失败 ✓；模型清单的损坏在边界由 `verifyAssets` 抛 ✓。
    const registered = await register(source, data!);
    if (registered.kind !== 'asset') {
      unavailable.push({source, reason: registered.reason});
      continue;
    }
    el.setAttribute(attribute, registered.asset.data);
  }
  // **`use` 的外部引用** ✓：首版不读 ⇒⇒ 按"资源不可用"提示并记录 ✓（Q4 已定 ✓）；
  // `#` 片段不在此列 ✓（rewriteFragments 那边的事 ✓）。
  for (const el of root.querySelectorAll('use')) {
    const ref = el.getAttribute('href') ?? el.getAttribute('xlink:href');
    if (ref && !ref.startsWith('#'))
      unavailable.push({source: ref, reason: 'use-external-unsupported'});
  }
  return {html: root.innerHTML, assets: [...found.values()], pending, unavailable};
}
/** **导出与打包的门禁** ✓：需要资源的路径对 `pending` / `unavailable` **明确失败** ✓ ⇒⇒ 不产出缺图文件 ✓（§6 ✓、M6-7 ✓）。 */
export function assertNoUnresolvedResources(
  collected: {pending?: string[]; unavailable?: UnavailableAsset[]},
  action: string,
): void {
  const count = (collected.pending?.length ?? 0) + (collected.unavailable?.length ?? 0);
  if (count > 0) throw new Error(`${action}失败：有 ${count} 处引用资源待处理或不可用`);
}
export function assertSelfContainedCss(css: string): void {
  const tree = parse(css);
  walk(tree, (node) => {
    if (
      node.type === 'Url' ||
      (node.type === 'Atrule' && ['import', 'font-face'].includes(node.name.toLowerCase()))
    )
      throw new Error('文档CSS含未封装的资源');
  });
}
export function applyDocumentAssets(html: string, assets: DocumentAsset[] = []): string {
  const root = enginePorts().dom.parseHtml(html);
  for (const el of root.querySelectorAll('img,svg image')) {
    const attribute = el.hasAttribute('src')
      ? 'src'
      : el.hasAttribute('href')
        ? 'href'
        : 'xlink:href';
    const a = assets.find((x) => x.source === el.getAttribute(attribute));
    if (a) el.setAttribute(attribute, a.data);
  }
  return root.innerHTML;
}
