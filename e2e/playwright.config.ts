import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { SUPERUSER } from './support/backend'
import { API_ADDRESS, API_URL, WEB_PORT, WEB_URL } from './support/servers'

const isCI = !!process.env.CI

// Every run gets a fresh, empty database so tests are independent of local data.
// Stored in the environment so worker processes (which re-load this file) reuse it.
process.env.JUDGE26_E2E_DATA_DIR ??= mkdtempSync(join(tmpdir(), 'judge26-e2e-'))
const dataDir = process.env.JUDGE26_E2E_DATA_DIR

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  globalSetup: './support/backend.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  // All workers share one PocketBase (SQLite) whose list access rules are expensive; one worker
  // per core overloads it and turns waits into timeouts. Locally, half the cores.
  workers: isCI ? 1 : '50%',
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_URL,
    trace: 'on-first-retry',
    // The UI follows the browser language (docs/specifications/i18n.md); tests read English text.
    locale: 'en-US',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Judges use tablets (docs/archive/requirements-m0-m11.md, M5 usability criteria: 768 × 1024).
    {
      name: 'tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true },
    },
  ],
  webServer: [
    {
      // Creates the superuser used for seeding (support/backend.ts), then serves.
      command: `pnpm --filter @judge26/backend exec node scripts/pocketbase.mjs superuser upsert ${SUPERUSER.email} ${SUPERUSER.password} && pnpm --filter @judge26/backend serve:test`,
      url: `${API_URL}/api/health`,
      env: { PB_DATA_DIR: dataDir, PB_ENV: 'test', PB_HTTP: API_ADDRESS, APP_URL: WEB_URL },
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @judge26/web exec vite build --mode test && pnpm --filter @judge26/web exec vite preview --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      // Wins over apps/web/.env.test.
      env: { VITE_POCKETBASE_URL: API_URL },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
