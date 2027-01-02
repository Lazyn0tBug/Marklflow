/**
 * 门的唯一清单：每条 lane 跑哪些步骤、按什么顺序，只写在这里。
 *
 * - 每个步骤都是 package.json 里的一条脚本，单独跑某一道门就 `bun run <脚本名>`。
 * - `scripts/run-lane.ts` 按这里的顺序逐个跑，失败不停，最后一起报（一次推送看全所有问题）。
 * - `scripts/check-gate-parity.ts` 拿这份清单对 package.json 与 CI 工作流。
 *
 * 加一道门：在 package.json 写脚本，再把脚本名放进下面某一组。没有放进任何一组、
 * 也不在 ON_DEMAND 里的 `check:*` 脚本会被对账门挡下（不会再有"写了门却没人跑"）。
 */

/** 类型检查：四套 tsconfig 与类型覆盖率。 */
export const TYPECHECK = [
  'typecheck:app',
  'typecheck:worker',
  'typecheck:tools',
  'typecheck:integration',
  'check:type-coverage',
] as const;

/** 排版：TS 侧、箭头写法、Rust 侧。`bun run format` 会把三者都改好。 */
export const FORMAT = ['format:check:ts', 'format:check:arrows', 'format:check:rust'] as const;

/** 静态门禁与 oxlint。 */
export const LINT = [
  'check:source',
  'check:contracts',
  'check:notify-surface',
  'check:native-failures',
  'check:sync-model',
  'check:boundaries',
  'check:character-operations',
  'check:native',
  'check:commands',
  'check:vocabulary',
  'check:export-artifacts',
  'check:palette',
  'check:buttons',
  'check:ui-theme-contract',
  'check:version',
  'check:css-knowledge',
  'check:layout-readings',
  'check:e2e-editor',
  'check:probe-ratchet',
  'check:workflow-gates',
  'check:gate-parity',
  'lint:oxlint',
] as const;

/** Rust：工具链、冻结输入、排版、两种 feature 形状的测试与 clippy。 */
export const NATIVE = [
  'check:toolchain',
  'check:frozen-inputs',
  'format:check:rust',
  'test:rust',
  'test:rust:all-features',
  'clippy:rust',
  'clippy:rust:all-features',
] as const;

/** 六条 lane，以及每条 lane 在 CI 上必须出现的平台。 */
export const LANES = {
  static: {
    steps: [...TYPECHECK, 'check:engine-package', ...FORMAT, ...LINT],
    platforms: ['ubuntu', 'windows'],
  },
  unit: {steps: ['test:unit'], platforms: ['ubuntu', 'windows']},
  build: {steps: ['build'], platforms: ['ubuntu']},
  e2e: {steps: ['test:e2e'], platforms: ['ubuntu', 'windows']},
  native: {steps: [...NATIVE], platforms: ['ubuntu', 'macos', 'windows']},
  windows: {steps: ['check:windows'], platforms: ['windows']},
} as const satisfies Record<string, {steps: readonly string[]; platforms: readonly string[]}>;

export type LaneName = keyof typeof LANES;

/** 只给本地用的分组（不是 lane，CI 不调）。 */
export const GROUPS = {
  typecheck: TYPECHECK,
  format: FORMAT,
  lint: LINT,
} as const satisfies Record<string, readonly string[]>;

/**
 * 聚合入口：一次跑几条 lane。顺序有依赖：端到端测的是生产构建，必须在构建之后（CI-2）。
 */
export const AGGREGATES = {
  check: ['static', 'unit', 'build'],
  'check:sync': ['static', 'unit', 'build'],
  'check:rust': ['native', 'windows'],
  // **最贵易碎的垫后** ✓（2027-01-02 ✓）：native/windows 便宜且确定 ✓
  // e2e（450s+ ✓）收尾 ✓——便宜的先见分晓 ✓；e2e 测生产构建仍在 build 之后（CI-2 ✓）。
  'check:full': ['static', 'unit', 'build', 'native', 'windows', 'e2e'],
} as const satisfies Record<string, readonly LaneName[]>;

/** 不进任何 lane、按需手动跑的 `check:*` 脚本。 */
export const ON_DEMAND = ['check:architecture-baseline', 'check:build-fresh'] as const;

/** 一个名字（lane、分组或聚合）展开成步骤（同一步只跑一次）；不认识的名字返回 null。 */
export function stepsOf(name: string): readonly string[] | null {
  if (name in LANES) return LANES[name as LaneName].steps;
  if (name in GROUPS) return GROUPS[name as keyof typeof GROUPS];
  if (name in AGGREGATES)
    return [
      ...new Set(AGGREGATES[name as keyof typeof AGGREGATES].flatMap((lane) => LANES[lane].steps)),
    ];
  return null;
}
