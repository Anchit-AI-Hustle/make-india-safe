// Runs the camera runner against a real network video stream and a real server on an empty throwaway database.
// The stream is e2e/fixtures/cattle-still.webm in a loop. No camera and no person's footage is involved.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const S = 'http://localhost:8787', wait = (ms) => new Promise((r) => setTimeout(r, ms)), started = [];
const run = (cmd, args, opts = {}) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], detached: true, ...opts }); started.push(p); return p; };
const until = async (what, seconds, f) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(1000)) { const v = await f().catch(() => null); if (v) { console.log(`ok  ${what}`); return v; } } throw new Error(`Not seen in ${seconds} s: ${what}`); };
let cookie = '';
const call = async (method, path, body) => { const r = await fetch(`${S}/api/v1${path}`, { method, headers: { 'x-mis': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`); return r.headers.get('content-type')?.includes('json') ? r.json() : r.arrayBuffer(); };

const camera = createServer((q, s) => { const f = spawn('ffmpeg', ['-v', 'error', '-re', '-stream_loop', '-1', '-i', 'e2e/fixtures/cattle-still.webm', '-c:v', 'mpeg2video', '-q:v', '4', '-f', 'mpegts', '-']); f.stdout.pipe(s); q.on('close', () => f.kill('SIGKILL')); s.on('close', () => f.kill('SIGKILL')); }).listen(9100, '127.0.0.1');
let code = 1;
try {
  run('node', ['e2e/serve.mjs'], { stdio: 'ignore' });
  await until('server is up', 60, async () => (await fetch(`${S}/api/v1/session`)).ok);
  await call('POST', '/setup', { code: 'TEST-ONLY-SETUP-CODE', name: 'Live Test', email: 'live@example.test', proof: createHash('sha256').update('live').digest('hex') });
  const org = await call('POST', '/organisations', { name: 'Test Control', kind: 'police', area: 'Test' });
  const cam = await call('POST', '/cameras', { orgId: org.id, name: 'Test stream', place: 'Test road', lat: 28.6, lon: 77.2, source: 'edge', owner: 'Test owner', lawfulBasis: 'Synthetic stream for an automated test', authorised: true, scene: { zones: [{ id: 'road', name: 'the road', kind: 'road', polygon: [[0, 0], [1, 0], [1, 1], [0, 1]] }] } });
  const { key } = await call('POST', `/cameras/${cam.id}/key`);
  const edge = run('npx', ['tsx', 'apps/edge/src/cli.ts', '--server', S], { env: { ...process.env, MIS_KEY: key, MIS_CAMERA_URL: 'http://user:not-a-secret@127.0.0.1:9100/live' } }); let out = '';
  edge.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
  await until('a live picture arrives', 90, async () => (await call('GET', `/cameras/${cam.id}/frame`)).byteLength > 5000);
  const first = await until('an incident is raised', 90, async () => (await call('GET', '/incidents')).items[0]);
  assert.equal(first.state, 'new', 'waits for a person to check it');
  await until('its still is saved', 30, async () => (await call('GET', `/incidents/${first.id}`)).evidence.length === 1);
  await wait(20_000); assert.equal((await call('GET', '/incidents')).total, 1, 'one continuing scene is one incident'); console.log('ok  no repeated incident after 20 more seconds');
  assert.ok(!out.includes('not-a-secret'), 'camera password never logged'); console.log('ok  camera password not in the log');
  await call('POST', `/cameras/${cam.id}/key`); await until('the runner stops when its key is replaced', 80, async () => edge.exitCode === 2);
  code = 0;
} catch (e) { console.error(e); } finally { camera.close(); camera.closeAllConnections(); for (const p of started) try { process.kill(-p.pid, 'SIGTERM'); } catch { /* already stopped */ } }
process.exit(code);
