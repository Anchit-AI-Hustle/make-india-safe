import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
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
const inside = async <R,>(f: (c: Core) => Promise<R> | R): Promise<R> => { const c = new Core(env as unknown as Env); await c.init(); return await f(c); };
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

describe('Crime Ops and dispatch persistence', () => {
  it('keeps public operations anonymous and requires staff for cases and dispatch data', async () => {
    const response = await anon.get('/public/ops');
    expect(response.status).toBe(200);
    expect(response.data.metrics).toMatchObject({ openIncidents: expect.any(Number), responseUnits: 0, availableUnits: 0 });
    expect(Array.isArray(response.data.notices)).toBe(true);
    expect(JSON.stringify(response.data)).not.toMatch(/incidentId|contact|summary|referenceCode/);
    expect((await anon.get('/ops/cases')).status).toBe(401);
    expect((await anon.get('/dispatch/units')).status).toBe(401);
  });

  it('persists verified enforcement actions with a server-computed BSA Sec 63 digest', async () => {
    const op = new Client('10.8.0.1');
    expect((await op.post('/auth/login', { email: 'n_operator@test.example', proof: pass('n_operator@test.example') })).status).toBe(200);
    const i = await manual(op);
    expect((await op.post(`/incidents/${i.id}/enforcement`, { actionType: 'challan', legalSection: 'MV Act Sec 184', fineInr: 5000 })).status).toBe(409);
    expect((await op.post(`/incidents/${i.id}/verify`)).status).toBe(200);
    const action = await op.post(`/incidents/${i.id}/enforcement`, { actionType: 'challan', legalSection: 'MV Act Sec 184', fineInr: 5000 });
    expect(action.status).toBe(201);
    expect(action.data).toMatchObject({ incidentId: i.id, actionType: 'challan', fineInr: 5000, legalSection: 'MV Act Sec 184', actorId: people['n_operator']!.id });
    expect(action.data.referenceCode).toMatch(/^ECH-\d{4}-\d{6}$/);
    const stored = await inside(async (c) => ({
      incident: await c.one<any>('SELECT id, ref, org_id, category, severity, state, place, summary, occurred_at FROM incidents WHERE id = ?', i.id),
      hashes: (await c.all<{ sha256: string }>('SELECT sha256 FROM evidence WHERE incident_id = ? ORDER BY sha256', i.id)).map((row) => row.sha256),
      action: await c.one('SELECT id FROM enforcement_actions WHERE id = ?', action.data.id),
      timeline: await c.one("SELECT 1 FROM timeline WHERE incident_id = ? AND kind = 'enforcement_challan'", i.id),
    }));
    expect(stored.action).not.toBeNull();
    expect(stored.timeline).not.toBeNull();
    expect(action.data.sha256Certificate).toBe(sha256(JSON.stringify({
      incident: {
        id: stored.incident.id, ref: stored.incident.ref, orgId: stored.incident.org_id, category: stored.incident.category,
        severity: stored.incident.severity, state: stored.incident.state, place: stored.incident.place,
        summary: stored.incident.summary, occurredAt: stored.incident.occurred_at,
      },
      evidenceHashes: stored.hashes,
      createdAt: action.data.createdAt,
      actorId: people['n_operator']!.id,
    })));
    const southClient = new Client('10.8.0.5');
    expect((await southClient.post('/auth/login', { email: 's_operator@test.example', proof: pass('s_operator@test.example') })).status).toBe(200);
    const cases = await op.get('/ops/cases');
    expect(cases.data.items.find((row: any) => row.id === i.id).enforcementActions).toHaveLength(1);
    expect((await southClient.get('/ops/cases')).data.items.every((row: any) => row.orgId === south)).toBe(true);
  });

  it('stores response-unit state, incident links, and readiness checks with role checks', async () => {
    const adminClient = new Client('10.8.0.2'), supervisor = new Client('10.8.0.3'), op = new Client('10.8.0.4');
    expect((await adminClient.post('/auth/login', { email: 'admin@test.example', proof: pass('admin@test.example') })).status).toBe(200);
    expect((await supervisor.post('/auth/login', { email: 'n_supervisor@test.example', proof: pass('n_supervisor@test.example') })).status).toBe(200);
    expect((await op.post('/auth/login', { email: 'n_operator@test.example', proof: pass('n_operator@test.example') })).status).toBe(200);
    const i = await manual(op);
    await op.post(`/incidents/${i.id}/verify`);
    const unit = await adminClient.post('/dispatch/units', { orgId: north, code: 'PCR-TEST-1', kind: 'Police vehicle', zone: 'North district' });
    expect(unit.status).toBe(201);
    expect((await op.post(`/dispatch/units/${unit.data.id}/status`, { status: 'dispatched' })).status).toBe(400);
    expect((await op.post(`/dispatch/units/${unit.data.id}/status`, { status: 'dispatched', incidentId: i.id })).status).toBe(200);
    expect((await op.get('/dispatch/units')).data).toContainEqual(expect.objectContaining({ id: unit.data.id, status: 'dispatched', incidentId: i.id }));
    expect((await supervisor.post('/dispatch/checks', { orgId: north, label: 'Emergency lines tested' })).status).toBe(201);
    const check = (await supervisor.get('/dispatch/checks')).data.find((row: any) => row.label === 'Emergency lines tested');
    expect((await supervisor.post(`/dispatch/checks/${check.id}`, { checked: true })).status).toBe(200);
    expect((await supervisor.get('/dispatch/checks')).data).toContainEqual(expect.objectContaining({ id: check.id, checked: 1 }));
    expect((await op.post(`/dispatch/checks/${check.id}`, { checked: false })).status).toBe(403);
    const events = await inside(async (c) => c.all<{ action: string }>("SELECT action FROM audit WHERE target IN (?, ?) ORDER BY seq", unit.data.id, check.id));
    expect(events.map((row) => row.action)).toEqual(expect.arrayContaining(['dispatch.unit_create', 'dispatch.unit_status', 'dispatch.readiness_create', 'dispatch.readiness_update']));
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
