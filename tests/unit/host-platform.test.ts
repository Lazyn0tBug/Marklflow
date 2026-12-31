import {readFile} from 'node:fs/promises';
import {describe, expect, it, vi} from 'vitest';
import {checkModuleSource} from '../../scripts/check-module-boundaries';
import {resolveHostCapabilities} from '../../src/application/workspace/hostCapabilities';
import {DocumentFileContexts} from '../../src/application/workspace/documentFileContext';
import type {DiskPorts} from '../../src/application/workspace/diskPorts';
import {createHostPlatform} from '../../src/platform/host';
import {DirectoryGrants} from '../../src/platform/web/directoryGrants';

describe('S4 宿主能力抽象与模块边界', () => {
  it('resolveHostCapabilities 在桌面端开启本地写回与原生打开/拖放，关闭 Web 目录授权', () => {
    expect(
      resolveHostCapabilities({
        desktop: true,
        directoryGrantPickerAvailable: true,
      }),
    ).toEqual({
      supportsDiskWriteBack: true,
      supportsNativeOpen: true,
      supportsNativeDrop: true,
      supportsDirectoryGrants: false,
      supportsDirectoryDrop: false,
      canPickDirectoryGrant: false,
      supportsTrash: true,
    });
  });

  it('resolveHostCapabilities 在 Web 端按选择器可用性决定 canPickDirectoryGrant', () => {
    expect(
      resolveHostCapabilities({
        desktop: false,
        directoryGrantPickerAvailable: true,
      }),
    ).toEqual({
      supportsDiskWriteBack: false,
      supportsNativeOpen: false,
      supportsNativeDrop: false,
      supportsDirectoryGrants: true,
      supportsDirectoryDrop: true,
      canPickDirectoryGrant: true,
      supportsTrash: false,
    });

    expect(
      resolveHostCapabilities({
        desktop: false,
        directoryGrantPickerAvailable: false,
      }),
    ).toEqual({
      supportsDiskWriteBack: false,
      supportsNativeOpen: false,
      supportsNativeDrop: false,
      supportsDirectoryGrants: true,
      supportsDirectoryDrop: true,
      canPickDirectoryGrant: false,
      supportsTrash: false,
    });
  });

  it('INV-LOG-1 HostPlatform 与 HostCapabilities 不暴露任何日志目录路径或打开端口', () => {
    const caps = resolveHostCapabilities({desktop: true, directoryGrantPickerAvailable: true});
    expect('supportsLogDirectory' in caps).toBe(false);
    const host = createHostPlatform({detectDesktop: async () => true});
    expect('logDirectory' in host).toBe(false);
  });

  it('createHostPlatform 按调用时运行形态路由磁盘端口与能力，并代理平台原语', async () => {
    const webDisk = {kind: 'web'} as unknown as DiskPorts;
    const nativeDisk = {kind: 'native'} as unknown as DiskPorts;
    const grants = new DirectoryGrants(async () => undefined, true);
    const restoreSpy = vi.spyOn(grants, 'restore').mockResolvedValue(undefined);
    const removeSpy = vi.spyOn(grants, 'remove').mockResolvedValue(undefined);
    const pruneSpy = vi.spyOn(grants, 'prune').mockResolvedValue(2);
    const pickSpy = vi.spyOn(grants, 'pick').mockResolvedValue(true);
    const adoptDirectory = vi.fn(async () => true);
    const selectNativeOpen = vi.fn(async () => undefined);
    const unlisten = vi.fn();
    const listenNativeDrop = vi.fn(async () => unlisten);
    const releaseNativeFile = vi.fn(async () => undefined);
    const bindings = {
      persist: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
      restore: vi.fn(async () => []),
    };

    const host = createHostPlatform({
      detectDesktop: async () => true,
      webDisk,
      nativeDisk,
      directoryGrants: grants,
      adoptDirectory,
      selectNativeOpen,
      listenNativeDrop,
      releaseNativeFile,
      bindings,
    });

    expect(await host.detectDesktop()).toBe(true);
    expect(host.diskPorts(false)).toBe(webDisk);
    expect(host.diskPorts(true)).toBe(nativeDisk);
    expect(host.capabilities(false).canPickDirectoryGrant).toBe(true);
    expect(host.capabilities(true).supportsDiskWriteBack).toBe(true);
    expect(host.capabilities(true).canPickDirectoryGrant).toBe(false);

    await host.restoreDirectoryGrants();
    expect(restoreSpy).toHaveBeenCalledTimes(1);

    await host.removeDirectoryGrant('doc-1');
    expect(removeSpy).toHaveBeenCalledWith('doc-1');

    expect(await host.pruneDirectoryGrants(['doc-1'])).toBe(2);
    expect(pruneSpy).toHaveBeenCalledWith(['doc-1']);

    expect(await host.pickDirectoryGrant('doc-1')).toBe(true);
    expect(pickSpy).toHaveBeenCalledWith('doc-1');

    const fakeDrop = {preventDefault: vi.fn()};
    expect(await host.adoptDroppedDirectory(fakeDrop, 'doc-1')).toBe(true);
    expect(adoptDirectory).toHaveBeenCalledWith(fakeDrop, grants, 'doc-1');

    await host.selectNativeOpen();
    expect(selectNativeOpen).toHaveBeenCalledTimes(1);

    const stop = await host.listenNativeDrop(() => {});
    expect(listenNativeDrop).toHaveBeenCalledTimes(1);
    stop();
    expect(unlisten).toHaveBeenCalledTimes(1);

    await host.releaseNativeFile('key-1');
    expect(releaseNativeFile).toHaveBeenCalledWith('key-1');

    await host.bindings.persist({
      key: 'key-1',
      documentId: 'doc-1',
      sourceFormat: 'markdown',
      lastSyncedRevision: 2,
    });
    expect(bindings.persist).toHaveBeenCalledWith({
      key: 'key-1',
      documentId: 'doc-1',
      sourceFormat: 'markdown',
      lastSyncedRevision: 2,
    });
    await host.bindings.remove('doc-1');
    expect(bindings.remove).toHaveBeenCalledWith('doc-1');
    expect(await host.bindings.restore(['doc-1'], true)).toEqual([]);
    expect(bindings.restore).toHaveBeenCalledWith(['doc-1'], true);

    const contexts = new DocumentFileContexts();
    const sets = host.createResourceSets(contexts);
    expect(sets.for('doc-1')).toBe(sets.for('doc-1'));
  });

  it('hostCapabilities 纯模块与 App / 命令层边界门禁成立', async () => {
    const pureFile = 'src/application/workspace/hostCapabilities.ts';
    const pureSource = await readFile(pureFile, 'utf8');
    expect(checkModuleSource(pureFile, pureSource)).toEqual([]);

    // App.tsx 可消费统一宿主平台入口
    expect(
      checkModuleSource(
        'src/App.tsx',
        "import {createHostPlatform} from '@/src/platform/host';\nexport const h = createHostPlatform;",
      ),
    ).toEqual([]);

    // App.tsx 不得直连 Tauri 适配或具体 Web 宿主适配
    expect(
      checkModuleSource(
        'src/App.tsx',
        "import {nativeDiskPorts} from '@/src/platform/tauri/filePorts';",
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/App.tsx',
        "import {webDiskPorts} from '@/src/platform/web/filePorts';",
      ),
    ).not.toEqual([]);
    expect(
      checkModuleSource(
        'src/App.tsx',
        "import {createDirectoryGrants} from '@/src/platform/web/directoryGrants';",
      ),
    ).not.toEqual([]);

    // 命令层不得直判 startup.desktop
    expect(
      checkModuleSource(
        'src/application/commands/writeBackCommands.ts',
        'export const check = (s: {startup: {desktop: boolean}}) => s.startup.desktop;',
      ),
    ).not.toEqual([]);
  });
});
