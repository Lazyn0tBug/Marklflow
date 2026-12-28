/**
 * 一组改动的文件要跑哪些检查：推送前的钩子与 CI 用同一份判断。
 *
 * 静态与单元两档总是跑（便宜，且门禁扫的是整个仓库）；另外两块按路径决定：
 * - rust：原生侧（三个平台的 Rust job、Windows 打印链）；
 * - e2e：网页侧（生产构建与端到端）。
 *
 * 认不出的路径一律当作"全都跑"：漏跑比多跑贵。
 */

export interface ChangeAreas {
  readonly rust: boolean;
  readonly e2e: boolean;
  /** 每块为什么要跑（或为什么全跑），给人看的。 */
  readonly reasons: readonly string[];
}

type Rule = readonly [pattern: RegExp, areas: readonly ('rust' | 'e2e')[]];

/** 动了这些，什么都要跑（工作流、门的清单、依赖与行尾规则）。 */
const EVERYTHING: readonly RegExp[] = [
  /^\.github\//,
  /^package\.json$/,
  /^bun\.lock$/,
  /^\.gitattributes$/,
  /^scripts\/lanes\.ts$/,
  /^scripts\/run-lane\.ts$/,
  /^scripts\/ci-changes\.ts$/,
  /^scripts\/lib\/changes\.ts$/,
  /^conf\//,
];

/** 按路径归块；先匹配先算。 */
const RULES: readonly Rule[] = [
  [/^src-tauri\//, ['rust']],
  [/^rust-toolchain\.toml$/, ['rust']],
  [
    /^scripts\/(check-toolchain|check-frozen-inputs|check-windows-com|rust-sources|pdf-probe-[\w-]+)\.ts$/,
    ['rust'],
  ],
  [/^src\//, ['e2e']],
  [/^engine\//, ['e2e']],
  [/^public\//, ['e2e']],
  [/^tests\/e2e\//, ['e2e']],
  [/^tests\/fixtures\//, ['e2e']],
  [/^index\.html$/, ['e2e']],
  [/^(vite|playwright)\.config\.ts$/, ['e2e']],
  [/^tsconfig(\.base|\.worker|\.integration)?\.json$/, ['e2e']],
  [/^scripts\/(check-fresh-build|build-worker-probe)\.ts$/, ['e2e']],
];

/** 只影响静态与单元两档的路径（文档、单测、门禁脚本、编辑器与代理配置）。 */
const STATIC_ONLY: readonly RegExp[] = [
  /^docs\//,
  /^tests\/unit\//,
  /^scripts\//,
  /^\.claude\//,
  /^\.aistudio\//,
  /^\.githooks\//,
  /^[^/]+\.md$/,
  /^LICENSE$/,
  /^\.gitignore$/,
  /^\.env\.example$/,
  /^\.code-review-graphignore$/,
  /^\.ox(fmt|lint)rc\.json$/,
  /^vitest\.config\.ts$/,
  /^tsconfig\.tools\.json$/,
  /^metadata\.json$/,
];

/** 判断一组改动（仓库相对路径，正斜杠）。 */
export function classifyChanges(files: readonly string[]): ChangeAreas {
  let rust = false;
  let e2e = false;
  const reasons: string[] = [];
  for (const file of files) {
    if (EVERYTHING.some((pattern) => pattern.test(file))) {
      return {rust: true, e2e: true, reasons: [`${file} 影响所有检查，全部都跑`]};
    }
    const rule = RULES.find(([pattern]) => pattern.test(file));
    if (rule) {
      for (const area of rule[1]) {
        if (area === 'rust' && !rust) {
          rust = true;
          reasons.push(`rust：${file}`);
        }
        if (area === 'e2e' && !e2e) {
          e2e = true;
          reasons.push(`e2e：${file}`);
        }
      }
      continue;
    }
    if (STATIC_ONLY.some((pattern) => pattern.test(file))) continue;
    return {rust: true, e2e: true, reasons: [`${file} 认不出属于哪一块，全部都跑`]};
  }
  return {rust, e2e, reasons};
}

/** 要跑的 lane：静态与单元总跑；网页侧加构建与端到端，原生侧加 native 与 windows。 */
export function lanesFor(areas: ChangeAreas, options: {e2e: boolean}): string[] {
  const lanes = ['static', 'unit'];
  if (areas.e2e) lanes.push('build');
  if (areas.e2e && options.e2e) lanes.push('e2e');
  if (areas.rust) lanes.push('native', 'windows');
  return lanes;
}
