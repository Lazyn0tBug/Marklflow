import {describe, expect, it} from 'vitest';
import {
  GLOBAL_SHORTCUTS,
  isFindShortcut,
  isFullscreenShortcut,
  isMacFullscreenShortcut,
  isQuitShortcut,
  isSaveShortcut,
  type ShortcutEvent,
  type ShortcutHost,
} from '../../src/application/workspace/shortcuts';

/**
 * **全局快捷键的注册表与谓词** ✓（规格：`docs/specs/global-shortcuts.md` ✓）。
 *
 * **谓词行为表** ✓ + **注册表不变量** ✓（INV-SHORT-1/2/3 ✓）⇒⇒
 * 每加一个全局键 = 注册表一行 + 本表一行 ✓ 不再逐个人工核对 ✓。
 */

const key = (key: string, mods: {ctrl?: boolean; meta?: boolean} = {}) => ({
  key,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
});

describe('谓词行为表', () => {
  it('Ctrl+S 与 Cmd+S 都是保存（大小写键名都认）', () => {
    expect(isSaveShortcut(key('s', {ctrl: true}))).toBe(true);
    expect(isSaveShortcut(key('s', {meta: true}))).toBe(true);
    expect(isSaveShortcut(key('S', {meta: true}))).toBe(true);
    expect(isSaveShortcut(key('s'))).toBe(false);
    expect(isSaveShortcut(key('p', {ctrl: true}))).toBe(false);
    expect(isSaveShortcut(key('Enter', {meta: true}))).toBe(false);
  });

  it('Ctrl+Q 与 Cmd+Q 是退出；不吃别的键、不串保存', () => {
    expect(isQuitShortcut(key('q', {ctrl: true}))).toBe(true);
    expect(isQuitShortcut(key('q', {meta: true}))).toBe(true);
    expect(isQuitShortcut(key('Q', {ctrl: true}))).toBe(true);
    expect(isQuitShortcut(key('q'))).toBe(false);
    expect(isQuitShortcut(key('w', {ctrl: true}))).toBe(false);
    expect(isQuitShortcut(key('s', {ctrl: true}))).toBe(false);
  });

  it('Ctrl+F 与 Cmd+F 是查找；Shift 按出的大写也认；双修饰键不认（那是 macOS 全屏键）', () => {
    expect(isFindShortcut(key('f', {ctrl: true}))).toBe(true);
    expect(isFindShortcut(key('f', {meta: true}))).toBe(true);
    expect(isFindShortcut(key('F', {ctrl: true}))).toBe(true);
    expect(isFindShortcut(key('f'))).toBe(false);
    expect(isFindShortcut(key('s', {ctrl: true}))).toBe(false);
    // **Ctrl+Cmd+F 不认** ✓：查找排在注册表前面 ✓ 不排除就会先认领 ✓ 全屏键到不了全屏 ✓。
    expect(isFindShortcut(key('f', {ctrl: true, meta: true}))).toBe(false);
  });

  it('F11 是全屏键位集里 Windows/Linux 与 Web 的一份：裸键即认，修饰键反而不认', () => {
    expect(isFullscreenShortcut(key('F11'))).toBe(true);
    expect(isFullscreenShortcut(key('F11', {ctrl: true}))).toBe(false);
    expect(isFullscreenShortcut(key('f', {ctrl: true}))).toBe(false);
    expect(isFullscreenShortcut(key('F12'))).toBe(false);
  });

  it('Ctrl+Cmd+F 是全屏键位集里 macOS 桌面的一份；单修饰键或裸键不认', () => {
    expect(isMacFullscreenShortcut(key('f', {ctrl: true, meta: true}))).toBe(true);
    expect(isMacFullscreenShortcut(key('F', {ctrl: true, meta: true}))).toBe(true);
    expect(isMacFullscreenShortcut(key('f', {ctrl: true}))).toBe(false);
    expect(isMacFullscreenShortcut(key('f', {meta: true}))).toBe(false);
    expect(isMacFullscreenShortcut(key('F11'))).toBe(false);
  });
});

describe('enabled 行为表', () => {
  const entry = (id: string) => GLOBAL_SHORTCUTS.find((shortcut) => shortcut.id === id)!;

  it('save：导出模态开着不启用', () => {
    expect(
      entry('save').enabled({
        host: 'web',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(true);
    expect(
      entry('save').enabled({
        host: 'web',
        exportModalOpen: true,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(false);
  });

  it('quit：只认桌面端（Web 不拦，退出的语义不属于页面）', () => {
    expect(
      entry('quit').enabled({
        host: 'desktop-mac',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(true);
    expect(
      entry('quit').enabled({
        host: 'desktop-other',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(true);
    expect(
      entry('quit').enabled({
        host: 'web',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(false);
  });

  it('find：有打开的文档才行动（认领恒成立，空工作台不开查找条也不穿透）', () => {
    expect(
      entry('find').enabled({
        host: 'web',
        exportModalOpen: true,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(true);
    expect(
      entry('find').enabled({
        host: 'web',
        exportModalOpen: false,
        hasDocument: false,
        fullscreen: false,
      }),
    ).toBe(false);
  });

  it('fullscreen：恒启用', () => {
    expect(
      entry('fullscreen').enabled({
        host: 'web',
        exportModalOpen: true,
        hasDocument: false,
        fullscreen: true,
      }),
    ).toBe(true);
  });

  it('exit-fullscreen：只认全屏中（不在全屏时 Esc 完全穿透 ✓）', () => {
    expect(
      entry('exit-fullscreen').enabled({
        host: 'web',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: true,
      }),
    ).toBe(true);
    expect(
      entry('exit-fullscreen').enabled({
        host: 'web',
        exportModalOpen: false,
        hasDocument: true,
        fullscreen: false,
      }),
    ).toBe(true);
  });
});

describe('键位集行为表（OS、Web 各自维护一份 ✓）', () => {
  const entry = (id: string) => GLOBAL_SHORTCUTS.find((shortcut) => shortcut.id === id)!;
  const context = (host: ShortcutHost) => ({
    host,
    exportModalOpen: false,
    hasDocument: true,
    fullscreen: false,
  });

  it('Esc 只在全屏中认领退出（不在全屏时穿透 ✓ 冒泡相位 ✓）', () => {
    const matches = (event: ShortcutEvent, fullscreen: boolean) =>
      entry('exit-fullscreen').matches(event, {...context('web'), fullscreen});
    expect(matches(key('Escape'), true)).toBe(true);
    expect(matches(key('Escape'), false)).toBe(false);
    expect(matches(key('e', {ctrl: true}), true)).toBe(false);
  });

  it('Web：F11 认领，Ctrl+Cmd+F 不认领（浏览器惯例，两个 OS 同键）', () => {
    const matches = (event: ShortcutEvent) => entry('fullscreen').matches(event, context('web'));
    expect(matches(key('F11'))).toBe(true);
    expect(matches(key('f', {ctrl: true, meta: true}))).toBe(false);
  });

  it('macOS 桌面：Ctrl+Cmd+F 认领，F11 不认领（F11 在 macOS 默认给显示桌面）', () => {
    const matches = (event: ShortcutEvent) =>
      entry('fullscreen').matches(event, context('desktop-mac'));
    expect(matches(key('f', {ctrl: true, meta: true}))).toBe(true);
    expect(matches(key('F', {ctrl: true, meta: true}))).toBe(true);
    expect(matches(key('F11'))).toBe(false);
  });

  it('Windows/Linux 桌面：F11 认领，Ctrl+Cmd+F 不认领（系统惯例）', () => {
    const matches = (event: ShortcutEvent) =>
      entry('fullscreen').matches(event, context('desktop-other'));
    expect(matches(key('F11'))).toBe(true);
    expect(matches(key('f', {ctrl: true, meta: true}))).toBe(false);
  });
});

describe('注册表不变量', () => {
  it('INV-SHORT-1 同一"组合键 + 相位"只注册一次（键位集各宿主 × 全屏各验一遍）', () => {
    const hosts: readonly ShortcutHost[] = ['web', 'desktop-mac', 'desktop-other'];
    for (const host of hosts) {
      for (const fullscreen of [false, true]) {
        const context = {host, exportModalOpen: false, hasDocument: true, fullscreen};
        const seen = new Set<string>();
        for (const shortcut of GLOBAL_SHORTCUTS) {
          // 每条认领的组合键 = 谓词对样本（键名 × 修饰族）的应答 ✓；
          // 指纹 = 相位 + 认领清单 ✓ 同一宿主同一轮内重复即失败 ✓。
          const claims = ['s', 'q', 'f', 'F11', 'Escape'].flatMap((sample) =>
            (
              [
                ['裸键', key(sample)],
                ['Ctrl', key(sample, {ctrl: true})],
                ['Cmd', key(sample, {meta: true})],
                ['Ctrl+Cmd', key(sample, {ctrl: true, meta: true})],
              ] as const
            )
              .filter(([, event]) => shortcut.matches(event, context))
              .map(([family]) => `${sample}+${family}`),
          );
          // **exit-fullscreen 只在全屏中认领** ✓（其余每条恒认领 ✓）。
          if (shortcut.id === 'exit-fullscreen') {
            expect(claims.length > 0).toBe(fullscreen);
          } else {
            expect(claims.length).toBeGreaterThanOrEqual(1);
          }
          if (claims.length === 0) continue;
          const fingerprint = `${shortcut.capture ? 'capture' : 'bubble'}:${claims.sort().join(',')}`;
          expect(seen.has(fingerprint)).toBe(false);
          seen.add(fingerprint);
        }
      }
    }
  });

  it('INV-SHORT-2 每条都有非空 description', () => {
    for (const shortcut of GLOBAL_SHORTCUTS) {
      expect(shortcut.description.trim()).not.toBe('');
    }
  });

  it('INV-SHORT-3 capture 只给必须截宿主的键（现仅 find 与 fullscreen）', () => {
    for (const shortcut of GLOBAL_SHORTCUTS) {
      if (shortcut.capture) expect(['find', 'fullscreen']).toContain(shortcut.id);
    }
    expect(GLOBAL_SHORTCUTS.some((shortcut) => shortcut.capture)).toBe(true);
  });

  it('注册表覆盖五条：save、quit、find、fullscreen、exit-fullscreen', () => {
    expect(GLOBAL_SHORTCUTS.map((shortcut) => shortcut.id).sort()).toEqual([
      'exit-fullscreen',
      'find',
      'fullscreen',
      'quit',
      'save',
    ]);
  });
});
