import {parseFragment, type DefaultTreeAdapterTypes} from 'parse5';
import {visit} from 'unist-util-visit';
import {parseMarkdownSyntax} from '../parse/markdown';
import type {DocumentRecord, DocumentAsset} from '../model/document';
import {validateArchiveManifest, type ArchiveManifestEntry} from '../model/archiveManifest';
import {decodeImage, assertNoUnresolvedResources} from './documentAssets';
import {ResourceSet, type AssetOrganizer} from './resourceSet';
import {documentSchema} from '../model/documentSchema';
import {ENGINE_VERSION} from '../model/engineVersion';
import {escapeHtml} from '../policy/htmlRules';
/** **带前缀的属性名** ✓（`xlink:href` 形态 ✓）：parse5 的 prefix/name 两半拼回一个名字 ✓——唯一拼装点 ✓。 */
function qNameOf(prefix: string | undefined, name: string): string {
  return (prefix ? prefix + ':' : '') + name;
}
function pathFor(asset: DocumentAsset): string {
  return 'assets/' + asset.sha256 + '.' + asset.mime.split('/')[1];
}
/** Rewrite only parsed image/definition/HTML nodes; unrelated Markdown bytes remain unchanged. */
export function bundleMarkdown(markdown: string, assets: readonly DocumentAsset[]): string {
  const paths = new Map(assets.map((asset) => [asset.source, pathFor(asset)]));
  const lookup = (url: string) => paths.get(url) ?? paths.get(encodeURI(url));
  const edits: {start: number; end: number; text: string}[] = [];
  const label = (value: string) =>
    Array.from(value)
      .map((c) =>
        ['[', ']', String.fromCharCode(92)].includes(c) ? String.fromCharCode(92) + c : c,
      )
      .join('');
  visit(parseMarkdownSyntax(markdown), (node) => {
    const start = node.position?.start.offset,
      end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    let text: string | undefined;
    if (node.type === 'image' || node.type === 'definition') {
      const path = lookup(node.url);
      if (!path) return;
      const title = node.title
        ? ' ' +
          JSON.stringify(
            Array.from(node.title)
              .map((c) => (c.charCodeAt(0) < 32 ? ' ' : c))
              .join(''),
          )
        : '';
      text =
        node.type === 'image'
          ? '![' + label(node.alt ?? '') + '](' + path + title + ')'
          : '[' + label(node.label ?? node.identifier) + ']: ' + path + title;
    } else if (node.type === 'html') {
      // HTML blocks can leave wrappers open across Markdown nodes. Never serialize a repaired DOM.
      const rewrite = (element: DefaultTreeAdapterTypes.Element) => {
        if (element.tagName === 'img' || element.tagName === 'image') {
          const attribute = ['src', 'href', 'xlink:href']
            .map((name) => element.attrs.find((attr) => qNameOf(attr.prefix, attr.name) === name))
            .find((attr) => attr !== undefined);
          const path = attribute ? lookup(attribute.value) : undefined;
          const name = attribute ? qNameOf(attribute.prefix, attribute.name) : undefined;
          const location = name ? element.sourceCodeLocation?.attrs?.[name] : undefined;
          if (path && location) {
            const raw = node.value.slice(location.startOffset, location.endOffset),
              equals = raw.indexOf('=');
            if (equals >= 0) {
              let from = equals + 1;
              while (/\s/.test(raw[from] ?? '')) from++;
              const quote = raw[from],
                quoted = quote === '"' || quote === "'";
              if (quoted) from++;
              const to = quoted ? raw.lastIndexOf(quote) : raw.length;
              if (to >= from)
                edits.push({
                  start: start + location.startOffset + from,
                  end: start + location.startOffset + to,
                  text: path,
                });
            }
          }
        }
        for (const child of element.childNodes) if ('tagName' in child) rewrite(child);
      };
      for (const child of parseFragment(node.value, {sourceCodeLocationInfo: true}).childNodes)
        if ('tagName' in child) rewrite(child);
    }
    if (text !== undefined) edits.push({start, end, text});
  });
  let result = markdown;
  for (const edit of edits.sort((a, b) => b.start - a.start))
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
}
/** 判断资产来源是否为绑定目录下的相对引用（排除 data:/http:/https:/根路径）。 */
function isRelativeLocalAssetSource(source: string): boolean {
  if (!source) return false;
  if (source.startsWith('/') || source.startsWith('\\')) return false;
  return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(source);
}

/**
 * 唯一产出 `markdown-bundle` 归档条目清单（纯引擎逻辑，不加载 `jszip`）。
 *
 * 当桌面原生执行器提供 `authorizedDocumentKey` 且开启 `preferAuthorizedResources` 时，
 * 来自绑定目录的非 SVG 光栅图片直接生成 `authorized-resource` 条目，字节在 Rust 层直读入包、不跨 IPC；
 * 其余资产（内嵌、远程、已净化 SVG 或 Web 端）仍以 `bytes` 条目承载。
 */
export function prepareMarkdownBundleEntries(
  input: DocumentRecord,
  assets: readonly DocumentAsset[] = input.assets ?? [],
  options?: {
    authorizedDocumentKey?: string | undefined;
    preferAuthorizedResources?: boolean | undefined;
    embeddedAssetSources?: ReadonlySet<string> | undefined;
  },
): ArchiveManifestEntry[] {
  const {assets: _existing, ...source} = input;
  void _existing;
  const entries: ArchiveManifestEntry[] = [
    {
      archivePath: 'document.md',
      source: {kind: 'utf8', text: bundleMarkdown(source.markdown, assets)},
    },
  ];
  const emittedPaths = new Set<string>(['document.md', 'manifest.json']);
  const manifest = assets.map((asset) => {
    const {data, ...record} = asset;
    const archivePath = pathFor(asset);
    if (!emittedPaths.has(archivePath)) {
      emittedPaths.add(archivePath);
      const useDirectDiskRead =
        options?.preferAuthorizedResources === true &&
        Boolean(options.authorizedDocumentKey) &&
        asset.mime !== 'image/svg+xml' &&
        isRelativeLocalAssetSource(asset.source) &&
        !options.embeddedAssetSources?.has(asset.source);
      entries.push({
        archivePath,
        source:
          useDirectDiskRead && options?.authorizedDocumentKey
            ? {
                kind: 'authorized-resource',
                documentKey: options.authorizedDocumentKey,
                relativePath: asset.source,
              }
            : {kind: 'bytes', data: decodeImage(data).bytes},
      });
    }
    return {...record, path: archivePath};
  });
  entries.push({
    archivePath: 'manifest.json',
    source: {
      kind: 'utf8',
      // **引擎身份入指纹** ✓（§3.1 第 2 件 ✓）：打包是引擎自家字节产物 ⇒⇒ 版本身份进 manifest ✓。
      text: JSON.stringify(
        {schemaVersion: 1, engineVersion: ENGINE_VERSION, document: source, assets: manifest},
        null,
        2,
      ),
    },
  });
  validateArchiveManifest(entries);
  return entries;
}

export async function buildMarkdownBundle(
  input: DocumentRecord,
  assets: readonly DocumentAsset[] = input.assets ?? [],
): Promise<Blob> {
  const {default: JSZip} = await import('jszip');
  const entries = prepareMarkdownBundleEntries(input, assets);
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.source.kind === 'utf8') {
      zip.file(entry.archivePath, entry.source.text);
    } else if (entry.source.kind === 'bytes') {
      zip.file(entry.archivePath, entry.source.data);
    } else {
      throw new Error(`Web 归档器不支持直接读取授权资源：${entry.archivePath}`);
    }
  }
  const bytes = await zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
  if (bytes.byteLength > 50 * 1024 * 1024) throw new Error('Markdown资源包超过50MB限制');
  return new Blob([Uint8Array.from(bytes).buffer], {type: 'application/zip'});
}

/** 收集并校验源码图片引用，产出与双端无关的归档清单（不触发 `jszip` 动态导入）。 */
export async function prepareMarkdownBundleManifest(
  input: DocumentRecord,
  options: {
    allowRemoteAssets: boolean;
    /** **组织上下文** ✓（M6c ✓）：接受操作传 `freeze()` 的冻结形态 ✓；缺省用无状态组织 ✓。 */
    assets?: AssetOrganizer;
    /** 为 true 且资产组织器持有绑定文档句柄时，对相对路径光栅资源输出 `authorized-resource` 条目。 */
    preferAuthorizedResources?: boolean;
  },
): Promise<ArchiveManifestEntry[]> {
  const doc = documentSchema.parse(input),
    allowRemote = options.allowRemoteAssets,
    tree = parseMarkdownSyntax(doc.markdown),
    references = new Map<string, string>(),
    urls = new Set<string>();
  visit(tree, 'definition', (node) => {
    if (!references.has(node.identifier)) references.set(node.identifier, node.url);
  });
  visit(tree, (node) => {
    if (node.type === 'image') urls.add(node.url);
    if (node.type === 'imageReference') {
      const url = references.get(node.identifier);
      if (url) urls.add(url);
    }
    if (node.type === 'html') {
      const scan = (element: DefaultTreeAdapterTypes.Element) => {
        if (element.tagName === 'img' || element.tagName === 'image') {
          const attr = element.attrs.find((item) =>
            ['src', 'href', 'xlink:href'].includes(qNameOf(item.prefix, item.name)),
          );
          if (attr) urls.add(attr.value);
        }
        for (const child of element.childNodes) if ('tagName' in child) scan(child);
      };
      for (const child of parseFragment(node.value).childNodes) if ('tagName' in child) scan(child);
    }
  });
  // **打包只消费已组织的资源** ✓（§2 组织修订 ✓）：组织归上下文，判法仍在 collectAssets ✓。
  const organizer = options.assets ?? new ResourceSet(undefined);
  const collected = await organizer.organize(
    [...urls].map((url) => '<img src="' + escapeHtml(url) + '">').join(''),
    {remote: allowRemote, docAssets: doc.assets ?? []},
  );
  // **打包对未解析的资源明确失败** ✓ ⇒⇒ 不产出缺图包 ✓（§6 ✓、§2 组织修订 ✓）。
  assertNoUnresolvedResources(collected, 'Markdown打包');
  const embeddedAssetSources = new Set((doc.assets ?? []).map((asset) => asset.source));
  return prepareMarkdownBundleEntries(doc, collected.assets, {
    authorizedDocumentKey: organizer.authorizedDocumentKey,
    preferAuthorizedResources: options.preferAuthorizedResources,
    embeddedAssetSources,
  });
}

/** Collect only source image references. Formula/diagram rendering never gates saving source. */
export async function generateMarkdownBundle(
  input: DocumentRecord,
  options: {
    allowRemoteAssets: boolean;
    /** **组织上下文** ✓（M6c ✓）：接受操作传 `freeze()` 的冻结形态 ✓；缺省用无状态组织 ✓。 */
    assets?: AssetOrganizer;
  },
): Promise<Blob> {
  const entries = await prepareMarkdownBundleManifest(input, options);
  const {default: JSZip} = await import('jszip');
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.source.kind === 'utf8') {
      zip.file(entry.archivePath, entry.source.text);
    } else if (entry.source.kind === 'bytes') {
      zip.file(entry.archivePath, entry.source.data);
    } else {
      throw new Error(`Web 归档器不支持直接读取授权资源：${entry.archivePath}`);
    }
  }
  const bytes = await zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
  if (bytes.byteLength > 50 * 1024 * 1024) throw new Error('Markdown资源包超过50MB限制');
  return new Blob([Uint8Array.from(bytes).buffer], {type: 'application/zip'});
}
