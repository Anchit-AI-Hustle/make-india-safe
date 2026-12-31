import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
const local = '/opt/pw-browsers/chromium';
const port = process.env['E2E_PORT'] ?? '8787';
const baseURL = `http://localhost:${port}`;
// Runs against the real Worker and database in Wrangler's local runtime, with a new empty database each time.
export default defineConfig({
  testDir: 'e2e', timeout: 240_000, workers: 1, fullyParallel: false, retries: 0, reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure', launchOptions: existsSync(local) ? { executablePath: local } : {} },
  webServer: { command: 'node e2e/serve.mjs', url: `${baseURL}/api/v1/health`, timeout: 120_000, reuseExistingServer: false, env: { ...process.env, E2E_PORT: port } },
});
