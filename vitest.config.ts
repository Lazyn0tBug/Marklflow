import path from 'node:path';
import {defineConfig} from 'vitest/config';
export default defineConfig({
  resolve: {
    // **`@/` 仓库根锚点** ✓（import 约定 ✓）：与 vite.config.ts 同一映射 ✓。
    alias: {'@': path.resolve(import.meta.dirname, '.')},
  },
  test: {
    css: true,
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    testTimeout: 15000,
    // 引擎端口在测试里的装配点（与应用启动同一套，见 docs/design/engine-extraction-plan-2026-12-15.md §3）。
    setupFiles: ['tests/setup/engine-ports.ts'],
  },
});
