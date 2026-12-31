import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const CLIP = fileURLToPath(new URL('fixtures/cattle-still.webm', import.meta.url)), PASS = 'correct horse battery staple', SIZES = [[390, 844], [820, 1180], [1440, 900]] as const;
const shots = process.env['SHOTS'];
test.describe.configure({ mode: 'serial' });

/** Third-party map tiles and the embedded Google Maps controls are outside our DOM and cannot be made accessible here. */
function watch(page: Page) { const bad: string[] = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/(openstreetmap|arcgisonline|mt[0-3]\.google\.com|\/api\/v1\/cctv\/frame)/.test(m.text() + m.location().url)) bad.push(m.text()); }); page.on('pageerror', (e) => bad.push(e.message)); return bad; }
async function inspect(page: Page, name: string) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} is wider than the screen at ${width}`).toBeLessThanOrEqual(0);
    if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.leaflet-container, .ge-sv').analyze();
    expect(r.violations.map((v) => `${name} at ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
}
const signIn = async (page: Page, email: string) => { await page.goto('/control'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(PASS); await page.getByRole('button', { name: 'Sign in' }).click(); await expect(page.getByRole('navigation', { name: /Control room/ }).first()).toBeAttached(); };
let invite = '', ref = '';

test('nothing is public before an administrator chooses it', async ({ page }) => {
  const bad = watch(page); await page.goto('/'); await expect(page.getByText('This service is not set up yet.')).toBeVisible(); await expect(page.getByRole('link', { name: '112 All emergencies' })).toHaveAttribute('href', 'tel:112');
  await inspect(page, 'public-empty'); await page.goto('/report'); await expect(page.getByText('Reports are not being accepted here yet')).toBeVisible(); await page.goto('/guides'); await inspect(page, 'guides'); await page.goto('/privacy'); await inspect(page, 'privacy'); expect(bad).toEqual([]);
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
  await expect(page.getByText('CORRIDOR TRACE: DL-3C-AX-4821')).toBeVisible();
  await page.getByRole('button', { name: 'Handoff Next Cam ->' }).click();
  await expect(page.getByText(/HANDOFF \(2\/3\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Handoff Next Cam ->' }).click();
  await expect(page.getByText(/HANDOFF \(3\/3\)/)).toBeVisible();
  await page.getByRole('button', { name: 'East' }).click();
  await expect(page.locator('iframe[title="Real Street View 360"]')).toHaveAttribute('src', /https:\/\/www\.google\.com\/maps\/embed\?.*!3f90!/);
  await inspect(page, 'gods-eye');
  expect(bad).toEqual([]);
});

test('public command tabs stay read-only and render without errors or accessibility violations', async ({ page }) => {
  const bad = watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Make India Safe Command' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /God's Eye Quick Acquire/ })).toBeVisible();

  await page.goto('/crime-ops');
  await expect(page.getByRole('heading', { name: 'Crime Ops & Enforcement' })).toBeVisible();
  await expect(page.getByText('Staff Sign-In Required for Enforcement & Dispatch.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Staff sign in' })).toHaveAttribute('href', '/control');
  await expect(page.getByRole('button', { name: /Verify incident/ })).toHaveCount(0);
  await inspect(page, 'command-crime-ops');

  await page.goto('/cameras');
  await page.getByRole('button', { name: 'India ICCC Map Corridors (12)' }).click();
  await expect(page.locator('.ge-cam')).toHaveCount(12);
  await expect(page.getByText('MAP CORRIDOR (SAT/360)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Global Map Anchors (7)' }).click();
  await expect(page.locator('.ge-cam')).toHaveCount(7);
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
  await expect(page.getByText('Staff Sign-In Required for Enforcement & Dispatch.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dispatch' })).toHaveCount(0);
  await inspect(page, 'command-dispatch');

  expect(bad).toEqual([]);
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
  await page.goto('/crime-ops');
  await expect(page.getByRole('heading', { name: 'Crime Ops & Enforcement' })).toBeVisible();
  const opsCase = page.locator('article.card').filter({ hasText: ref }).first();
  await opsCase.getByLabel('Legal section for recorded action').fill('Motor Vehicles Act Section 184');
  await opsCase.getByLabel('Challan amount (INR)').fill('5000');
  await opsCase.getByRole('button', { name: 'Record e-Challan action' }).click();
  await expect(opsCase.getByText(/challan · ECH-/)).toBeVisible();
  const certificate = page.waitForEvent('download');
  await opsCase.getByRole('button', { name: 'Download BSA Sec 63 certificate' }).click();
  expect((await certificate).suggestedFilename()).toMatch(/ECH-.*-certificate\.json/);
  await page.reload();
  await expect(page.locator('article.card').filter({ hasText: ref }).first().getByText(/challan · ECH-/)).toBeVisible();
  await page.goto('/dispatch');
  await page.getByLabel('Unit code').fill('TEST-PCR-01');
  await page.getByLabel('Unit type').fill('Police response unit');
  await page.getByLabel('Zone').fill('Test District');
  await page.getByRole('button', { name: 'Add response unit' }).click();
  await page.getByLabel('New readiness check').fill('Test readiness verification');
  await page.getByRole('button', { name: 'Add check' }).click();
  const unitRow = page.locator('li').filter({ hasText: 'TEST-PCR-01' });
  await unitRow.getByLabel('Incident for dispatch').selectOption({ label: `${ref} · Animal on carriageway` });
  await unitRow.getByRole('button', { name: 'Dispatch' }).click();
  await expect(unitRow.getByText(/dispatched/)).toBeVisible();
  await expect(page.getByLabel('Test readiness verification')).toBeEnabled();
  await page.getByLabel('Test readiness verification').check();
  await page.reload();
  await expect(page.locator('li').filter({ hasText: 'TEST-PCR-01' }).getByText(/dispatched/)).toBeVisible();
  await expect(page.getByLabel('Test readiness verification')).toBeChecked();
  await page.goto('/control/records');
  await page.getByRole('button', { name: 'Check for tampering' }).click();
  await expect(page.getByText('The whole trail is intact.')).toBeVisible();
  await page.goto(url);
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
