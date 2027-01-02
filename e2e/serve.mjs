// Starts the built app on an empty throwaway database. The setup code below is for tests only.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const port = process.env.E2E_PORT || '8787';
const hash = createHash('sha256').update('TEST-ONLY-SETUP-CODE').digest('hex'), dir = mkdtempSync(join(tmpdir(), 'mis-e2e-'));
const p = spawn('npx', ['wrangler', 'dev', '--port', port, '--inspector-port', String(Number(port) + 1000), '--persist-to', dir, '--var', `SETUP_CODE_HASH:${hash}`], { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s)); p.on('exit', (c) => process.exit(c ?? 0));
