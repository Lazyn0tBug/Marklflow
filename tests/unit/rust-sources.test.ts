import {describe, expect, it} from 'vitest';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readRustSources} from '../../scripts/rust-sources';

/**
 * **原生侧源码的读法** ✓：两个按源码解析的检查共用它 ✓。
 *
 * **它为什么值得一条用例** ✓ ⇒ ⇒ **它决定那两个检查能不能看见东西** ✓
 * ⇒ ⇒ **它读漏了 ⇒ ⇒ 那些检查静默放过** ✓ ⇒ ⇒ **不响着失败就不算门** ✓。
 */
describe('原生侧源码的读法', () => {
  it('递归读出所有 .rs 文件', () => {
    const root = mkdtempSync(join(tmpdir(), 'mf-rust-sources-'));
    try {
      const crateRoot = join(root, 'src-tauri/src');
      mkdirSync(join(crateRoot, 'files'), {recursive: true});
      mkdirSync(join(crateRoot, 'logging'), {recursive: true});
      writeFileSync(join(crateRoot, 'lib.rs'), '// crate 根上的');
      writeFileSync(join(crateRoot, 'files/mod.rs'), '// 文件通道的门面');
      writeFileSync(join(crateRoot, 'logging/web.rs'), '// 页面那一层');
      // **不是 Rust 的文件** ⇒ ⇒ 不该被读进来 ✓
      writeFileSync(join(crateRoot, 'notes.md'), '// 不是源码');
      const source = readRustSources(crateRoot);
      expect(source).toContain('crate 根上的');
      expect(source).toContain('文件通道的门面');
      expect(source).toContain('页面那一层');
      expect(source).not.toContain('不是源码');
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });

  it('一个源文件都没有就响着失败', () => {
    // **清单是空的 ⇒ ⇒ 那些检查什么也看不见** ✓ ⇒ ⇒ **不能让它们静默地绿着** ✓
    // ⇒ ⇒ **当场失败** ✓ ⇒ ⇒ 人一眼看见 ✓。
    const root = mkdtempSync(join(tmpdir(), 'mf-rust-sources-'));
    try {
      const crateRoot = join(root, 'src-tauri/src');
      mkdirSync(crateRoot, {recursive: true});
      expect(() => readRustSources(crateRoot)).toThrow();
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });

  it('目录不在就当场失败', () => {
    const root = mkdtempSync(join(tmpdir(), 'mf-rust-sources-'));
    try {
      expect(() => readRustSources(join(root, '没有这个目录'))).toThrow();
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });
});
