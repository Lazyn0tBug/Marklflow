import {readFile} from 'node:fs/promises';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {FileFailure} from '@/src/platform/fileFailure';
import {invokeNative} from '@/src/platform/tauri/invokeNative';

const native = vi.hoisted(() => ({
  isTauri: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => native);

describe('统一原生调用辅助（INV-LOG-4）', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    native.isTauri.mockReturnValue(true);
  });

  it('INV-LOG-4 透传 callId、映射 NativeFailure，且绝不额外发射重复 log_event 埋点', async () => {
    native.invoke.mockResolvedValueOnce('ok-value');
    const result = await invokeNative('read_native_text', {key: 'k-1'}, {decode: (v) => String(v)});
    expect(result).toBe('ok-value');
    expect(native.invoke).toHaveBeenCalledTimes(1);
    expect(native.invoke).toHaveBeenCalledWith(
      'read_native_text',
      expect.objectContaining({key: 'k-1', callId: expect.any(String)}),
    );
    expect(native.invoke.mock.calls.some(([cmd]) => cmd === 'log_event')).toBe(false);

    native.invoke.mockRejectedValueOnce({code: 'file-too-large', limitBytes: 1024});
    await expect(invokeNative('read_native_text', {key: 'k-1'})).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof FileFailure && err.code === 'file-too-large' && err.limitBytes === 1024,
    );

    native.isTauri.mockReturnValue(false);
    await expect(
      invokeNative('read_native_text', undefined, {unavailableMessage: '仅桌面可用'}),
    ).rejects.toThrow('仅桌面可用');
  });

  it('INV-LOG-4 files.ts 与 workspaceStore.ts 不再直接引入 tauriMessagePort 发重复 call_started/call_finished', async () => {
    const filesSource = await readFile('src/platform/tauri/files.ts', 'utf8');
    const workspaceSource = await readFile('src/platform/tauri/workspaceStore.ts', 'utf8');
    expect(filesSource).not.toContain('tauriMessagePort');
    expect(filesSource).not.toContain('call_started');
    expect(workspaceSource).not.toContain('tauriMessagePort');
    expect(workspaceSource).not.toContain('call_started');
  });
});
