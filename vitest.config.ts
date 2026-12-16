import path from 'node:path';
import {configDefaults, defineConfig} from 'vitest/config';

/**
 * **真实 IO 的文件清单** ✓：这些用例碰真实文件系统（临时目录 ✓、仓库内金样读写 ✓）。
 * 并行池下 IO 无协调 ⇒⇒ "必然出错，只是还没轮到" ⇒⇒ 只留**一个读写通道**：它们单独一个
 * `fileParallelism: false` 的项目 ⇒⇒ 请求入队串行（2026-12-16 ✓）；纯内存用例照旧并行 ✓。
 * **新增碰真实 IO 的用例进这份清单** ✓（属它管的是通道归属，不是测试内容 ✓）。
 */
const ioSerialFiles = [
  'tests/unit/build-freshness.test.ts',
  'tests/unit/check-native-isolation.test.ts',
  'tests/unit/desktop-artifacts.test.ts',
  'tests/unit/dev-log.test.ts',
  'tests/unit/engine-corpus.test.ts',
  'tests/unit/rust-sources.test.ts',
  'tests/unit/toolchain-gates.test.ts',
  'tests/unit/version-gate.test.ts',
  'tests/unit/windows-cross-check.test.ts',
];

export default defineConfig({
  resolve: {
    // **`@/` 仓库根锚点** ✓（import 约定 ✓）：与 vite.config.ts 同一映射 ✓。
    alias: {'@': path.resolve(import.meta.dirname, '.')},
  },
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          css: true,
          environment: 'jsdom',
          include: ['tests/unit/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...ioSerialFiles],
          testTimeout: 15000,
          // 引擎端口在测试里的装配点（与应用启动同一套，见 docs/design/engine-extraction-plan-2026-12-15.md §3）。
          setupFiles: ['tests/setup/engine-ports.ts'],
        },
      },
      {
        test: {
          name: 'unit-io',
          css: true,
          environment: 'jsdom',
          include: ioSerialFiles,
          // **这一个项目就是那条读写通道** ✓：文件间不并行 ⇒⇒ 先来先走、其余排队 ✓。
          fileParallelism: false,
          testTimeout: 15000,
          setupFiles: ['tests/setup/engine-ports.ts'],
        },
      },
    ],
  },
});
