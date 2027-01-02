// Continuous reporting, the six workflows, the personal updates and the open network. Each test names its input and what must come out.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { inspect, PASS, watch } from './help.ts';


const stat = (p: Page, k: string) => p.locator(`[data-status=${k}]`);
interface Row { kind: string; text: string; seq: number; at: number; ref: string; prev: string; hash: string }
const log = (p: Page) => p.evaluate(() => (JSON.parse(localStorage.getItem('mis_reporting_v1') ?? '{}') as { log?: Row[] }).log ?? []);

test('B. the alerts page reports and alerts by itself', async ({ page }) => {
  const bad = watch(page), t0 = Date.now(); await page.goto('/alerts');
  await expect(page.locator('[data-alert]')).toHaveCount(1, { timeout: 12_000 }); console.log(`alert raised ${Date.now() - t0} ms after opening, with nothing pressed`);
  const id = (await page.locator('[data-alert]').getAttribute('data-alert'))!; await expect(page.locator('section[aria-labelledby=st] [data-stage]')).toHaveCount(11);
  expect(await page.locator('section[aria-labelledby=st] [data-stage]').evaluateAll((l) => l.map((x) => Number((x as HTMLElement).dataset['stage'])))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  await expect(stat(page, 'state')).toHaveText('Running'); await expect(stat(page, 'waiting')).toHaveText('1'); await expect(stat(page, 'storage')).toHaveText('This device only');
  await expect(page.locator('[data-update=escalated]')).toHaveCount(1, { timeout: 15_000 }); await expect(stat(page, 'severity')).toHaveText('Critical'); await inspect(page, 'alerts');
  await expect(page.locator('[data-log=failure]').filter({ hasText: /silent|no usable|unsupported/i }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-update=signal_cleared], [data-update=resolved]').first()).toBeAttached({ timeout: 45_000 }); await expect(page.locator('[data-alert]')).toHaveCount(1); expect(await page.locator('[data-alert]').getAttribute('data-alert')).toBe(id); await expect(stat(page, 'alerts')).toHaveText('1');
  const rows = await log(page), pulses = rows.filter((r) => r.kind === 'pulse'), gaps = pulses.slice(1).map((r, i) => r.at - pulses[i]!.at); expect(Math.max(...gaps.slice(0, 15))).toBeLessThan(9000); expect(gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]).toBeLessThan(3500);
  for (const k of ['pulse', 'alert', 'update', 'failure']) expect(rows.some((r) => r.kind === k), k).toBe(true); for (let i = 1; i < rows.length; i++) expect(rows[i]!.prev).toBe(rows[i - 1]!.hash);
  console.log(rows.filter((r) => r.kind !== 'pulse').map((r) => `${new Date(r.at).toISOString()} ${r.kind}: ${r.text}`).join('\n')); expect(bad).toEqual([]);
});

test('B. a person decides, and can pause, export and recover after a reload', async ({ page }) => {
  await page.goto('/alerts'); await page.getByRole('button', { name: 'Approve' }).click({ timeout: 15_000 });
  const d = page.getByRole('dialog'), yes = d.getByRole('button', { name: 'Yes, approve' }); await yes.click();
  // The signal may move on while the person reads. Then they are told, and decide again on what is there now.
  const card = page.locator('[data-alert]').first(); for (let i = 0; i < 4 && (await card.getAttribute('data-state')) !== 'approved'; i++) { await expect(card.getByRole('alert')).toContainText('changed while'); await page.getByRole('button', { name: 'Approve' }).click(); await yes.click(); await page.waitForTimeout(300); }
  await expect(card).toHaveAttribute('data-state', 'approved'); await expect(card).toContainText('practice, identity not checked'); await expect(card).toContainText('Has not been told');
  await page.getByRole('button', { name: 'Pause reporting' }).click(); await expect(stat(page, 'state')).toHaveText('Paused'); await expect(page.getByText('Reporting is paused.')).toBeVisible(); const last = await stat(page, 'pulse').innerText(); await page.waitForTimeout(4000); expect(await stat(page, 'pulse').innerText()).toBe(last); await inspect(page, 'alerts-paused');
  await page.getByRole('button', { name: 'Resume reporting' }).first().click(); await expect(stat(page, 'state')).toHaveText('Running'); await expect.poll(() => stat(page, 'pulse').innerText()).not.toBe(last);
  const n = (await log(page)).length; await page.reload(); await expect(stat(page, 'state')).toHaveText('Running'); expect((await log(page)).length).toBeGreaterThanOrEqual(n); await expect(page.locator('[data-alert]')).toHaveCount(1);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as JSON' }).click()]), out = JSON.parse(readFileSync(await file.path(), 'utf8')) as { region: string; log: Row[] }; expect(out.region).toBe('IN'); expect(out.log.some((r) => r.kind === 'decision')).toBe(true);
  await page.getByRole('button', { name: /switch off the sample front camera/ }).click(); await expect(page.locator('[data-log=failure]').filter({ hasText: /front/i }).first()).toBeVisible({ timeout: 8000 });
});

test('B. D. notifications and location, allowed and refused', async ({ browser }) => {
  const at = { latitude: 28.5335, longitude: 77.2434 }, yes = await browser.newContext({ permissions: ['geolocation', 'notifications'], geolocation: at }), p = await yes.newPage();
  await p.addInitScript(() => { const shown: string[] = []; (globalThis as unknown as { shown: string[] }).shown = shown; ServiceWorkerRegistration.prototype.showNotification = async (t) => { shown.push(t); }; (globalThis as unknown as { Notification: unknown }).Notification = Object.assign(function (t: string) { shown.push(t); }, { permission: 'granted', requestPermission: async () => 'granted' }); });
  await p.goto('/alerts'); await p.getByRole('button', { name: 'Use my location' }).click(); await expect(p.getByText('Using your location. It stays on this device.')).toBeVisible(); await expect(p.locator('section[aria-labelledby=nm] [data-news]').first()).toBeVisible({ timeout: 12_000 });
  await expect.poll(() => p.evaluate(() => (globalThis as unknown as { shown: string[] }).shown.some((x) => x.startsWith('Sample alert:'))), { timeout: 15_000 }).toBe(true); expect(await p.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/28\.533|77\.243/); await yes.close();
  const no = await browser.newContext(), q = await no.newPage(); await q.addInitScript(() => { let p = 'default'; (globalThis as unknown as { Notification: unknown }).Notification = class { static get permission() { return p; } static async requestPermission() { return (p = 'denied'); } }; });
  await q.goto('/alerts'); await q.getByRole('button', { name: 'Turn on notifications' }).click(); await expect(q.getByText('Notifications are blocked in this browser.')).toBeVisible(); await q.getByRole('button', { name: 'Use my location' }).click(); await expect(q.getByText('Location was not allowed')).not.toHaveCount(0);
  await expect(q.locator('[data-log=failure]').filter({ hasText: 'Notifications were not allowed' })).toBeVisible(); await expect(q.locator('[data-log=failure]').filter({ hasText: 'Location was not allowed' })).toBeVisible(); await no.close();
  const far = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 48.85, longitude: 2.35 } }), f = await far.newPage(); await f.goto('/alerts'); await f.getByRole('button', { name: 'Use my location' }).click(); await expect(f.getByText('You seem to be outside India.')).toBeVisible(); await far.close();
});

test('D. a saved route gets a delay, another way, and the end of an accident', async ({ page }) => {
  await page.goto('/alerts'); const rt = page.locator('section[aria-labelledby=rt]'); await expect(rt.getByText('Sample route:')).toBeVisible();
  await page.getByLabel('From').selectOption('gk2'); await page.getByLabel('To', { exact: true }).selectOption('cyber-city'); await page.getByLabel('Leaving at').fill('08:30'); await page.getByRole('button', { name: 'Save my route' }).click(); await expect(rt.getByText('Your saved route:')).toBeVisible();
  await expect(rt.getByText(/minutes longer now\. Leave by 0[78]:\d\d/)).toBeVisible({ timeout: 15_000 }); await expect(rt.locator('[data-plan]')).toContainText('Use '); await expect(rt.locator('[data-news]').filter({ hasText: 'Congestion' }).first()).toBeVisible({ timeout: 12_000 }); await expect(page.locator('section[aria-labelledby=nm] [data-news=near-1]').first()).toContainText('km away');
  await expect(page.locator('section[aria-labelledby=nm] [data-news=near-1][data-resolved=true]')).toBeVisible({ timeout: 45_000 }); await page.reload(); await expect(rt.getByText('Your saved route:')).toBeVisible();
});

test('C. G. six workflows stop for a person, and the crash demo takes under two minutes', async ({ page }) => {
  const bad = watch(page); await page.goto('/workflows'); const t0 = Date.now(); await page.getByRole('button', { name: 'Run Sadak Sathi' }).click(); await expect(page.locator('[data-run=sadak][data-done=true]')).toBeVisible({ timeout: 15_000 }); await expect(page.locator('[data-run] li')).toHaveCount(8); await expect(page.locator('[data-run]')).toContainText('CRITICAL');
  const a = page.locator('[data-action=publish_advisory]').first(); await expect(a).toHaveAttribute('data-state', 'awaiting_human_review'); await expect(a.getByRole('button', { name: 'Carry it out' })).toHaveCount(0); await inspect(page, 'workflows');
  await a.getByRole('button', { name: 'Approve' }).click(); await expect(a).toHaveAttribute('data-state', 'approved'); await a.getByRole('button', { name: 'Carry it out' }).click(); await page.getByRole('button', { name: 'Yes, carry it out' }).click(); await expect(a).toHaveAttribute('data-state', 'submitted'); await expect(a).toContainText('Has not confirmed anything');
  const took = Date.now() - t0; console.log(`crash demo with approval: ${took} ms`); expect(took).toBeLessThan(120_000);
  const t1 = Date.now(); await page.getByRole('button', { name: 'Run all six samples' }).click(); await expect(page.locator('[data-all="6"]')).toBeVisible(); console.log(`six workflows: ${Date.now() - t1} ms`); expect(Date.now() - t1).toBeLessThan(60_000); await expect(page.locator('[data-all]')).toContainText('Awaiting consent'); await expect(page.locator('[data-all]')).not.toContainText('ubmitted');
  const r = page.locator('[data-action=refer_to_authority]').first(); await r.getByRole('button', { name: 'Approve' }).click(); await r.getByRole('button', { name: 'Carry it out' }).click(); await page.getByRole('button', { name: 'Yes, carry it out' }).click(); await expect(r).toHaveAttribute('data-state', 'failed'); await expect(r).toContainText('nothing was sent');
  await page.getByRole('button', { name: 'Nagrik Setu' }).click(); await page.getByLabel('Latitude').fill('48.8'); await page.getByRole('button', { name: 'Run Nagrik Setu' }).click(); await expect(page.locator('[data-run=nagrik][data-done=true]')).toBeVisible({ timeout: 15_000 }); await expect(page.getByText('No action is needed.')).toBeVisible(); await expect(page.locator('[data-agent]')).toHaveCount(10); expect(bad).toEqual([]);
});

test('E. the public files are valid, and an agent can look and ask but never approve', async ({ page, request }) => {
  for (const f of ['agent-manifest.json', 'make_india_safe.network.json', 'make_india_safe.hocon', 'agents.json', 'site-actions.js']) { const r = await request.get(`/${f}`); expect(r.status(), f).toBe(200); expect(r.headers()['access-control-allow-origin'], f).toBe('*'); }
  expect(((await (await request.get('/agents.json')).json()) as { agents: unknown[] }).agents).toHaveLength(10);
  await page.goto('/alerts'); await expect(page.locator('[data-alert]')).toHaveCount(1, { timeout: 12_000 });
  const out = await page.evaluate(async () => {
    const at = location.origin, { ActionRegistry } = await import(`${at}/runtime/actions.js`) as { ActionRegistry: new () => { register(s: object, d: object, f?: unknown): string } }, { registerActions } = await import(`${at}/site-actions.js`) as { registerActions(r: object): void };
    const all = new Map<string, (a: object) => Promise<Record<string, unknown>>>(), reg = new ActionRegistry(); registerActions({ register: (d: { name: string; execute: (a: object) => Promise<Record<string, unknown>> }) => { all.set(d.name, async (a) => d.execute(a)); const { execute, ...def } = d; reg.register({ base: at, network: 'make_india_safe' }, def, execute); } });
    const run = (n: string, a: object = {}) => all.get(n)!(a), notice = { capability: 'publish_advisory', agent: 'public_advisory_agent', key: 'agent-key-1', args: { title: 'Road blocked', message: 'Slow down and keep left here.', level: 'caution', area: 'Saket' } };
    return { names: [...all.keys()], status: await run('get_live_status'), agents: await run('list_agents'), flow: await run('run_safety_workflow', { workflowId: 'agni' }), read: await run('propose_safety_action', { capability: 'get_helplines', agent: 'emergency_guidance_agent', key: 'agent-key-0', args: {} }), ask: await run('propose_safety_action', notice), again: await run('propose_safety_action', notice), clash: await run('propose_safety_action', { ...notice, args: { ...notice.args, title: 'Another title' } }), bad: await run('propose_safety_action', { ...notice, key: 'agent-key-2', args: {} }), never: await run('propose_safety_action', { ...notice, key: 'agent-key-3', capability: 'call_112' }), wrongAgent: await run('propose_safety_action', { ...notice, key: 'agent-key-4', agent: 'evidence_integrity_agent' }) };
  });
  console.log(JSON.stringify({ read: out.read, ask: out.ask, clash: out.clash, bad: out.bad, never: out.never, wrongAgent: out.wrongAgent }, null, 1));
  expect(out.names).toHaveLength(17); expect(out.names.filter((n) => /approve|dispatch|publish|decide/.test(n))).toEqual([]); expect(out.status).toMatchObject({ ok: true, status: { running: true }, source: 'made-up sample feed' }); expect(out.agents['agents']).toHaveLength(10); expect(out.flow).toMatchObject({ ok: true, madeUp: true });
  expect(out.read).toMatchObject({ ok: true, state: 'submitted' }); expect(out.ask).toMatchObject({ ok: true, state: 'awaiting_human_review', result: null }); expect(out.again['id']).toBe(out.ask['id']); expect(out.clash).toMatchObject({ ok: false, status: 409 }); expect(out.bad).toMatchObject({ ok: false, status: 400 }); expect(out.never).toMatchObject({ ok: false, status: 403 }); expect(out.wrongAgent).toMatchObject({ ok: false, status: 403 });
});

test('E. a site on another origin discovers and calls us, and a bad one gets nothing', async ({ page, baseURL }) => {
  const s = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>Another site</title><p>Another site'); }).listen(0); const port = (s.address() as { port: number }).port;
  try {
    await page.goto(`http://127.0.0.1:${port}/`);
    const out = await page.evaluate(async (us) => {
      const { ActionBridgeClient } = await import(`${us}/runtime/action-transport.js`) as { ActionBridgeClient: new (u: string, b: string) => { connect(): Promise<void>; request(t: string, p?: object): Promise<unknown>; dispose(): void; frame: HTMLIFrameElement } };
      const b = new ActionBridgeClient(`${us}/bridge/action-bridge.html`, 'Make India Safe'); await b.connect(); const fail = (p: Promise<unknown>) => p.then(() => 'IT WORKED', (e: Error) => e.message), request = { name: 'list_agents', requestId: 'r-1', args: {} };
      const res = { from: location.origin, catalog: ((await b.request('catalog')) as { name: string; effect: string }[]).map((x) => `${x.name}:${x.effect}`), request, response: (await b.request('execute', request)) as { ok: boolean; agents: { id: string }[] }, replay: await fail(b.request('execute', request)), hidden: await fail(b.request('execute', { name: 'propose_safety_action', requestId: 'r-2', args: {} })), badArgs: await fail(b.request('execute', { name: 'get_use_case_playbook', requestId: 'r-3', args: { domain: 'x', extra: 1 } })) }; b.dispose();
      // A frame with no real origin must not be able to connect at all.
      const f = document.createElement('iframe'); f.sandbox.add('allow-scripts'); f.srcdoc = `<iframe src="${us}/bridge/action-bridge.html"></iframe><script>addEventListener('message',e=>{if(e.data&&e.data.type==='ready'){const c=new MessageChannel();c.port1.onmessage=m=>parent.postMessage({leak:m.data},'*');e.source.postMessage({protocol:e.data.protocol,type:'connect'},'*',[c.port2]);c.port1.postMessage({id:1,type:'catalog'});parent.postMessage({tried:1},'*')}})</script>`;
      const seen: string[] = []; addEventListener('message', (e) => { if (e.source === f.contentWindow) seen.push(Object.keys(e.data as object)[0]!); }); document.body.append(f); await new Promise((r) => setTimeout(r, 3000)); return { ...res, noOrigin: [...new Set(seen)] };
    }, baseURL!);
    console.log(JSON.stringify({ ...out, response: { ok: out.response.ok, agents: out.response.agents.map((a) => a.id) } }, null, 1));
    expect(out.catalog).toEqual(['get_safety_network_state:read', 'get_use_case_playbook:read', 'list_agents:read']); expect(out.response.agents).toHaveLength(10); expect(out.replay).toContain('repeated'); expect(out.hidden).toContain('not exposed'); expect(out.badArgs).not.toBe('IT WORKED'); expect(out.noOrigin).not.toContain('leak');
    const post = await page.request.post(`${baseURL}/api/v1/actions`, { headers: { origin: `http://127.0.0.1:${port}`, 'x-mis': '1' }, data: {} }); expect(post.status()).toBe(403);
  } finally { s.close(); }
});

test('the agentic web page passes the accessibility check', async ({ page }) => { const bad = watch(page); await page.goto('/agentic-web'); await expect(page.locator('#ns-split')).toHaveAttribute('aria-valuenow', /\d+/); await page.getByRole('button', { name: 'Ask QuakeShield Desk' }).click(); await expect(page.getByRole('dialog')).toContainText('not your location'); await page.getByRole('button', { name: 'Close' }).click(); await inspect(page, 'agentic-web'); expect(bad).toEqual([]); });

test('G. the pitch deck gives every concern a reason, a solution, a person who decides, something to try and what is left', async ({ page }) => {
  const bad = watch(page); await page.goto('/pitch-deck'); const slides = page.locator('.pitch-slide'); await expect(slides).toHaveCount(26);
  const concerns = await page.locator('.pitch-slide:has(.pitch-concern)').evaluateAll((l) => l.map((s) => ({ n: s.querySelector('.pitch-slide-no')!.textContent!.slice(0, 2), name: s.querySelector('.pitch-kicker')!.textContent!, why: s.querySelector('.pitch-lead')!.textContent!, parts: [...s.querySelectorAll('.pitch-concern dt')].map((x) => x.textContent), texts: [...s.querySelectorAll('.pitch-concern dd')].map((x) => x.textContent!), to: s.querySelector('.pitch-concern a')!.getAttribute('href')! })));
  expect(concerns.map((c) => c.n)).toEqual(['06', '07', '08', '09', '10', '11', '12', '13', '14', '15']);
  for (const c of concerns) { expect(c.why.length, c.name).toBeGreaterThan(50); expect(c.parts, c.name).toEqual(['How it is solved', 'Who decides', 'What works today', 'What is left']); for (const t of c.texts) expect(t.length, c.name).toBeGreaterThan(20); }
  // The agenda promises slide numbers. They have to be the real ones.
  const kick = await slides.locator('.pitch-kicker').allTextContents(); expect([kick[4], kick[15], kick[17], kick[22], kick[23], kick[25]]).toEqual(['Ten concerns at a glance', 'The vision', 'What is already built', 'Honest evidence', 'What is left, honestly', 'The ask']);
  expect(await page.locator('.pitch-stage').textContent()).not.toMatch(/live public camera feeds|fires alerts automatically every pulse|misses nothing/);
  // On a laptop the whole slide menu shows without scrolling, and no slide runs under the bar at the bottom.
  await page.setViewportSize({ width: 1440, height: 900 }); expect(await page.locator('.pitch-lhs').evaluate((m) => m.scrollHeight - m.clientHeight)).toBeLessThanOrEqual(0);
  for (let i = 0; i < 26; i++) { await page.locator('.pitch-dots button').nth(i).click(); expect(await page.evaluate(() => document.querySelector('.pitch-slide.active')!.getBoundingClientRect().bottom - document.querySelector('.pitch-nav')!.getBoundingClientRect().top), `slide ${i + 1}`).toBeLessThanOrEqual(8); }
  for (const n of [1, 2, 5, 7, 18, 24]) { await page.goto(`/pitch-deck#slide-${n}`); await page.reload(); await page.waitForTimeout(600); await inspect(page, `pitch-deck-${n}`); }
  for (const to of new Set(concerns.map((c) => c.to))) { await page.goto(to); await expect(page.locator('h1')).toBeVisible(); await expect(page.getByText(/page (was )?not found|does not exist/i)).toHaveCount(0); }
  expect(bad).toEqual([]);
});

test('B. F. with a signed-in person the server keeps the log and real requests, and nothing made up', async ({ page }) => {
  await page.goto('/setup'); const code = page.getByLabel('Setup code'); await page.waitForTimeout(1500);
  if (await code.isVisible()) { await code.fill('TEST-ONLY-SETUP-CODE'); await page.getByLabel('Your name').fill('Test Admin'); await page.getByLabel('Email').fill('admin@example.test'); await page.getByLabel('New password').fill(PASS); await page.getByLabel('Type it again').fill(PASS); await page.locator('form button').last().click(); }
  else { await page.goto('/control'); await page.getByLabel('Email').fill('admin@example.test'); await page.getByLabel('Password').fill(PASS); await page.getByRole('button', { name: 'Sign in' }).click(); }
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible(); await page.goto('/alerts'); await expect(stat(page, 'storage')).toHaveText('On the server'); await expect(page.locator('[data-alert]')).toHaveCount(1, { timeout: 12_000 });
  const get = async (p: string) => (await page.request.get(`/api/v1${p}`, { headers: { 'x-mis': '1' } })).json() as Promise<any>;
  await expect.poll(async () => ((await get('/reporting/log')) as Row[]).some((r) => r.kind === 'alert'), { timeout: 10_000 }).toBe(true);
  // The sample alert is practice. It is decided here, and the control room never sees it.
  const card = page.locator('[data-alert]').first(); await page.waitForTimeout(6000); for (let i = 0; i < 5 && (await card.getAttribute('data-state')) !== 'approved'; i++) { await card.getByRole('button', { name: 'Approve' }).click(); await page.getByRole('button', { name: 'Yes, approve' }).click(); await page.waitForTimeout(800); }
  await expect(card).toHaveAttribute('data-state', 'approved'); await expect(card).toContainText('practice, identity not checked'); expect(((await get('/spoc/cases')).cases as { summary: string }[]).filter((c) => c.summary.startsWith('Made-up'))).toEqual([]);
  await page.goto('/workflows'); await page.getByRole('button', { name: 'Run all six samples' }).click(); await expect(page.locator('[data-all="6"]')).toBeVisible(); expect(await get('/actions')).toEqual([]);
  const r = await page.evaluate(() => (globalThis as any).MIS_NETWORK.propose({ capability: 'publish_advisory', agent: 'public_advisory_agent', key: 'signed-in-0001', args: { title: 'Road blocked ahead', message: 'Slow down and keep left near the flyover.', level: 'caution', area: 'Ring Road' } })); expect(r.state).toBe('awaiting_human_review'); expect(((await get('/actions')) as { state: string }[]).map((a) => a.state)).toEqual(['awaiting_human_review']); expect((await get('/audit/verify')).ok).toBe(true);
});

test('F. the app files are what they say they are', async ({ request }) => {
  const a = await request.get('/downloads/make-india-safe.apk'), b = await a.body(); console.log(`apk ${a.status()} ${b.length} bytes sha256 ${createHash('sha256').update(b).digest('hex')}`); expect(a.status()).toBe(200); expect(b.subarray(0, 2).toString()).toBe('PK');
});

test('F. nobody may add scripts to our pages, and big files are still compressed', async ({ request }) => {
  const cache = async (p: string) => (await request.get(p)).headers()['cache-control'];
  for (const p of ['/', '/alerts', '/bridge/action-bridge.html']) expect(await cache(p), p).toBe('public, max-age=0, must-revalidate, no-transform');
  const script = (await (await request.get('/')).text()).match(/src="(\/assets\/[^"]+\.js)"/)![1]!;
  expect(await cache(script)).toBe('public, max-age=31536000, immutable'); expect(await cache('/engine/v1/ort.wasm.min.mjs')).toBe('public, max-age=86400');
  for (const p of ['/runtime/ui.js', '/site-actions.js', '/agents.json', '/make_india_safe.network.json', '/make_india_safe.hocon']) expect(await cache(p), p).toBe('public, max-age=0, must-revalidate');
});
