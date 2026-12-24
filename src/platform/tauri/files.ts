import {z} from 'zod';
import {createRenderNonce} from '../crypto';
import {tauriMessagePort} from './messages';
import type {ByteSaveTarget} from '../../application/exports/exportService';
import {FileFailure} from '../fileFailure';
import {
  targetStatusSchema as applicationTargetStatusSchema,
  type TargetStatus,
} from '../../application/workspace/targetStatus';
import type {
  PersistBindingRequest,
  RestoredNativeBinding,
} from '../../application/workspace/bindingPersistence';
import {NATIVE_WRITE_BYTE_LIMIT, formatBytes} from '../../application/limits';
import {
  base64Bytes,
  bytesFromBase64,
  dataUriFromBase64,
  validateArchiveManifest,
} from '@marklflow/engine/model';
import type {ArchiveManifestEntry, LocalResourceProduct, PaperSize} from '@marklflow/engine/model';

/**
 * **选择载荷的形状** ✓ ⇒⇒ 原生给页面的那份 ✓ ⇒⇒ 字段两边要一致 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ **导出是为了能对账** ⇒⇒ 一份契约 + 两侧各跑一遍 ✓ ⇒⇒⇒④
 * ⇒⇒⇒④ ⇒⇒ 出处：`册A A1 契约表（selection-payload）` ✓ ⇒⇒⇒④
 */
export const selectedSchema = z
  .object({
    key: z.string().uuid(),
    name: z.string().min(1),
    size: z.number().int().nonnegative().safe(),
    /** 文件引用（会话内）✓：同一文件被多次选中时相同 ✓，只用于归属与聚焦 ✓（§3.3）。 */
    reference: z.string().uuid(),
  })
  .strict();

/** 原生侧恢复出的持久化本地文件关联：严格校验，确保路径与摘要不会泄露到前端。 */
export const restoredBindingSchema = z
  .object({
    documentId: z.string().min(1),
    key: z.string().uuid(),
    name: z.string().min(1),
    size: z.number().int().nonnegative().safe(),
    reference: z.string().uuid(),
    sourceFormat: z.enum(['markdown', 'editable-html']),
    lastSyncedRevision: z.number().int().nonnegative().safe().nullable().optional(),
    targetPresent: z.boolean(),
  })
  .strict();
/** 原生失败的形态：稳定的机器码 ✓（与 Rust 侧 files/ 一一对应 ✓）+ **可展示的上限** ✓。 */
const nativeFailureSchema = z
  .object({code: z.string().min(1), limitBytes: z.number().int().nonnegative().optional()})
  .strict();

/**
 * 机器码 → 用户可见的文案。
 *
 * 原生侧只给码 ✓：文案**在应用层那一份词表里** ✓（跨平台要一致 ✓，
 * 不露裸码、调用方身份或允许名单 ✓）⇒⇒ **这里不再存一份** ✓
 * ⇒⇒ 那份表只收"用户可行动或可理解"的失败 ✓；其余的码——应用自己用错了授权、
 * 授权已失效、内部状态不可用、路径或名字不可用——**不是用户的错** ✓ ⇒ 用户看到
 * 通用的一句话即可 ✓；机器码仍留在错误对象上 ✓，给日志与诊断用 ✓。
 * 机器码的完整清单与分类见[日志基座设计](../../../docs/design/output-delivery-observability-2026-12-20.md) §5.2 ✓
 * 与[本地文档支持设计](../../../docs/design/workbench-and-document-2026-12-20.md) §9 ✓。
 */

/**
 * **目标的状态** ✓：**原生侧归类的那一份** ✓ ⇒⇒ **一个封闭的小集合** ✓（§6.1 ✓）。
 *
 * **归类在原生侧** ✓ ⇒⇒ **处理在应用侧按状态选** ✓ ⇒⇒ **两件事分开** ✓。
 *
 * **它与应用层那一份是同一个集合** ✓ ⇒⇒ **名字对不上就红** ✓（解析失败 ⇒ 抛 ✓）。
 */
// **状态名单只有一处** ✓ ⇒⇒ 归属应用层那份 ✓ ⇒⇒ 平台层不另抄 ✓ ⇒⇒⇒④
// ⇒⇒⇒④ ⇒⇒ 跨语言那一份在 `册A A3.11（write-back-status）` ✓ ⇒⇒⇒④
const targetStatusSchema = applicationTargetStatusSchema;

export type NativeSelection = z.infer<typeof selectedSchema>;
function invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
function invoke<T>(
  command: string,
  args: Record<string, unknown> | undefined,
  decode: (value: unknown) => T,
): Promise<T>;
async function invoke(
  command: string,
  args?: Record<string, unknown>,
  decode: (value: unknown) => unknown = (value) => value,
): Promise<unknown> {
  const native = await import('@tauri-apps/api/core');
  if (!native.isTauri()) throw new Error('原生文件能力仅在桌面应用中可用');
  // Correlation is diagnostic only: unavailable randomness must not stop a file operation.
  let callId: string | undefined;
  try {
    callId = createRenderNonce();
  } catch {
    /* Missing correlation remains visible to the checker. */
  }
  const port = tauriMessagePort;
  const started = port
    .event({kind: 'call_started', command, ...(callId === undefined ? {} : {callId})})
    .catch(() => {});
  let result = 'error';
  try {
    const value = decode(
      await native.invoke(command, {...args, ...(callId === undefined ? {} : {callId})}),
    );
    result = 'ok';
    return value;
  } catch (error) {
    const failure = nativeFailureSchema.safeParse(error);
    if (failure.success) {
      if (failure.data.code === 'native-source-denied') result = 'denied';
      throw new FileFailure(failure.data.code, {limitBytes: failure.data.limitBytes});
    }
    throw error;
  } finally {
    // One port per business call; ordered attempts, never a business dependency or global queue.
    void started
      .then(() =>
        port.event({
          kind: 'call_finished',
          command,
          result,
          ...(callId === undefined ? {} : {callId}),
        }),
      )
      .catch(() => {});
  }
}
/** Desktop file adapter; paths and grants remain owned by the native side. */
export async function selectNativeOpen(): Promise<NativeSelection[] | undefined> {
  return invoke('select_native_open', undefined, (value) =>
    value === null ? undefined : z.array(selectedSchema).parse(value),
  );
}
export async function releaseNativeFile(key: string): Promise<void> {
  await invoke('release_native_file', {key});
}
export async function persistNativeBinding(request: PersistBindingRequest): Promise<void> {
  await invoke('persist_native_binding', {
    key: request.key,
    documentId: request.documentId,
    sourceFormat: request.sourceFormat,
    lastSyncedRevision: request.lastSyncedRevision,
  });
}
export async function removeNativeBinding(documentId: string): Promise<void> {
  await invoke('remove_native_binding', {documentId});
}
export async function restoreNativeBindings(
  documentIds: readonly string[],
  pruneMissing: boolean,
): Promise<RestoredNativeBinding[]> {
  return invoke('restore_native_bindings', {documentIds: [...documentIds], pruneMissing}, (value) =>
    z
      .array(restoredBindingSchema)
      .parse(value)
      .map((item) => ({
        documentId: item.documentId,
        key: item.key,
        name: item.name,
        size: item.size,
        reference: item.reference,
        sourceFormat: item.sourceFormat,
        lastSyncedRevision: item.lastSyncedRevision ?? null,
        targetPresent: item.targetPresent,
      })),
  );
}
export async function readNativeText(file: NativeSelection): Promise<string> {
  return invoke('read_native_text', {key: file.key}, (value) => z.string().parse(value));
}
/**
 * 问一句：**这个目标现在是什么状态** ✓（§3.1 ✓、§6.1 ✓）。
 *
 * **它答的是那个集合里的一个** ✓ ⇒⇒ **不在了与写不进去也在里面** ✓ ⇒⇒
 * **应用侧按状态选处理** ✓ ⇒⇒ **那两条分支因此走得到** ✓。
 *
 * **摘要值不出原生侧** ✓ ⇒⇒ 应用侧没有第二份事实会漂 ✓（§3.4 ✓）。
 */
export async function detectNativeTarget(key: string): Promise<TargetStatus> {
  return invoke('detect_native_target', {key}, (value) => targetStatusSchema.parse(value));
}

/**
 * **还是那一版吗** ✓：**检测那一句的旧问法** ✓ ⇒⇒ 应用层还在用布尔的那一处 ✓
 * ⇒⇒ **答"就绪"就是那一版** ✓ ⇒⇒ 其余都是"不是" ✓。
 *
 * **它只是上面那句的一个薄包装** ✓ ⇒⇒ **状态集合只定义一处** ✓ ⇒⇒
 * **那一句仍然是唯一的检测入口** ✓（§3.1 ✓）。
 */
export async function isNativeSynced(key: string): Promise<boolean> {
  return (await detectNativeTarget(key)) === 'ready';
}
/**
 * 问一句：**这两个文件在同一个目录里吗** ✓（§6.2 ✓）。
 *
 * **只回一句是或不是** ✓ ⇒⇒ 路径不出原生侧 ✓ ⇒⇒ 应用侧拿不到路径 ✓（§3.4 ✓）。
 * **为什么应用层要问** ✓：另存为到别的目录 ⇒⇒ 正文里的相对图片引用会按新位置解释 ✓
 * ⇒⇒ 应用层据此提示用户 ✓ ⇒⇒ 而"在不在同一个目录"只有拿着路径的那一侧答得了 ✓（§1.3 ✓）。
 */
export async function isNativeSameDirectory(first: string, second: string): Promise<boolean> {
  return invoke('is_native_same_directory', {firstKey: first, secondKey: second}, (value) =>
    z.boolean().parse(value),
  );
}
/**
 * 问一句：**那个目标还在吗** ✓（§3.1 ✓、§8.2 ✓）。
 *
 * **只回一句是或不是** ✓ ⇒⇒ 目标没了 ⇒⇒ 回"否" ✓ ⇒⇒ **不是报错** ✓
 * ⇒⇒ 那是**关联还有效吗**的答案 ✓ ⇒⇒ **不是写失败的结果** ✓。
 *
 * **它与检测那一句不是同一件事** ✓：那一句要读整个文件比摘要 ✓ ⇒⇒ 贵 ✓；
 * 这一句只看它在不在 ✓ ⇒⇒ 便宜 ✓ ⇒⇒ **写完那一次验证读走它** ✓（§6.1 ✓）。
 */
export async function isNativeTargetPresent(key: string): Promise<boolean> {
  return invoke('is_native_target_present', {key}, (value) => z.boolean().parse(value));
}
/**
 * **写回原文件** ✓：走受保护的同步入口 ✓ ⇒⇒ **复核在命令内部** ✓（§3.1 ✓、§6.1 ✓）。
 *
 * **原生侧答一个状态** ✓ ⇒⇒ 这里只做映射 ✓ ⇒⇒ **不判它意味着什么** ✓ ⇒⇒
 * **那句话由应用侧按状态选** ✓（§6.1 ✓）。
 *
 * **前端只说"这次是覆盖"** ✓ ⇒⇒ **基准由原生侧选** ✓ ⇒⇒ 前端拿不到摘要值 ✓（§3.4 ✓）。
 * **前端不能选择不复核** ✓ ⇒⇒ 两条路都复核 ✓ ✓。
 * **"这次允许目标不存在"** ✓ ⇒⇒ **用户说了继续** ✓ ⇒⇒ **其余复核照旧** ✓。
 */
export async function writeNativeSync(
  key: string,
  bytes: Uint8Array,
  intent: 'sync' | 'overwrite' | 'continue',
): Promise<TargetStatus> {
  // **它也答一个状态** ✓ ⇒⇒ **写不成就是抛** ✓ ⇒⇒ **机器码不出这一层** ✓（§9 ✓）。
  const status = await invoke(
    'write_native_sync',
    {
      key,
      bytes: Array.from(bytes),
      overwrite: intent === 'overwrite',
      allowMissing: intent === 'continue',
    },
    (value) => targetStatusSchema.parse(value),
  );
  return status;
}
/** 按句柄读文本 ✓：**反向同步要它** ✓（§6.5 ✓）。 */
export async function readNativeTextByKey(key: string): Promise<string> {
  return invoke('read_native_text', {key}, (value) => z.string().parse(value));
}
/**
 * **按相对引用读授权目录里的资源** ✓（设计《本地资源支持》§5 ✓）。
 *
 * **基准目录从绑定派生** ✓：`key` 是绑定文档的授权 ✓ ⇒⇒ 目录授权随文件授权生灭 ✓
 * ⇒⇒ 换绑即换基准 ✓。**引用原文逐字传入** ✓ ⇒⇒ 与资产键的规则同源 ✓（§1.1 ✓）。
 * **剩余预算由调用方传入** ✓：128 项 / 25MiB 的合计预算在资产管线那一侧 ✓
 * ⇒⇒ 原生侧按 `min(剩余, 单次上限)` 截断 ✓（M6-7 ✓）。
 *
 * **载荷是一份 JSON 事实** ✓（§8.1 ✓）：sha256 / base64 / 头部嗅探 / 尺寸在 `file.take`
 * 的同一遍数据上顺手产出 ✓ ⇒⇒ 消除 web 端"二进制 → Uint8Array → base64 大字符串"的
 * 三段转换 ✓；**base64 只走这一份字符串** ✓（不双载 dataUri ✓、不是 JSON 数字数组 ✓）。
 * **事实可关** ✓：`conf/markflow.toml` 的 `[resources] native_facts = false` 让原生只交
 * 字节与尺寸 ⇒⇒ 引擎走 web 计算路（缺省 true ✓）。
 * 失败按稳定码抛 `FileFailure` ✓：越界 / 链接拒绝 / 能力缺席 / 超限 / 不是文件 / 目标不在了。
 */
/** 原生事实载荷的形状 ✓（§8.1 ✓）：与 `read_native_resource` 的响应结构一一对应 ✓。 */
const nativeResourceFactsSchema = z
  .object({
    sha256: z.string().length(64).nullable().optional(),
    base64: z.string().min(1),
    detectedMime: z.string().min(1).nullable().optional(),
    byteLength: z.number().int().nonnegative().safe(),
  })
  .strict();

export async function readNativeResource(
  key: string,
  reference: string,
  maxBytes?: number,
): Promise<LocalResourceProduct> {
  const facts = await invoke('read_native_resource', {key, reference, maxBytes}, (value) =>
    nativeResourceFactsSchema.parse(value),
  );
  const bytes = bytesFromBase64(facts.base64);
  // **事实自洽** ✓：声明的长度与解码出的字节对不上 ⇒⇒ 这份载荷不可信 ⇒⇒ 抛。
  if (bytes.byteLength !== facts.byteLength) throw new Error('资源载荷长度与事实不符');
  const detectedMime = facts.detectedMime ?? undefined;
  const sha256 = facts.sha256 ?? undefined;
  return {
    bytes,
    // **事实缺席即 web 计算路** ✓：原生配置关掉携带时只剩字节 ⇒⇒ sha 与 dataUri 由引擎自算（§8.1 ✓）。
    ...(sha256 ? {sha256} : {}),
    // **拼装走引擎语义函数** ✓（唯一拼装点 ✓）；嗅探缺席就不造 ⇒⇒ 引擎按字节判定后自建 ✓。
    ...(detectedMime ? {dataUri: dataUriFromBase64(facts.base64, detectedMime), detectedMime} : {}),
  };
}
export interface NativeSaveTarget extends ByteSaveTarget {
  /** 授权的 key ✓ —— 路径只在原生侧可见 ✓，前端只拿得到它 ✓。 */
  key: string;
  /**
   * 文件引用 ✓：**这个文件的会话内别名** ✓（§3.3 ✓）。
   *
   * **另存为要它** ✓ ⇒⇒ 新文档绑的是**那个文件** ✓ ⇒⇒ 再次打开它聚焦新文档 ✓（M5-5 ✓）。
   */
  reference: string;
  /** 选中的文件名 ✓：新文档的标题与展示用 ✓。 */
  name: string;
  release(): Promise<void>;
}
/**
 * **按句柄写字节** ✓：**通用字节写入** ✓（§6.2 ✓）。
 *
 * **另存为走它** ✓ ⇒⇒ **不走写回原文件那条路** ✓ ⇒⇒ 目标是**新选的** ✓ ⇒⇒ 那里没有基线 ✓
 * ⇒⇒ 无从复核 ✓ ⇒⇒ 而且**本来就要盖掉它** ✓ ⇒⇒ 用户在系统对话框里已经确认过 ✓。
 */
export async function writeNativeBytes(handle: string, bytes: Uint8Array): Promise<void> {
  if (bytes.byteLength > NATIVE_WRITE_BYTE_LIMIT)
    throw new Error(`写入超过 ${formatBytes(NATIVE_WRITE_BYTE_LIMIT)} 原生写入限制`);
  await invoke('write_native_bytes', {key: handle, bytes: Array.from(bytes)});
}

/**
 * **原生流式 ZIP 清单写入** ✓（《原生执行器端口与双端演进契约》§3 ✓）。
 *
 * **模型**：先用引擎同一份规则预校验归档清单，再把 `bytes` 条目经单一 `base64Bytes` 编码、
 * `authorized-resource` 条目仅传句柄与相对引用交由 Rust 直读入包并原子落盘，前端不加载 `jszip` ✓。
 */
export async function writeNativeZipManifest(
  targetKey: string,
  entries: readonly ArchiveManifestEntry[],
): Promise<number> {
  validateArchiveManifest(entries);
  let inlineBytes = 0;
  const payload = entries.map((entry) => {
    if (entry.source.kind === 'utf8') {
      inlineBytes += entry.source.text.length;
      return {
        archivePath: entry.archivePath,
        source: {kind: 'utf8' as const, text: entry.source.text},
      };
    }
    if (entry.source.kind === 'bytes') {
      inlineBytes += entry.source.data.byteLength;
      return {
        archivePath: entry.archivePath,
        source: {kind: 'bytes' as const, dataBase64: base64Bytes(entry.source.data)},
      };
    }
    return {
      archivePath: entry.archivePath,
      source: {
        kind: 'authorized-resource' as const,
        documentKey: entry.source.documentKey,
        relativePath: entry.source.relativePath,
      },
    };
  });
  if (inlineBytes > NATIVE_WRITE_BYTE_LIMIT) {
    throw new Error(`导出文件超过 ${formatBytes(NATIVE_WRITE_BYTE_LIMIT)} 原生写入限制`);
  }
  return invoke('write_native_zip_manifest', {targetKey, entries: payload}, (value) =>
    z.number().int().nonnegative().safe().parse(value),
  );
}
export async function selectNativeSave(name: string): Promise<NativeSaveTarget | undefined> {
  const file = await invoke('select_native_save', {name}, (value) =>
    value === null ? undefined : selectedSchema.parse(value),
  );
  if (!file) return undefined;
  return {
    key: file.key,
    reference: file.reference,
    name: file.name,
    async save(blob) {
      // **先看大小再取字节** ✓ ⇒⇒ 超限的 blob 不会被转成字节数组 ✓（不白分配 ✓）。
      if (blob.size > NATIVE_WRITE_BYTE_LIMIT)
        throw new Error(`导出文件超过 ${formatBytes(NATIVE_WRITE_BYTE_LIMIT)} 原生写入限制`);
      await writeNativeBytes(file.key, new Uint8Array(await blob.arrayBuffer()));
      return 'saved';
    },
    release: () => releaseNativeFile(file.key),
  };
}

/**
 * 拖放进来的文件：与选择器**同一套授权与身份** ✓（§5.4）。
 *
 * 事件只带授权与身份，**不带路径** ✓。返回的函数用来取消监听 ✓。
 */
export async function listenNativeDrop(
  handler: (files: NativeSelection[]) => void,
): Promise<() => void> {
  const {listen} = await import('@tauri-apps/api/event');
  const unlisten = await listen<{files?: unknown}>('native-files-dropped', (event) => {
    const files = z.array(selectedSchema).safeParse(event.payload?.files);
    if (files.success) handler(files.data);
  });
  return unlisten;
}

/**
 * 静默 PDF：原生路径的打印 ✓。
 *
 * 回执只有两种 ✓：**提交成功才是 saved** ✓；其余（没提交、报错）都算没成 ✓。
 * 目标由人在原生保存对话框里选 ✓；取消 ⇒ 没有 key ⇒ 什么都不写 ✓。
 *
 * **那张纸也过去** ✓ ⇒⇒ 原生侧按它设页面尺寸 ✓ ⇒⇒ 产物与预览同一张纸 ✓
 * ⇒⇒ 契约 `INV-PAPER-2` ✓ ⇒⇒⇒④
 */
export async function printNativePdf(
  key: string,
  html: string,
  paperSize?: PaperSize,
): Promise<'saved' | 'not-committed'> {
  const value = await invoke('print_native_pdf', {key, html, paperSize});
  return value === 'saved' ? 'saved' : 'not-committed';
}
