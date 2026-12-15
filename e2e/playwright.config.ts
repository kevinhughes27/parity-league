import { defineConfig } from '@playwright/test';

const port = 5174; // so it can run next to the dev server

// Set by scripts/e2e.ts when the dev server is running: the tests use it (and
// its dev league) instead of booting a production build of their own.
const devServer = !!process.env.E2E_DEV;

export default defineConfig({
  testDir: '.',
  // every test resets the same league so they run one at a time
  workers: 1,
  forbidOnly: !!process.env.CI,
  outputDir: 'results',
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'report' }]]
    : 'list',
  use: {
    baseURL: `http://localhost:${devServer ? 5173 : port}`,
    browserName: 'chromium',
    viewport: { width: 800, height: 900 },
    isMobile: true,
    trace: 'retain-on-failure',
  },
  // the production build, with in memory storage (see vite.config.ts).
  // scripts/e2e.ts runs the build itself (E2E_BUILT) so its output is visible
  webServer: devServer
    ? undefined
    : {
        command: process.env.E2E_BUILT
          ? `vite preview --port ${port} --strictPort`
          : `vite build && vite preview --port ${port} --strictPort`,
        cwd: '..',
        env: { E2E: '1' },
        url: `http://localhost:${port}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
