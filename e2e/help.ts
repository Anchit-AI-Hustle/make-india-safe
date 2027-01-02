import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const PASS = 'correct horse battery staple';
const SIZES = [[390, 844], [820, 1180], [1440, 900]] as const, shots = process.env['SHOTS'];

/** The background map comes from another server, so its pictures are the one failure that is not ours. */
export function watch(page: Page) { const bad: string[] = []; page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/(openstreetmap|arcgisonline|mt[0-3]\.google\.com|\/api\/v1\/cctv\/frame)/.test(m.text() + m.location().url)) bad.push(m.text()); }); page.on('pageerror', (e) => bad.push(e.message)); return bad; }
export async function inspect(page: Page, name: string) {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} is wider than the screen at ${width}`).toBeLessThanOrEqual(0);
    if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.leaflet-container, .ge-sv').analyze();
    expect(r.violations.map((v) => `${name} at ${width}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
}
