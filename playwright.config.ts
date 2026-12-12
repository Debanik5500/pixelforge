import { defineConfig, devices } from '@playwright/test';

// The e2e suite runs against the production build served by `vite preview` on port 5203.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'playwright-results',
  use: {
    baseURL: 'http://localhost:5203',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 860 },
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:5203',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
