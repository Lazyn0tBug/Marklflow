import {describe, expect, it} from 'vitest';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  appModules,
  assertReferencesResolve,
  fixtureSections,
  skipIsFailure,
  tomlSection,
} from '../../scripts/check-windows-com';

/**
 * 交叉检查夹具的**模块清单** ✓。
 *
 * **清单从应用 crate 根（`lib.rs`）推出来** ✓ ⇒⇒ 应用加一个模块 ⇒⇒
 * 夹具自动带上它 ✓ ⇒⇒ "应用加了、夹具没加"那种洞不会再有 ✓。
 *
 * **那种洞本机看不见** ✓（macOS 上没装 Windows 目标 ⇒⇒ 整个交叉检查跳过 ✓）
 * ⇒⇒ 所以**清单这件事在这里盯住** ✓ ⇒⇒ 任何平台都能验 ✓。
 */

/** 仓库根 ✓：测试从仓库根跑 ✓（与仓库里别的测试同一口径 ✓）。 */
const repo = process.cwd();

/** 应用 crate 根里声明的模块 ✓：**独立于脚本再读一遍** ✓ ⇒⇒ 两边对不上就是错 ✓。 */
function declaredModules(): string[] {
  const source = readFileSync(join(repo, 'src-tauri/src/lib.rs'), 'utf8')
    // **注释里的 `mod` 不算声明** ✓ ⇒⇒ 读的是声明 ✓。
    .replace(/\/\/.*$/gm, '');
  return [...source.matchAll(/\bmod\s+([a-z_][a-z0-9_]*)\s*;/g)].map((match) => match[1]!).sort();
}

describe('夹具的模块清单', () => {
  it('就是应用 crate 根声明的那批，一个不多一个不少', () => {
    expect(Object.keys(appModules(repo)).sort()).toEqual(declaredModules());
  });

  it('字节摘要在里面，它不是靠人记得写进去的', () => {
    // **这个洞就是这么来的** ✓：`a87c2c3` 加了 `hash.rs` ✓ ⇒⇒
    // 清单是手抄的 ⇒⇒ 抄漏了 ⇒⇒ 夹具编不过 ⇒⇒ 而本机看不见 ✓。
    expect(Object.keys(appModules(repo))).toContain('hash');
  });

  it('应用加一个模块，清单自动带上它', () => {
    // **用一份假 crate 来试** ✓ ⇒⇒ 这件事**在 macOS 上就能验** ✓ ⇒⇒
    // 不再靠"等 CI 红了才知道" ✓。
    const root = mkdtempSync(join(tmpdir(), 'mf-module-set-'));
    try {
      const crateRoot = join(root, 'src-tauri/src');
      mkdirSync(crateRoot, {recursive: true});
      writeFileSync(
        join(crateRoot, 'lib.rs'),
        ['mod alpha;', '#[cfg(target_os = "windows")]', 'mod beta;', 'mod gamma;'].join('\n'),
      );
      writeFileSync(join(crateRoot, 'alpha.rs'), '');
      writeFileSync(join(crateRoot, 'beta.rs'), '');
      writeFileSync(join(crateRoot, 'gamma.rs'), '');
      // **属性写在上一行也认得** ✓ ⇒⇒ 与应用里的写法一样 ✓。
      expect(Object.keys(appModules(root)).sort()).toEqual(['alpha', 'beta', 'gamma']);
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });

  it('声明了一个没有文件的模块，当场说出来', () => {
    const root = mkdtempSync(join(tmpdir(), 'mf-module-set-'));
    try {
      const crateRoot = join(root, 'src-tauri/src');
      mkdirSync(crateRoot, {recursive: true});
      writeFileSync(join(crateRoot, 'lib.rs'), 'mod ghost;');
      expect(() => appModules(root)).toThrow(/ghost/);
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });

  it('模块改成目录模块（x/mod.rs）时清单照样认得', () => {
    // **Rust 认两种落法** ✓：`x.rs` ✓ 与 `x/mod.rs` ✓ ⇒⇒ 清单也得认两种 ✓
    // ⇒⇒ **模块拆成目录时夹具不会当场报"文件不在"** ✓ ⇒⇒
    // **而少认一种的后果是夹具编不起来** ✓ ⇒⇒ 那时候报错就晚了 ✓。
    const root = mkdtempSync(join(tmpdir(), 'mf-module-set-'));
    try {
      const crateRoot = join(root, 'src-tauri/src');
      mkdirSync(join(crateRoot, 'delta'), {recursive: true});
      writeFileSync(join(crateRoot, 'lib.rs'), 'mod delta;');
      writeFileSync(join(crateRoot, 'delta/mod.rs'), 'mod inner;');
      writeFileSync(join(crateRoot, 'delta/inner.rs'), '');
      const modules = appModules(root);
      expect(Object.keys(modules)).toEqual(['delta']);
      expect(modules.delta).toBe(join(crateRoot, 'delta', 'mod.rs'));
    } finally {
      rmSync(root, {recursive: true, force: true});
    }
  });
});

describe('跨模块的引用', () => {
  it('引用的是应用的一个模块时没有问题', () => {
    expect(() =>
      assertReferencesResolve({
        files: 'crate::hash::sha256_hex(&[]);',
        hash: 'pub fn sha256_hex() {}',
      }),
    ).not.toThrow();
  });

  it('引用了 crate 根上的一个条目时会被认出来', () => {
    // **夹具的 crate 根上只有模块** ✓ ⇒⇒ 引用条目 ⇒⇒ 夹具给不出它 ⇒⇒
    // **当场说清** ✓ ⇒⇒ 不给一句编译器的天书 ✓。
    expect(() => assertReferencesResolve({files: 'crate::PlatformInfo::new()'})).toThrow(
      /PlatformInfo/,
    );
  });
});

/**
 * 交叉检查夹具的**依赖清单** ✓。
 *
 * **同一个坑的另一个面** ✓：模块清单曾经是人抄的 ✓（抄漏一个 ⇒⇒ 夹具编不过 ⇒⇒
 * 而本机看不见 ✓）⇒⇒ 改成从 `lib.rs` 推 ✓。**依赖清单是人抄的** ⇒⇒ 同一个下场 ✓：
 * 应用给日志基座加了 `tracing-appender` ✓，夹具的清单还停在旧版本 ✓ ⇒⇒ 夹具编不过 ✓。
 * ⇒⇒ 同一个修法 ✓：**从应用那份清单取** ✓ ⇒⇒ 抄漏的洞关上 ✓。
 */
const SAMPLE = `
[package]
name = "x"

[dependencies]
serde = { version = "1", features = ["derive"] }
toml = "0.8"

[target.'cfg(windows)'.dependencies]
windows = "=0.62.2"

[lints.clippy]
allow_attributes_without_reason = "warn"
`;

describe('夹具的依赖清单', () => {
  it('只取要的那一节的行', () => {
    expect(tomlSection(SAMPLE, 'dependencies')).toEqual([
      'serde = { version = "1", features = ["derive"] }',
      'toml = "0.8"',
    ]);
    expect(tomlSection(SAMPLE, "target.'cfg(windows)'.dependencies")).toEqual([
      'windows = "=0.62.2"',
    ]);
    expect(tomlSection(SAMPLE, 'lints.clippy')).toEqual([
      'allow_attributes_without_reason = "warn"',
    ]);
  });

  it('没有的那一节取出来是空的', () => {
    expect(tomlSection(SAMPLE, 'build-dependencies')).toEqual([]);
  });

  it('跨行的内联表算一行', () => {
    const spanning = `
[dependencies]
tracing-subscriber = { version = "0.3",
  default-features = false, features = ["fmt"] }
other = "1"
`;
    expect(tomlSection(spanning, 'dependencies')).toEqual([
      'tracing-subscriber = { version = "0.3", default-features = false, features = ["fmt"] }',
      'other = "1"',
    ]);
  });

  it('取的是应用那份清单，不是抄的一份', () => {
    // **清单与应用那份同一份** ✓ ⇒⇒ 应用加依赖，夹具自动跟上 ✓。
    const fixture = fixtureSections();
    const names = fixture.dependencies.map((line) => line.split('=')[0]?.trim());
    // **曾经漏掉的就是这个** ✓（应用给日志基座加的 ✓）。
    expect(names).toContain('tracing-appender');
    expect(names).toContain('serde');
    expect(names).toContain('tauri');
    // Windows 专属的那几个也在 ✓。
    expect(fixture.windowsDependencies.map((line) => line.split('=')[0]?.trim())).toContain(
      'webview2-com',
    );
    // **lint 策略也照抄** ✓ ⇒⇒ 夹具查的与应用查的是同一套 lint ✓。
    expect(fixture.lints.join('\n')).toContain('allow_attributes_without_reason');
  });
});

describe('缺件时是跳过还是失败', () => {
  it('CI 里不跳过：跳过就是恒绿', () => {
    // **这道门是 Windows 那半边唯一的编译证据** ✓ ⇒⇒ 跳过 ⇒⇒
    // 那个 job 可以在"一行 Windows 代码都没编过"的情况下是绿的 ✓ ⇒⇒
    // **一个恒绿的检查比没有检查更糟** ✓ ⇒⇒ ⇒④
    expect(skipIsFailure({CI: 'true'})).toBe(true);
    expect(skipIsFailure({CI: '1'})).toBe(true);
  });

  it('本机才跳过：macOS 上没装 Windows 目标不是代码问题', () => {
    expect(skipIsFailure({})).toBe(false);
    expect(skipIsFailure({CI: ''})).toBe(false);
    expect(skipIsFailure({CI: 'false'})).toBe(false);
  });
});
