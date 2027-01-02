import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { Reporter, samplePulse } from '@mis/engine/safety';
import { Core, toBytes, type Env } from '../src/core.ts';
import { sha256, totp } from '../src/secure.ts';

const B = 'https://app.test/api/v1', jpg = (n = 0, size = 2000) => { const b = new Uint8Array(size).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
class Client {
  cookie = ''; constructor(readonly ip = '10.0.0.1') {}
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const raw = body instanceof Uint8Array, r = await SELF.fetch(B + path, { method, headers: { 'x-mis': '1', 'cf-connecting-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: raw ? (body as BodyInit) : JSON.stringify(body) } : {}) });
    const set = r.headers.get('set-cookie'); if (set) this.cookie = set.split(';')[0]!;
    const type = r.headers.get('content-type') ?? '', data = type.includes('json') ? await r.json() : type.startsWith('image/') ? new Uint8Array(await r.arrayBuffer()) : await r.text();
    return { status: r.status, data: data as any, headers: r.headers };
  }
  get = (p: string) => this.call('GET', p); post = (p: string, b: unknown = {}) => this.call('POST', p, b);
}
const inside = async <R,>(f: (c: Core) => Promise<R> | R): Promise<R> => { const ns = (env as unknown as Env).CORE; return runInDurableObject(ns.get(ns.idFromName('main')), (c: Core) => f(c)); };
const pass = (e: string) => sha256(`pw:${e}`);
const engine = { contract: 'engine/v1', version: '1.0.0', models: ['m'], sourceSha256: sha256('clip'), sampleFps: 5 };
const event = (o = {}) => ({ type: 'collision_suspected', confidence: 0.8, startS: 3, endS: 5, bbox: [0, 0, 0.5, 0.5], explanation: 'A car and a car came into contact.', evidenceTimeS: 3.5, ...o });

const basis = 'Test recording made for this check';
const admin = new Client(), anon = new Client('10.9.9.9'); let north = '', south = '';
const people: Record<string, Client & { id?: string }> = {};
async function join(key: string, role: string, orgId?: string) {
  const email = `${key}@test.example`, r = await admin.post('/people', { name: `Test ${key}`, email, role, orgId }); expect(r.status).toBe(201);
  const c = new Client(`10.1.0.${Object.keys(people).length}`) as Client & { id?: string }; expect((await c.post('/auth/accept', { invite: r.data.invite, email, proof: pass(email) })).status).toBe(200); c.id = r.data.id; people[key] = c;
}
const manual = async (c: Client, o = {}) => (await c.post('/incidents', { category: 'theft', severity: 'medium', summary: 'Test entry for checks', place: 'Test road', lat: 28.6, lon: 77.2, ...o })).data;

beforeAll(async () => {
  expect((await admin.post('/setup', { code: 'wrong', name: 'Admin One', email: 'admin@test.example', proof: pass('admin@test.example') })).status).toBe(403);
  expect((await admin.post('/setup', { code: 'test-setup-code', name: 'Admin One', email: 'admin@test.example', proof: pass('admin@test.example') })).status).toBe(201);
  north = (await admin.post('/organisations', { name: 'North Control', kind: 'police', area: 'North' })).data.id; south = (await admin.post('/organisations', { name: 'South Control', kind: 'police', area: 'South' })).data.id;
  for (const r of ['supervisor', 'operator', 'responder', 'auditor']) { await join(`n_${r}`, r, north); await join(`s_${r}`, r, south); }
});

describe('accounts', () => {
  it('lets setup run once only', async () => { expect((await anon.post('/setup', { code: 'test-setup-code', name: 'Second', email: 'x@test.example', proof: pass('x') })).status).toBe(409); });
  it('refuses requests without the app header or from another site', async () => {
    expect((await admin.call('POST', '/organisations', { name: 'Evil', kind: 'other', area: '' }, { 'x-mis': '' })).status).toBe(403);
    expect((await admin.call('POST', '/organisations', { name: 'Evil', kind: 'other', area: '' }, { origin: 'https://evil.test' })).status).toBe(403);
  });
  it('sets a cookie scripts and other sites cannot use', async () => {
    const c = new Client('10.2.0.1'), r = await c.post('/auth/login', { email: 'admin@test.example', proof: pass('admin@test.example') }), s = r.headers.get('set-cookie')!; expect(r.status).toBe(200); for (const k of ['HttpOnly', 'Secure', 'SameSite=Strict', '__Host-']) expect(s).toContain(k);
    expect((await c.get('/session')).data).toEqual({ signedIn: true }); await c.post('/auth/logout'); expect((await c.get('/session')).data).toEqual({ signedIn: false }); expect((await c.get('/me')).status).toBe(401);
  });
  it('gives the same answer for a wrong password and an unknown email, then locks', async () => {
    const c = new Client('10.2.0.2'), a = await c.post('/auth/login', { email: 'n_auditor@test.example', proof: pass('nope') }), b = await c.post('/auth/login', { email: 'nobody@test.example', proof: pass('nope') }); expect([a.status, a.data]).toEqual([b.status, b.data]);
    for (let i = 0; i < 7; i++) await c.post('/auth/login', { email: 'n_auditor@test.example', proof: pass('nope') }); expect((await c.post('/auth/login', { email: 'n_auditor@test.example', proof: pass('n_auditor@test.example') })).status).toBe(429);
  });
  it('requires a fresh authenticator code once two-step sign-in is on', async () => {
    const c = people['s_auditor']!, { data } = await c.post('/me/mfa/start'), step = () => Math.floor(Date.now() / 30000); expect((await c.post('/me/mfa/confirm', { code: totp(data.secret, step() - 1) })).data).toEqual({ mfa: true });
    const l = new Client('10.2.0.3'), who = { email: 's_auditor@test.example', proof: pass('s_auditor@test.example') }; expect((await l.post('/auth/login', who)).data).toEqual({ needsCode: true }); expect((await l.get('/me')).status).toBe(401);
    const code = totp(data.secret, step()); expect((await l.post('/auth/login', { ...who, code })).status).toBe(200); expect((await new Client('10.2.0.4').post('/auth/login', { ...who, code })).status).toBe(401);
  });
  it('ends sessions when access is revoked', async () => { await join('temp', 'operator', north); expect((await people['temp']!.get('/me')).status).toBe(200); await admin.post(`/people/${people['temp']!.id}/access`, { active: false }); expect((await people['temp']!.get('/me')).status).toBe(401); });
  it('stops a supervisor creating or resetting administrators and supervisors', async () => {
    const s = people['n_supervisor']!; expect((await s.post('/people', { name: 'Bad', email: 'b@test.example', role: 'admin' })).status).toBe(403); expect((await s.post('/people', { name: 'Bad', email: 'b@test.example', role: 'supervisor' })).status).toBe(403);
    expect((await s.post('/people', { name: 'Bad', email: 'b@test.example', role: 'operator', orgId: south })).status).toBe(403); expect((await s.post(`/people/${people['s_operator']!.id}/invite`)).status).toBe(404);
  });
});

describe('permissions', () => {
  it('needs a session on every private address', async () => { for (const p of ['/me', '/incidents', '/cameras', '/people', '/settings', '/audit', '/overview', '/hotspots', '/alerts', '/advisories', '/reports/incidents.csv', '/organisations', '/categories']) expect((await anon.get(p)).status, p).toBe(401); });
  it('keeps organisations apart', async () => {
    const i = await manual(people['n_operator']!), o = people['s_operator']!; expect((await o.get(`/incidents/${i.id}`)).status).toBe(404); expect((await o.post(`/incidents/${i.id}/verify`)).status).toBe(404); expect((await o.post(`/incidents/${i.id}/notes`, { note: 'x' })).status).toBe(404);
    expect((await o.get('/incidents')).data.items.every((x: any) => x.orgId === south)).toBe(true); expect((await o.get(`/incidents?org=${north}`)).data.total).toBe(0); expect((await admin.get('/incidents')).data.items.some((x: any) => x.id === i.id)).toBe(true);
  });
  it('shows responders only their own assignments and auditors no actions', async () => {
    const i = await manual(people['n_operator']!); expect((await people['n_responder']!.get(`/incidents/${i.id}`)).status).toBe(404); expect((await people['n_auditor']!.get(`/incidents/${i.id}`)).status).toBe(200);
    for (const m of ['verify', 'dismiss', 'assign', 'resolve']) expect((await people['n_auditor']!.post(`/incidents/${i.id}/${m}`, { note: 'reason' })).status).toBe(403); expect((await people['n_auditor']!.post(`/incidents/${i.id}/notes`, { note: 'x' })).status).toBe(403);
  });
  it('keeps settings, publishing and organisations for administrators', async () => { const s = people['n_supervisor']!; expect((await s.get('/settings')).status).toBe(403); expect((await s.call('PUT', '/settings', { 'public.reports': true })).status).toBe(403); expect((await s.post('/organisations', { name: 'Mine', kind: 'other', area: '' })).status).toBe(403); expect((await s.get('/audit')).status).toBe(403); });
});

describe('incident workflow', () => {
  it('runs from detection to resolution with a person at each step', async () => {
    const op = people['n_operator']!, re = people['n_responder']!, r = await op.post('/incidents/analysis', { basis, place: 'Ring Road', lat: 28.61, lon: 77.21, engine, events: [event()] }); expect(r.status).toBe(201); const id = r.data.incidents[0].id;
    expect((await op.post(`/incidents/${id}/assign`, { responderId: re.id })).status).toBe(409);
    expect((await op.post(`/incidents/${id}/verify`, { severity: 'high' })).data.state).toBe('verified'); expect((await op.post(`/incidents/${id}/assign`, { responderId: people['s_responder']!.id })).status).toBe(400);
    expect((await op.post(`/incidents/${id}/assign`, { responderId: re.id })).data.state).toBe('assigned'); expect((await re.get('/alerts')).data[0].incidentId).toBe(id); expect((await op.post(`/incidents/${id}/acknowledge`)).status).toBe(403);
    expect((await re.post(`/incidents/${id}/acknowledge`)).data.state).toBe('acknowledged'); expect((await re.post(`/incidents/${id}/arrive`)).data.state).toBe('on_scene'); expect((await re.post(`/incidents/${id}/resolve`)).status).toBe(400); expect((await re.post(`/incidents/${id}/resolve`, { note: 'Road cleared' })).data.state).toBe('resolved');
    const d = (await op.get(`/incidents/${id}`)).data; expect(d.timeline.map((t: any) => t.kind)).toEqual(['created', 'verified', 'assigned', 'acknowledged', 'on_scene', 'resolved']); expect(d.verifiedBy).toBe('Test n_operator'); expect(d.dueAt).toBeNull();
  });
  it('folds repeats into the open incident', async () => {
    const op = people['s_operator']!, send = (e = {}) => op.post('/incidents/analysis', { basis, place: 'MG Road', engine: { ...engine, sourceSha256: sha256('dupe') }, events: [event(e)] }), a = (await send()).data.incidents[0], b = (await send({ confidence: 0.9 })).data.incidents[0]; expect(b).toMatchObject({ id: a.id, duplicate: true });
    expect((await send({ startS: 30 })).data.incidents[0].duplicate).toBe(false); expect((await op.get(`/incidents/${a.id}`)).data).toMatchObject({ seen: 2, confidence: 0.9 });
  });
  it('rejects unknown event types, bad engines and missing places', async () => { const op = people['n_operator']!; expect((await op.post('/incidents/analysis', { basis, place: 'X road', engine, events: [event({ type: 'criminal' })] })).status).toBe(400); expect((await op.post('/incidents/analysis', { basis, place: 'X road', engine: { ...engine, contract: 'engine/v9' }, events: [event()] })).status).toBe(400); expect((await op.post('/incidents/analysis', { engine, events: [event()] })).status).toBe(400); });
  it('escalates overdue work and leaves test footage alone', async () => {
    const op = people['n_operator']!, i = await manual(op, { severity: 'critical' }), t = (await op.post('/incidents/analysis', { basis, place: 'Test bench', synthetic: true, engine: { ...engine, sourceSha256: sha256('syn') }, events: [event()] })).data.incidents[0];
    await inside((c) => c.sweep(Date.now() + 6 * 60_000)); const d = (await op.get(`/incidents/${i.id}`)).data; expect(d.escalation).toBe(1); expect((await people['n_supervisor']!.get('/alerts')).data.some((a: any) => a.incidentId === i.id && a.text.includes('has not been checked'))).toBe(true); expect((await op.get(`/incidents/${t.id}`)).data).toMatchObject({ escalation: 0, synthetic: 1 });
  });
  it('treats search text as text', async () => { const op = people['n_operator']!; expect((await op.get(`/incidents?q=${encodeURIComponent("%' OR 1=1 --")}`)).data.total).toBe(0); expect((await op.get('/incidents?q=%25')).data.total).toBe(0); });
});

describe('evidence', () => {
  it('stores pictures encrypted, checks them, logs access and honours a hold', async () => {
    const op = people['n_operator']!, su = people['n_supervisor']!, i = await manual(op), pic = jpg(7), up = await op.call('POST', `/incidents/${i.id}/evidence`, pic, { 'x-sha256': sha256(pic), 'x-caption': encodeURIComponent('Frame at 3 s') }); expect(up.status).toBe(201);
    const stored = await inside(async (c) => toBytes((await c.one<{ data: unknown }>('SELECT data FROM evidence WHERE id = ?', up.data.id))!.data)); expect(sha256(stored)).not.toBe(sha256(pic)); expect(Buffer.from(stored).includes(Buffer.from(pic.slice(0, 64)))).toBe(false);
    expect(sha256((await op.get(`/evidence/${up.data.id}`)).data)).toBe(sha256(pic)); expect((await people['s_supervisor']!.get(`/evidence/${up.data.id}`)).status).toBe(404); expect((await anon.get(`/evidence/${up.data.id}`)).status).toBe(401);
    expect(await inside(async (c) => (await c.one("SELECT count(*) n FROM audit WHERE action = 'evidence.view' AND target = ?", up.data.id))!['n'])).toBe(1);
    await su.post(`/incidents/${i.id}/hold`, { on: true, note: 'Court request' }); expect((await su.call('DELETE', `/evidence/${up.data.id}`, { reason: 'Clean up' })).status).toBe(409);
    await su.post(`/incidents/${i.id}/dismiss`, { note: 'Not real' }); await inside((c) => c.sweep(Date.now() + 400 * 86_400_000)); expect((await op.get(`/evidence/${up.data.id}`)).status).not.toBe(200);
    expect(await inside(async (c) => (await c.one('SELECT count(*) n FROM evidence WHERE id = ?', up.data.id))!['n'])).toBe(1); await inside(async (c) => { await c.run('UPDATE incidents SET legal_hold = 0 WHERE id = ?', i.id); await c.sweep(Date.now() + 8 * 86_400_000); }); expect(await inside(async (c) => (await c.one('SELECT count(*) n FROM evidence WHERE id = ?', up.data.id))!['n'])).toBe(0);
  });
  it('refuses files that are not pictures, are too large or arrive damaged', async () => { const c = new Client('10.4.0.1'); await c.post('/auth/login', { email: 'n_operator@test.example', proof: pass('n_operator@test.example') }); const i = await manual(c), u = `/incidents/${i.id}/evidence`; expect((await c.call('POST', u, new TextEncoder().encode('<script>'))).status).toBe(400); expect((await c.call('POST', u, jpg(1, 1_600_000))).status).toBe(413); expect((await c.call('POST', u, jpg(1), { 'x-sha256': sha256('other') })).status).toBe(400); });
});

describe('cameras and edge devices', () => {
  const cam = { name: 'Gate 1', place: 'North gate', lat: 28.6, lon: 77.2, source: 'edge', owner: 'North Control', lawfulBasis: 'Site security under posted notice', authorised: true };
  it('needs a stated owner, basis and authorisation', async () => { const a = new Client('10.4.0.2'); await a.post('/auth/login', { email: 'admin@test.example', proof: pass('admin@test.example') }); expect((await a.post('/cameras', { ...cam, orgId: north, authorised: false })).status).toBe(400); expect((await a.post('/cameras', { ...cam, orgId: north, lawfulBasis: '' })).status).toBe(400); });
  it('lets one camera key act only for its own camera', async () => {
    const su = new Client('10.4.0.3'); await su.post('/auth/login', { email: 'n_supervisor@test.example', proof: pass('n_supervisor@test.example') }); const { id } = (await su.post('/cameras', cam)).data, { key } = (await su.post(`/cameras/${id}/key`)).data, dev = new Client('10.5.0.1'), h = { authorization: `Bearer ${key}` };
    expect((await dev.call('GET', '/device/config', undefined, h)).data.audioAllowed).toBe(false); expect((await dev.call('GET', '/device/config', undefined, { authorization: 'Bearer nope' })).status).toBe(401); expect((await dev.call('GET', '/incidents', undefined, h)).status).toBe(401);
    const b = { engine: { ...engine, sourceSha256: null }, events: [event({ type: 'fire' })] }, r = await dev.call('POST', '/device/events', b, h); expect(r.status).toBe(201); expect((await dev.call('POST', '/device/events', b, h)).data.incidents[0].duplicate).toBe(true); expect((await dev.call('POST', '/device/events', { ...b, events: [event({ type: 'distress_audio' })] }, h)).status).toBe(403);
    expect((await dev.call('POST', `/device/evidence/${r.data.incidents[0].id}`, jpg(3), h)).status).toBe(201); const other = await manual(su); expect((await dev.call('POST', `/device/evidence/${other.id}`, jpg(3), h)).status).toBe(404);
    expect((await su.get(`/cameras/${id}/frame`)).status).toBe(404); expect((await dev.call('PUT', '/device/frame', jpg(9), h)).status).toBe(200); expect((await su.get(`/cameras/${id}/frame`)).status).toBe(200); expect((await su.get('/cameras')).data.find((k: any) => k.id === id)).toMatchObject({ online: true, hasKey: true }); expect(JSON.stringify((await su.get('/cameras')).data)).not.toContain(sha256(key));
    await su.post(`/cameras/${id}/active`, { active: false }); expect((await dev.call('GET', '/device/config', undefined, h)).status).toBe(401);
  });
});

describe('public portal', () => {
  const login = async (who: string, ip: string) => { const c = new Client(ip); expect((await c.post('/auth/login', { email: `${who}@test.example`, proof: pass(`${who}@test.example`) })).status).toBe(200); return c; };
  it('shows nothing until an administrator switches it on, and then only published notices', async () => {
    const a = await login('admin', '10.6.0.1'), op = await login('n_operator', '10.6.0.2'), start = (await anon.get('/public')).data; expect(start.show).toEqual({ advisories: false, map: false, stats: false, reports: false }); expect(start).toMatchObject({ advisories: [], stats: null, areas: [] }); expect((await anon.post('/public/reports', { orgId: north, category: 'fire', description: 'Smoke from a shop', place: 'Market' })).status).toBe(403);
    const i = await manual(op), n = { incidentId: i.id, title: 'Avoid Test Road', message: 'The road is closed for now.', level: 'caution', area: 'North', lat: 28.612345, lon: 77.234567 }; expect((await op.post('/advisories', n)).status).toBe(409); await op.post(`/incidents/${i.id}/verify`); const d = await op.post('/advisories', n); expect(d.status).toBe(201); expect((await op.post(`/advisories/${d.data.id}/publish`, { on: true })).status).toBe(403);
    await a.call('PUT', '/settings', { 'public.advisories': true }); expect((await anon.get('/public')).data.advisories).toEqual([]); await a.post(`/advisories/${d.data.id}/publish`, { on: true }); let seen = (await anon.get('/public')).data.advisories; expect(seen).toHaveLength(1); expect(seen[0]).toMatchObject({ lat: null }); expect(Object.keys(seen[0]).sort()).toEqual(['area', 'expiresAt', 'id', 'lat', 'level', 'lon', 'message', 'publishedAt', 'title']);
    await a.call('PUT', '/settings', { 'public.map': true }); seen = (await anon.get('/public')).data.advisories; expect(seen[0]).toMatchObject({ lat: 28.61, lon: 77.23 }); await a.post(`/advisories/${d.data.id}/publish`, { on: false }); expect((await anon.get('/public')).data.advisories).toEqual([]);
  });
  it('takes public reports, hides contact details and tracks by code', async () => {
    const a = await login('admin', '10.6.0.3'); await a.call('PUT', '/settings', { 'public.reports': true }); const p = new Client('10.6.0.4'), r = await p.post('/public/reports', { orgId: north, category: 'road_obstruction', description: 'A tree has fallen across the road', place: 'Test Marg', contact: '98000 00000' }); expect(r.status).toBe(201); expect((await p.get(`/public/reports/${r.data.code}`)).data.status).toContain('Nobody has checked'); expect((await p.get('/public/reports/WRONGCODE')).status).toBe(404);
    const op = await login('n_operator', '10.6.0.5'), au = await login('admin', '10.6.0.6'), i = (await op.get('/incidents?origin=public')).data.items[0]; expect((await op.get(`/incidents/${i.id}`)).data.contact).toBe('98000 00000'); expect(await inside(async (c) => String((await c.one('SELECT contact FROM public_reports'))!['contact']))).not.toContain('98000'); expect((await au.get(`/incidents/${i.id}`)).status).toBe(200);
    expect((await p.post('/public/reports', { orgId: north, category: 'collision_suspected', description: 'Pretending to be a camera', place: 'Test Marg' })).status).toBe(400); for (let k = 0; k < 5; k++) await p.post('/public/reports', { orgId: north, category: 'theft', description: 'Repeated report text', place: 'Test Marg' }); expect((await p.post('/public/reports', { orgId: north, category: 'theft', description: 'Repeated report text', place: 'Test Marg' })).status).toBe(429);
  });
  it('exports without letting a cell run as a formula', async () => { const s = await login('n_supervisor', '10.6.0.7'); await manual(s, { place: '=HYPERLINK("x")' }); const r = await s.get('/reports/incidents.csv'); expect(r.data).toContain(`"'=HYPERLINK(""x"")"`); });
});

describe('audit trail', () => {
  it('cannot be edited and shows tampering', async () => {
    // The retention test above moves the clock on by a year, which ends every earlier session.
    const admin = new Client('10.7.0.1'); expect((await admin.post('/auth/login', { email: 'admin@test.example', proof: pass('admin@test.example') })).status).toBe(200);
    expect((await admin.get('/audit/verify')).data).toMatchObject({ ok: true, brokenAt: null }); await expect(inside(async (c) => { try { await c.run("UPDATE audit SET action = 'x' WHERE seq = 2"); return 'changed'; } catch (e) { return String(e); } })).resolves.toContain('cannot be changed');
    await inside(async (c) => { await c.run('DROP TRIGGER audit_no_update'); await c.run("UPDATE audit SET detail = 'x' WHERE seq = 3"); }); expect((await admin.get('/audit/verify')).data).toMatchObject({ ok: false, brokenAt: 3 });
  });
});

describe('findings of the independent review', () => {
  // Earlier checks move the clock past every session, so the people used here sign in again.
  beforeAll(async () => { for (const [c, e] of [[admin, 'admin@test.example'], ...Object.entries(people).filter(([k]) => /^[ns]_(operator|supervisor|responder)$/.test(k)).map(([k, c]) => [c, `${k}@test.example`] as const)] as [Client, string][]) expect((await c.post('/auth/login', { email: e, proof: pass(e) })).status, e).toBe(200); });
  const live = async (over = {}) => { const id = (await admin.post('/cameras', { orgId: north, name: 'Review camera', place: 'Review road', lat: 28.6, lon: 77.2, source: 'edge', owner: 'Test owner', lawfulBasis: 'Test basis for checks', authorised: true, ...over })).data.id, key = (await admin.post(`/cameras/${id}/key`)).data.key; return { id, send: (e = {}, b = {}) => new Client('10.7.0.1').call('POST', '/device/events', { engine: { ...engine, sourceSha256: null }, events: [event({ startS: 0, ...e })], ...b }, { authorization: `Bearer ${key}` }) }; };
  it('never lets a test incident hide a real one', async () => {
    const op = people['n_operator']!, k = await live(), t = (await op.post('/incidents/analysis', { cameraId: k.id, synthetic: true, engine: { ...engine, sourceSha256: sha256('mix') }, events: [event({ type: 'fire', startS: 0 })] })).data.incidents[0], r = (await k.send({ type: 'fire' })).data.incidents[0];
    expect(r.duplicate).toBe(false); expect(r.id).not.toBe(t.id); expect((await op.get(`/incidents/${r.id}`)).data).toMatchObject({ synthetic: 0, state: 'new' });
  });
  it('refuses a change from someone whose access ended while their request was arriving', async () => {
    await admin.post('/people', { name: 'Second admin', email: 'late@test.example', role: 'admin' }).then(async (r) => {
      const c = new Client('10.7.0.2'); await c.post('/auth/accept', { invite: r.data.invite, email: 'late@test.example', proof: pass('late') }); let go!: () => void; const held = new Promise<void>((x) => (go = x)), text = new TextEncoder().encode(JSON.stringify({ name: 'Sneaked in', email: 'sneak@test.example', role: 'admin' }));
      const slow = new ReadableStream({ async start(s) { s.enqueue(text.slice(0, 10)); await held; s.enqueue(text.slice(10)); s.close(); } }), p = SELF.fetch(`${B}/people`, { method: 'POST', headers: { 'x-mis': '1', cookie: c.cookie, 'content-type': 'application/json' }, body: slow, duplex: 'half' } as RequestInit);
      await new Promise((x) => setTimeout(x, 50)); expect((await admin.post(`/people/${r.data.id}/access`, { active: false })).status).toBe(200); go(); expect((await p).status).toBe(401);
    });
  });
  it('stops reading an upload at the limit when no length is given', async () => { let n = 0; const endless = new ReadableStream({ pull(s) { n++; if (n > 400) s.close(); else s.enqueue(new Uint8Array(100_000)); } }); expect((await SELF.fetch(`${B}/auth/login`, { method: 'POST', headers: { 'x-mis': '1' }, body: endless, duplex: 'half' } as RequestInit)).status).toBe(413); expect(n).toBeLessThan(60); });
  it('withdraws a notice when its incident is dismissed and refuses to publish it again', async () => {
    const op = people['n_operator']!, i = await manual(op); await op.post(`/incidents/${i.id}/verify`); const n = (await op.post('/advisories', { incidentId: i.id, title: 'Avoid the road', message: 'Please use another road today.', level: 'danger', area: 'Review road' })).data.id;
    await admin.call('PUT', '/settings', { 'public.advisories': true }); await admin.post(`/advisories/${n}/publish`, { on: true }); const shown = async () => (await anon.get('/public')).data.advisories.some((a: any) => a.id === n); expect(await shown()).toBe(true);
    await op.post(`/incidents/${i.id}/dismiss`, { note: 'False alarm' }); expect(await shown()).toBe(false); expect((await admin.post(`/advisories/${n}/publish`, { on: true })).status).toBe(409); expect(await shown()).toBe(false);
  });
  it('refuses future times, unusable ground points, and sound or footage without authority', async () => {
    const op = people['n_operator']!; expect((await op.post('/incidents', { category: 'theft', severity: 'low', summary: 'Far future', place: 'X road', occurredAt: 9e15 })).status).toBe(400); expect((await admin.get('/reports/incidents.csv')).status).toBe(200);
    const k = await live(), g = (image: number[][]) => ({ zones: [], ground: { image, metres: [[0, 0], [10, 0], [10, 30], [0, 30]] } }); expect((await admin.call('PUT', `/cameras/${k.id}/scene`, g([[0, 0], [0.2, 0.2], [0.4, 0.4], [0.9, 0.9]]))).status).toBe(400); expect((await admin.call('PUT', `/cameras/${k.id}/scene`, g([[0.3, 0.3], [0.7, 0.3], [1, 1], [0, 1]]))).status).toBe(200);
    expect((await op.post('/incidents/analysis', { basis, place: 'X road', engine, events: [event({ type: 'distress_audio' })] })).status).toBe(403); expect((await op.post('/incidents/analysis', { place: 'X road', engine, events: [event()] })).status).toBe(400);
  });
  it('limits floods from one camera and from one IPv6 range', async () => {
    const k = await live(), seen = []; for (let i = 0; i < 61; i++) seen.push((await k.send()).status); expect(seen.slice(0, 60).every((s) => s === 201)).toBe(true); expect(seen[60]).toBe(429); expect((await (await live()).send({}, { recordedAt: Date.now() - 3 * 86_400_000 })).status).toBe(400);
    await admin.call('PUT', '/settings', { 'public.reports': true }); const st = []; for (let i = 0; i < 6; i++) st.push((await new Client(`2001:db8:1:2::${i + 1}`).post('/public/reports', { orgId: south, category: 'theft', description: 'A test report for limits', place: 'Test road' })).status); expect(st).toEqual([201, 201, 201, 201, 201, 429]);
  });
  it('does not let a stranger lock someone out of signing in', async () => { const who = 's_supervisor@test.example', bad = new Client('10.7.0.8'); for (let i = 0; i < 10; i++) await bad.post('/auth/login', { email: who, proof: pass('guess') }); expect((await bad.post('/auth/login', { email: who, proof: pass(who) })).status).toBe(429); expect((await new Client('10.7.0.9').post('/auth/login', { email: who, proof: pass(who) })).status).toBe(200); });
  it('returns work to the desk when a responder loses access', async () => {
    await join('leaver', 'responder', north); const op = people['n_operator']!, i = await manual(op, { severity: 'critical' }); await op.post(`/incidents/${i.id}/verify`); await op.post(`/incidents/${i.id}/assign`, { responderId: people['leaver']!.id }); await people['leaver']!.post(`/incidents/${i.id}/acknowledge`);
    await admin.post(`/people/${people['leaver']!.id}/access`, { active: false }); const d = (await op.get(`/incidents/${i.id}`)).data; expect(d).toMatchObject({ state: 'verified', assignedTo: null }); expect(d.dueAt).toBeGreaterThan(Date.now()); expect((await op.get('/alerts')).data.some((a: any) => a.incidentId === i.id && a.text.includes('new responder'))).toBe(true);
  });
  it('records a changed severity, clears an old overdue mark and sets no time limit on tests', async () => {
    const op = people['n_operator']!, i = await manual(op, { severity: 'critical' }); await inside(async (c) => { await c.run('UPDATE incidents SET escalation = 3, due_at = NULL WHERE id = ?', i.id); }); await op.post(`/incidents/${i.id}/verify`, { severity: 'low' }); const d = (await op.get(`/incidents/${i.id}`)).data; expect(d.escalation).toBe(0); expect(d.timeline.some((t: any) => t.note.includes('from critical to low'))).toBe(true);
    const t = (await op.post('/incidents/analysis', { basis, place: 'Bench', synthetic: true, engine: { ...engine, sourceSha256: sha256('nolimit') }, events: [event()] })).data.incidents[0]; await op.post(`/incidents/${t.id}/verify`); expect((await op.get(`/incidents/${t.id}`)).data.dueAt).toBeNull();
  });
});

describe('crime ops, dispatch, cctv proxy hardening and assessment agent', () => {
  it('enforces RBAC and verification gating on Crime Ops enforcement with BSA Sec 63 SHA-256 certificates', async () => {
    const op = people['n_operator']!;
    expect((await anon.get('/ops/cases')).status).toBe(401);
    const inc = await manual(op, { category: 'wrong_way', severity: 'high', place: 'Outer Ring Rd GK-2' });
    expect((await anon.post(`/incidents/${inc.id}/enforcement`, { actionType: 'challan', legalSection: 'MV Act Sec 184', fineInr: 5000 })).status).toBe(401);
    expect((await op.post(`/incidents/${inc.id}/enforcement`, { actionType: 'challan', legalSection: 'MV Act Sec 184', fineInr: 5000 })).status).toBe(409);
    await op.post(`/incidents/${inc.id}/verify`);
    const ch = await op.post(`/incidents/${inc.id}/enforcement`, { actionType: 'challan', legalSection: 'MV Act Sec 184', fineInr: 5000, plate: 'DL3CAX4821' });
    expect(ch.status).toBe(201);
    expect(ch.data.referenceCode).toMatch(/^ECH-\d{4}-\d{6}$/);
    expect(ch.data.sha256Certificate).toMatch(/^[0-9a-f]{64}$/);
    const fir = await op.post(`/incidents/${inc.id}/enforcement`, { actionType: 'efir', legalSection: 'BNS Sec 281 + BSA Sec 63' });
    expect(fir.status).toBe(201);
    expect(fir.data.referenceCode).toMatch(/^EFIR-\d{4}-\d{6}$/);
    const ops = await op.get('/ops/cases');
    expect(ops.status).toBe(200);
    const matched = ops.data.items.find((x: any) => x.id === inc.id);
    expect(matched.actions.length).toBe(2);
    const pubOps = await anon.get('/public/ops');
    expect(pubOps.status).toBe(200);
    expect(pubOps.data.challans).toBeGreaterThanOrEqual(1);
    expect(pubOps.data.efirs).toBeGreaterThanOrEqual(1);
  });

  it('persists dispatch unit status and civil defense readiness checks with RBAC', async () => {
    const op = people['n_operator']!, su = people['n_supervisor']!;
    expect((await anon.get('/dispatch/units')).status).toBe(401);
    expect((await op.get('/dispatch/units')).data.units).toEqual([]);
    const unit = { code: 'TEST-1', kind: 'Ambulance', zone: 'Test zone' };
    expect((await op.post('/dispatch/units', unit)).status).toBe(403);
    expect((await su.post('/dispatch/units', unit)).status).toBe(201);
    expect((await su.post('/dispatch/units', unit)).status).toBe(409);
    const units = await op.get('/dispatch/units');
    expect(units.data.units).toHaveLength(1);
    const u0 = units.data.units[0];
    expect((await op.post(`/dispatch/units/${u0.id}/status`, { status: 'dispatched' })).status).toBe(200);
    const unitsAfter = await op.get('/dispatch/units');
    expect(unitsAfter.data.units.find((x: any) => x.id === u0.id).status).toBe('dispatched');
    const checks = await op.get('/dispatch/checks');
    expect(checks.status).toBe(200);
    expect(checks.data.checks.every((x: any) => x.checked === false)).toBe(true);
    const c0 = checks.data.checks[0];
    expect((await op.post(`/dispatch/checks/${c0.id}`, { checked: !c0.checked })).status).toBe(403);
    expect((await su.post(`/dispatch/checks/${c0.id}`, { checked: !c0.checked })).status).toBe(200);
  });

  it('blocks disallowed hosts and private network targets in CCTV proxy endpoints', async () => {
    const op = people['n_operator']!;
    expect((await anon.get('/cctv/frame?url=https%3A%2F%2Fevil.test%2Fcam.jpg')).status).toBe(403);
    expect((await anon.get('/cctv/custom-frame?url=https%3A%2F%2Fevil.test%2Fcam.jpg')).status).toBe(401);
    expect((await op.get('/cctv/custom-frame?url=http%3A%2F%2Flocalhost%2Fcam.jpg')).status).toBe(403);
    expect((await op.get('/cctv/custom-frame?url=https%3A%2F%2F10.0.0.5%2Fcam.jpg')).status).toBe(403);
  });

  it('grounds Assessment Agent replies in verified metrics and RBAC-scoped incidents, detects 112 emergencies, and attaches timeline notes', async () => {
    const op = people['n_operator']!;
    const inc = await manual(op, { category: 'fire', severity: 'critical', place: 'DND Flyway Km 2', summary: 'Visible smoke near toll booth' });
    expect((await anon.post('/agent/chat', { incidentId: inc.id, message: 'Why was this flagged?' })).status).toBe(401);
    const pubAcc = await anon.post('/agent/chat', { contextType: 'public', mode: 'chat', language: 'en-IN', message: 'How accurate are the AI fire and crash detectors?' });
    expect(pubAcc.status).toBe(200);
    expect(pubAcc.data.provider).toBe('grounded-local');
    expect(pubAcc.data.reply).toContain('87.7%');
    expect(pubAcc.data.reply).toContain('75.0%');
    expect(pubAcc.data.emergencyFlag).toBe(false);
    const pubUrgent = await anon.post('/agent/chat', { contextType: 'public', mode: 'call', language: 'hi-IN', message: 'Aag lagi hai madad chahiye abhi!' });
    expect(pubUrgent.status).toBe(200);
    expect(pubUrgent.data.emergencyFlag).toBe(true);
    expect(pubUrgent.data.reply).toContain('112');
    const staffChat = await op.post('/agent/chat', { incidentId: inc.id, contextType: 'incident', mode: 'talk', language: 'en-IN', message: 'Explain BSA Sec 63 and next steps for this incident' });
    expect(staffChat.status).toBe(200);
    expect(staffChat.data.reply).toContain(inc.ref);
    expect(staffChat.data.reply).toContain('BSA');
    const attach = await op.post(`/agent/sessions/${staffChat.data.sessionId}/attach-note`, { incidentId: inc.id });
    expect(attach.status).toBe(201);
    const detail = (await op.get(`/incidents/${inc.id}`)).data;
    expect(detail.timeline.some((t: any) => t.kind === 'note' && String(t.note).includes('Agent talk assessment'))).toBe(true);
    expect((await people['s_operator']!.get(`/agent/sessions/${staffChat.data.sessionId}`)).status).toBe(403);
  });

  it('enforces dual-cam SPOC state machine with state_version 409 conflict checks and published-only public feed', async () => {
    const op = people['n_operator']!;
    expect((await anon.post('/spoc/cases', { triggerKey: 'perimeter_zone_breach', severity: 'CRITICAL', place: 'Gate 2, New Delhi', summary: 'Unauthorised zone entry' })).status).toBe(401);
    const queued = await op.post('/spoc/cases', {
      triggerKey: 'perimeter_zone_breach',
      severity: 'CRITICAL',
      place: 'Metro Gate 2, New Delhi',
      summary: 'Suraksha Samanvayak corroborated perimeter zone breach.',
      consensusScore: 0.84,
      conflictScore: 0.12,
      region: 'IN',
    });
    expect(queued.status).toBe(201);
    expect(queued.data.state).toBe('pending_spoc');
    expect(queued.data.stateVersion).toBe(1);
    // Pending case must NOT appear in public feed
    const pubBefore = await anon.get('/public/spoc-feed');
    expect(pubBefore.status).toBe(200);
    expect(pubBefore.data.cases.some((c: any) => c.id === queued.data.id)).toBe(false);
    // Cannot publish before approval
    expect((await op.post(`/spoc/cases/${queued.data.id}/publish`, { stateVersion: 1 })).status).toBe(409);
    // Stale stateVersion must fail with 409
    expect((await op.post(`/spoc/cases/${queued.data.id}/decide`, { decision: 'approved', stateVersion: 99 })).status).toBe(409);
    // Approve with matching stateVersion
    const approved = await op.post(`/spoc/cases/${queued.data.id}/decide`, { decision: 'approved', stateVersion: 1, note: 'Verified by human SPOC.' });
    expect(approved.status).toBe(200);
    expect(approved.data.state).toBe('approved');
    expect(approved.data.stateVersion).toBe(2);
    // Re-deciding an already approved case fails with 409
    expect((await op.post(`/spoc/cases/${queued.data.id}/decide`, { decision: 'rejected', stateVersion: 2 })).status).toBe(409);
    // Publish with stale version fails with 409
    expect((await op.post(`/spoc/cases/${queued.data.id}/publish`, { stateVersion: 1 })).status).toBe(409);
    // Publish with current version succeeds and appears in public feed
    const pub = await op.post(`/spoc/cases/${queued.data.id}/publish`, { stateVersion: 2, advisoryNote: 'Calm public detour near Gate 2.' });
    expect(pub.status).toBe(200);
    expect(pub.data.state).toBe('published');
    expect(pub.data.stateVersion).toBe(3);
    const pubAfter = await anon.get('/public/spoc-feed');
    expect(pubAfter.data.cases.some((c: any) => c.id === queued.data.id && c.state === 'published')).toBe(true);
  });
});


describe('storage', () => {
  it('saves a change and its audit record together, or neither', async () => {
    await inside(async (c) => {
      const before = Number((await c.one<{ n: number }>('SELECT count(*) n FROM audit'))!.n);
      await expect(c.tx(async () => { await c.audit(null, null, 'test.rollback'); await c.run('INSERT INTO organisations (id) VALUES (NULL)'); })).rejects.toThrow();
      expect(Number((await c.one<{ n: number }>('SELECT count(*) n FROM audit'))!.n)).toBe(before);
    });
  });
  it('keeps the audit chain whole when many people write at once', async () => {
    const rows = () => inside((c) => c.all<{ seq: number; prev: string; hash: string }>('SELECT seq, prev, hash FROM audit ORDER BY seq'));
    const before = (await rows()).length;
    await Promise.all(Array.from({ length: 12 }, () => manual(people['n_operator']!)));
    const after = await rows();
    expect(after.length).toBeGreaterThanOrEqual(before + 12);
    for (let i = before; i < after.length; i++) expect(after[i]!.prev).toBe(after[i - 1]!.hash);
  });
  it('never publishes a case that came from a made-up example', async () => {
    const op = people['n_operator']!, q = await op.post('/spoc/cases', { triggerKey: 'example', severity: 'LOW', place: 'Example place', summary: 'A made-up example', synthetic: true });
    expect((await op.post(`/spoc/cases/${q.data.id}/decide`, { decision: 'approved', stateVersion: 1 })).status).toBe(200);
    expect((await op.post(`/spoc/cases/${q.data.id}/publish`, { stateVersion: 2 })).status).toBe(409);
    expect((await anon.get('/public/spoc-feed')).data.cases.some((x: any) => x.id === q.data.id)).toBe(false);
  });
});

describe('E. safety actions', () => {
  const notice = (key: string, title = 'Road blocked ahead') => ({ capability: 'publish_advisory', agent: 'public_advisory_agent', key, args: { title, message: 'Slow down and keep left near the flyover.', level: 'caution', area: 'Ring Road' } });
  it('lets anyone READ, and nobody else write', async () => {
    const r = await anon.post('/actions', { capability: 'get_helplines', agent: 'emergency_guidance_agent', key: 'read-0001' }); expect([r.status, r.data.state, r.data.result.helplines['112']]).toEqual([200, 'submitted', 'All emergencies']);
    expect((await anon.post('/actions', notice('anon-0001'))).status).toBe(401); await join('x_auditor', 'auditor', north); expect((await people['x_auditor']!.post('/actions', notice('aud-00001'))).status).toBe(403); expect((await anon.get('/actions')).status).toBe(401);
    expect((await people['n_operator']!.call('POST', '/actions', notice('evil-0001'), { origin: 'https://evil.test' })).status).toBe(403);
  });
  it('checks a WRITE, and refuses what is never allowed', async () => {
    const op = people['n_operator']!; expect((await op.post('/actions', { capability: 'record_hazard', agent: 'civic_and_escalation_agent', key: 'haz-00001', args: { category: 'pothole' } })).status).toBe(400);
    expect((await op.post('/actions', { capability: 'record_hazard', agent: 'civic_and_escalation_agent', key: 'haz-00002', args: { category: 'pothole', place: 'Paris', description: 'Deep hole in the road', lat: 48.8, lon: 2.3 } })).status).toBe(400);
    expect((await op.post('/actions', { capability: 'record_hazard', agent: 'civic_and_escalation_agent', key: 'haz-00003', args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the road', lat: 28.5, lon: 77.2 } })).data.state).toBe('submitted');
    for (const capability of ['identify_person', 'issue_fine', 'call_112', 'dispatch_police']) expect((await op.post('/actions', { ...notice('never-001'), capability })).status).toBe(403);
  });
  it('holds an IRREVERSIBLE action for a person, runs it once, and leaves a whole trail', async () => {
    const op = people['n_operator']!, lead = people['n_supervisor']!, a = (await op.post('/actions', notice('adv-00001'))).data; expect([a.state, a.version]).toEqual(['awaiting_human_review', 2]);
    const again = await op.post('/actions', notice('adv-00001')); expect([again.status, again.data.id]).toEqual([200, a.id]); expect((await op.post('/actions', notice('adv-00001', 'Something else'))).status).toBe(409);
    const step = (who: Client, b: object) => who.post(`/actions/${a.id}/step`, b);
    expect((await step(anon, { type: 'decide', version: 2, outcome: 'approved' })).status).toBe(401); expect((await step(people['s_operator']!, { type: 'decide', version: 2, outcome: 'approved' })).status).toBe(404); const mine = (await people['n_responder']!.post('/actions', notice('resp-0001'))).data; expect((await people['n_responder']!.post(`/actions/${mine.id}/step`, { type: 'decide', version: 2, outcome: 'approved' })).status).toBe(403);
    expect((await step(lead, { type: 'submit', version: 2, confirmed: true })).status).toBe(409); expect((await step(lead, { type: 'decide', version: 1, outcome: 'approved' })).status).toBe(409); expect((await step(lead, { type: 'decide', version: 2, outcome: 'approved' })).data.state).toBe('approved');
    expect((await step(lead, { type: 'submit', version: 3, confirmed: false })).status).toBe(428); const two = await Promise.all([step(lead, { type: 'submit', version: 3, confirmed: true }), step(lead, { type: 'submit', version: 3, confirmed: true })]); expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    const drafts = (await op.get('/advisories')).data.filter((x: any) => x.title === 'Road blocked ahead'); expect(drafts).toHaveLength(1); expect(drafts[0].published).toBe(0); expect((await op.get(`/actions/${a.id}`)).data).toMatchObject({ state: 'submitted', receipt: null });
    const trail = (await admin.get('/audit')).data.filter((x: any) => x.target === a.id).map((x: any) => x.action).reverse(); expect(trail).toEqual(['action.awaiting_human_review', 'action.approved', 'action.submitted']); const rows = await inside((c) => c.all<{ prev: string; hash: string }>('SELECT prev, hash FROM audit ORDER BY seq DESC LIMIT 20')); for (let k = 1; k < rows.length; k++) expect(rows[k - 1]!.prev).toBe(rows[k]!.hash);
  });
});

describe('B. reporting on the server', () => {
  const device = 'device-test-1';
  it('keeps the log, once, in order, and only for the right people', async () => {
    const op = people['n_operator']!, r = new Reporter(), t = Date.now(); for (let i = 0; i < 6; i++) r.pulse(samplePulse(i, t + i * 3000), t + i * 3000);
    expect((await anon.post('/reporting/log', { device, entries: r.log })).status).toBe(401); expect((await op.post('/reporting/log', { device, entries: r.log })).data.saved).toBe(r.log.at(-1)!.seq); expect((await op.post('/reporting/log', { device, entries: r.log })).status).toBe(200);
    const back = (await op.get('/reporting/log')).data; expect(back).toHaveLength(r.log.length); expect(back[0]).toMatchObject({ device, hash: r.log.at(-1)!.hash }); expect((await people['s_operator']!.get('/reporting/log')).data).toHaveLength(0);
    const bad = structuredClone(r.log); bad[1]!.text += '!'; expect((await op.post('/reporting/log', { device, entries: bad })).status).toBe(400);
    const other = new Reporter(); for (let i = 0; i < 30; i++) other.pulse(samplePulse(i, t + 1 + i * 3000), t + 1 + i * 3000); expect((await op.post('/reporting/log', { device, entries: other.log.filter((l) => l.seq === r.log.length + 1) })).status).toBe(409);
  });
  it('one alert is one case, and a worse signal after approval needs a new look', async () => {
    const op = people['n_operator']!, c = { triggerKey: 'posture_fall_or_slump', severity: 'ELEVATED', place: 'Example gate', summary: 'A made-up example', synthetic: true, alertId: 'ALERT-TEST-1' }, a = await op.post('/spoc/cases', c), b = await op.post('/spoc/cases', c);
    expect([a.status, b.status, b.data.id]).toEqual([201, 200, a.data.id]); const url = `/spoc/cases/${a.data.id}`; expect((await op.post(`${url}/decide`, { decision: 'approved', stateVersion: 1 })).status).toBe(200);
    const worse = { severity: 'CRITICAL', summary: 'Worse than before', consensusScore: 0.87, conflictScore: 0.3 }; expect((await op.post(`${url}/signal`, { ...worse, stateVersion: 1 })).status).toBe(409); expect((await people['s_operator']!.post(`${url}/signal`, { ...worse, stateVersion: 2 })).status).toBe(403); expect((await op.post(`${url}/signal`, { ...worse, stateVersion: 2 })).data).toMatchObject({ state: 'pending_spoc', stateVersion: 3 });
  });
  it('publishes exactly what was approved, whatever the signal says later', async () => {
    const op = people['n_operator']!, signal = { consensusScore: 0.5, conflictScore: 0.1 }, a = (await op.post('/spoc/cases', { triggerKey: 'zone_breach', severity: 'CRITICAL', place: 'Approved gate', summary: 'The approved words', alertId: 'ALERT-TEST-2' })).data, url = `/spoc/cases/${a.id}`;
    expect((await op.post(`${url}/decide`, { decision: 'approved', stateVersion: 1 })).data.stateVersion).toBe(2);
    expect((await op.post(`${url}/signal`, { ...signal, severity: 'ELEVATED', summary: 'Words nobody reviewed', stateVersion: 2 })).data).toMatchObject({ state: 'approved', stateVersion: 2 }); expect((await op.post(`${url}/signal`, { ...signal, severity: 'CRITICAL', summary: 'Back again', stateVersion: 2 })).data.state).toBe('approved');
    expect((await op.post(`${url}/publish`, { stateVersion: 2 })).status).toBe(200); expect((await anon.get('/public/spoc-feed')).data.cases.find((x: any) => x.place === 'Approved gate')).toMatchObject({ severity: 'CRITICAL', summary: 'The approved words' });
  });
  it('shows real waiting cases first, and clears out old made-up ones', async () => {
    const op = people['n_operator']!; await op.post('/spoc/cases', { triggerKey: 'zone_breach', severity: 'ELEVATED', place: 'Real gate', summary: 'A real one waiting', alertId: 'ALERT-TEST-3' }); const fake = (await op.post('/spoc/cases', { triggerKey: 'zone_breach', severity: 'CRITICAL', place: 'Newer', summary: 'A newer made-up one', synthetic: true, alertId: 'ALERT-TEST-4' })).data.id;
    const q = (await op.get('/spoc/cases')).data; expect(q.cases[0]).toMatchObject({ synthetic: false, state: 'pending_spoc' }); expect(q.waiting).toBe(q.cases.filter((x: any) => !x.synthetic && x.state === 'pending_spoc').length);
    await inside(async (c) => { await c.run('UPDATE spoc_cases SET updated_at = ? WHERE id = ?', Date.now() - 8 * 86_400_000, fake); await c.sweep(Date.now()); }); const left = (await op.get('/spoc/cases')).data.cases; expect(left.some((x: any) => x.id === fake)).toBe(false); expect(left.some((x: any) => x.place === 'Real gate')).toBe(true);
  });
  it('rounds a place before it is stored, and does not store what only READs', async () => {
    const op = people['n_operator']!, n = (await op.get('/actions')).data.length, at = { lat: 28.533512, lon: 77.243423 };
    expect((await op.post('/actions', { capability: 'check_location', agent: 'location_and_routing_agent', key: 'loc-00001', args: at })).data.result).toMatchObject({ lat: 28.53, lon: 77.24 }); expect((await op.get('/actions')).data).toHaveLength(n);
    await op.post('/actions', { capability: 'record_hazard', agent: 'civic_and_escalation_agent', key: 'haz-00009', args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the road', ...at } }); expect(JSON.stringify((await op.get('/actions')).data)).not.toMatch(/28\.533|77\.243/);
  });
});
