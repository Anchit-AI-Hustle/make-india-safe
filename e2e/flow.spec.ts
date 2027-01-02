import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const CLIP = fileURLToPath(new URL('fixtures/cattle-still.webm', import.meta.url)), PASS = 'correct horse battery staple', SIZES = [[390, 844], [820, 1180], [1440, 900]] as const;
const shots = process.env['SHOTS'];
test.describe.configure({ mode: 'serial' });

/** The background map comes from another server, so its pictures are the one failure that is not ours. */
function watch(page: Page) { const bad: string[] = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/(openstreetmap|arcgisonline|mt[0-3]\.google\.com|\/api\/v1\/cctv\/frame)/.test(m.text() + m.location().url)) bad.push(m.text()); }); page.on('pageerror', (e) => bad.push(e.message)); return bad; }
async function inspect(page: Page, name: string) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} is wider than the screen at ${width}`).toBeLessThanOrEqual(0);
    if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.leaflet-container, .ge-sv, #ns-split').analyze();
    expect(r.violations.map((v) => `${name} at ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
}
const signIn = async (page: Page, email: string) => { await page.goto('/control'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(PASS); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('navigation', { name: /Control room/ }).first()).toBeAttached(); };
let invite = '', ref = '';

test('nothing is public before an administrator chooses it', async ({ page }) => {
  const bad = watch(page); await page.goto('/'); await expect(page.getByText('This service is not set up yet.')).toBeVisible(); await expect(page.getByRole('link', { name: '112 All emergencies' })).toHaveAttribute('href', 'tel:112');
  await inspect(page, 'public-empty'); await page.goto('/report'); await expect(page.getByText('Reports are not being accepted here yet')).toBeVisible(); await page.goto('/guides'); await inspect(page, 'guides'); await page.goto('/privacy'); await inspect(page, 'privacy'); expect(bad).toEqual([]);
});

test('without a server the control room stays closed and nothing pretends to save', async ({ page }) => {
  await page.route('**/api/v1/**', async (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p.endsWith('/public')) return r.fulfill({ json: { connected: false, welcome: '', show: { advisories: false, map: false, stats: false, reports: false }, advisories: [], stats: null, categories: [], areas: [], needsSetup: false } });
    if (p.endsWith('/session')) return r.fulfill({ json: { signedIn: false } });
    return r.fulfill({ status: 503, json: { error: 'The control room is not connected yet, so nothing was saved. In an emergency, call 112.' } });
  });
  for (const path of ['/control', '/setup']) {
    await page.goto(path); await expect(page.getByRole('heading', { name: 'The control room is not connected' })).toBeVisible();
    await expect(page.getByLabel('Password')).toHaveCount(0); await expect(page.getByRole('button')).toHaveCount(0);
  }
  await inspect(page, 'not-connected');
});

test('gods eye view triangulates corridors, hands off cameras, and loads street view 360 without CSP errors', async ({ page }) => {
  const bad = watch(page);
  await page.goto('/gods-eye');
  await expect(page.getByRole('heading', { name: "God's Eye View" })).toBeVisible();
  await expect(page.locator('.ge-cam')).toHaveCount(3);
  await page.getByRole('button', { name: 'Mumbai BKC' }).click();
  await expect(page.getByText('JUMPED -> MUMBAI BKC')).toBeVisible();
  await page.getByRole('textbox', { name: /Acquire any street/ }).fill('DL-3C-AX-4821');
  await page.getByRole('button', { name: 'Acquire & Triangulate' }).click();
  await expect(page.getByText('EXAMPLE PLATE, MADE UP: DL-3C-AX-4821')).toBeVisible();
  await page.getByRole('button', { name: 'Handoff Next Cam ->' }).click();
  await expect(page.getByText(/HANDOFF \(2\/3\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Handoff Next Cam ->' }).click();
  await expect(page.getByText(/HANDOFF \(3\/3\)/)).toBeVisible();
  await page.getByRole('button', { name: 'East' }).click();
  await expect(page.locator('iframe[title="Real Street View 360"]')).toHaveAttribute('src', /https:\/\/www\.google\.com\/maps\/embed\?.*!3f90!/);
  await inspect(page, 'gods-eye');
  expect(bad).toEqual([]);
});

test('all national command centre tabs and Agent Mode work interactively with zero errors or accessibility violations', async ({ page }) => {
  const bad = watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Make India Safe: The Open Agentic Safety Network/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /God's Eye Quick Acquire/ })).toBeVisible();

  await page.goto('/agent');
  await expect(page.getByRole('heading', { name: 'Suraksha Sahayak (Chat, Talk & Call)' })).toBeVisible();
  await page.getByRole('button', { name: 'How accurate are the AI detectors?' }).click();
  await expect(page.getByText(/AP 38\.6%/)).toBeVisible();
  await page.getByRole('button', { name: 'Talk', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Push to Talk' })).toBeVisible();
  await page.getByRole('button', { name: 'Call', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start Voice Call' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Ask Suraksha Sahayak' }).fill('Active fire right now help!');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(/Active Emergency Detected:/)).toBeVisible();
  await inspect(page, 'agent-mode');

  await page.goto('/behavior-ai');
  await expect(page.getByRole('heading', { name: 'Behavioral & Threat-Anticipation AI' })).toBeVisible();
  await page.getByLabel('Transcript or spoken utterance to screen').fill('Bachao! Koi madad karo, police bulao');
  await page.getByRole('button', { name: 'Screen Offline (30+ Scripts)' }).click();
  await expect(page.getByText(/Active Distress \/ Cry for Help Cue/)).toBeVisible();
  await page.getByLabel('Transcript or spoken utterance to screen').fill('I feel hopeless and want to die');
  await page.getByRole('button', { name: 'Screen Offline (30+ Scripts)' }).click();
  await expect(page.getByText(/Depressive \/ Self-Harm Distress Cue/)).toBeVisible();
  await inspect(page, 'command-behavior-ai');

  await page.goto('/playbooks');
  await expect(page.getByRole('heading', { name: 'Right-Use Action & Help Playbooks' })).toBeVisible();
  const verifyBtn = page.getByRole('button', { name: /Verify Real Danger/ });
  await expect(verifyBtn).toBeDisabled();
  for (const cb of await page.locator('.pb-checks input[type="checkbox"]').all()) await cb.check();
  await expect(verifyBtn).toBeEnabled();
  await verifyBtn.click();
  await expect(page.getByText(/BSA Sec 63 SHA-256 Receipt:/)).toBeVisible();
  await inspect(page, 'command-playbooks');

  await page.goto('/agentic-web');
  await expect(page.getByRole('heading', { name: 'Open Agentic Safety Network' })).toBeVisible();
  await page.getByLabel('Trusted contact name').fill('Priya Sharma');
  await page.getByLabel('Trusted contact phone').fill('+91-9876500001');
  await page.getByRole('button', { name: 'Save Contact' }).click();
  await expect(page.getByText('Priya Sharma')).toBeVisible();
  await page.getByLabel('Family member name').fill('Dad');
  await page.getByLabel('Check-in location').fill('GK-2, New Delhi');
  await page.getByRole('button', { name: 'Log Check-In' }).click();
  await expect(page.getByText('GK-2, New Delhi')).toBeVisible();

  await page.goto('/crime-ops');
  await expect(page.getByRole('heading', { name: 'Crime Watch & Action Pipeline' })).toBeVisible();
  await expect(page.getByText(/Staff Sign-In Required/)).toBeVisible();
  await inspect(page, 'command-crime-ops');

  await page.goto('/cameras');
  await page.getByRole('button', { name: 'India Corridors (12)' }).click();
  await expect(page.locator('.ge-cam')).toHaveCount(12);
  await expect(page.getByRole('button', { name: /Global Hubs/ })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Singapore');
  await inspect(page, 'command-cameras');

  await page.goto('/crash-studio');
  await expect(page.getByRole('heading', { name: 'Crash Studio & On-Device Video Analysis' })).toBeVisible();
  await expect(page.getByText(/Total stopping distance:/)).toBeVisible();
  await inspect(page, 'command-crash-studio');

  await page.goto('/sensors');
  await expect(page.getByRole('heading', { name: 'X-Ray, Thermal & Sensor Screening' })).toBeVisible();
  await page.getByRole('button', { name: 'LWIR Thermal' }).click();
  await inspect(page, 'command-sensors');

  await page.goto('/road-safety');
  await expect(page.getByRole('heading', { name: 'Road Safety, Benchmarks & Greyspots' })).toBeVisible();
  await inspect(page, 'command-road-safety');

  await page.goto('/dispatch');
  await expect(page.getByRole('heading', { name: 'Emergency Dispatch, Taxonomy & Civil Defense' })).toBeVisible();
  await expect(page.getByText(/Staff sign-in required/)).toBeVisible();
  await inspect(page, 'command-dispatch');

  expect(bad.filter((x) => !/401/.test(x))).toEqual([]);
});

test('the administrator sets up, invites a responder and adds a camera', async ({ page, browser }) => {
  const bad = watch(page); await page.goto('/setup'); await inspect(page, 'setup');
  await page.getByLabel('Setup code').fill('TEST-ONLY-SETUP-CODE'); await page.getByLabel('Your name').fill('Test Admin'); await page.getByLabel('Email').fill('admin@example.test'); await page.getByLabel('New password').fill(PASS); await page.getByLabel('Type it again').fill(PASS); await page.getByRole('button', { name: 'Create administrator' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible(); await inspect(page, 'overview-empty');
  await page.goto('/control/people'); await page.getByRole('button', { name: 'Add an organisation' }).click(); await page.getByLabel('Name').fill('Test District Police'); await page.getByLabel('Area it covers').fill('Test District'); await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByText('Test District Police')).toBeVisible();
  await page.getByRole('button', { name: 'Invite someone' }).click(); await page.getByLabel('Name').fill('Test Responder'); await page.getByLabel('Email').fill('responder@example.test'); await page.getByLabel('Role').selectOption('responder'); await page.getByLabel('Organisation').selectOption({ label: 'Test District Police' }); await page.getByRole('button', { name: 'Create invitation' }).click();
  invite = await page.locator('dialog pre').innerText(); expect(invite).toContain('/join#invite='); await page.getByRole('button', { name: 'Close' }).click(); await inspect(page, 'people');
  const other = await browser.newContext(), r = await other.newPage(); await r.goto(invite); await r.getByLabel('New password').fill(PASS); await r.getByLabel('Type it again').fill(PASS); await r.getByRole('button', { name: 'Set password' }).click(); await expect(r.getByRole('heading', { name: 'My work' })).toBeVisible(); await r.getByRole('button', { name: 'Go on duty' }).click(); await expect(r.getByRole('button', { name: 'Go off duty' })).toBeVisible(); await other.close();
  await page.goto('/control/cameras'); await page.getByRole('button', { name: 'Add a camera' }).click(); await page.getByLabel('Organisation').selectOption({ label: 'Test District Police' }); await page.getByLabel('Name', { exact: true }).fill('Test gate'); await page.getByLabel('Place', { exact: true }).fill('Ring Road, km 4'); await page.getByRole('region', { name: 'Tap to set the position' }).click(); await page.getByLabel('Who owns the camera?').fill('Test District Police'); await page.getByLabel('Why is this use lawful?').fill('Test order, not a real camera'); await page.getByLabel(/I confirm that the owner/).check(); await page.getByRole('button', { name: 'Add camera' }).click();
  await expect(page.getByRole('heading', { name: 'Test gate' })).toBeVisible(); await expect(page.getByText('Not connected')).toBeVisible(); await inspect(page, 'cameras'); expect(bad).toEqual([]);
});

test('real analysis in the browser raises an incident with a still', async ({ page }) => {
  const bad = watch(page); await signIn(page, 'admin@example.test'); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/control/analyse');
  const sent: string[] = []; page.on('request', (q) => { if (q.method() !== 'GET') sent.push(`${q.method()} ${new URL(q.url()).pathname} ${q.postDataBuffer()?.length ?? 0}`); });
  await page.getByLabel('Video or picture').setInputFiles(CLIP); await page.getByLabel('Which camera is it from?').selectOption({ label: 'Test gate' }); await page.getByText('This is test or made-up footage').click();
  await page.getByRole('button', { name: 'Draw area' }).click(); const c = page.getByRole('img', { name: 'Camera view with marked areas' }), b = (await c.boundingBox())!; for (const [x, y] of [[0.01, 0.01], [0.99, 0.01], [0.99, 0.99], [0.01, 0.99]] as const) await c.click({ position: { x: b.width * x, y: b.height * y } }); await page.getByRole('button', { name: 'Finish area' }).click();
  await page.getByRole('button', { name: 'Start' }).click(); await expect(page.getByRole('heading', { name: '4. Check what was found' })).toBeVisible({ timeout: 200_000 });
  expect(sent, 'nothing may be uploaded before the person chooses').toEqual([]);
  await expect(page.getByText('Animal on carriageway')).toBeVisible(); await inspect(page, 'analyse'); await page.getByRole('checkbox', { name: /Animal on carriageway/ }).check(); await page.getByRole('button', { name: 'Raise 1 incident' }).click();
  await expect(page.getByText('Raised and waiting to be checked:')).toBeVisible(); await page.locator('.note.good a').click(); await expect(page.getByRole('heading', { name: 'Animal on carriageway' })).toBeVisible(); await expect(page.getByText('Test footage').first()).toBeVisible(); await expect(page.getByRole('img', { name: /Animal on carriageway at/ })).toBeVisible(); expect(bad).toEqual([]);
});

test('an incident is verified, assigned, handled, resolved and published', async ({ page, browser }) => {
  const bad = watch(page); await signIn(page, 'admin@example.test'); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto('/control/incidents'); await page.getByRole('button', { name: 'Add by hand' }).click();
  const d = page.getByRole('dialog'); await d.getByLabel('Organisation').selectOption({ label: 'Test District Police' }); await d.getByLabel('Category').selectOption({ label: 'Animal on carriageway' }); await d.getByLabel('What was seen').fill('Two cattle standing in the left lane.'); await d.getByLabel('Place', { exact: true }).fill('Ring Road, km 4'); await d.getByRole('region', { name: 'Tap to set the position' }).click(); await d.getByRole('button', { name: 'Add incident' }).click();
  await expect(page.getByText('Did this happen?')).toBeVisible(); const url = page.url(); ref = (await page.locator('.page-head').innerText()).match(/MIS-[\w-]+/)?.[0] ?? '';
  await page.getByRole('button', { name: 'Yes, verify it' }).click(); await page.getByRole('button', { name: 'Verify', exact: true }).click(); await page.getByRole('button', { name: 'Assign a responder' }).click(); await page.getByRole('button', { name: 'Assign', exact: true }).click(); await expect(page.locator('.page-head').getByText('Assigned')).toBeVisible();
  await page.getByRole('button', { name: 'Draft a public notice' }).click(); await page.getByLabel('Title').fill('Cattle on Ring Road'); await page.getByLabel('What should people do?').fill('Slow down near kilometre 4 and keep left.'); await page.getByLabel('Area').fill('Ring Road'); await page.getByRole('button', { name: 'Save draft' }).click(); await expect(page.getByText('A public notice is drafted.')).toBeVisible(); await inspect(page, 'incident');
  const pub = await browser.newContext(), p = await pub.newPage(); await p.goto('/'); await expect(p.getByText('No notices are being published here yet')).toBeVisible();
  await page.goto('/control/publish'); await page.getByText('Published notices').click(); await page.getByText('Map of notices').click(); await page.getByText('Accept reports from the public').click(); await page.getByRole('button', { name: 'Publish', exact: true }).click(); await expect(page.getByRole('button', { name: 'Withdraw' })).toBeVisible(); await inspect(page, 'publish');
  const pbad = watch(p); await p.reload(); await expect(p.getByRole('heading', { name: 'Cattle on Ring Road' })).toBeVisible(); expect(await p.content()).not.toContain(ref || 'MIS-'); await inspect(p, 'public-notices');
  await p.goto('/report'); await p.getByLabel('What did you see?').selectOption({ index: 1 }); await p.getByLabel('Describe it').fill('A tree has fallen across the road.'); await p.getByLabel('Where is it?').fill('Temple Road'); await inspect(p, 'report'); await p.getByRole('button', { name: 'Send report' }).click(); await expect(p.getByText('Your report was sent')).toBeVisible(); const code = await p.locator('.code').innerText(); await p.getByLabel('Report code').fill(code); await p.getByRole('button', { name: 'Check' }).click(); await expect(p.locator('.note.good')).toBeVisible(); expect(pbad).toEqual([]); await pub.close();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), r = await ctx.newPage(), rbad = watch(r); await signIn(r, 'responder@example.test'); await inspect(r, 'responder'); await r.setViewportSize({ width: 390, height: 844 }); await r.getByRole('link', { name: /Animal on carriageway/ }).click(); await r.getByRole('button', { name: 'Accept this work' }).click(); await r.getByRole('button', { name: 'I have arrived' }).click(); await expect(r.locator('.page-head').getByText('On scene')).toBeVisible(); await r.getByRole('button', { name: 'Close as resolved' }).click(); await r.getByLabel('What was the outcome?').fill('Cattle moved to the verge.'); await r.getByRole('button', { name: 'Resolve', exact: true }).click(); await expect(r.locator('.page-head').getByText('Resolved')).toBeVisible();
  await r.goto('/control/people'); await expect(r.getByRole('heading', { name: 'My work' })).toBeVisible(); expect((await r.request.get('/api/v1/people')).status()).toBe(403); expect(rbad).toEqual([]); await ctx.close();
  await page.goto(url); for (const k of ['Created', 'Verified', 'Assigned', 'Accepted', 'Arrived', 'Resolved']) await expect(page.locator('.timeline').getByText(k, { exact: true })).toBeVisible();
  await page.goto('/control/records'); await page.getByRole('button', { name: 'Check for tampering' }).click(); await expect(page.getByText('The whole trail is intact.')).toBeVisible(); await inspect(page, 'records');
  for (const n of ['', '/incidents', '/map', '/settings', '/accuracy']) { await page.goto(`/control${n}`); await expect(page.locator('h1')).toBeVisible(); await page.waitForTimeout(500); await inspect(page, `control${n.replace('/', '-')}`); }
  await page.getByRole('link', { name: 'Settings' }).first().click(); await page.getByRole('button', { name: 'Sign out' }).click(); await expect(page.getByRole('heading', { name: 'Staff sign-in' })).toBeVisible(); await inspect(page, 'sign-in'); expect(bad.filter((x) => !/401/.test(x))).toEqual([]);
});

test('dual-cam multi-agent triage and SPOC approval state machine with confirmation modals', async ({ page }) => {
  const bad = watch(page);
  await signIn(page, 'admin@example.test');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dual-cam');
  await expect(page.getByRole('heading', { name: /Dual-Cam Multi-Agent Triage/ })).toBeVisible();
  await expect(page.getByText(/dual_cam_paired \(blind_spot_flag: true\)/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Mudra Mitra/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Seema Prahari/ })).toBeVisible();
  await page.getByRole('button', { name: 'cam_front_facing (Forward Scene / Road)' }).click();
  await page.getByRole('button', { name: 'Paired Dual-Cam (2 Cameras)' }).click();
  await inspect(page, 'dual-cam');

  // Queue for SPOC Approval (requires confirmation modal)
  await page.getByRole('button', { name: 'Queue for SPOC Approval' }).click();
  const dlg1 = page.getByRole('dialog');
  await expect(dlg1).toBeVisible();
  await dlg1.getByRole('button', { name: 'Confirm Irreversible Action' }).click();
  await expect(page.getByText(/Queued SPOC case SPOC-/)).toBeVisible();

  // Approve SOP (requires confirmation modal)
  await page.getByRole('button', { name: 'Approve SOP' }).first().click();
  const dlg2 = page.getByRole('dialog');
  await expect(dlg2).toBeVisible();
  await dlg2.getByRole('button', { name: 'Confirm Irreversible Action' }).click();
  await expect(page.getByText(/marked approved \(version 2\)/)).toBeVisible();

  // A made-up example can be practised on, but it can never be published.
  await expect(page.getByText('Made-up example', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish Public Advisory' })).toHaveCount(0);
  // The dispatch board starts empty and holds only units that staff add.
  await page.goto('/dispatch');
  await expect(page.getByText('No units yet.', { exact: false })).toBeVisible();
  await page.getByLabel('Call sign').fill('TEST-1'); await page.getByLabel('Type of unit').fill('Ambulance'); await page.getByLabel('Area covered').fill('Test zone');
  await page.getByRole('button', { name: 'Add unit' }).click();
  await expect(page.getByText('TEST-1', { exact: true })).toBeVisible();
  await inspect(page, 'dispatch-board');
  await page.getByRole('button', { name: 'Remove TEST-1' }).click();
  await expect(page.getByText('No units yet.', { exact: false })).toBeVisible();
  expect(bad.filter((x) => !/401/.test(x))).toEqual([]);
});

test('continuous 11-stage reporting on /alerts and all 6 interactive workflows on /workflows', async ({ page }) => {
  const bad = watch(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/alerts');
  await expect(page.getByRole('heading', { name: /Automated Alerts & Continuous 11-Stage Reporting/ })).toBeVisible();
  await expect(page.getByText(/RUNNING \(3s pulse\)/)).toBeVisible();
  await expect(page.getByText(/Stage 11 \(Audit Record\)/)).toBeVisible();
  // Wait for automatic alert to fire without pressing anything (<= 12s)
  await expect(page.getByText(/ALERT - /).first()).toBeVisible({ timeout: 14_000 });
  await expect(page.getByText(/Persistent Reporting Log/)).toBeVisible();
  // Test Pause triggers Reporting Stopped Alert, then Resume
  await page.getByRole('button', { name: 'Pause automated alerts' }).click();
  await expect(page.getByText(/Reporting Stopped Alert/)).toBeVisible();
  await page.getByRole('button', { name: 'Resume automated alerts' }).click();
  await expect(page.getByText(/RUNNING \(3s pulse\)/)).toBeVisible();
  // Test Daily Route save
  await page.getByRole('button', { name: 'Save my route' }).click();
  await expect(page.getByText(/Proactive traffic updates enabled/).first()).toBeVisible();
  await inspect(page, 'alerts');

  // Test all 6 workflows on /workflows
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/workflows');
  await expect(page.getByRole('heading', { name: /Open Agentic Safety Network - Six Workflows/ })).toBeVisible();
  for (const wf of ['sakhi', 'sadak', 'agni', 'parivar', 'jan', 'nagrik']) {
    await page.getByRole('button', { name: `Run ${wf} sample` }).click();
  }
  await expect(page.getByText('awaiting_human_review').first()).toBeVisible();
  await page.getByRole('button', { name: 'SPOC Approve', exact: true }).first().click();
  await expect(page.getByText('approved', { exact: true }).first()).toBeVisible();
  await inspect(page, 'workflows');
  expect(bad.filter((x) => !/401|503/.test(x))).toEqual([]);
});


