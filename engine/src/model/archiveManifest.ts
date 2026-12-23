/**
 * 中立归档打包清单契约（《原生执行器端口与双端演进契约》§3.2）。
 *
 * **模型**：业务逻辑（目录结构、路径重写、manifest 内容）由引擎唯一产出本清单；
 * 平台执行器只消费清单并写出 ZIP（桌面端走 Rust 流式直装，Web 端按需懒加载 JSZip）。
 * **边界**：纯层，不依赖 DOM、Tauri 或具体压缩库。
 */

export type ArchiveEntrySource =
  | {readonly kind: 'utf8'; readonly text: string}
  | {readonly kind: 'bytes'; readonly data: Uint8Array}
  | {
      /** 仅桌面原生执行器可用：按已授权文档句柄在原生层直接读盘装包，字节不跨 IPC。 */
      readonly kind: 'authorized-resource';
      readonly documentKey: string;
      readonly relativePath: string;
    };

export interface ArchiveManifestEntry {
  /** 归一化后的 POSIX 相对归档路径（禁止前导 `/`、盘符与 `..` 段）。 */
  readonly archivePath: string;
  readonly source: ArchiveEntrySource;
}

export interface ArchiveWriteRequest {
  readonly entries: readonly ArchiveManifestEntry[];
  /** 已由系统保存框授予的目标写入句柄（桌面）或建议文件名（Web）。 */
  readonly targetKey?: string;
  readonly suggestedName: string;
}

/** 单个归档路径的最大 UTF-8 字节长度（与 Rust `zip_writer` 同口径）。 */
export const ARCHIVE_PATH_MAX_BYTES = 1024;
/** 单次归档允许的最大条目数（与 Rust `zip_writer` 同口径）。 */
export const ARCHIVE_MAX_ENTRIES = 4096;

/**
 * 校验单个 POSIX 相对归档路径，拒绝越界、绝对路径、盘符、反斜杠、空段与控制字符。
 * 与 Rust 侧 `zip_writer::validate_archive_path` 保持 1:1 规则对齐。
 */
export function validateArchivePath(archivePath: string): string {
  if (!archivePath) {
    throw new Error('归档条目路径不能为空');
  }
  const utf8Length = new TextEncoder().encode(archivePath).byteLength;
  if (utf8Length > ARCHIVE_PATH_MAX_BYTES) {
    throw new Error(`归档条目路径超过 ${ARCHIVE_PATH_MAX_BYTES} 字节限制`);
  }
  if (archivePath.startsWith('/') || archivePath.endsWith('/')) {
    throw new Error(`归档条目路径不能以斜杠开头或结尾：${archivePath}`);
  }
  if (archivePath.includes('\\')) {
    throw new Error(`归档条目路径必须使用 POSIX 斜杠：${archivePath}`);
  }
  for (let i = 0; i < archivePath.length; i++) {
    const code = archivePath.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      throw new Error(`归档条目路径包含非法控制字符：${archivePath}`);
    }
  }
  const segments = archivePath.split('/');
  const first = segments[0] ?? '';
  if (first.includes(':')) {
    throw new Error(`归档条目路径不能包含盘符或协议前缀：${archivePath}`);
  }
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      throw new Error(`归档条目路径包含非法段：${archivePath}`);
    }
  }
  return archivePath;
}

/**
 * 校验整份归档清单：非空、条目数不超限、路径合法且不重名（含大小写折叠冲突防护）。
 */
export function validateArchiveManifest(entries: readonly ArchiveManifestEntry[]): void {
  if (entries.length === 0) {
    throw new Error('归档清单不能为空');
  }
  if (entries.length > ARCHIVE_MAX_ENTRIES) {
    throw new Error(`归档条目数超过 ${ARCHIVE_MAX_ENTRIES} 项上限`);
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    const validPath = validateArchivePath(entry.archivePath);
    const normalizedKey = validPath.toLowerCase();
    if (seen.has(normalizedKey)) {
      throw new Error(`归档清单包含重复路径：${validPath}`);
    }
    seen.add(normalizedKey);
    if (entry.source.kind === 'authorized-resource') {
      if (!entry.source.documentKey.trim() || !entry.source.relativePath.trim()) {
        throw new Error(`授权资源条目缺少文档句柄或相对路径：${validPath}`);
      }
    }
  }
}
