// @vitest-environment node
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';

/**
 * **版本门** ✓：版本号散在几个地方 ⇒ ⇒ 漂了没人知道 ⇒ ⇒ 产物名与应用自报的版本
 * 对不上 ⇒ ⇒ 而那两样是**各自**从不同地方取的 ⇒ ⇒ ⇒⇒ 所以要有人比对 ✓。
 *
 * **三件事** ✓：
 *
 * 1. **几处版本必须相等** ✓ ⇒ ⇒ `package.json` ✓、`src-tauri/Cargo.toml` ✓、
 *    `src-tauri/tauri.conf.json` ✓、`src-tauri/Cargo.lock` 的根包 ✓
 *    ⇒ ⇒ 少改一处 ⇒ ⇒ 应用报一个版本、产物名带另一个 ⇒ ⇒ ⇒⇒ 这里就红 ✓。
 * 2. **MSI 的预约束** ✓ ⇒ ⇒ 见下面那条规则 ✓。
 * 3. **CHANGELOG 要有当前版本的那一节** ✓ ⇒ ⇒ "记了产品变更"不能靠自觉 ✓。
 *
 * **这条门会红** ✓ ⇒ ⇒ 单测构造不一致的状态并断言它红 ✓
 * （[tests/unit/version-gate.test.ts](../../tests/unit/version-gate.test.ts) ✓）。
 */

/** 仓库根 ✓。 */
const repo = process.cwd();

/** 版本在这几个地方各写了一遍 ✓。 */
export const versionSites = [
  {label: 'package.json', read: (root: string) => json(root).version},
  {
    label: 'src-tauri/Cargo.toml',
    read: (root: string) =>
      /^\s*version\s*=\s*"([^"]+)"/m.exec(read(root, 'src-tauri/Cargo.toml'))?.[1],
  },
  {
    label: 'src-tauri/tauri.conf.json',
    read: (root: string) => json(root, 'src-tauri/tauri.conf.json').version,
  },
  {
    label: 'src-tauri/Cargo.lock',
    read: (root: string) =>
      /name\s*=\s*"markflow"\s*\nversion\s*=\s*"([^"]+)"/.exec(
        read(root, 'src-tauri/Cargo.lock'),
      )?.[1],
  },
] as const;

function read(root: string, relative: string): string {
  return readFileSync(join(root, relative), 'utf8');
}

function json(root: string, relative?: string): {version?: string} {
  const text = relative ? read(root, relative) : read(root, 'package.json');
  return JSON.parse(text) as {version?: string};
}

/**
 * **MSI 的预约束** ✓。
 *
 * **Windows Installer 的 `ProductVersion` 是四段数字** ✓（major.minor.patch.第四段 ✓）
 * ⇒ ⇒ tauri 把**预发布号塞进第四段** ⇒ ⇒ 所以那第四段**必须是纯数字且 ≤ 65535** ✓
 * ⇒ ⇒ `0.9.9-pre1` 打不出 MSI ✓（预发布标识 `pre1` 不是数字 ✓）⇒ ⇒
 * `0.9.9-1` 可以 ✓ ⇒ ⇒ 没有预发布号当然也可以 ✓。
 *
 * **为什么这条要在推 tag 之前就查** ✓：它只在**打包那一刻**才暴露 ⇒ ⇒
 * 而打包要等三个平台的 runner ⇒ ⇒ 一次失败要等很久 ⇒ ⇒ ⇒⇒ 而它**推 tag 之前
 * 就能看出来** ✓ ⇒ ⇒ 所以它在这条门里 ✓。
 *
 * **NSIS 没有这条约束** ✓（它只用 major.minor.patch ✓）⇒ ⇒ 但 Windows 的交付物
 * 包含 MSI ⇒ ⇒ ⇒⇒ 所以约束落在**版本号**上，而不是落在"哪个 bundler"上 ✓。
 */
export const MSI_MAX_BUILD_NUMBER = 65535;

/**
 * 解析预发布标识 ⇒ ⇒ 给出 MSI 能不能接受 ✓。
 *
 * **返回 null 表示没有预发布号** ✓（那就没有约束 ✓ ⇒ ⇒ MSI 用原样的版本号 ✓）。
 */
export function msiVersionProblem(version: string): string | null {
  const match = /^\d+\.\d+\.\d+(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/.exec(version);
  if (!match) {
    return `版本号 ${version} 不是合法的 semver（major.minor.patch[-预发布][+构建元数据]）`;
  }
  const pre = match[1];
  const build = match[2];
  if (pre !== undefined) {
    const numeric = /^\d+$/.test(pre);
    if (!numeric) {
      return (
        `版本号 ${version} 的预发布标识 "${pre}" 不是纯数字 ⇒ ⇒ ` +
        `MSI 的 ProductVersion 是四段数字（major.minor.patch.第四段）⇒ ⇒ ` +
        `tauri 把预发布号放进第四段 ⇒ ⇒ 它必须是纯数字且 ≤ ${MSI_MAX_BUILD_NUMBER} ⇒ ⇒ ` +
        `这个版本打不出 MSI ⇒ ⇒ 改成 "0.9.9-1" 这样的数字预发布号，或去掉预发布号`
      );
    }
    if (Number(pre) > MSI_MAX_BUILD_NUMBER) {
      return (
        `版本号 ${version} 的预发布号 ${pre} 大于 ${MSI_MAX_BUILD_NUMBER} ⇒ ⇒ ` +
        `MSI 的第四段装不下 ⇒ ⇒ 打不出 MSI`
      );
    }
  }
  if (build !== undefined && !/^\d+$/.test(build)) {
    return (
      `版本号 ${version} 的构建元数据 "${build}" 不是纯数字 ⇒ ⇒ ` +
      `MSI 的第四段必须是数字 ⇒ ⇒ 打不出 MSI`
    );
  }
  return null;
}

/** CHANGELOG 里有没有当前版本那一节 ✓。 */
export function changelogSectionMissing(changelog: string, version: string): boolean {
  return !new RegExp(`^## \\[${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'm').test(
    changelog,
  );
}

/**
 * 查一遍 ⇒ ⇒ 有问题就抛 ⇒ ⇒ 抛了就是退出码非零 ✓。
 *
 * **不适用的时候说清楚** ✓ ⇒ ⇒ 别的分支（只有网页侧 ✓）没有原生侧 ⇒ ⇒
 * 那这条门在那边没有对象 ⇒ ⇒ ⇒⇒ **明说并放过** ✓ ⇒ ⇒ 不静默跳过
 * （[故障档案](../ci-incidents.md) 的元规则 1 ✓）。
 */
export function checkVersion(root: string = repo): void {
  if (!existsSync(join(root, 'src-tauri/Cargo.toml'))) {
    console.log('版本门：不适用（本分支没有原生侧 ⇒ ⇒ 没有版本要校）');
    return;
  }
  const versions = versionSites.map((site) => ({label: site.label, value: site.read(root)}));
  const missing = versions.filter((entry) => !entry.value);
  if (missing.length > 0) {
    throw new Error(
      `这些地方读不到版本号：${missing.map((entry) => entry.label).join('、')} ⇒ ⇒ 校不了`,
    );
  }
  const distinct = [...new Set(versions.map((entry) => entry.value))];
  if (distinct.length > 1) {
    throw new Error(
      `版本号在几个地方对不上 ⇒ ⇒ 应用自报一个、产物名带另一个 ⇒ ⇒\n` +
        versions.map((entry) => `  ${entry.label}: ${entry.value}`).join('\n'),
    );
  }
  const version = distinct[0] as string;
  const problem = msiVersionProblem(version);
  if (problem) {
    throw new Error(`版本号不满足 MSI 的预约束 ⇒ ⇒\n  ${problem}`);
  }
  const changelog = read(root, 'CHANGELOG.md');
  if (changelogSectionMissing(changelog, version)) {
    throw new Error(
      `CHANGELOG 里没有当前版本 ${version} 那一节（## [${version}]）⇒ ⇒ ` +
        `记了产品变更这件事不能靠自觉`,
    );
  }
  console.log(
    `版本门：${version} ✓（${versions.length} 处一致 ✓、MSI 预约束 ✓、CHANGELOG 有那一节 ✓）`,
  );
}

if (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test') {
  try {
    checkVersion();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
