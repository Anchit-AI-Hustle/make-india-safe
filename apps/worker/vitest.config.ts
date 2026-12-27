import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [cloudflareTest({ main: './src/index.ts', miniflare: { compatibilityDate: '2026-12-17', compatibilityFlags: ['nodejs_compat'], durableObjects: { CORE: { className: 'Core', useSQLite: true } }, bindings: { SETUP_CODE_HASH: createHash('sha256').update('test-setup-code').digest('hex') } } })],
  test: { include: ['test/**/*.test.ts'] },
});
