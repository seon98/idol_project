import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  globalTeardown: './tests/cleanup.ts',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'uv run python frontend/tests/serve_backend.py',
      cwd: '..',
      url: 'http://127.0.0.1:8012/api/v1/health/db',
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'npm run dev -- --port 5174',
      url: 'http://127.0.0.1:5174',
      env: { STAGE_API_TARGET: 'http://127.0.0.1:8012' },
      reuseExistingServer: false,
    },
  ],
})
