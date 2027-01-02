/** Updates for one person: what is near them, and what is on their daily route. Every incident here is made up. No live traffic or accident source is connected. */
export interface Spot { lat: number; lon: number }
export interface Place extends Spot { id: string; name: string }
export const PLACES: Place[] = [
  { id: 'gk2', name: 'Greater Kailash 2, New Delhi', lat: 28.5335, lon: 77.2434 }, { id: 'cyber-city', name: 'Cyber City, Gurugram', lat: 28.4949, lon: 77.0887 }, { id: 'saket', name: 'Saket, New Delhi', lat: 28.5245, lon: 77.2066 }, { id: 'cp', name: 'Connaught Place, New Delhi', lat: 28.6315, lon: 77.2167 },
  { id: 'dwarka', name: 'Dwarka Sector 21, New Delhi', lat: 28.5522, lon: 77.0583 }, { id: 'noida-18', name: 'Sector 18, Noida', lat: 28.5708, lon: 77.3261 }, { id: 'bkc', name: 'Bandra Kurla Complex, Mumbai', lat: 19.0662, lon: 72.8693 }, { id: 'andheri', name: 'Andheri East, Mumbai', lat: 19.1155, lon: 72.8727 },
  { id: 'koramangala', name: 'Koramangala, Bengaluru', lat: 12.9352, lon: 77.6245 }, { id: 'whitefield', name: 'Whitefield, Bengaluru', lat: 12.9698, lon: 77.75 },
];
export const inIndia = (p: Spot) => p.lat >= 6.5 && p.lat <= 37.5 && p.lon >= 68 && p.lon <= 97.5;
const rad = (d: number) => (d * Math.PI) / 180;
export function kmBetween(a: Spot, b: Spot): number { const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2; return 12_742 * Math.asin(Math.sqrt(h)); }
/** Distance from a point to the straight line between two places. */
function kmFromLine(p: Spot, a: Spot, b: Spot): number { const k = Math.cos(rad(p.lat)), x = (q: Spot): [number, number] => [(q.lon - a.lon) * k * 111.3, (q.lat - a.lat) * 111.3], [px, py] = x(p), [bx, by] = x(b), t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1))); return Math.hypot(px - t * bx, py - t * by); }

type Level = 'LOW' | 'ELEVATED' | 'CRITICAL';
interface Phase { fromS: number; severity: Level; text: string; delayMin: number; resolved?: true }
interface Incident extends Spot { id: string; kind: 'accident' | 'congestion' | 'closure'; where: string; todo: string; avoid: string; alternate: string; phases: Phase[] }
export const SAMPLE_INCIDENTS: Incident[] = [
  { id: 'near-1', kind: 'accident', where: 'Outer Ring Road, near the Chirag Delhi flyover', lat: 28.5402, lon: 77.2338, todo: 'Keep left and let ambulances through. If you saw it and someone is hurt, call 108 or 112.', avoid: 'Avoid the flyover and its slip road. Do not stop to film.', alternate: 'Use Press Enclave Marg.', phases: [{ fromS: 3, severity: 'ELEVATED', text: 'Two vehicles have collided.', delayMin: 6 }, { fromS: 15, severity: 'CRITICAL', text: 'One lane is blocked and someone may be hurt.', delayMin: 12 }, { fromS: 36, severity: 'LOW', text: 'The road is clear again.', delayMin: 0, resolved: true }] },
  { id: 'route-1', kind: 'congestion', where: 'Mehrauli-Gurugram Road, near Sultanpur', lat: 28.5128, lon: 77.1602, todo: 'Leave earlier, or take the other way.', avoid: 'Avoid the stretch by the metro station.', alternate: 'Use Mandi Road.', phases: [{ fromS: 6, severity: 'ELEVATED', text: 'Traffic is building up.', delayMin: 10 }, { fromS: 21, severity: 'ELEVATED', text: 'Traffic is now very slow.', delayMin: 18 }, { fromS: 60, severity: 'LOW', text: 'Traffic is moving normally again.', delayMin: 0, resolved: true }] },
  { id: 'route-2', kind: 'closure', where: 'The slip road into Cyber City', lat: 28.4965, lon: 77.0949, todo: 'Follow the signs to the next exit.', avoid: 'Avoid the closed slip road.', alternate: 'Use the next exit and come back by the service road.', phases: [{ fromS: 12, severity: 'ELEVATED', text: 'The slip road is closed.', delayMin: 7 }, { fromS: 75, severity: 'LOW', text: 'The slip road is open again.', delayMin: 0, resolved: true }] },
];
export interface PersonalItem { id: string; phase: number; kind: Incident['kind']; where: string; km: number; severity: Level; text: string; delayMin: number; resolved: boolean; todo: string; avoid: string; alternate: string }
const now = (i: Incident, ms: number, km: number): PersonalItem | null => { const n = i.phases.findLastIndex((p) => ms >= p.fromS * 1000), p = i.phases[n]; return p ? { id: i.id, phase: n, kind: i.kind, where: i.where, km: Math.round(km * 10) / 10, severity: p.severity, text: p.text, delayMin: p.delayMin, resolved: !!p.resolved, todo: i.todo, avoid: i.avoid, alternate: i.alternate } : null; };
/** msSinceStart is how long the sample story has been running. */
export const nearMe = (me: Spot, radiusKm: number, msSinceStart: number): PersonalItem[] => SAMPLE_INCIDENTS.map((i) => ({ i, km: kmBetween(me, i) })).filter((x) => x.km <= radiusKm).sort((a, b) => a.km - b.km).map((x) => now(x.i, msSinceStart, x.km)).filter((x) => x !== null);

export const STRIP_KM = 2;
/** With no routing service connected, "on the route" means within 2 km of the straight line between the two places. */
export function onRoute(from: Place, to: Place, depart: string, msSinceStart: number): { items: PersonalItem[]; delayMin: number; alternate: string | null; leaveBy: string } {
  const items = SAMPLE_INCIDENTS.filter((i) => kmFromLine(i, from, to) <= STRIP_KM).map((i) => now(i, msSinceStart, kmBetween(from, i))).filter((x) => x !== null), delayMin = items.reduce((n, i) => n + i.delayMin, 0), worst = items.filter((i) => !i.resolved).sort((a, b) => b.delayMin - a.delayMin)[0];
  const [h = 9, m = 0] = depart.split(':').map(Number), t = (h * 60 + m - delayMin + 1440) % 1440; return { items, delayMin, alternate: worst?.alternate ?? null, leaveBy: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` };
}
