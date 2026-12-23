// @vitest-environment node
import {it, expect, vi, beforeEach} from 'vitest';

const mocks = vi.hoisted(() => ({
  selectNativeSave: vi.fn(),
  printNativePdf: vi.fn(),
  writeNativeZipManifest: vi.fn(),
  readRuntimePrefs: vi.fn(),
}));
vi.mock('@/src/platform/tauri/files', () => ({
  selectNativeSave: mocks.selectNativeSave,
  printNativePdf: mocks.printNativePdf,
  writeNativeZipManifest: mocks.writeNativeZipManifest,
}));
vi.mock('@/src/platform/tauri/runtime', () => ({
  readRuntimePrefs: mocks.readRuntimePrefs,
}));

import {deliverArchiveNative, deliverPdfNative} from '@/src/platform/tauri/exportService';
import {resolveExportRoot} from '@/src/platform/exportRoot';

const target = (key: string, release: () => Promise<void>) => ({
  key,
  async save() {
    return 'saved' as const;
  },
  release,
});
const file = {name: 'a.pdf', baseName: 'a', extension: '.pdf', mime: 'application/pdf'};
const zipFile = {
  name: 'bundle.zip',
  baseName: 'bundle',
  extension: '.zip',
  mime: 'application/zip',
};

beforeEach(() => {
  mocks.selectNativeSave.mockReset();
  mocks.printNativePdf.mockReset();
  mocks.writeNativeZipManifest.mockReset();
  mocks.readRuntimePrefs.mockReset();
});

it('a cancelled target writes nothing and reports the cancel', async () => {
  mocks.selectNativeSave.mockResolvedValue(undefined);
  expect(await deliverPdfNative('<html>x</html>', file)).toBe('cancelled');
  expect(mocks.printNativePdf).not.toHaveBeenCalled();
});

it('a saved target reports saved and releases the grant', async () => {
  const release = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValue(target('k1', release));
  mocks.printNativePdf.mockResolvedValue('saved');
  expect(await deliverPdfNative('<html>x</html>', file)).toBe('saved');
  expect(mocks.selectNativeSave).toHaveBeenCalledExactlyOnceWith('a.pdf');
  expect(release).toHaveBeenCalledOnce();
});

it('a commit that did not happen is a failure and still releases the grant', async () => {
  const release = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValue(target('k2', release));
  mocks.printNativePdf.mockResolvedValue('not-committed');
  expect(await deliverPdfNative('<html>x</html>', file)).toBe('failed');
  expect(release).toHaveBeenCalledOnce();
});

it('a print that throws is a failure and still releases the grant', async () => {
  const release = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValue(target('k3', release));
  mocks.printNativePdf.mockRejectedValue(new Error('print failed'));
  expect(await deliverPdfNative('<html>x</html>', file)).toBe('failed');
  expect(release).toHaveBeenCalledOnce();
});

it('INV-PAPER-2 hands the chosen paper to the native print', async () => {
  // **那张纸要过去** ⇒⇒ 原生侧才知道该把页面设成多大 ✓ ⇒⇒⇒④
  const release = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValue(target('k4', release));
  mocks.printNativePdf.mockResolvedValue('saved');
  expect(await deliverPdfNative('<html>x</html>', file, 'A3')).toBe('saved');
  expect(mocks.printNativePdf).toHaveBeenCalledExactlyOnceWith('k4', '<html>x</html>', 'A3');
  // **没给就是默认那张** ⇒⇒ 旧的调用方照样能打 ✓ ⇒⇒⇒④
  mocks.printNativePdf.mockClear();
  expect(await deliverPdfNative('<html>x</html>', file)).toBe('saved');
  expect(mocks.printNativePdf).toHaveBeenCalledExactlyOnceWith('k4', '<html>x</html>', 'A4');
});

it('deliverArchiveNative cancels cleanly, writes via native manifest, and always releases the grant', async () => {
  const entries = [{archivePath: 'document.md', source: {kind: 'utf8' as const, text: '# Hi'}}];
  mocks.selectNativeSave.mockResolvedValueOnce(undefined);
  expect(await deliverArchiveNative(entries, zipFile)).toBe('cancelled');
  expect(mocks.writeNativeZipManifest).not.toHaveBeenCalled();

  const releaseOk = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValueOnce(target('k-zip-1', releaseOk));
  mocks.writeNativeZipManifest.mockResolvedValueOnce(128);
  expect(await deliverArchiveNative(entries, zipFile)).toBe('saved');
  expect(mocks.writeNativeZipManifest).toHaveBeenCalledExactlyOnceWith('k-zip-1', entries);
  expect(releaseOk).toHaveBeenCalledOnce();

  const releaseErr = vi.fn(async () => {});
  mocks.selectNativeSave.mockResolvedValueOnce(target('k-zip-2', releaseErr));
  mocks.writeNativeZipManifest.mockRejectedValueOnce(new Error('disk full'));
  await expect(deliverArchiveNative(entries, zipFile)).rejects.toThrow('disk full');
  expect(releaseErr).toHaveBeenCalledOnce();
});

it('the root comes from the configuration and never falls back to the web root', async () => {
  mocks.readRuntimePrefs.mockResolvedValue({exportRoot: 'native', nativePdfAvailable: true});
  expect(await resolveExportRoot()).toMatchObject({root: 'native', nativePdfAvailable: true});
  mocks.readRuntimePrefs.mockResolvedValue({exportRoot: 'native', nativePdfAvailable: false});
  const choice = await resolveExportRoot();
  // 平台没有静默 PDF 而配置选了它 ⇒ **不改走 Web** ✓（回落就是降级 ✓）。
  expect(choice.root).toBe('native');
  expect(choice.blockedReason).toBeTruthy();
  mocks.readRuntimePrefs.mockResolvedValue({exportRoot: 'web', nativePdfAvailable: true});
  expect(await resolveExportRoot()).toMatchObject({root: 'web'});
  mocks.readRuntimePrefs.mockResolvedValue(undefined);
  expect(await resolveExportRoot()).toMatchObject({root: 'web'});
});
