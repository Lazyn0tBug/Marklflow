import {defineConfig, devices} from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  reporter: [['list'], ['html', {open: 'never'}], ['./tests/e2e/flaky-reporter.ts']],
  timeout: 60000,
  workers: 1,
  // CI 上重试一次：重试才过的记为抖动（flaky-reporter 列进摘要与 test-results/flaky.json），
  // 不挡推送；本地不重试，失败就是失败。见 docs/ci.md §5.4。
  retries: process.env.CI ? 1 : 0,
  // The suite runs against dist/; a build older than the sources would test the previous code.
  globalSetup: './scripts/check-fresh-build.ts',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  // Keep Bun for builds; use Node HTTP servers to avoid Bun stream failures in Linux CI.
  webServer: [
    {
      command:
        'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort',
      url: 'http://127.0.0.1:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
    {
      command:
        'bun scripts/build-worker-probe.ts && node node_modules/vite/bin/vite.js preview --outDir test-results/worker-probe-dist --host 127.0.0.1 --port 4176 --strictPort',
      url: 'http://127.0.0.1:4176/tests/fixtures/architecture/worker-probe.html',
      reuseExistingServer: !process.env.CI,
      timeout: 60000,
    },
  ],
});
