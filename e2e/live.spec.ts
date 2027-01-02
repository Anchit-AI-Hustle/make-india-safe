// The reporting loop with a live camera and a control room, which the made-up feed never reaches. The server here is a stand-in that
// follows the real one's rules for states and versions, so each test can choose the moment at which something goes wrong.
import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';

const HOST = 'https://loop.test';
let code = '';
test.beforeAll(async () => { code = (await build({ stdin: { contents: "import { reporting, useReporting } from './reporting.ts'; globalThis.rep = reporting;", resolveDir: 'apps/web/src', loader: 'ts' }, bundle: true, format: 'esm', write: false, logLevel: 'error' })).outputFiles[0]!.text; });

interface Fake { state: string; version: number; severity: string; made: number; signals: string[]; logStatus: number; before: (path: string) => Promise<void> }
async function open(page: Page, signedIn = true, fake: Fake = { state: 'none', version: 0, severity: '', made: 0, signals: [], logStatus: 200, before: async () => {} }) {
  await page.route(`${HOST}/**`, async (r) => {
    const path = new URL(r.request().url()).pathname.replace('/api/v1', ''), post = r.request().method() === 'POST', b = post ? r.request().postDataJSON() : null, json = (o: unknown, status = 200) => r.fulfill({ status, json: o });
    if (path === '/loop.js') return r.fulfill({ contentType: 'text/javascript', body: code }); if (path === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Loop</title><script type="module" src="/loop.js"></script>' });
    if (path === '/public') return json({ connected: signedIn }); if (path === '/session') return json({ signedIn }); if (path === '/me') return json({ user: { id: 'u1', name: 'Test Operator', role: 'operator' } });
    if (path === '/reporting/log') return fake.logStatus === 200 ? json({ saved: b.entries.at(-1).seq }) : json({ error: 'refused' }, fake.logStatus);
    if (path === '/spoc/cases' && !post) return json({ cases: fake.made ? [{ id: 'SPOC-1', state: fake.state, stateVersion: fake.version, severity: fake.severity }] : [] });
    if (path === '/spoc/cases') { Object.assign(fake, { state: 'pending_spoc', version: 1, severity: b.severity, made: fake.made + 1 }); return json({ id: 'SPOC-1', stateVersion: 1 }, 201); }
    if (!path.startsWith('/spoc/cases/')) return json({}, 404); if (b.stateVersion !== fake.version) return json({ error: 'State version conflict.' }, 409);
    if (path.endsWith('/signal')) { fake.signals.push(b.severity); if (fake.state === 'approved' && !(b.severity === 'CRITICAL' && fake.severity !== 'CRITICAL')) return json({ stateVersion: fake.version }); fake.state = 'pending_spoc'; fake.severity = b.severity; }
    if (path.endsWith('/decide')) fake.state = b.decision; if (path.endsWith('/publish')) fake.state = 'published'; const stateVersion = ++fake.version; await fake.before(path); return json({ stateVersion });
  });
  await page.goto(HOST); await page.waitForFunction(() => 'rep' in globalThis); await page.evaluate(() => (globalThis as any).rep.start()); return fake;
}
/** Feeds the loop twice a second, as the camera page does. */
const camera = (page: Page, level: 'calm' | 'mild' | 'bad') => page.evaluate((l) => {
  const g = globalThis as any; g.level = l; if (g.feeding) return;
  const once = () => { const t = Date.now(), base = { timestamp_ms: t, width: 1280, height: 720, fps: 25, illumination_lux: 400, homography_calibrated: true }, bad = g.level === 'bad'; g.rep.live([
    { ...base, frame_id: `a${t}`, camera: 'cam_user_facing', distance_m: 1.5, pose: { slump_ratio: g.level === 'calm' ? 0.1 : 0.85, fall_velocity: 0.05, aggression_kinematics: 0.05, keypoint_conf: 0.92 } },
    { ...base, frame_id: `b${t}`, camera: 'cam_front_facing', distance_m: 15, vehicle: { lateral_weave_m: bad ? 0.9 : 0, lane_drift_ratio: bad ? 0.5 : 0, stop_line_crossed_red: false, wrong_way: bad }, perimeter: { zone_breach: bad, dwell_s: 10, density_per_m2: 0.8, density_divergence: 0.1, abandoned_object_s: bad ? 90 : 0 } }], undefined); };
  once(); g.feeding = setInterval(once, 500);
}, level);
const alert = (page: Page) => page.evaluate(() => (globalThis as any).rep.export().alerts.find((a: any) => a.source === 'live'));
const act = (page: Page, what: 'decide' | 'publish', seen?: number) => page.evaluate(async ([w, s]) => { const rep = (globalThis as any).rep, a = rep.export().alerts.find((x: any) => x.source === 'live'), v = s ?? a.version, r = w === 'decide' ? await rep.decide(a, 'approved', 'seen', v) : await rep.publish(a, v); return { ok: r.ok as boolean, status: r.status as number, seen: v as number }; }, [what, seen] as const);
const log = (page: Page) => page.evaluate(() => (globalThis as any).rep.export().log.map((l: any) => `${l.kind}: ${l.text}`) as string[]);

test('B. a live alert cannot be published from an old screen, and a published one is always shown as published', async ({ page }) => {
  const fake = await open(page); await camera(page, 'bad'); await expect.poll(() => fake.state).toBe('pending_spoc'); expect((await act(page, 'decide')).ok).toBe(true); const old = (await alert(page)).version; expect(fake.state).toBe('approved');
  await camera(page, 'mild'); await expect.poll(async () => (await alert(page)).severity, { timeout: 8000 }).toBe('ELEVATED'); expect(await act(page, 'publish', old)).toMatchObject({ ok: false, status: 409 }); expect(fake.state).toBe('approved');
  // The signal changes again while the server is publishing.
  fake.before = async () => { await camera(page, 'bad'); await expect.poll(async () => (await alert(page)).severity, { timeout: 8000 }).toBe('CRITICAL'); }; expect((await act(page, 'publish')).ok).toBe(true); expect(fake.state).toBe('published'); expect((await alert(page)).publication).toBe('public feed');
});

test('B. a colleague who approved the milder alert has not approved the worse one', async ({ page }) => {
  const fake = await open(page); await camera(page, 'mild'); await expect.poll(() => fake.state).toBe('pending_spoc'); expect(fake.severity).toBe('ELEVATED'); fake.state = 'approved'; fake.version++;
  await camera(page, 'bad'); await expect.poll(() => [fake.state, fake.severity], { timeout: 15_000 }).toEqual(['pending_spoc', 'CRITICAL']); await expect.poll(async () => (await alert(page)).state).toBe('awaiting_human_review');
});

test('B. a refused log is admitted, and does not hold back the alert or the decision', async ({ page }) => {
  const fake = await open(page); fake.logStatus = 400; await camera(page, 'bad'); await expect.poll(() => fake.made, { timeout: 8000 }).toBe(1); await expect.poll(async () => (await log(page)).some((l) => l.startsWith('failure: The server did not save'))).toBe(true);
  expect(await page.evaluate(() => (globalThis as any).rep.summary().logKept)).toBe('device'); expect((await act(page, 'decide')).ok).toBe(true); expect(fake.state).toBe('approved'); expect((await alert(page)).decision).toMatchObject({ by: 'Test Operator', verified: true });
});

test('B. made-up alerts never reach the control room', async ({ page }) => {
  const fake = await open(page); await expect.poll(() => page.evaluate(() => (globalThis as any).rep.export().alerts.length), { timeout: 12_000 }).toBe(1); await page.waitForTimeout(3500); expect([fake.made, fake.signals]).toEqual([0, []]);
  expect(await page.evaluate(async () => { const r = (globalThis as any).rep; for (let i = 0; i < 5; i++) { const a = r.export().alerts[0], o = await r.decide(a, 'approved', '', a.version); if (o.ok) return o.alert.decision.verified; } return 'refused'; })).toBe(false); expect(fake.made).toBe(0);
});

test('B. another tab does not take over from live cameras, and a pause stays a pause', async ({ context, page }) => {
  await open(page, false); await camera(page, 'calm'); await page.waitForTimeout(3500); const other = await context.newPage(); await open(other, false); await other.evaluate(() => dispatchEvent(new Event('focus'))); await page.waitForTimeout(6500);
  const pulses = () => page.evaluate(() => JSON.parse(localStorage.getItem('mis_reporting_v1')!).log.filter((l: any) => l.kind === 'pulse').slice(-2).map((l: any) => l.data.source)); expect(await pulses()).toEqual(['live', 'live']);
  // When the tab with the cameras goes away, the next one takes over and says what was lost.
  await page.close(); await expect.poll(async () => (await log(other)).some((l) => l.startsWith('failure: The live cameras are no longer being read')), { timeout: 12_000 }).toBe(true);
  await other.evaluate(() => (globalThis as any).rep.pause()); const third = await context.newPage(); await open(third, false); await third.waitForTimeout(3500); expect(await third.evaluate(() => (globalThis as any).rep.summary().status.running)).toBe(false);
});

test('B. coming back to a tab never stops the loop', async ({ context, page }) => {
  await open(page, false); const other = await context.newPage(); await open(other, false); const n = () => page.evaluate(() => JSON.parse(localStorage.getItem('mis_reporting_v1')!).pulses as number);
  // The other tab runs the loop now. Coming back fires both events at once, so this tab asks for the loop twice.
  await page.waitForTimeout(500); await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('focus')); }); await page.waitForTimeout(500); const was = await n(); await expect.poll(n, { timeout: 8000 }).toBeGreaterThan(was + 1);
});

test('D. a real position and a saved route are never written in the log', async ({ context, page }) => {
  await context.grantPermissions(['geolocation'], { origin: HOST }); await context.setGeolocation({ latitude: 28.5335, longitude: 77.2434 }); await open(page, false);
  await page.evaluate(() => { const r = (globalThis as any).rep; r.saveRoute({ from: 'gk2', to: 'cyber-city', depart: '08:30' }); r.erase(); r.askPlace(); }); await page.waitForTimeout(8000); const l = (await log(page)).join('\n'); expect(l).not.toMatch(/near you|route update|28\.5|77\.2/i);
});

test('B. a camera that is unplugged is a failure, never a calm scene', async ({ page }) => {
  await page.addInitScript(() => { const make = () => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d')!; setInterval(() => { x.fillStyle = `hsl(${Math.random() * 360} 80% 50%)`; x.fillRect(0, 0, 320, 180); }, 100); const s = c.captureStream(10); ((globalThis as any).cams ??= []).push(s); return Promise.resolve(s); }; navigator.mediaDevices.getUserMedia = make; });
  await page.goto('/dual-cam'); await page.getByRole('button', { name: 'Start live cameras' }).click(); const last = () => page.evaluate(() => JSON.parse(localStorage.getItem('mis_reporting_v1') ?? '{}').last); await expect.poll(async () => { const l = await last(); return l && [l.source, l.camerasActive.length]; }, { timeout: 15_000 }).toEqual(['live', 2]);
  await page.evaluate(() => (globalThis as any).cams.forEach((s: MediaStream) => s.getTracks().forEach((t) => t.stop()))); await expect.poll(async () => (await last()).severity, { timeout: 10_000 }).toBe('UNKNOWN'); await expect(page.getByText('A camera has stopped sending pictures.')).toBeVisible();
});
