import {it, expect} from 'vitest';
import {DirectoryGrants} from '@/src/platform/web/directoryGrants';
import {WorkspaceResourceSets} from '@/src/platform/web/workspaceResourceSets';
import {adoptDroppedDirectory} from '@/src/platform/web/directoryDrop';
import {DocumentFileContexts} from '@/src/application/workspace/documentFileContext';
import {FileFailure} from '@/src/platform/fileFailure';

/** 1×1 PNG（签名白名单过审的最小字节 ✓）。 */
const PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

/** 假目录句柄 ✓：同一链路、无 FSA ✓（授权来源的窄缝 ⇒⇒ 注入即可 ✓）。 */
function fakeDirectory(files: Record<string, Uint8Array<ArrayBuffer>>, directories: string[] = []) {
  const entries = new Map(
    Object.entries(files).map(([name, bytes]) => [name, new File([bytes], name)]),
  );
  const dirs = new Set(directories);
  const handle = {
    queryPermission: async () => 'granted' as PermissionState,
    requestPermission: async () => 'granted' as PermissionState,
    async getFileHandle(name: string) {
      const file = entries.get(name);
      if (!file) {
        const error = new Error('not found');
        error.name = 'NotFoundError';
        throw error;
      }
      return {getFile: async () => file};
    },
    async getDirectoryHandle(name: string) {
      if (!dirs.has(name)) {
        const error = new Error('not found');
        error.name = 'NotFoundError';
        throw error;
      }
      return handle;
    },
  };
  return handle;
}
const codeOf = (error: unknown) => (error as FileFailure).code;

it('reads a granted reference and returns the bytes for the engine to classify', async () => {
  const grants = new DirectoryGrants(async () => fakeDirectory({'pic.png': PNG_BYTES}), true);
  expect(await grants.pick('doc1')).toBe(true);
  const product = await grants.readResource('doc1', 'pic.png', 1_000_000);
  expect([...product.bytes]).toEqual([...PNG_BYTES]);
});

it('walks subdirectory references segment by segment', async () => {
  const grants = new DirectoryGrants(
    async () => fakeDirectory({'x.png': PNG_BYTES}, ['assets']),
    true,
  );
  await grants.pick('doc1');
  const product = await grants.readResource('doc1', 'assets/x.png', 1_000_000);
  expect(product.bytes.byteLength).toBe(PNG_BYTES.byteLength);
});

it('maps failures onto the shared stable codes', async () => {
  const grants = new DirectoryGrants(async () => fakeDirectory({'pic.png': PNG_BYTES}), true);
  await grants.pick('doc1');
  // 未激活的文档 ⇒⇒ 能力缺席 ✓
  expect(codeOf(await grants.readResource('doc2', 'pic.png', 100).catch((e) => e))).toBe(
    'resource-read-unavailable',
  );
  // 越界 ✓（引擎 safeUrl 先挡过 ⇒⇒ 读取器再挡一道 ✓）
  expect(codeOf(await grants.readResource('doc1', '../pic.png', 100).catch((e) => e))).toBe(
    'resource-out-of-bounds',
  );
  // 缺文件 ⇒⇒ 读失败 ✓
  expect(codeOf(await grants.readResource('doc1', 'gone.png', 100).catch((e) => e))).toBe(
    'resource-read-failed',
  );
  // 超剩余预算 ⇒⇒ 带上限 ✓
  const large = await grants
    .readResource('doc1', 'pic.png', PNG_BYTES.byteLength - 1)
    .catch((e) => e);
  expect(codeOf(large)).toBe('resource-too-large');
  expect((large as FileFailure).limitBytes).toBe(PNG_BYTES.byteLength - 1);
});

it('lights the resource set as the second binding source', async () => {
  const grants = new DirectoryGrants(async () => fakeDirectory({'pic.png': PNG_BYTES}), true);
  const sets = new WorkspaceResourceSets(
    new DocumentFileContexts(),
    {
      readResource: async () => {
        throw new Error('文件绑定不走这条路');
      },
    },
    grants,
  );
  // 未授权 ⇒⇒ 无端口集合 ⇒⇒ 相对引用记为待处理（M6-3 ✓）
  const unbound = sets.for('doc1');
  const before = await unbound.prepare('<img src="pic.png">');
  expect(before.pending).toEqual(['pic.png']);
  // 补授权 ⇒⇒ 换键换集 ⇒⇒ 引用解析成 data: 资产 ✓
  await grants.pick('doc1');
  const granted = sets.for('doc1');
  expect(granted).not.toBe(unbound);
  const after = await granted.prepare('<img src="pic.png">');
  expect(after.pending).toEqual([]);
  expect(after.unavailable).toEqual([]);
  expect(after.html).toContain('data:image/png');
  expect(after.assets).toHaveLength(1);
});

/** 假拖放条目 ✓：目录条目给真句柄 ✓，文件条目/无原语条目各测各 ✓。 */
const dropItem = (handle?: {kind: string}) => ({
  kind: handle?.kind ?? 'string',
  ...(handle ? {getAsFileSystemHandle: async () => handle} : {}),
});
const dropOf = (...items: ReturnType<typeof dropItem>[]) => ({
  prevented: false,
  preventDefault() {
    this.prevented = true;
  },
  dataTransfer: {items},
});

it('a dropped folder adopts the grant without the picker', async () => {
  const grants = new DirectoryGrants(async () => {
    throw new Error('不该走选择器');
  }, true);
  const drop = dropOf(dropItem({kind: 'file'}), dropItem({kind: 'directory'}));
  expect(await adoptDroppedDirectory(drop, grants, 'doc1')).toBe(true);
  expect(drop.prevented).toBe(true);
  expect(grants.activeBinding('doc1')).toBe('webdir:doc1');
});

it('a drop without directory entries adopts nothing but still prevents the default', async () => {
  const grants = new DirectoryGrants(async () => undefined, true);
  expect(
    await adoptDroppedDirectory(dropOf(dropItem(), dropItem({kind: 'file'})), grants, 'doc1'),
  ).toBe(false);
  expect(grants.activeBinding('doc1')).toBeUndefined();
});

it('removes a document grant and prunes orphan grants from both memory and persistence', async () => {
  const stored = new Map<string, ReturnType<typeof fakeDirectory>>();
  const persistence = {
    async put(docId: string, handle: ReturnType<typeof fakeDirectory>) {
      stored.set(docId, handle);
    },
    async loadAll() {
      return new Map(stored);
    },
    async removeMany(docIds: readonly string[]) {
      for (const id of docIds) stored.delete(id);
    },
  };
  const grants = new DirectoryGrants(
    async () => fakeDirectory({'pic.png': PNG_BYTES}),
    true,
    persistence,
  );
  await grants.pick('doc-live');
  await grants.pick('doc-delete');
  // Simulate a persisted orphan handle from an earlier session that was never activated.
  stored.set('doc-orphan', fakeDirectory({'old.png': PNG_BYTES}));

  await grants.remove('doc-delete');
  expect(grants.activeBinding('doc-delete')).toBeUndefined();
  expect(stored.has('doc-delete')).toBe(false);
  expect(grants.activeBinding('doc-live')).toBe('webdir:doc-live');

  const pruned = await grants.prune(['doc-live']);
  expect(pruned).toBe(1);
  expect([...stored.keys()]).toEqual(['doc-live']);
  expect(grants.activeBinding('doc-live')).toBe('webdir:doc-live');

  // Pruning when an active grant is no longer in liveDocumentIds clears both memory and storage.
  expect(await grants.prune([])).toBe(1);
  expect(grants.activeBinding('doc-live')).toBeUndefined();
  expect(stored.size).toBe(0);
});
