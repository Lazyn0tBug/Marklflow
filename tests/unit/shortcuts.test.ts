import {describe, expect, it} from 'vitest';
import {
  GLOBAL_SHORTCUTS,
  isFindShortcut,
  isFullscreenShortcut,
  isQuitShortcut,
  isSaveShortcut,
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

  it('Ctrl+F 与 Cmd+F 是查找；Shift 按出的大写也认', () => {
    expect(isFindShortcut(key('f', {ctrl: true}))).toBe(true);
    expect(isFindShortcut(key('f', {meta: true}))).toBe(true);
    expect(isFindShortcut(key('F', {ctrl: true}))).toBe(true);
    expect(isFindShortcut(key('f'))).toBe(false);
    expect(isFindShortcut(key('s', {ctrl: true}))).toBe(false);
  });

  it('F11 是全屏：裸键即认，修饰键反而不认（与保存/查找不同族）', () => {
    expect(isFullscreenShortcut(key('F11'))).toBe(true);
    expect(isFullscreenShortcut(key('F11', {ctrl: true}))).toBe(false);
    expect(isFullscreenShortcut(key('f', {ctrl: true}))).toBe(false);
    expect(isFullscreenShortcut(key('F12'))).toBe(false);
  });
});

describe('enabled 行为表', () => {
  const entry = (id: string) => GLOBAL_SHORTCUTS.find((shortcut) => shortcut.id === id)!;

  it('save：导出模态开着不启用', () => {
    expect(entry('save').enabled({desktop: true, exportModalOpen: false, hasDocument: true})).toBe(
      true,
    );
    expect(entry('save').enabled({desktop: false, exportModalOpen: true, hasDocument: true})).toBe(
      false,
    );
  });

  it('quit：只认桌面端（Web 不拦，退出的语义不属于页面）', () => {
    expect(entry('quit').enabled({desktop: true, exportModalOpen: false, hasDocument: true})).toBe(
      true,
    );
    expect(entry('quit').enabled({desktop: false, exportModalOpen: false, hasDocument: true})).toBe(
      false,
    );
  });

  it('find：有打开的文档才行动（认领恒成立，空工作台不开查找条也不穿透）', () => {
    expect(entry('find').enabled({desktop: false, exportModalOpen: true, hasDocument: true})).toBe(
      true,
    );
    expect(entry('find').enabled({desktop: true, exportModalOpen: false, hasDocument: false})).toBe(
      false,
    );
  });

  it('fullscreen：恒启用', () => {
    expect(
      entry('fullscreen').enabled({desktop: false, exportModalOpen: true, hasDocument: false}),
    ).toBe(true);
  });
});

describe('注册表不变量', () => {
  it('INV-SHORT-1 同一"组合键 + 相位"只注册一次', () => {
    const seen = new Set<string>();
    for (const shortcut of GLOBAL_SHORTCUTS) {
      // 每条认领的组合键 = 谓词对样本键位的应答 ✓；指纹 = 相位 + 键名 + 修饰族 ✓ 重复即失败 ✓。
      const claimed = ['s', 'q', 'f', 'F11'].filter(
        (k) =>
          shortcut.matches(key(k)) ||
          shortcut.matches(key(k, {ctrl: true})) ||
          shortcut.matches(key(k, {meta: true})),
      );
      expect(claimed).toHaveLength(1);
      const fingerprint = `${shortcut.capture ? 'capture' : 'bubble'}:${claimed[0]}`;
      expect(seen.has(fingerprint)).toBe(false);
      seen.add(fingerprint);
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

  it('注册表覆盖四条：save、quit、find、fullscreen', () => {
    expect(GLOBAL_SHORTCUTS.map((shortcut) => shortcut.id).sort()).toEqual([
      'find',
      'fullscreen',
      'quit',
      'save',
    ]);
  });
});
