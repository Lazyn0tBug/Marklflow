import {
  SourceImport,
  type BoundSelection,
  type ImportFile,
  type OpenResult,
} from '../application/workspace/sourceImport';
import {detectLineEnding, type DocumentRecord} from '@marklflow/engine/src/model/document';
import {createNewDocument, extractPayloadFromHtml} from '@marklflow/engine/src/storage/storage';
import { verifyAssets } from '@marklflow/engine';
import {sha256Hex} from './crypto';

/**
 * **批次里与平台无关的那一半** ✓：载荷解出 ✓、草稿构造 ✓、资产校验 ✓、文档键 ✓。
 *
 * **一处实现** ✓ ⇒⇒ Web 端与桌面端不会各写一遍 ✓ ⇒⇒ 行为不会分叉 ✓。
 * **平台只给四样** ✓ ⇒⇒ 读什么 ✓、是不是已绑 ✓、放不放句柄 ✓、这一份的引用 ✓（§5.1 ✓）。
 */
export interface SourceImportPlatform<F extends ImportFile> {
  /** 读一份文件 ✓。 */
  read(file: F): Promise<string>;
  /** 这个文件是不是已经绑在某个文档上 ✓ ⇒⇒ 命中就是聚焦 ✓（§5.2 ✓）。 */
  boundSelection(file: F): Promise<BoundSelection | undefined>;
  /** 放掉这一项的句柄 ✓ ⇒⇒ 没采用的不留着 ✓（M4-5 ✓）。 */
  release(file: F): Promise<void>;
  /**
   * **这一份的引用** ✓ ⇒⇒ 原生端是文件引用 ✓ ⇒⇒ 同一个文件恒对应同一份内容 ✓
   * ⇒⇒ **Web 端没有引用** ✓ ⇒⇒ 空串 ✓ ⇒⇒ 那边只能按"同名 + 内容摘要"代理 ✓。
   */
  fileReference(file: F): string;
}

/**
 * **浏览器那个壳的文档键** ✓ ⇒⇒ **名字按小写** ✓ ⇒⇒ ⇒④
 *
 * **为什么** ✓ ⇒⇒ **大小写不敏感的文件系统上**（Windows ✓ macOS ✓）同一个文件
 * ⇒⇒ 只能是**一个**文档 ⇒⇒ 否则一份文档裂成两份 ⇒⇒ ⇒④
 * **内容摘要还在** ✓ ⇒⇒ 内容不同 ⇒⇒ 仍是两份 ✓ ⇒⇒ ⇒④
 */
export function webDocumentKey(name: string, hash: string): string {
  return name.toLowerCase() + '\0' + hash;
}

/**
 * 造一个批次 ✓：**平台相关的只有四样** ✓ ⇒⇒ 其余的共用一份 ✓。
 *
 * **打开的那一份由调用方给** ✓ ⇒⇒ 打开与绑定是同一件事的两面 ✓ ⇒⇒ 不会漏 ✓。
 */
export function createSourceImport<F extends ImportFile>(
  platform: SourceImportPlatform<F>,
  open: (doc: DocumentRecord, file: F) => Promise<OpenResult>,
): SourceImport<F> {
  return new SourceImport<F>({
    read: platform.read,
    boundSelection: platform.boundSelection,
    release: platform.release,
    decodeHtml: extractPayloadFromHtml,
    createMarkdown: (name, content) => {
      const doc = createNewDocument(name.replace(/\.[^/.]+$/, ''));
      // **记下打开时是哪一款行尾** ✓ ⇒⇒ 写回时按它写 ✓ ⇒⇒
      // **编辑器的文本框给的是 LF** ✓ ⇒⇒ 不记这一份 ⇒⇒ 第一次保存就把 CRLF 改成 LF ✓ ⇒⇒⇒④
      return {
        ...doc,
        markdown: content,
        lineEnding: detectLineEnding(content),
        meta: {...doc.meta, author: 'Imported'},
      };
    },
    verify: (doc) => verifyAssets(doc.assets),
    // **原生端按引用归属** ✓ ⇒⇒ 同一个文件恒对应同一份内容 ✓ ⇒⇒ 键里不看内容摘要 ✓（§5.3 ✓）。
    documentKey: async (file, name, content) => {
      const reference = platform.fileReference(file);
      if (reference) return reference;
      // **Web 端没有引用** ✓ ⇒⇒ 只能按"同名 + 内容摘要"代理 ✓ ⇒⇒ 已知近似 ✓（§5.1 ✓）。
      const hash = await sha256Hex(new TextEncoder().encode(content));
      // **名字按小写找** ✓ ⇒⇒ **大小写不敏感的文件系统上**（Windows ✓ macOS ✓）同一个文件
      // ⇒⇒ 只能是**一个**文档 ⇒⇒ 否则一份文档裂成两份 ⇒⇒ ⇒④
      // **内容摘要还在** ⇒⇒ 内容不同 ⇒⇒ 仍是两份 ✓ ⇒⇒ ⇒④
      return webDocumentKey(name, hash);
    },
    open,
  });
}
