import { expect, test, type Page } from '@playwright/test';
import { inspect, PASS, watch } from './help.ts';

/** The place search and the 360 box belong to other companies. Here they answer as they really do, so the test does not depend on them. */
async function outside(page: Page, country = 'in') {
  await page.route('https://nominatim.openstreetmap.org/**', (r) => r.request().url().includes('/reverse')
    ? r.fulfill({ json: { display_name: 'Test Road, Test City', address: { country_code: country } } })
    : r.fulfill({ json: r.request().url().includes('Jaipur') ? [{ lat: '26.9124', lon: '75.7873', display_name: 'Jaipur, Rajasthan, India' }] : [] }));
  await page.route('https://www.google.com/maps/embed**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>360</title>' }));
}
/** The public site runs without its server for now. This is what it answers there. */
const noServer = (page: Page) => page.route('**/api/v1/public', (r) => r.fulfill({ json: { connected: false, welcome: 'The control room is not connected yet.', show: { advisories: false, map: false, stats: false, reports: false }, advisories: [], stats: null, categories: [], areas: [], needsSetup: false } }));
const pano = (page: Page) => page.locator('iframe.ge-sv');

test("H. God's Eye finds a place, shows it on the map and opens the 360 picture", async ({ page }) => {
  const bad = watch(page); await outside(page); await noServer(page); await page.goto('/gods-eye');
  await expect(page.getByRole('heading', { name: "God's Eye View" })).toBeVisible();
  // It says plainly that no camera is connected, and never that something is live.
  await expect(page.getByText('No camera is connected to this site yet')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/LIVE CCTV|TRIANGULAT|HANDOFF|Global|FoV|REAL-TIME/i);
  await expect(page.locator('[data-place]')).toHaveCount(3);
  // The name layers lie over the satellite picture, so their tiles must stay see-through.
  await expect.poll(() => page.locator('.leaflet-tile').evaluateAll((l) => l.length > 0 && l.every((x) => getComputedStyle(x).backgroundColor === 'rgba(0, 0, 0, 0)'))).toBe(true);
  await page.getByRole('button', { name: 'Mumbai', exact: true }).click();
  await expect(page.getByTestId('now-showing')).toContainText('Bandra Kurla Complex'); await expect(pano(page)).toHaveAttribute('src', /!1d19\.068!2d72\.869!/);
  await page.getByLabel('Search for a place in India').fill('Jaipur'); await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('now-showing')).toContainText('Jaipur'); await expect(pano(page)).toHaveAttribute('src', /!1d26\.9124!2d75\.7873!/);
  // Nobody has checked this place, so it says so and offers one that was checked.
  await expect(page.getByText(/Google may have no picture here/)).toBeVisible(); await page.getByRole('button', { name: /^Go to the nearest checked place/ }).click(); await expect(page.getByText(/Google may have no picture here/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Face east' }).click(); await expect(pano(page)).toHaveAttribute('src', /!3f90!/); await page.getByRole('button', { name: 'Turn right' }).click(); await expect(pano(page)).toHaveAttribute('src', /!3f135!/);
  await expect(page.getByText(/took on an earlier day/)).toBeVisible();
  await inspect(page, 'gods-eye'); expect(bad).toEqual([]);
});

test("H. God's Eye refuses places outside India and says when nothing is found", async ({ page }) => {
  await outside(page); await page.goto('/gods-eye'); const search = page.getByLabel('Search for a place in India'), go = page.getByRole('button', { name: 'Search', exact: true });
  const before = await pano(page).getAttribute('src');
  for (const q of ['51.5, -0.12', 'Nowhere at all']) { await search.fill(q); await go.click(); await expect(page.getByTestId('search-says')).toContainText(/Only places in India|was not found/); }
  // A number plate is not something this site looks for.
  await search.fill('DL-3C-AX-4821'); await go.click(); await expect(page.getByTestId('search-says')).toContainText('was not found'); expect(await pano(page).getAttribute('src')).toBe(before);
  await page.goto('/gods-eye?lat=1.29&lon=103.85'); await expect(page.getByTestId('now-showing')).not.toContainText('1.29');
  // Just over the border: the box around India also holds its neighbours.
  await outside(page, 'np'); await page.goto('/gods-eye?lat=27.7172&lon=85.324'); await expect(page.getByText('This point is outside India')).toBeVisible(); await expect(pano(page)).toHaveCount(0);
});

const fakeCamera = (page: Page) => page.addInitScript(() => {
  const c = Object.assign(document.createElement('canvas'), { width: 320, height: 240 }), g = c.getContext('2d')!; let n = 0;
  const draw = setInterval(() => { g.fillStyle = `hsl(${n++ * 9 % 360} 60% 40%)`; g.fillRect(0, 0, 320, 240); }, 100);
  Object.assign(globalThis, { freeze: () => clearInterval(draw) });
  navigator.mediaDevices.getUserMedia = async () => { if ((globalThis as any).refuse) throw new DOMException('no', 'NotAllowedError'); return c.captureStream(10); };
});

test('H. this device\'s camera is a real live picture, and says so when it stops', async ({ page }) => {
  const bad = watch(page); await outside(page); await noServer(page); await fakeCamera(page); await page.goto('/cameras');
  await expect(page.getByRole('heading', { name: 'CCTV Wall' })).toBeVisible(); await expect(page.getByText('No camera is connected to this site yet')).toBeVisible(); await expect(page.locator('[data-place]')).toHaveCount(12);
  await page.evaluate(() => { (globalThis as any).refuse = true; }); await page.getByRole('button', { name: 'Use this device\'s camera' }).click(); await expect(page.getByText(/The camera could not be opened/)).toBeVisible();
  await page.evaluate(() => { (globalThis as any).refuse = false; }); await page.getByRole('button', { name: 'Use this device\'s camera' }).click();
  const state = page.getByTestId('device-camera'); await expect(state).toHaveText('Live');
  await page.getByRole('button', { name: 'Take a picture' }).click(); const shot = page.locator('[data-capture]'); await expect(shot).toHaveCount(1);
  // The picture is never given a place on the map that nobody confirmed.
  await expect(shot).toContainText('Place not recorded'); await expect(shot).not.toContainText(/\d{2}\.\d{4,}/); await expect(shot.getByRole('button', { name: /Send to the control room/ })).toHaveCount(0);
  await inspect(page, 'cctv-wall');
  await page.evaluate(() => (globalThis as any).freeze()); await expect(state).toHaveText('Picture has stopped', { timeout: 9000 });
  await page.getByRole('button', { name: 'Stop the camera' }).click(); await expect(state).toHaveCount(0); expect(bad).toEqual([]);
});

test('H. leaving the page while the browser asks for the camera does not leave the camera on', async ({ page }) => {
  await outside(page); await noServer(page); await fakeCamera(page); await page.goto('/cameras');
  await page.evaluate(() => { const real = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async (c) => { const s = await real(c); (globalThis as any).given = s; await new Promise((ok) => { (globalThis as any).allow = ok; }); return s; }; });
  await page.getByRole('button', { name: 'Use this device\'s camera' }).click(); await expect(page.getByRole('button', { name: 'Waiting for permission' })).toBeDisabled();
  await page.evaluate(() => { history.pushState(null, '', '/guides'); dispatchEvent(new PopStateEvent('popstate')); }); await expect(page.getByRole('heading', { name: 'CCTV Wall' })).toHaveCount(0);
  await page.evaluate(() => (globalThis as any).allow()); await expect.poll(() => page.evaluate(() => (globalThis as any).given.getTracks().every((x: MediaStreamTrack) => x.readyState === 'ended'))).toBe(true);
});

test('H. without a server the home page says so, and never shows a zero as if all were well', async ({ page }) => {
  await outside(page); await noServer(page); await page.route('**/api/v1/public/ops', (r) => r.fulfill({ json: { connected: false } })); await page.goto('/');
  const open = page.locator('.figures div', { hasText: 'Open incidents' }); await expect(open).toContainText('Not connected'); await page.goto('/crime-ops'); await expect(page.getByText(/there are no counts to show/)).toBeVisible();
  await page.unroute('**/api/v1/public/ops'); await page.route('**/api/v1/public/ops', (r) => r.fulfill({ status: 500, json: {} })); await page.goto('/'); await expect(open).toContainText('Not known');
});

test('H. a link to a place abroad says that it was refused, and general words are searched for', async ({ page }) => {
  await outside(page); await noServer(page); await page.goto('/gods-eye?lat=31.55&lon=74.35'); await expect(page.getByTestId('search-says')).toContainText('does not point to a place in India'); await expect(page.getByTestId('now-showing')).toContainText('New Delhi');
  // A short name is written out, and a general word is searched for instead of jumping to one of our places.
  const asked: string[] = []; page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/search') asked.push(u.searchParams.get('q')!); });
  const box = page.getByLabel('Search for a place in India'); for (const q of ['GK2 Delhi', 'market']) { await box.fill(q); await page.getByRole('button', { name: 'Search', exact: true }).click(); await expect(page.getByTestId('search-says')).toContainText('was not found'); }
  expect(asked).toEqual(['Greater Kailash II, Delhi', 'GK2 Delhi', 'market']);
});

test('H. a satellite picture can never be sent as evidence', async ({ page }) => {
  await outside(page); await page.goto('/gods-eye'); await expect(page.locator('[data-place]').first()).toContainText('Satellite picture, not live'); await expect(page.getByText('Only signed-in staff can see connected cameras')).toBeVisible();
  await expect(page.getByRole('button', { name: /Capture|Escalate/i })).toHaveCount(0);
});

test('H. a registered camera shows its real picture and its age, and a failed one shows a failure', async ({ page, request }) => {
  await outside(page); await page.goto('/setup'); const code = page.getByLabel('Setup code'); await page.waitForTimeout(1500);
  if (await code.isVisible()) { await code.fill('TEST-ONLY-SETUP-CODE'); await page.getByLabel('Your name').fill('Test Admin'); await page.getByLabel('Email').fill('admin@example.test'); await page.getByLabel('New password').fill(PASS); await page.getByLabel('Type it again').fill(PASS); await page.locator('form button').last().click(); }
  else { await page.goto('/control'); await page.getByLabel('Email').fill('admin@example.test'); await page.getByLabel('Password').fill(PASS); await page.getByRole('button', { name: 'Sign in' }).click(); }
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  const call = async (path: string, data: unknown) => (await page.request.post(`/api/v1${path}`, { data, headers: { 'x-mis': '1' } })).json() as Promise<any>;
  const org = (await call('/organisations', { name: `Camera Test ${Date.now()}`, kind: 'police', area: 'Test' })).id as string;
  const cam = await call('/cameras', { orgId: org, name: 'Wall test camera', place: 'Test Road', lat: 28.6, lon: 77.2, source: 'edge', owner: 'Test owner', lawfulBasis: 'Test order, not a real camera', authorised: true });
  await page.goto('/cameras'); const tile = page.locator('[data-camera]', { hasText: 'Wall test camera' }); await expect(tile).toContainText('Not connected'); await expect(tile.locator('img')).toHaveCount(0);
  const { key } = await call(`/cameras/${cam.id}/key`, {});
  const jpg = Buffer.from((await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 48 }); c.getContext('2d')!.fillRect(0, 0, 30, 30); return c.toDataURL('image/jpeg'); })).split(',')[1]!, 'base64');
  expect((await request.put('/api/v1/device/frame', { data: jpg, headers: { authorization: `Bearer ${key}`, 'content-type': 'image/jpeg' } })).status()).toBe(200);
  await page.getByRole('button', { name: 'Check again' }).click(); await expect(tile.locator('img')).toBeVisible(); await expect(tile).toContainText(/Live.*picture from \d+ seconds? ago/s);
  await page.goto('/control/map'); await expect(page.locator('[data-camera]', { hasText: 'Wall test camera' }).locator('img')).toBeVisible(); await inspect(page, 'control-map');
  await page.route(`**/api/v1/cameras/${cam.id}/frame`, (r) => r.fulfill({ status: 500, json: { error: 'broken' } })); await page.goto('/cameras'); await expect(tile).toContainText('The picture could not be loaded');
  await page.request.post(`/api/v1/cameras/${cam.id}/active`, { data: { active: false }, headers: { 'x-mis': '1' } });
});
