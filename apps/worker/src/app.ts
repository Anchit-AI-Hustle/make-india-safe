import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { Severity } from '@mis/engine/contract';
import { groundIsUsable } from '@mis/engine/contract';
import { advance, propose, verifyLog, type ActionResult, type Actor, type LogEntry, type SafetyAction } from '@mis/engine/safety';
import { buildGroundedContext, generateAgentReply, type AssessmentSnapshot } from './agent.ts';
import { proxyCustomCameraUrl } from './cctv.ts';
import { DAY, DEFAULT_SETTINGS, DUE, MIN, type Role, type Row, type User } from './common.ts';
import { fromBytes, toBytes, type Core } from './core.ts';
import { checkTotp, hmac, newTotpSecret, open, same, seal, sha256, token } from './secure.ts';

export class Refuse extends Error { constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 428 | 429, message: string) { super(message); } }
const no = (status: Refuse['status'], message: string): never => { throw new Refuse(status, message); };

const COOKIE = '__Host-mis', SESSION = 12 * 60 * MIN;
const text = (max: number, min = 0) => z.string().trim().min(min).max(max);
const proof = z.string().regex(/^[0-9a-f]{64}$/), id = z.string().regex(/^[\w-]{8,40}$/);
const place = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };
const point = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]), metres = z.tuple([z.number(), z.number()]);
/** When something happened. An hour of clock difference is allowed; a date in the future is not. */
const when = z.number().int().min(Date.UTC(2000, 0, 1)).refine((t) => t <= Date.now() + 60 * MIN, 'This time is in the future.');
const scene = z.object({
  zones: z.array(z.object({ id: text(40, 1), name: text(80, 1), kind: z.enum(['road', 'restricted', 'emergency_access', 'crowd']), polygon: z.array(point).min(3).max(20), direction: metres.optional(), speedLimitKmh: z.number().min(5).max(200).optional() })).max(20),
  ground: z.object({ image: z.tuple([point, point, point, point]), metres: z.tuple([metres, metres, metres, metres]) }).refine(groundIsUsable, 'No three of the four ground points may lie on one line.').optional(),
  signal: z.object({ lamp: z.tuple([z.number(), z.number(), z.number(), z.number()]), stopLine: z.tuple([point, point]), direction: metres }).optional(),
});
const cameraBody = z.object({ orgId: id.optional(), name: text(100, 2), place: text(160), ...place, source: z.enum(['upload', 'edge']), owner: text(120, 2), lawfulBasis: text(300, 10), authorised: z.literal(true), audioAllowed: z.boolean().default(false), scene: scene.default({ zones: [] }) });
const eventBody = z.object({
  type: text(40, 1), confidence: z.number().min(0).max(1), startS: z.number().min(0).max(86_400), endS: z.number().min(0).max(172_800), bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(), explanation: text(400, 1), evidenceTimeS: z.number().min(0),
});
const analysisBody = z.object({
  cameraId: id.optional(), orgId: id.optional(), lat: place.lat.optional(), lon: place.lon.optional(), place: text(160).default(''), recordedAt: when.optional(), synthetic: z.boolean().default(false), basis: text(300).default(''),
  engine: z.object({ contract: z.literal('engine/v1'), version: text(20), models: z.array(text(80)).max(6), sourceSha256: proof.nullable(), sampleFps: z.number() }), events: z.array(eventBody).min(1).max(40),
});
type V = { user: User; raw: Uint8Array };
type C = Context<{ Variables: V }>;

const ANY: Role[] = ['admin', 'supervisor', 'operator', 'responder', 'auditor'], DESK: Role[] = ['admin', 'supervisor', 'operator'], LEAD: Role[] = ['admin', 'supervisor'], ADMIN: Role[] = ['admin'];

export function buildApp(db: Core) {
  const app = new Hono<{ Variables: V }>().basePath('/api/v1');
  app.onError((e, c) => {
    if (e instanceof Refuse) return c.json({ error: e.message }, e.status);
    if (e instanceof z.ZodError) return c.json({ error: 'Some details are missing or not valid.', fields: e.issues.slice(0, 8).map((i) => ({ field: i.path.join('.'), message: i.message })) }, 400);
    console.error(JSON.stringify({ level: 'error', path: c.req.path, message: String(e) })); return c.json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'There is nothing at this address.' }, 404));

  /** One household or phone can hold a whole IPv6 /64, so the limits count that range as one place. */
  const ip = (c: C) => { const a = c.req.header('x-client-ip') ?? 'local'; if (!a.includes(':')) return a; const [l = '', r] = a.split('::'), x = l.split(':').filter(Boolean); return (r === undefined ? x : [...x, ...Array(8).fill('0')]).slice(0, 4).join(':'); };
  const body = async <T extends z.ZodType>(c: C, s: T): Promise<z.infer<T>> => { let j: unknown; try { j = JSON.parse(new TextDecoder().decode(c.get('raw'))); } catch { no(400, 'The request could not be read.'); } return s.parse(j); };
  /** The body is read before anyone's access is checked, so access cannot be taken away between the check and the change. */
  app.use('*', async (c, next) => { c.set('raw', new Uint8Array(await c.req.arrayBuffer())); await next(); });
  /** Browsers cannot send this header across sites without permission, which we never give. */
  app.use('*', async (c, next) => {
    if (!['GET', 'HEAD'].includes(c.req.method) && !c.req.path.startsWith('/api/v1/device/')) {
      const o = c.req.header('origin'); if (c.req.header('x-mis') !== '1' || (o && new URL(o).host !== new URL(c.req.url).host)) no(403, 'This request did not come from the app.');
    }
    await next();
  });
  const session = async (c: C): Promise<User | null> => {
    const t = getCookie(c, COOKIE); if (!t) return null;
    return await db.one<User>('SELECT u.id, u.org_id, u.email, u.name, u.role, u.totp_on, u.on_duty FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN organisations o ON o.id = u.org_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1 AND coalesce(o.active, 1) = 1', sha256(t), Date.now());
  };
  const need = (roles: Role[]) => async (c: C, next: () => Promise<void>) => {
    const u = (await session(c)) ?? no(401, 'Sign in to continue.'); if (!roles.includes(u.role)) no(403, 'Your role does not allow this.'); c.set('user', u); await next();
  };
  const start = async (c: C, userId: string) => {
    const t = token(); await db.run('INSERT INTO sessions VALUES (?, ?, ?, ?)', sha256(t), userId, Date.now(), Date.now() + SESSION);
    setCookie(c, COOKIE, t, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: SESSION / 1000 });
  };
  /** The one place that decides whose records a person may touch. Administrators see every organisation; everyone else only their own; responders only what is assigned to them. */
  const scope = (u: User, t = 'i'): [string, string[]] => (u.role === 'admin' ? ['1 = 1', []] : u.role === 'responder' && t === 'i' ? ['i.org_id = ? AND i.assigned_to = ?', [u.org_id!, u.id]] : [`${t}.org_id = ?`, [u.org_id!]]);
  const orgFor = async (u: User, wanted?: string) => {
    if (u.role !== 'admin') { if (wanted && wanted !== u.org_id) no(403, 'You can only work inside your own organisation.'); return u.org_id!; }
    const o = wanted ?? no(400, 'Choose an organisation.'); if (!(await db.one('SELECT id FROM organisations WHERE id = ? AND active = 1', o))) no(400, 'That organisation does not exist.'); return o;
  };
  const incident = async (u: User, key: string) => { const [w, a] = scope(u); return (await db.one<Row & { id: string; org_id: string; state: string; severity: Severity; ref: string; assigned_to: string | null; category: string; legal_hold: number }>(`SELECT i.* FROM incidents i WHERE i.id = ? AND ${w}`, key, ...a)) ?? no(404, 'This incident does not exist or is not yours to see.'); };
  const verifier = (p: string, uid: string) => hmac(db.key, `${uid}:${p}`);

  // ---- Public portal: only what an administrator has switched on ----
  app.get('/health', async (c) => { await db.one('SELECT 1'); return c.json({ ok: true, at: Date.now(), storage: 'sqlite' }); });
  app.get('/public', async (c) => {
    const s = await db.settings(), now = Date.now();
    const ads = s['public.advisories'] ? (await db.all('SELECT id, title, message, level, area, lat, lon, published_at AS publishedAt, expires_at AS expiresAt FROM advisories WHERE published = 1 AND (expires_at IS NULL OR expires_at > ?) ORDER BY published_at DESC LIMIT 100', now)).map((a) => (s['public.map'] ? a : { ...a, lat: null, lon: null })) : [];
    const stats = s['public.stats'] ? { resolved30d: (await db.one("SELECT count(*) n FROM incidents WHERE synthetic = 0 AND state = 'resolved' AND closed_at > ?", now - 30 * DAY))!['n'], open: (await db.one("SELECT count(*) n FROM incidents WHERE synthetic = 0 AND state IN ('verified','assigned','acknowledged','on_scene')"))!['n'] } : null;
    return c.json({
      welcome: s['public.welcome'],
      show: { advisories: s['public.advisories'], map: s['public.map'], stats: s['public.stats'], reports: s['public.reports'] },
      advisories: ads,
      stats,
      categories: s['public.reports'] ? await db.all("SELECT id, label FROM categories WHERE active = 1 AND grp = 'reported' ORDER BY id = 'other', label") : [],
      areas: s['public.reports'] ? await db.all('SELECT id, name, area FROM organisations WHERE active = 1 ORDER BY name') : [],
      needsSetup: !(await db.one("SELECT 1 FROM users WHERE role = 'admin'")),
    });
  });
  app.post('/public/reports', async (c) => {
    if (!(await db.settings())['public.reports']) no(403, 'Reports are not being accepted here. In an emergency, call 112.');
    if (!(await db.allow(`report:${ip(c)}`, 5, 60 * MIN))) no(429, 'You have sent several reports in the last hour. In an emergency, call 112.');
    const b = await body(c, z.object({ orgId: id, category: text(40, 1), description: text(2000, 10), place: text(160, 2), lat: place.lat.nullable().default(null), lon: place.lon.nullable().default(null), contact: text(120).default('') }));
    const cat = (await db.one<{ id: string; label: string; severity: Severity }>("SELECT id, label, severity FROM categories WHERE id = ? AND active = 1 AND grp = 'reported'", b.category)) ?? no(400, 'Choose what you saw from the list.');
    if (!(await db.one('SELECT 1 FROM organisations WHERE id = ? AND active = 1', b.orgId))) no(400, 'Choose who should receive this report.');
    if (!(await db.allow(`report-org:${b.orgId}`, 60, 60 * MIN)) || !(await db.allow('report-all', 300, 60 * MIN))) no(429, 'Too many reports are arriving just now. In an emergency, call 112.');
    const code = token(9).toUpperCase().replace(/[-_]/g, 'X');
    await db.tx(async () => {
      const i = await createIncident({ org: b.orgId, category: cat.id, severity: cat.severity, origin: 'public', lat: b.lat, lon: b.lon, place: b.place, summary: b.description, at: Date.now(), actor: null });
      await db.run('INSERT INTO public_reports VALUES (?, ?, ?, ?)', sha256(code), i.id, b.contact ? Buffer.from(seal(db.key, Buffer.from(b.contact), i.id)).toString('base64') : null, Date.now());
    });
    return c.json({ code }, 201);
  });
  app.get('/public/reports/:code', async (c) => {
    if (!(await db.allow(`track:${ip(c)}`, 30, 10 * MIN))) no(429, 'Too many tries. Wait ten minutes.');
    const r = (await db.one<{ state: string; created_at: number; updated_at: number }>('SELECT i.state, p.created_at, i.updated_at FROM public_reports p JOIN incidents i ON i.id = p.incident_id WHERE p.code_hash = ?', sha256(c.req.param('code').trim().toUpperCase()))) ?? no(404, 'No report matches this code.');
    const say: Record<string, string> = { new: 'Received. Nobody has checked it yet.', verified: 'Checked. It is waiting for someone to be sent.', dismissed: 'Closed without action.', assigned: 'Someone has been asked to respond.', acknowledged: 'Someone is responding.', on_scene: 'Someone is at the place.', resolved: 'Closed.' };
    return c.json({ status: say[r.state], receivedAt: r.created_at, updatedAt: r.updated_at });
  });

  // ---- Accounts ----
  app.post('/setup', async (c) => {
    if (!(await db.allow(`setup:${ip(c)}`, 10, 60 * MIN))) no(429, 'Too many tries. Wait an hour.');
    const b = await body(c, z.object({ code: text(80, 1), name: text(80, 2), email: z.email().toLowerCase(), proof }));
    const want = db.env.SETUP_CODE_HASH;
    if (!want || !same(sha256(b.code), want)) no(403, 'That setup code is not right.');
    const uid = token(12);
    await db.tx(async () => {
      if (await db.one("SELECT 1 FROM users WHERE role = 'admin'")) no(409, 'Setup is already finished. Sign in instead.');
      await db.run("INSERT INTO users (id, email, name, role, verifier, created_at) VALUES (?, ?, ?, 'admin', ?, ?)", uid, b.email, b.name, verifier(b.proof, uid), Date.now());
      await db.audit(uid, null, 'setup.admin', uid);
      await start(c, uid);
    });
    return c.json({ ok: true }, 201);
  });
  app.post('/auth/login', async (c) => {
    const b = await body(c, z.object({ email: z.string().trim().toLowerCase().max(200), proof, code: z.string().regex(/^\d{6}$/).optional() }));
    if (!(await db.allow(`login-ip:${ip(c)}`, 40, 15 * MIN)) || !(await db.allow(`login:${b.email}:${ip(c)}`, 8, 15 * MIN)) || !(await db.allow(`login:${b.email}`, 100, 15 * MIN))) no(429, 'Too many tries. Wait 15 minutes, then try again.');
    const u = await db.one<User & { verifier: string | null; totp_secret: string | null; totp_last: number }>('SELECT * FROM users WHERE email = ? AND active = 1', b.email);
    if (!same(verifier(b.proof, u?.id ?? 'nobody'), u?.verifier ?? 'none') || !u) {
      if ((await db.allow(`login-log:${ip(c)}`, 5, 15 * MIN)) && (await db.allow('login-log', 200, 60 * MIN))) await db.audit(null, null, 'login.fail', sha256(b.email).slice(0, 16));
      return no(401, 'The email or password is not right.');
    }
    if (u.totp_on) {
      if (!b.code) return c.json({ needsCode: true });
      const step = checkTotp(new TextDecoder().decode(open(db.key, Buffer.from(u.totp_secret!, 'base64'), u.id)), b.code, u.totp_last);
      if (!step) no(401, 'That code is not right. Use the newest one from your authenticator app.');
      await db.run('UPDATE users SET totp_last = ? WHERE id = ?', step, u.id);
    }
    for (const k of [`login:${b.email}`, `login:${b.email}:${ip(c)}`]) await db.run('DELETE FROM limits WHERE key = ?', sha256(k));
    await db.run('UPDATE users SET last_login = ? WHERE id = ?', Date.now(), u.id);
    await db.audit(u.id, u.org_id, 'login');
    await start(c, u.id);
    return c.json({ ok: true });
  });
  app.post('/auth/accept', async (c) => {
    if (!(await db.allow(`accept:${ip(c)}`, 20, 60 * MIN))) no(429, 'Too many tries. Wait an hour.');
    const b = await body(c, z.object({ invite: text(80, 10), email: z.string().trim().toLowerCase(), proof }));
    const u = (await db.one<User>('SELECT * FROM users WHERE invite_hash = ? AND invite_expires > ? AND email = ? AND active = 1', sha256(b.invite), Date.now(), b.email)) ?? no(403, 'This invitation has expired or does not match that email. Ask for a new one.');
    await db.tx(async () => {
      await db.run('UPDATE users SET verifier = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?', verifier(b.proof, u.id), u.id);
      await db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
      await db.audit(u.id, u.org_id, 'user.accept', u.id);
      await start(c, u.id);
    });
    return c.json({ ok: true });
  });
  app.post('/auth/logout', async (c) => { const t = getCookie(c, COOKIE); if (t) await db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(t)); setCookie(c, COOKIE, '', { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: 0 }); return c.json({ ok: true }); });
  app.get('/session', async (c) => c.json({ signedIn: !!(await session(c)) }));
  app.get('/me', need(ANY), async (c) => {
    const u = c.get('user');
    return c.json({
      user: { id: u.id, name: u.name, email: u.email, role: u.role, orgId: u.org_id, mfa: !!u.totp_on, onDuty: !!u.on_duty },
      organisation: u.org_id ? await db.one('SELECT id, name, area FROM organisations WHERE id = ?', u.org_id) : null,
      unread: (await db.one('SELECT count(*) n FROM alerts WHERE user_id = ? AND read_at IS NULL', u.id))!['n'],
    });
  });
  app.post('/me/duty', need(ANY), async (c) => { const b = await body(c, z.object({ on: z.boolean() })); await db.run('UPDATE users SET on_duty = ? WHERE id = ?', b.on ? 1 : 0, c.get('user').id); return c.json({ ok: true }); });
  app.post('/me/password', need(ANY), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ current: proof, proof })), v = (await db.one<{ verifier: string }>('SELECT verifier FROM users WHERE id = ?', u.id))!;
    if (!(await db.allow(`pw:${u.id}`, 8, 15 * MIN))) no(429, 'Too many tries. Wait 15 minutes.');
    if (!same(verifier(b.current, u.id), v.verifier)) no(403, 'Your current password is not right.');
    await db.tx(async () => {
      await db.run('UPDATE users SET verifier = ? WHERE id = ?', verifier(b.proof, u.id), u.id);
      await db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
      await db.audit(u.id, u.org_id, 'user.password', u.id);
      await start(c, u.id);
    });
    return c.json({ ok: true });
  });
  app.post('/me/mfa/start', need(ANY), async (c) => {
    const u = c.get('user');
    if (u.totp_on) no(409, 'Two-step sign-in is already on.');
    const s = newTotpSecret();
    await db.run('UPDATE users SET totp_secret = ? WHERE id = ?', Buffer.from(seal(db.key, Buffer.from(s), u.id)).toString('base64'), u.id);
    return c.json({ secret: s, uri: `otpauth://totp/Make%20India%20Safe:${encodeURIComponent(u.email)}?secret=${s}&issuer=Make%20India%20Safe` });
  });
  app.post('/me/mfa/confirm', need(ANY), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ code: z.string().regex(/^\d{6}$/) })), r = (await db.one<{ totp_secret: string | null; totp_last: number }>('SELECT totp_secret, totp_last FROM users WHERE id = ?', u.id))!;
    if (!(await db.allow(`mfa:${u.id}`, 10, 15 * MIN))) no(429, 'Too many tries. Wait 15 minutes.');
    if (!r.totp_secret) no(400, 'Start again.');
    const step = checkTotp(new TextDecoder().decode(open(db.key, Buffer.from(r.totp_secret!, 'base64'), u.id)), b.code, r.totp_last);
    if (!step) no(403, 'That code is not right.');
    await db.run('UPDATE users SET totp_on = ?, totp_last = ? WHERE id = ?', u.totp_on ? 0 : 1, step, u.id);
    if (u.totp_on) await db.run('UPDATE users SET totp_secret = NULL WHERE id = ?', u.id);
    await db.audit(u.id, u.org_id, u.totp_on ? 'user.mfa_off' : 'user.mfa_on', u.id);
    return c.json({ mfa: !u.totp_on });
  });

  // ---- Organisations, people, settings ----
  app.get('/organisations', need(ANY), async (c) => { const u = c.get('user'), [w, a] = u.role === 'admin' ? ['1 = 1', []] : ['id = ?', [u.org_id!]]; return c.json(await db.all(`SELECT id, name, kind, area, active FROM organisations WHERE ${w} ORDER BY name`, ...a)); });
  app.post('/organisations', need(ADMIN), async (c) => {
    const b = await body(c, z.object({ name: text(120, 2), kind: z.enum(['police', 'traffic', 'fire', 'medical', 'municipal', 'other']), area: text(160) })), oid = token(12);
    if (await db.one('SELECT 1 FROM organisations WHERE name = ?', b.name)) no(409, 'An organisation with this name already exists.');
    await db.tx(async () => { await db.run('INSERT INTO organisations (id, name, kind, area, created_at) VALUES (?, ?, ?, ?, ?)', oid, b.name, b.kind, b.area, Date.now()); await db.audit(c.get('user').id, oid, 'organisation.create', oid, b.name); });
    return c.json({ id: oid }, 201);
  });
  app.post('/organisations/:id/active', need(ADMIN), async (c) => {
    const b = await body(c, z.object({ active: z.boolean() })), o = c.req.param('id')!;
    await db.tx(async () => { if (!(await db.run('UPDATE organisations SET active = ? WHERE id = ?', b.active ? 1 : 0, o))) no(404, 'That organisation does not exist.'); await db.audit(c.get('user').id, o, b.active ? 'organisation.enable' : 'organisation.disable', o); });
    return c.json({ ok: true });
  });
  app.get('/people', need([...DESK, 'auditor']), async (c) => {
    const [w, a] = scope(c.get('user'), 'u');
    return c.json(await db.all(`SELECT u.id, u.org_id AS orgId, o.name AS organisation, u.name, u.email, u.role, u.on_duty AS onDuty, u.active, u.totp_on AS mfa, u.last_login AS lastLogin, u.verifier IS NULL AS invited, (SELECT count(*) FROM incidents i WHERE i.assigned_to = u.id AND i.state IN ('assigned','acknowledged','on_scene')) AS openWork FROM users u LEFT JOIN organisations o ON o.id = u.org_id WHERE ${w} ORDER BY u.name`, ...a));
  });
  const canManage = (u: User, t: { role: Role; org_id: string | null }) => { if (u.role === 'admin') return; if (t.org_id !== u.org_id || ['admin', 'supervisor'].includes(t.role)) no(403, 'Only an administrator can do this.'); };
  app.post('/people', need(LEAD), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ orgId: id.optional(), name: text(80, 2), email: z.email().toLowerCase(), role: z.enum(ANY as [Role, ...Role[]]) })), org = b.role === 'admin' ? null : await orgFor(u, b.orgId);
    canManage(u, { role: b.role, org_id: org });
    if (await db.one('SELECT 1 FROM users WHERE email = ?', b.email)) no(409, 'Someone with this email already has an account.');
    const uid = token(12), invite = token(24);
    await db.tx(async () => { await db.run('INSERT INTO users (id, org_id, email, name, role, invite_hash, invite_expires, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', uid, org, b.email, b.name, b.role, sha256(invite), Date.now() + 3 * DAY, Date.now()); await db.audit(u.id, org, 'user.invite', uid, { role: b.role }); });
    return c.json({ id: uid, invite }, 201);
  });
  const person = async (u: User, k: string) => { const p = (await db.one<User & { active: number }>('SELECT * FROM users WHERE id = ?', k)) ?? no(404, 'That person does not exist.'); if (u.role !== 'admin' && p.org_id !== u.org_id) no(404, 'That person does not exist.'); canManage(u, p); return p; };
  app.post('/people/:id/invite', need(LEAD), async (c) => {
    const u = c.get('user'), p = await person(u, c.req.param('id')!), invite = token(24);
    if (p.id === u.id) no(400, 'Change your own password in Settings.');
    await db.tx(async () => { await db.run('UPDATE users SET invite_hash = ?, invite_expires = ?, verifier = NULL, totp_on = 0, totp_secret = NULL WHERE id = ?', sha256(invite), Date.now() + 3 * DAY, p.id); await db.run('DELETE FROM sessions WHERE user_id = ?', p.id); await db.audit(u.id, p.org_id, 'user.reset', p.id); });
    return c.json({ invite, email: p.email });
  });
  /** Work left by someone who lost access goes back to the desk with a new time limit. */
  const release = async (who: string, by: string) => {
    for (const i of await db.all<{ id: string; ref: string; org_id: string; severity: Severity; synthetic: number }>("SELECT id, ref, org_id, severity, synthetic FROM incidents WHERE assigned_to = ? AND state IN ('assigned','acknowledged','on_scene')", who)) {
      await db.run("UPDATE incidents SET state = 'verified', assigned_to = NULL, escalation = 0, due_at = ?, updated_at = ? WHERE id = ?", i.synthetic ? null : Date.now() + DUE[i.severity], Date.now(), i.id);
      await db.note(i.id, by, 'released', 'The responder no longer has access. Assign someone else.');
      await db.audit(by, i.org_id, 'incident.release', i.id);
      await db.alertUsers(await db.staff(i.org_id, ['operator', 'supervisor']), i.id, `${i.ref} needs a new responder.`);
    }
  };
  app.post('/people/:id/access', need(LEAD), async (c) => {
    const u = c.get('user'), p = await person(u, c.req.param('id')!), b = await body(c, z.object({ active: z.boolean() }));
    if (p.id === u.id) no(400, 'You cannot remove your own access.');
    await db.tx(async () => { await db.run('UPDATE users SET active = ?, on_duty = 0 WHERE id = ?', b.active ? 1 : 0, p.id); await db.run('DELETE FROM sessions WHERE user_id = ?', p.id); await db.audit(u.id, p.org_id, b.active ? 'user.restore' : 'user.revoke', p.id); if (!b.active) await release(p.id, u.id); });
    return c.json({ ok: true });
  });
  app.get('/settings', need(ADMIN), async (c) => c.json(await db.settings()));
  app.put('/settings', need(ADMIN), async (c) => {
    const days = z.number().int().min(1).max(3650), b = await body(c, z.strictObject({ 'public.advisories': z.boolean(), 'public.map': z.boolean(), 'public.stats': z.boolean(), 'public.reports': z.boolean(), 'public.welcome': text(300, 1), 'retention.dismissedDays': days, 'retention.evidenceDays': days, 'retention.incidentDays': days }).partial());
    await db.tx(async () => { for (const [k, v] of Object.entries(b)) if (k in DEFAULT_SETTINGS) await db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v)); await db.audit(c.get('user').id, null, 'settings.change', '', b); });
    return c.json(await db.settings());
  });
  app.get('/categories', need(ANY), async (c) => c.json(await db.all('SELECT id, label, grp, severity, builtin, active FROM categories ORDER BY grp, label')));
  app.post('/categories', need(ADMIN), async (c) => {
    const b = await body(c, z.object({ id: z.string().regex(/^[a-z][a-z_]{2,38}$/), label: text(80, 2), severity: z.enum(['low', 'medium', 'high', 'critical']) }));
    if (await db.one('SELECT 1 FROM categories WHERE id = ?', b.id)) no(409, 'That category already exists.');
    await db.tx(async () => { await db.run("INSERT INTO categories (id, label, grp, severity) VALUES (?, ?, 'reported', ?)", b.id, b.label, b.severity); await db.audit(c.get('user').id, null, 'category.create', b.id); });
    return c.json({ ok: true }, 201);
  });

  // ---- Cameras ----
  const camOut = (r: Row) => { const { scene: s, key_hash: k, frame: _f, ...rest } = r; return { ...rest, scene: JSON.parse(String(s)), hasKey: !!k, frameAge: r['frameAt'] ? Date.now() - Number(r['frameAt']) : null, online: Number(r['last_seen'] ?? 0) > Date.now() - 3 * MIN }; };
  const CAM = 'k.id, k.org_id AS orgId, o.name AS organisation, k.name, k.place, k.lat, k.lon, k.source, k.owner, k.lawful_basis AS lawfulBasis, k.audio_allowed AS audioAllowed, k.scene, k.key_hash, k.last_seen, k.frame_at AS frameAt, k.active';
  const camera = async (u: User, k: string) => { const [w, a] = scope(u, 'k'); return (await db.one<Row & { id: string; org_id: string }>(`SELECT k.* FROM cameras k WHERE k.id = ? AND ${w}`, k, ...a)) ?? no(404, 'That camera does not exist.'); };
  app.get('/cameras', need([...DESK, 'auditor']), async (c) => { const [w, a] = scope(c.get('user'), 'k'); return c.json((await db.all(`SELECT ${CAM} FROM cameras k JOIN organisations o ON o.id = k.org_id WHERE ${w} ORDER BY k.name`, ...a)).map(camOut)); });
  app.post('/cameras', need(LEAD), async (c) => {
    const u = c.get('user'), b = await body(c, cameraBody), org = await orgFor(u, b.orgId), k = token(12), now = Date.now();
    await db.tx(async () => { await db.run('INSERT INTO cameras (id, org_id, name, place, lat, lon, source, owner, lawful_basis, authorised_by, authorised_at, audio_allowed, scene, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', k, org, b.name, b.place, b.lat, b.lon, b.source, b.owner, b.lawfulBasis, u.id, now, b.audioAllowed ? 1 : 0, JSON.stringify(b.scene), now); await db.audit(u.id, org, 'camera.create', k, { owner: b.owner, basis: b.lawfulBasis, audio: b.audioAllowed }); });
    return c.json({ id: k }, 201);
  });
  app.put('/cameras/:id/scene', need(LEAD), async (c) => { const u = c.get('user'), k = await camera(u, c.req.param('id')!), b = await body(c, scene); await db.tx(async () => { await db.run('UPDATE cameras SET scene = ? WHERE id = ?', JSON.stringify(b), k.id); await db.audit(u.id, k.org_id, 'camera.scene', k.id, { zones: b.zones.length }); }); return c.json({ ok: true }); });
  app.post('/cameras/:id/active', need(LEAD), async (c) => { const u = c.get('user'), k = await camera(u, c.req.param('id')!), b = await body(c, z.object({ active: z.boolean() })); await db.tx(async () => { await db.run('UPDATE cameras SET active = ?, key_hash = CASE WHEN ? THEN key_hash ELSE NULL END, frame = NULL, frame_at = NULL WHERE id = ?', b.active ? 1 : 0, b.active ? 1 : 0, k.id); await db.audit(u.id, k.org_id, b.active ? 'camera.enable' : 'camera.disable', k.id); }); return c.json({ ok: true }); });
  app.post('/cameras/:id/key', need(LEAD), async (c) => { const u = c.get('user'), k = await camera(u, c.req.param('id')!); if (k['source'] !== 'edge' || !k['active']) no(400, 'Only an active live camera can have a connection key.'); const t = `misk_${token(24)}`; await db.tx(async () => { await db.run('UPDATE cameras SET key_hash = ? WHERE id = ?', sha256(t), k.id); await db.audit(u.id, k.org_id, 'camera.key', k.id); }); return c.json({ key: t }); });
  app.get('/cameras/:id/frame', need(DESK), async (c) => {
    const u = c.get('user'), k = await camera(u, c.req.param('id')!);
    if (!k['frame']) no(404, 'No live picture has arrived from this camera in the last ten minutes.');
    if (await db.allow(`view:${u.id}:${k.id}`, 1, 10 * MIN)) await db.audit(u.id, k.org_id, 'camera.view', k.id);
    return new Response(open(db.key, toBytes(k['frame']), k.id) as BodyInit, { headers: { 'content-type': 'image/jpeg', 'x-frame-at': String(k['frame_at']) } });
  });

  // ---- Edge devices: a machine beside an authorised camera ----
  const device = async (c: C) => { const t = c.req.header('authorization')?.replace(/^Bearer /, '') ?? ''; return (await db.one<Row & { id: string; org_id: string; lat: number; lon: number; place: string; name: string; audio_allowed: number }>('SELECT k.* FROM cameras k JOIN organisations o ON o.id = k.org_id WHERE k.key_hash = ? AND k.active = 1 AND o.active = 1', sha256(t))) ?? no(401, 'This connection key is not valid.'); };
  app.get('/device/config', async (c) => { const k = await device(c); await db.run('UPDATE cameras SET last_seen = ? WHERE id = ?', Date.now(), k.id); return c.json({ camera: k.name, scene: JSON.parse(String(k['scene'])), audioAllowed: !!k.audio_allowed }); });
  app.put('/device/frame', async (c) => {
    const k = await device(c), b = c.get('raw');
    if (b.length > 400_000) no(413, 'A live picture can be at most 400 KB.');
    if (kind(b) !== 'image/jpeg') no(400, 'A live picture must be a JPEG.');
    if (!(await db.allow(`frame:${k.id}`, 12, MIN))) no(429, 'Send at most one picture every five seconds.');
    await db.run('UPDATE cameras SET frame = ?, frame_at = ?, last_seen = ? WHERE id = ?', fromBytes(seal(db.key, b, k.id)), Date.now(), Date.now(), k.id);
    return c.json({ ok: true });
  });
  app.post('/device/events', async (c) => {
    const k = await device(c);
    if (!(await db.allow(`events:${k.id}`, 60, 10 * MIN))) no(429, 'This camera has sent too many events. Wait ten minutes.');
    const b = await body(c, analysisBody.omit({ cameraId: true, orgId: true, lat: true, lon: true, place: true, synthetic: true, basis: true }));
    if (b.recordedAt && b.recordedAt < Date.now() - DAY) no(400, 'A live camera cannot report events more than a day old.');
    if (!k.audio_allowed && b.events.some((e) => e.type.endsWith('_audio'))) no(403, 'Audio is not authorised for this camera.');
    return c.json({ incidents: await record(b, { org: k.org_id, camera: k.id, lat: k.lat, lon: k.lon, place: k.place || k.name, origin: 'camera', actor: null, synthetic: false }) }, 201);
  });
  app.post('/device/evidence/:incident', async (c) => {
    const k = await device(c), i = (await db.one<{ id: string; org_id: string }>('SELECT id, org_id FROM incidents WHERE id = ? AND camera_id = ?', c.req.param('incident'), k.id)) ?? no(404, 'That incident does not belong to this camera.');
    return c.json(await addEvidence(c, i, null), 201);
  });

  // ---- Incidents ----
  interface New { org: string; category: string; severity: Severity; origin: string; camera?: string | null; lat: number | null; lon: number | null; place: string; summary: string; at: number; actor: string | null; confidence?: number; detection?: unknown; synthetic?: boolean }
  async function createIncident(n: New) {
    const k = token(12), now = Date.now(), day = new Date(now + 5.5 * 3_600_000).toISOString().slice(2, 10).replaceAll('-', '');
    let ref = ''; do ref = `MIS-${day}-${token(4).replace(/[-_]/g, '').slice(0, 4).toUpperCase().padEnd(4, '7')}`; while (await db.one('SELECT 1 FROM incidents WHERE ref = ?', ref));
    await db.run(
      "INSERT INTO incidents (id, ref, org_id, category, severity, state, origin, camera_id, lat, lon, place, summary, confidence, detection, synthetic, occurred_at, created_at, updated_at, due_at) VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      k, ref, n.org, n.category, n.severity, n.origin, n.camera ?? null, n.lat, n.lon, n.place, n.summary, n.confidence ?? null, n.detection ? JSON.stringify(n.detection) : null, n.synthetic ? 1 : 0, n.at, now, now, n.synthetic ? null : now + DUE[n.severity]
    );
    await db.note(k, n.actor, 'created', { analysis: 'Raised by video analysis.', camera: 'Raised by a live camera.', public: 'Reported by a member of the public.', manual: 'Entered by hand.' }[n.origin]);
    await db.audit(n.actor, n.org, 'incident.create', k, { ref, category: n.category, origin: n.origin });
    if (!n.synthetic && ['high', 'critical'].includes(n.severity)) await db.alertUsers(await db.staff(n.org, ['operator', 'supervisor']), k, `${ref}: check a new ${n.severity} incident.`);
    return { id: k, ref };
  }
  async function record(b: Omit<z.infer<typeof analysisBody>, 'cameraId' | 'orgId' | 'lat' | 'lon' | 'place' | 'synthetic' | 'basis'>, x: { org: string; camera: string | null; lat: number | null; lon: number | null; place: string; origin: string; actor: string | null; synthetic: boolean; basis?: string }) {
    return await db.tx(async () => {
      const out = [];
      for (let n = 0; n < b.events.length; n++) {
        const e = b.events[n]!;
        const cat = (await db.one<{ id: string; severity: Severity }>("SELECT id, severity FROM categories WHERE id = ? AND grp IN ('road','public','audio')", e.type)) ?? no(400, `The event type "${e.type}" is not known.`);
        const at = (b.recordedAt ?? Date.now()) + Math.round(e.startS * 1000);
        const dupe = await db.one<{ id: string; ref: string; confidence: number }>("SELECT id, ref, confidence FROM incidents WHERE org_id = ? AND category = ? AND synthetic = ? AND state NOT IN ('dismissed','resolved') AND ((camera_id IS NOT NULL AND camera_id = ? AND abs(occurred_at - ?) < ?) OR (? IS NOT NULL AND json_extract(detection, '$.source') = ? AND abs(json_extract(detection, '$.startS') - ?) < 2)) LIMIT 1", x.org, cat.id, x.synthetic ? 1 : 0, x.camera, at, 10 * MIN, b.engine.sourceSha256, b.engine.sourceSha256, e.startS);
        if (dupe) {
          await db.run('UPDATE incidents SET seen = seen + 1, confidence = max(confidence, ?), updated_at = ? WHERE id = ?', e.confidence, Date.now(), dupe.id);
          out.push({ event: n, id: dupe.id, ref: dupe.ref, duplicate: true });
          continue;
        }
        const i = await createIncident({ org: x.org, category: cat.id, severity: cat.severity, origin: x.origin, camera: x.camera, lat: x.lat, lon: x.lon, place: x.place, summary: e.explanation, at, actor: x.actor, confidence: e.confidence, synthetic: x.synthetic, detection: { source: b.engine.sourceSha256, startS: e.startS, endS: e.endS, bbox: e.bbox, engine: b.engine.version, models: b.engine.models, ...(x.basis ? { basis: x.basis } : {}) } });
        out.push({ event: n, ...i, duplicate: false });
      }
      return out;
    });
  }
  app.post('/incidents/analysis', need(DESK), async (c) => {
    const u = c.get('user'), b = await body(c, analysisBody);
    if (b.cameraId) {
      const k = await camera(u, b.cameraId);
      if (!k['active']) no(400, 'That camera is switched off.');
      if (!k['audio_allowed'] && b.events.some((e) => e.type.endsWith('_audio'))) no(403, 'Audio is not authorised for this camera.');
      return c.json({ incidents: await record(b, { org: k.org_id, camera: k.id, lat: Number(k['lat']), lon: Number(k['lon']), place: String(k['place'] || k['name']), origin: 'analysis', actor: u.id, synthetic: b.synthetic }) }, 201);
    }
    if (b.events.some((e) => e.type.endsWith('_audio'))) no(403, 'Sound can be used only from a camera where audio is authorised.');
    if (!b.place) no(400, 'Say where the footage was recorded.');
    if (b.basis.length < 10) no(400, 'Say who allowed this footage to be used and on what legal basis.');
    return c.json({ incidents: await record(b, { org: await orgFor(u, b.orgId), camera: null, lat: b.lat ?? null, lon: b.lon ?? null, place: b.place, origin: 'analysis', actor: u.id, synthetic: b.synthetic, basis: b.basis }) }, 201);
  });
  app.post('/incidents', need(DESK), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ orgId: id.optional(), category: text(40, 1), severity: z.enum(['low', 'medium', 'high', 'critical']), summary: text(2000, 5), place: text(160, 2), lat: place.lat.nullable().default(null), lon: place.lon.nullable().default(null), occurredAt: when.optional() }));
    if (!(await db.one('SELECT 1 FROM categories WHERE id = ? AND active = 1', b.category))) no(400, 'Choose a category from the list.');
    const org = await orgFor(u, b.orgId);
    return c.json(await db.tx(() => createIncident({ org, category: b.category, severity: b.severity, origin: 'manual', lat: b.lat, lon: b.lon, place: b.place, summary: b.summary, at: b.occurredAt ?? Date.now(), actor: u.id })), 201);
  });
  const LIST = "i.id, i.ref, i.org_id AS orgId, o.name AS organisation, i.category, c.label, i.severity, i.state, i.origin, i.camera_id AS cameraId, i.lat, i.lon, i.place, i.summary, i.confidence, i.synthetic, i.seen, i.occurred_at AS occurredAt, i.created_at AS createdAt, i.updated_at AS updatedAt, i.escalation, i.due_at AS dueAt, i.closed_at AS closedAt, i.outcome, i.legal_hold AS legalHold, i.assigned_to AS assignedTo, a.name AS assignee", FROM = 'FROM incidents i JOIN categories c ON c.id = i.category JOIN organisations o ON o.id = i.org_id LEFT JOIN users a ON a.id = i.assigned_to';
  const filters = (c: C): [string, unknown[]] => {
    const [w, a] = scope(c.get('user')), q = c.req.query(), parts = [w], args: unknown[] = [...a];
    if (q['state'] === 'open') parts.push("i.state NOT IN ('resolved','dismissed')"); else if (q['state'] === 'closed') parts.push("i.state IN ('resolved','dismissed')"); else if (q['state']) { parts.push('i.state = ?'); args.push(q['state']); }
    for (const [k, col] of [['severity', 'i.severity'], ['category', 'i.category'], ['org', 'i.org_id'], ['camera', 'i.camera_id'], ['origin', 'i.origin']] as const) if (q[k]) { parts.push(`${col} = ?`); args.push(q[k]); }
    if (q['q']) { parts.push("(i.ref LIKE ? ESCAPE '!' OR i.place LIKE ? ESCAPE '!' OR i.summary LIKE ? ESCAPE '!')"); const s = `%${q['q'].slice(0, 80).replace(/[!%_]/g, '!$&')}%`; args.push(s, s, s); }
    if (Number(q['from'])) { parts.push('i.occurred_at >= ?'); args.push(Number(q['from'])); } if (Number(q['to'])) { parts.push('i.occurred_at <= ?'); args.push(Number(q['to'])); }
    return [parts.join(' AND '), args];
  };
  app.get('/incidents', need(ANY), async (c) => { const [w, a] = filters(c), page = Math.max(0, Math.floor(Number(c.req.query('page')) || 0)); return c.json({ total: (await db.one(`SELECT count(*) n FROM incidents i WHERE ${w}`, ...a))!['n'], items: await db.all(`SELECT ${LIST} ${FROM} WHERE ${w} ORDER BY i.created_at DESC, i.rowid DESC LIMIT 50 OFFSET ?`, ...a, page * 50) }); });
  app.get('/incidents/:id', need(ANY), async (c) => {
    const u = c.get('user'), i = await incident(u, c.req.param('id')!), report = await db.one<{ contact: string | null }>('SELECT contact FROM public_reports WHERE incident_id = ?', i.id);
    if (await db.allow(`open:${u.id}:${i.id}`, 1, 10 * MIN)) await db.audit(u.id, i.org_id, 'incident.view', i.id);
    return c.json({
      ...(await db.one(`SELECT ${LIST} ${FROM} WHERE i.id = ?`, i.id)),
      detection: i['detection'] ? JSON.parse(String(i['detection'])) : null,
      verifiedBy: (await db.one('SELECT name FROM users WHERE id = ?', i['verified_by'] ?? ''))?.['name'] ?? null,
      contact: report?.contact && DESK.includes(u.role) ? new TextDecoder().decode(open(db.key, Buffer.from(report.contact, 'base64'), i.id)) : null,
      timeline: await db.all('SELECT t.at, t.kind, t.note, u.name AS actor FROM timeline t LEFT JOIN users u ON u.id = t.actor WHERE t.incident_id = ? ORDER BY t.id', i.id),
      evidence: await db.all('SELECT id, type, bytes, sha256, caption, created_at AS createdAt FROM evidence WHERE incident_id = ? ORDER BY created_at', i.id),
      advisory: await db.one('SELECT id, published FROM advisories WHERE incident_id = ?', i.id),
    });
  });
  const MOVES: Record<string, { from: string[]; to: string; roles: Role[] }> = {
    verify: { from: ['new'], to: 'verified', roles: DESK }, dismiss: { from: ['new', 'verified'], to: 'dismissed', roles: DESK }, assign: { from: ['verified', 'assigned', 'acknowledged'], to: 'assigned', roles: DESK },
    acknowledge: { from: ['assigned'], to: 'acknowledged', roles: [...LEAD, 'responder'] }, arrive: { from: ['assigned', 'acknowledged'], to: 'on_scene', roles: [...LEAD, 'responder'] }, resolve: { from: ['verified', 'assigned', 'acknowledged', 'on_scene'], to: 'resolved', roles: [...LEAD, 'responder'] }, reopen: { from: ['resolved', 'dismissed'], to: 'verified', roles: LEAD },
  };
  app.post('/incidents/:id/:move{verify|dismiss|assign|acknowledge|arrive|resolve|reopen}', need(ANY), async (c) => {
    const u = c.get('user'), m = MOVES[c.req.param('move')!]!, move = c.req.param('move')!, b = await body(c, z.object({ note: text(1000).default(''), responderId: id.optional(), severity: z.enum(['low', 'medium', 'high', 'critical']).optional() }));
    if (!m.roles.includes(u.role)) no(403, 'Your role does not allow this.');
    return await db.tx(async () => {
      const i = await incident(u, c.req.param('id')!), now = Date.now();
      if (!m.from.includes(i.state)) no(409, 'Someone has already moved this incident on. Reload to see where it stands.');
      if (['dismiss', 'resolve', 'reopen'].includes(move) && b.note.length < 3) no(400, 'Add a short reason.');
      let who = i.assigned_to; const sev = move === 'verify' && b.severity ? b.severity : i.severity;
      if (move === 'assign') { const r = (await db.one<{ id: string; name: string }>("SELECT id, name FROM users WHERE id = ? AND org_id = ? AND role = 'responder' AND active = 1", b.responderId ?? '', i.org_id)) ?? no(400, 'Choose a responder from this organisation.'); who = r.id; await db.alertUsers([r.id], i.id, `${i.ref} is assigned to you.`); }
      if (move === 'reopen') who = null;
      const closing = ['resolved', 'dismissed'].includes(m.to), due = !i['synthetic'] && (m.to === 'verified' || m.to === 'assigned') ? now + DUE[sev] : null;
      await db.run('UPDATE incidents SET state = ?, severity = ?, assigned_to = ?, due_at = ?, updated_at = ?, closed_at = ?, outcome = ?, verified_by = CASE WHEN ? THEN ? ELSE verified_by END, verified_at = CASE WHEN ? THEN ? ELSE verified_at END, escalation = CASE WHEN ? THEN 0 ELSE escalation END WHERE id = ?', m.to, sev, who, due, now, closing ? now : null, closing ? b.note : null, move === 'verify' ? 1 : 0, u.id, move === 'verify' ? 1 : 0, now, ['verify', 'assign', 'reopen'].includes(move) ? 1 : 0, i.id);
      if (move === 'dismiss' && (await db.run('UPDATE advisories SET published = 0, updated_at = ? WHERE incident_id = ? AND published = 1', now, i.id))) await db.audit(u.id, i.org_id, 'advisory.withdraw', i.id, 'The incident was dismissed.');
      if (closing) await db.run('UPDATE advisories SET expires_at = min(coalesce(expires_at, ?), ?) WHERE incident_id = ? AND published = 1', now + DAY, now + DAY, i.id);
      const assigneeName = who ? (await db.one('SELECT name FROM users WHERE id = ?', who))!['name'] : '';
      await db.note(i.id, u.id, m.to === 'verified' && move === 'reopen' ? 'reopened' : m.to, move === 'assign' ? `To ${assigneeName}. ${b.note}`.trim() : sev === i.severity ? b.note : `Severity changed from ${i.severity} to ${sev}. ${b.note}`.trim());
      await db.audit(u.id, i.org_id, `incident.${move}`, i.id, { from: i.state, to: m.to, ...(sev === i.severity ? {} : { severity: `${i.severity} to ${sev}` }) });
      return c.json({ state: m.to });
    });
  });
  app.post('/incidents/:id/notes', need(ANY), async (c) => { const u = c.get('user'); if (u.role === 'auditor') no(403, 'Your role does not allow this.'); const i = await incident(u, c.req.param('id')!), b = await body(c, z.object({ note: text(1000, 1) })); await db.tx(async () => { await db.note(i.id, u.id, 'note', b.note); await db.run('UPDATE incidents SET updated_at = ? WHERE id = ?', Date.now(), i.id); await db.audit(u.id, i.org_id, 'incident.note', i.id); }); return c.json({ ok: true }, 201); });
  app.post('/incidents/:id/hold', need(LEAD), async (c) => { const u = c.get('user'), i = await incident(u, c.req.param('id')!), b = await body(c, z.object({ on: z.boolean(), note: text(300, 3) })); await db.tx(async () => { await db.run('UPDATE incidents SET legal_hold = ? WHERE id = ?', b.on ? 1 : 0, i.id); await db.note(i.id, u.id, b.on ? 'hold_on' : 'hold_off', b.note); await db.audit(u.id, i.org_id, b.on ? 'incident.hold' : 'incident.unhold', i.id, b.note); }); return c.json({ ok: true }); });

  // ---- Evidence ----
  function kind(b: Uint8Array) { return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? 'image/png' : null; }
  async function addEvidence(c: C, i: { id: string; org_id: string }, actor: string | null) {
    const b = c.get('raw'), type = kind(b) ?? no(400, 'Evidence must be a JPEG or PNG picture.'); if (b.length > 1_500_000) no(413, 'That picture is too large. The limit is 1.5 MB.');
    const hash = sha256(b), claimed = c.req.header('x-sha256'); if (claimed && claimed !== hash) no(400, 'The picture was damaged on the way. Try again.');
    return await db.tx(async () => {
      const have = await db.one<{ id: string }>('SELECT id FROM evidence WHERE incident_id = ? AND sha256 = ?', i.id, hash); if (have) return { id: have.id, sha256: hash };
      if (Number((await db.one('SELECT count(*) n FROM evidence WHERE incident_id = ?', i.id))!['n']) >= 20) no(409, 'This incident already has 20 pictures.');
      const k = token(12);
      await db.run('INSERT INTO evidence VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', k, i.id, type, b.length, hash, decodeURIComponent(c.req.header('x-caption') ?? '').slice(0, 200), fromBytes(seal(db.key, b, k)), actor, Date.now());
      await db.note(i.id, actor, 'evidence_added');
      await db.audit(actor, i.org_id, 'evidence.add', k, { incident: i.id, sha256: hash });
      return { id: k, sha256: hash };
    });
  }
  app.post('/incidents/:id/evidence', need([...DESK, 'responder']), async (c) => { const u = c.get('user'); return c.json(await addEvidence(c, await incident(u, c.req.param('id')!), u.id), 201); });
  const evidence = async (u: User, k: string) => { const e = (await db.one<{ id: string; incident_id: string; type: string; sha256: string; data: unknown }>('SELECT * FROM evidence WHERE id = ?', k)) ?? no(404, 'That evidence does not exist.'); return { e, i: await incident(u, e.incident_id) }; };
  app.get('/evidence/:id', need(ANY), async (c) => {
    const u = c.get('user'), { e, i } = await evidence(u, c.req.param('id')!), b = open(db.key, toBytes(e.data), e.id);
    if (sha256(b) !== e.sha256) no(409, 'This evidence no longer matches its fingerprint and cannot be relied on.');
    await db.audit(u.id, i.org_id, 'evidence.view', e.id, { incident: i.id });
    return new Response(b as BodyInit, { headers: { 'content-type': e.type, 'content-disposition': `inline; filename="${i.ref}-${e.id}"` } });
  });
  app.delete('/evidence/:id', need(LEAD), async (c) => {
    const u = c.get('user'), { e, i } = await evidence(u, c.req.param('id')!), b = await body(c, z.object({ reason: text(300, 3) }));
    if (i.legal_hold) no(409, 'This incident is on legal hold, so its evidence cannot be deleted.');
    await db.tx(async () => { await db.run('DELETE FROM evidence WHERE id = ?', e.id); await db.note(i.id, u.id, 'evidence_deleted', b.reason); await db.audit(u.id, i.org_id, 'evidence.delete', e.id, { sha256: e.sha256, reason: b.reason }); });
    return c.json({ ok: true });
  });

  // ---- What the public sees ----
  const advisory = z.object({ incidentId: id.nullable().default(null), title: text(120, 4), message: text(1000, 10), level: z.enum(['info', 'caution', 'danger']), area: text(160), lat: place.lat.nullable().default(null), lon: place.lon.nullable().default(null), hours: z.number().min(1).max(720).nullable().default(24) });
  app.get('/advisories', need([...DESK, 'auditor']), async (c) => { const [w, a] = scope(c.get('user'), 'x'); return c.json(await db.all(`SELECT x.id, x.incident_id AS incidentId, i.ref, x.title, x.message, x.level, x.area, x.lat, x.lon, x.published, x.published_at AS publishedAt, x.expires_at AS expiresAt, u.name AS publishedBy FROM advisories x LEFT JOIN incidents i ON i.id = x.incident_id LEFT JOIN users u ON u.id = x.published_by WHERE ${w} ORDER BY x.updated_at DESC LIMIT 200`, ...a)); });
  app.post('/advisories', need(DESK), async (c) => {
    const u = c.get('user'), b = await body(c, advisory), k = token(12); let org = u.org_id;
    await db.tx(async () => {
      if (b.incidentId) { const i = await incident(u, b.incidentId); org = i.org_id; if (['new', 'dismissed'].includes(i.state)) no(409, 'Verify the incident before writing a notice about it.'); if (i['synthetic']) no(409, 'Test incidents cannot be made public.'); if (await db.one('SELECT 1 FROM advisories WHERE incident_id = ?', i.id)) no(409, 'This incident already has a notice.'); }
      const near = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);
      await db.run('INSERT INTO advisories (id, org_id, incident_id, title, message, level, area, lat, lon, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', k, org, b.incidentId, b.title, b.message, b.level, b.area, near(b.lat), near(b.lon), b.hours ? Date.now() + b.hours * 3_600_000 : null, Date.now());
      await db.audit(u.id, org, 'advisory.draft', k);
    });
    return c.json({ id: k }, 201);
  });
  app.post('/advisories/:id/publish', need(ADMIN), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ on: z.boolean() })), k = c.req.param('id')!;
    await db.tx(async () => {
      const x = (await db.one<{ org_id: string | null; incident_id: string | null; state: string | null; synthetic: number | null }>('SELECT x.org_id, x.incident_id, i.state, i.synthetic FROM advisories x LEFT JOIN incidents i ON i.id = x.incident_id WHERE x.id = ?', k)) ?? no(404, 'That notice does not exist.');
      if (b.on && x.incident_id && (x.synthetic || ['new', 'dismissed'].includes(x.state ?? ''))) no(409, 'The incident behind this notice was dismissed or is not verified, so it cannot be made public.');
      await db.run('UPDATE advisories SET published = ?, published_by = ?, published_at = ?, updated_at = ? WHERE id = ?', b.on ? 1 : 0, b.on ? u.id : null, b.on ? Date.now() : null, Date.now(), k);
      await db.audit(u.id, x.org_id, b.on ? 'advisory.publish' : 'advisory.withdraw', k);
    });
    return c.json({ ok: true });
  });
  app.delete('/advisories/:id', need(ADMIN), async (c) => {
    const k = c.req.param('id')!;
    await db.tx(async () => { if (!(await db.run('DELETE FROM advisories WHERE id = ?', k))) no(404, 'That notice does not exist.'); await db.audit(c.get('user').id, null, 'advisory.delete', k); });
    return c.json({ ok: true });
  });

  // ---- Alerts, overview, reports, audit ----
  app.get('/alerts', need(ANY), async (c) => c.json(await db.all('SELECT id, incident_id AS incidentId, at, text, read_at AS readAt FROM alerts WHERE user_id = ? ORDER BY id DESC LIMIT 50', c.get('user').id)));
  app.post('/alerts/read', need(ANY), async (c) => { await db.run('UPDATE alerts SET read_at = ? WHERE user_id = ? AND read_at IS NULL', Date.now(), c.get('user').id); return c.json({ ok: true }); });
  app.get('/overview', need(ANY), async (c) => {
    const [w, a] = scope(c.get('user')), now = Date.now(), n = async (q: string, ...x: unknown[]) => Number((await db.one(`SELECT count(*) n FROM incidents i WHERE ${w} AND i.synthetic = 0 AND ${q}`, ...a, ...x))!['n']), [kw, ka] = scope(c.get('user'), 'k');
    const t = (await db.one(`SELECT avg(i.verified_at - i.created_at) v, avg(i.closed_at - i.created_at) r FROM incidents i WHERE ${w} AND i.synthetic = 0 AND i.created_at > ? AND i.state != 'dismissed'`, ...a, now - 30 * DAY))!;
    return c.json({
      toCheck: await n("i.state = 'new'"),
      active: await n("i.state IN ('verified','assigned','acknowledged','on_scene')"),
      overdue: await n("i.escalation > 0 AND i.state NOT IN ('resolved','dismissed')"),
      resolved30d: await n("i.state = 'resolved' AND i.closed_at > ?", now - 30 * DAY),
      dismissed30d: await n("i.state = 'dismissed' AND i.closed_at > ?", now - 30 * DAY),
      averageCheckMs: t['v'],
      averageCloseMs: t['r'],
      cameras: await db.one(`SELECT count(*) total, coalesce(sum(k.last_seen > ?), 0) online FROM cameras k WHERE k.active = 1 AND ${kw}`, now - 3 * MIN, ...ka),
      urgent: await db.all(`SELECT ${LIST} ${FROM} WHERE ${w} AND i.synthetic = 0 AND i.state NOT IN ('resolved','dismissed') ORDER BY i.escalation DESC, CASE i.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, i.created_at LIMIT 8`, ...a),
      daily: await db.all(`SELECT date((i.occurred_at + 19800000) / 1000, 'unixepoch') day, count(*) n FROM incidents i WHERE ${w} AND i.synthetic = 0 AND i.state != 'dismissed' AND i.occurred_at > ? GROUP BY day ORDER BY day`, ...a, now - 14 * DAY),
    });
  });
  app.get('/hotspots', need([...DESK, 'auditor']), async (c) => { const [w, a] = scope(c.get('user')), days = Math.min(365, Math.max(1, Number(c.req.query('days')) || 90)); return c.json(await db.all(`SELECT round(avg(i.lat), 5) lat, round(avg(i.lon), 5) lon, count(*) n, sum(i.severity IN ('high','critical')) serious, max(i.occurred_at) latest FROM incidents i WHERE ${w} AND i.synthetic = 0 AND i.lat IS NOT NULL AND i.state NOT IN ('new','dismissed') AND i.occurred_at > ? GROUP BY round(i.lat / 0.005), round(i.lon / 0.005) ORDER BY n DESC LIMIT 200`, ...a, Date.now() - days * DAY)); });
  app.get('/reports/incidents.csv', need([...LEAD, 'auditor']), async (c) => {
    const u = c.get('user'), [w, a] = filters(c), cols = ['ref', 'organisation', 'label', 'severity', 'state', 'origin', 'place', 'lat', 'lon', 'occurredAt', 'createdAt', 'closedAt', 'escalation', 'assignee', 'outcome', 'synthetic'];
    const cell = (v: unknown, k: string) => { const s = v === null || v === undefined ? '' : k.endsWith('At') ? new Date(Number(v)).toISOString() : String(v); return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };
    const rows = await db.all(`SELECT ${LIST} ${FROM} WHERE ${w} ORDER BY i.created_at DESC LIMIT 5000`, ...a);
    await db.audit(u.id, u.org_id, 'report.export', '', { rows: rows.length });
    return new Response(`\ufeff${[cols.join(','), ...rows.map((r) => cols.map((k) => cell(r[k], k)).join(','))].join('\r\n')}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="incidents.csv"' } });
  });
  // ---- Authenticated custom camera frame proxy (SSRF-hardened) ----
  app.get('/cctv/custom-frame', need(DESK), async (c) => proxyCustomCameraUrl(c.req.query('url') ?? null));

  // ---- Real DB-backed Crime Ops, Enforcement & Dispatch ----
  app.get('/public/ops', async (c) => {
    const openVerified = Number((await db.one("SELECT count(*) n FROM incidents WHERE synthetic = 0 AND state IN ('verified','assigned','acknowledged','on_scene')"))?.['n'] ?? 0);
    const pendingReview = Number((await db.one("SELECT count(*) n FROM incidents WHERE synthetic = 0 AND state = 'new'"))?.['n'] ?? 0);
    const challans = Number((await db.one("SELECT count(*) n FROM enforcement_actions WHERE action_type = 'challan'"))?.['n'] ?? 0);
    const efirs = Number((await db.one("SELECT count(*) n FROM enforcement_actions WHERE action_type = 'efir'"))?.['n'] ?? 0);
    return c.json({ openVerified, pendingReview, challans, efirs, openIncidents: openVerified + pendingReview, verifiedCases: openVerified, challansIssued: challans, firDigests: efirs });
  });
  app.get('/ops/cases', need([...DESK, 'auditor']), async (c) => {
    const [w, a] = scope(c.get('user'));
    const rows = await db.all<Row>(`SELECT ${LIST} ${FROM} WHERE ${w} AND i.state != 'dismissed' ORDER BY i.created_at DESC LIMIT 60`, ...a);
    const actions = await db.all<Row>(
      `SELECT e.id, e.incident_id AS incidentId, e.action_type AS actionType, e.legal_section AS legalSection, e.fine_inr AS fineInr, e.plate, e.reference_code AS referenceCode, e.sha256_certificate AS sha256Certificate, e.unit_assigned AS unitAssigned, e.notes, e.created_at AS createdAt, u.name AS actor FROM enforcement_actions e JOIN incidents i ON i.id = e.incident_id LEFT JOIN users u ON u.id = e.actor_id WHERE ${w} ORDER BY e.created_at DESC LIMIT 200`,
      ...a,
    );
    const byInc = new Map<string, Row[]>();
    for (const act of actions) {
      const k = String(act['incidentId']);
      byInc.set(k, [...(byInc.get(k) ?? []), act]);
    }
    return c.json({ items: rows.map((r) => ({ ...r, actions: byInc.get(String(r['id'])) ?? [] })) });
  });
  app.post('/incidents/:id/enforcement', need(DESK), async (c) => {
    const u = c.get('user');
    const i = await incident(u, c.req.param('id')!);
    if (!['verified', 'assigned', 'acknowledged', 'on_scene', 'resolved'].includes(i.state)) {
      no(409, 'Verify the incident before issuing e-Challan, BSA Sec 63 e-FIR, or dispatch.');
    }
    const b = await body(c, z.object({
      actionType: z.enum(['challan', 'efir', 'dispatch', 'citizen_notice']),
      legalSection: text(160).default(''),
      fineInr: z.number().int().min(0).max(500_000).default(0),
      plate: text(30).default(''),
      unitAssigned: text(80).default(''),
      notes: text(500).default(''),
    }));
    const evRows = await db.all<{ sha256: string }>('SELECT sha256 FROM evidence WHERE incident_id = ? ORDER BY created_at', i.id);
    const now = Date.now();
    const countRow = await db.one<{ n: number }>('SELECT count(*) n FROM enforcement_actions WHERE action_type = ?', b.actionType);
    const seq = Number(countRow?.n ?? 0) + 1;
    const yr = new Date(now + 5.5 * 3_600_000).getUTCFullYear();
    const prefix = { challan: 'ECH', efir: 'EFIR', dispatch: 'DSP', citizen_notice: 'CTZ' }[b.actionType];
    const referenceCode = `${prefix}-${yr}-${String(seq).padStart(6, '0')}`;
    const canonical = JSON.stringify({ ref: i.ref, incidentId: i.id, actionType: b.actionType, legalSection: b.legalSection, fineInr: b.fineInr, plate: b.plate, unitAssigned: b.unitAssigned, evidenceSha256: evRows.map((x) => x.sha256), actorId: u.id, at: now });
    const sha256Certificate = sha256(canonical);
    const eid = token(12);
    await db.tx(async () => {
      await db.run(
        'INSERT INTO enforcement_actions (id, incident_id, org_id, action_type, legal_section, fine_inr, plate, reference_code, sha256_certificate, unit_assigned, notes, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        eid, i.id, i.org_id, b.actionType, b.legalSection, b.fineInr, b.plate, referenceCode, sha256Certificate, b.unitAssigned, b.notes, u.id, now,
      );
      await db.note(i.id, u.id, `enforcement_${b.actionType}`, `${referenceCode}: ${b.legalSection || b.unitAssigned || b.actionType} (BSA Sec 63 SHA-256: ${sha256Certificate.slice(0, 16)})`);
      await db.run('UPDATE incidents SET updated_at = ? WHERE id = ?', now, i.id);
      await db.audit(u.id, i.org_id, `enforcement.${b.actionType}`, i.id, { referenceCode, sha256Certificate, fineInr: b.fineInr, unitAssigned: b.unitAssigned });
    });
    return c.json({ id: eid, referenceCode, sha256Certificate, createdAt: now }, 201);
  });

  const DEFAULT_CHECKS = [
    '112 ERSS failover lines tested',
    'District hospital trauma beds synced',
    'Public siren & shelter map verified',
    'BSA Sec 63 hash audit trail intact',
  ];
  /** Gives an organisation the questions to answer. Nothing starts ticked, and units are only ever added by staff. */
  async function ensureChecklist(orgId: string, actorId: string) {
    const now = Date.now();
    const existingChecks = await db.one<{ n: number }>('SELECT count(*) n FROM readiness_checks WHERE org_id = ?', orgId);
    if (!Number(existingChecks?.n ?? 0)) {
      for (const label of DEFAULT_CHECKS) {
        await db.run('INSERT OR IGNORE INTO readiness_checks (id, org_id, label, checked, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)', token(12), orgId, label, 0, actorId, now);
      }
    }
  }
  app.get('/dispatch/units', need([...DESK, 'auditor']), async (c) => {
    const u = c.get('user');
    const [w, a] = scope(u, 'r');
    const rows = await db.all<Row>(`SELECT r.id, r.org_id AS orgId, r.code, r.code AS callsign, r.kind, r.zone, r.status, r.incident_id AS incidentId, r.updated_at AS updatedAt, u.name AS updatedBy FROM response_units r LEFT JOIN users u ON u.id = r.updated_by WHERE ${w} ORDER BY r.code`, ...a);
    return c.json({ units: rows });
  });
  app.post('/dispatch/units', need(LEAD), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ code: text(40, 2), kind: text(60, 2), zone: text(80, 2), orgId: id.optional() }));
    const org = u.org_id ?? b.orgId ?? (await db.one<{ id: string }>('SELECT id FROM organisations WHERE active = 1 ORDER BY created_at LIMIT 1'))?.id ?? no(409, 'Add an organisation first.');
    if (!(await db.one('SELECT 1 FROM organisations WHERE id = ? AND active = 1', org))) no(404, 'That organisation does not exist.');
    if (await db.one('SELECT 1 FROM response_units WHERE org_id = ? AND code = ?', org, b.code)) no(409, 'A unit with that call sign is already listed.');
    const uid = token(12);
    await db.tx(async () => {
      await db.run("INSERT INTO response_units (id, org_id, code, kind, zone, status, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, 'standby', ?, ?)", uid, org, b.code, b.kind, b.zone, u.id, Date.now());
      await db.audit(u.id, org, 'dispatch.unit_add', uid, { code: b.code });
    });
    return c.json({ id: uid }, 201);
  });
  app.delete('/dispatch/units/:id', need(LEAD), async (c) => {
    const u = c.get('user'), [w, a] = scope(u, 'r');
    const row = (await db.one<{ id: string; org_id: string; code: string }>(`SELECT r.id, r.org_id, r.code FROM response_units r WHERE r.id = ? AND ${w}`, c.req.param('id')!, ...a)) ?? no(404, 'That response unit does not exist.');
    await db.tx(async () => { await db.run('DELETE FROM response_units WHERE id = ?', row.id); await db.audit(u.id, row.org_id, 'dispatch.unit_remove', row.id, { code: row.code }); });
    return c.json({ ok: true });
  });
  app.post('/dispatch/units/:id/status', need(DESK), async (c) => {
    const u = c.get('user'), [w, a] = scope(u, 'r');
    const row = (await db.one<{ id: string; org_id: string; code: string; status: string }>(`SELECT r.id, r.org_id, r.code, r.status FROM response_units r WHERE r.id = ? AND ${w}`, c.req.param('id')!, ...a)) ?? no(404, 'That response unit does not exist.');
    const b = await body(c, z.object({ status: z.enum(['standby', 'dispatched', 'on_scene']), incidentId: id.nullable().optional() }));
    const now = Date.now();
    await db.tx(async () => {
      await db.run('UPDATE response_units SET status = ?, incident_id = ?, updated_by = ?, updated_at = ? WHERE id = ?', b.status, b.incidentId ?? null, u.id, now, row.id);
      await db.audit(u.id, row.org_id, 'dispatch.unit_status', row.id, { code: row.code, from: row.status, to: b.status, incidentId: b.incidentId ?? null });
    });
    return c.json({ ok: true, status: b.status, updatedAt: now });
  });
  app.get('/dispatch/checks', need([...DESK, 'auditor']), async (c) => {
    const u = c.get('user');
    const targetOrg = u.org_id ?? (await db.one<{ id: string }>('SELECT id FROM organisations WHERE active = 1 ORDER BY created_at LIMIT 1'))?.id ?? null;
    if (targetOrg) await ensureChecklist(targetOrg, u.id);
    const [w, a] = scope(u, 'r');
    const rows = await db.all<Row>(`SELECT r.id, r.org_id AS orgId, r.label, r.checked, r.updated_at AS updatedAt FROM readiness_checks r WHERE ${w} ORDER BY r.label`, ...a);
    return c.json({ checks: rows.map((r) => ({ ...r, checked: Boolean(r['checked']) })) });
  });
  app.post('/dispatch/checks/:id', need(LEAD), async (c) => {
    const u = c.get('user'), [w, a] = scope(u, 'r');
    const row = (await db.one<{ id: string; org_id: string; label: string }>(`SELECT r.id, r.org_id, r.label FROM readiness_checks r WHERE r.id = ? AND ${w}`, c.req.param('id')!, ...a)) ?? no(404, 'That readiness check does not exist.');
    const b = await body(c, z.object({ checked: z.boolean() }));
    const now = Date.now();
    await db.tx(async () => {
      await db.run('UPDATE readiness_checks SET checked = ?, updated_by = ?, updated_at = ? WHERE id = ?', b.checked ? 1 : 0, u.id, now, row.id);
      await db.audit(u.id, row.org_id, 'dispatch.readiness', row.id, { label: row.label, checked: b.checked });
    });
    return c.json({ ok: true, checked: b.checked });
  });

  // ---- Agent Mode (Chat, Talk & Call for Assessment Q&A) ----
  const snapshotSchema = z.object({
    sourceName: text(160).optional(),
    sha256: text(80).nullable().optional(),
    events: z.array(z.object({
      type: text(60, 1),
      label: text(120).optional(),
      confidence: z.number().min(0).max(1),
      startS: z.number().min(0).optional(),
      endS: z.number().min(0).optional(),
      explanation: text(400).optional(),
    })).max(40),
  });
  app.post('/agent/sessions', async (c) => {
    if (!(await db.allow(`agent-new:${ip(c)}`, 40, 10 * MIN))) no(429, 'Too many agent sessions. Wait a few minutes.');
    const u = await session(c);
    const b = await body(c, z.object({
      incidentId: id.nullable().optional(),
      contextType: z.enum(['incident', 'assessment', 'gods_eye', 'crime_ops', 'public']).default('public'),
      mode: z.enum(['chat', 'talk', 'call']).default('chat'),
      language: z.enum(['en-IN', 'hi-IN']).default('en-IN'),
    }));
    if (b.incidentId) {
      const authed = u ?? no(401, 'Sign in to inspect a specific incident with the agent.');
      await incident(authed, b.incidentId);
    }
    const sid = token(12), now = Date.now();
    const safeContext = u ? b.contextType : 'public';
    await db.run(
      'INSERT INTO agent_sessions (id, user_id, org_id, incident_id, context_type, mode, language, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      sid, u?.id ?? null, u?.org_id ?? null, u ? (b.incidentId ?? null) : null, safeContext, b.mode, b.language, now, now,
    );
    return c.json({ id: sid, contextType: safeContext, mode: b.mode, language: b.language, createdAt: now }, 201);
  });
  app.get('/agent/sessions/:id', async (c) => {
    const u = await session(c);
    const s = (await db.one<Row>('SELECT * FROM agent_sessions WHERE id = ?', c.req.param('id')!)) ?? no(404, 'Agent session not found.');
    if (s['user_id'] && (!u || (u.role !== 'admin' && String(s['user_id']) !== u.id))) no(403, 'This agent session belongs to another user.');
    const messages = await db.all<Row>('SELECT id, role, content, citations_json AS citationsJson, emergency_flag AS emergencyFlag, provider, latency_ms AS latencyMs, created_at AS createdAt FROM agent_messages WHERE session_id = ? ORDER BY created_at ASC', String(s['id']));
    return c.json({
      id: s['id'], incidentId: s['incident_id'], contextType: s['context_type'], mode: s['mode'], language: s['language'],
      messages: messages.map((m) => ({ id: m['id'], role: m['role'], content: m['content'], citations: JSON.parse(String(m['citationsJson'] || '[]')), emergencyFlag: Boolean(m['emergencyFlag']), provider: m['provider'], latencyMs: m['latencyMs'], createdAt: m['createdAt'] })),
    });
  });
  app.post('/agent/chat', async (c) => {
    if (!(await db.allow(`agent-chat:${ip(c)}`, 60, 10 * MIN))) no(429, 'Too many messages. Wait a few minutes.');
    const u = await session(c);
    const b = await body(c, z.object({
      sessionId: id.optional(),
      incidentId: id.nullable().optional(),
      contextType: z.enum(['incident', 'assessment', 'gods_eye', 'crime_ops', 'public']).default('public'),
      mode: z.enum(['chat', 'talk', 'call']).default('chat'),
      language: z.enum(['en-IN', 'hi-IN']).default('en-IN'),
      message: text(2000, 1),
      assessmentSnapshot: snapshotSchema.nullable().optional(),
    }));
    let sid = b.sessionId ?? '';
    let incidentId: string | null = u ? (b.incidentId ?? null) : null;
    if (sid) {
      const existing = (await db.one<Row>('SELECT * FROM agent_sessions WHERE id = ?', sid)) ?? no(404, 'Agent session not found.');
      if (existing['user_id'] && (!u || (u.role !== 'admin' && String(existing['user_id']) !== u.id))) no(403, 'This agent session belongs to another user.');
      if (!incidentId && existing['incident_id'] && u) incidentId = String(existing['incident_id']);
      await db.run('UPDATE agent_sessions SET mode = ?, language = ?, updated_at = ? WHERE id = ?', b.mode, b.language, Date.now(), sid);
    } else {
      if (b.incidentId && !u) no(401, 'Sign in to inspect a specific incident with the agent.');
      if (incidentId && u) await incident(u, incidentId);
      sid = token(12);
      const now = Date.now();
      await db.run(
        'INSERT INTO agent_sessions (id, user_id, org_id, incident_id, context_type, mode, language, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        sid, u?.id ?? null, u?.org_id ?? null, incidentId, u ? b.contextType : 'public', b.mode, b.language, now, now,
      );
    }
    if (incidentId && u) await incident(u, incidentId);
    const history = await db.all<{ role: string; content: string }>('SELECT role, content FROM agent_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 12', sid);
    const ctx = await buildGroundedContext(db, u, { incidentId, snapshot: (b.assessmentSnapshot as AssessmentSnapshot | null | undefined) ?? null });
    const res = await generateAgentReply(db.env, ctx, history, b.message, b.language);
    const now = Date.now();
    await db.run('INSERT INTO agent_messages (id, session_id, role, content, citations_json, emergency_flag, provider, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', token(12), sid, 'user', b.message, '[]', res.emergencyFlag ? 1 : 0, 'user', 0, now);
    await db.run('INSERT INTO agent_messages (id, session_id, role, content, citations_json, emergency_flag, provider, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', token(12), sid, 'assistant', res.reply, JSON.stringify(res.citations), res.emergencyFlag ? 1 : 0, res.provider, res.latencyMs, now + 1);
    return c.json({ sessionId: sid, ...res });
  });
  app.post('/agent/sessions/:id/attach-note', need(DESK), async (c) => {
    const u = c.get('user');
    const s = (await db.one<Row>('SELECT * FROM agent_sessions WHERE id = ?', c.req.param('id')!)) ?? no(404, 'Agent session not found.');
    const b = await body(c, z.object({ incidentId: id.optional(), summary: text(1000).optional() }));
    const targetIncidentId = b.incidentId ?? (s['incident_id'] ? String(s['incident_id']) : null) ?? no(400, 'Choose an incident to attach the agent assessment summary.');
    const i = await incident(u, targetIncidentId);
    const msgs = await db.all<{ role: string; content: string }>('SELECT role, content FROM agent_messages WHERE session_id = ? ORDER BY created_at ASC LIMIT 20', String(s['id']));
    const textNote = (b.summary && b.summary.length >= 3) ? b.summary : `Agent ${String(s['mode'])} assessment (${msgs.length} turns): ${msgs.filter((m) => m.role === 'assistant').slice(-1)[0]?.content.slice(0, 320) ?? 'No reply recorded.'}`;
    await db.tx(async () => {
      await db.note(i.id, u.id, 'note', textNote);
      await db.run('UPDATE incidents SET updated_at = ? WHERE id = ?', Date.now(), i.id);
      await db.audit(u.id, i.org_id, 'agent.attach_note', i.id, { sessionId: s['id'], mode: s['mode'], turns: msgs.length });
    });
    return c.json({ ok: true, incidentId: i.id }, 201);
  });

  // ---- Dual-Cam SPOC Approval State Machine (India-only, optimistic concurrency via state_version) ----
  app.get('/public/spoc-feed', async (c) => {
    const rows = await db.all<Row>(
      `SELECT id, trigger_key AS triggerKey, severity, place, region, summary, sop_json AS sopJson, consensus_score AS consensusScore, blind_spot_flag AS blindSpotFlag, state, state_version AS stateVersion, published_at AS publishedAt
       FROM spoc_cases WHERE state = 'published' AND synthetic = 0 ORDER BY published_at DESC LIMIT 50`,
    );
    return c.json({
      region: 'IN',
      cases: rows.map((r) => ({
        id: r['id'],
        triggerKey: r['triggerKey'],
        severity: r['severity'],
        place: r['place'],
        region: r['region'],
        summary: r['summary'],
        sop: JSON.parse(String(r['sopJson'] || '{}')),
        consensusScore: Number(r['consensusScore'] || 0),
        blindSpotFlag: Boolean(r['blindSpotFlag']),
        state: r['state'],
        stateVersion: Number(r['stateVersion'] || 1),
        publishedAt: r['publishedAt'],
      })),
    });
  });

  app.get('/spoc/cases', need(ANY), async (c) => {
    const u = c.get('user');
    const [w, a] = u.role === 'admin' ? ['1 = 1', []] : ['(org_id = ? OR org_id IS NULL)', [u.org_id!]];
    const rows = await db.all<Row>(`SELECT * FROM spoc_cases WHERE ${w} ORDER BY synthetic, state != 'pending_spoc', updated_at DESC LIMIT 200`, ...a);
    const waiting = await db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM spoc_cases WHERE ${w} AND state = 'pending_spoc' AND synthetic = 0`, ...a);
    return c.json({
      region: 'IN',
      waiting: waiting?.n ?? 0,
      cases: rows.map((r) => ({
        id: r['id'],
        orgId: r['org_id'],
        synthetic: Boolean(r['synthetic']),
        triggerKey: r['trigger_key'],
        severity: r['severity'],
        place: r['place'],
        region: r['region'],
        summary: r['summary'],
        agents: JSON.parse(String(r['agents_json'] || '[]')),
        sop: JSON.parse(String(r['sop_json'] || '{}')),
        consensusScore: Number(r['consensus_score'] || 0),
        conflictScore: Number(r['conflict_score'] || 0),
        blindSpotFlag: Boolean(r['blind_spot_flag']),
        state: r['state'],
        stateVersion: Number(r['state_version'] || 1),
        decisionNote: r['decision_note'] || '',
        createdAt: r['created_at'],
        updatedAt: r['updated_at'],
        publishedAt: r['published_at'],
      })),
    });
  });

  app.post('/spoc/cases', need(DESK), async (c) => {
    const u = c.get('user');
    const b = await body(c, z.object({
      triggerKey: text(80, 2),
      severity: z.enum(['LOW', 'ELEVATED', 'CRITICAL']),
      place: text(160, 2),
      summary: text(1000, 5),
      agents: z.array(z.record(z.string(), z.unknown())).max(12).default([]),
      sop: z.record(z.string(), z.unknown()).default({}),
      consensusScore: z.number().min(0).max(1).default(0),
      conflictScore: z.number().min(0).max(1).default(0),
      region: z.literal('IN').default('IN'),
      synthetic: z.boolean().default(false),
      alertId: text(60, 6).optional(),
    }));
    /** An alert becomes one case, however many times it is sent. */
    const sent = b.alertId && await db.one<{ id: string; state: string; state_version: number; created_at: number }>('SELECT id, state, state_version, created_at FROM spoc_cases WHERE created_by = ? AND alert_id = ?', u.id, b.alertId);
    if (sent) return c.json({ id: sent.id, state: sent.state, stateVersion: Number(sent.state_version), region: 'IN', blindSpotFlag: true, createdAt: sent.created_at });
    const cid = 'SPOC-' + token(8).toUpperCase().replace(/[-_]/g, 'X');
    const now = Date.now();
    await db.tx(async () => {
      await db.run(
        `INSERT INTO spoc_cases (id, org_id, trigger_key, severity, place, region, summary, agents_json, sop_json, consensus_score, conflict_score, blind_spot_flag, state, state_version, created_by, decided_by, decision_note, created_at, updated_at, published_at, synthetic, alert_id)
         VALUES (?, ?, ?, ?, ?, 'IN', ?, ?, ?, ?, ?, 1, 'pending_spoc', 1, ?, NULL, '', ?, ?, NULL, ?, ?)`,
        cid, u.org_id ?? null, b.triggerKey, b.severity, b.place, b.summary,
        JSON.stringify(b.agents), JSON.stringify(b.sop), b.consensusScore, b.conflictScore, u.id, now, now, b.synthetic, b.alertId ?? null,
      );
      await db.audit(u.id, u.org_id ?? null, 'spoc.queued', cid, { triggerKey: b.triggerKey, severity: b.severity, place: b.place, region: 'IN', stateVersion: 1 });
    });
    return c.json({ id: cid, state: 'pending_spoc', stateVersion: 1, region: 'IN', blindSpotFlag: true, createdAt: now }, 201);
  });

  app.post('/spoc/cases/:id/decide', need(DESK), async (c) => {
    const u = c.get('user');
    const cid = c.req.param('id')!;
    const b = await body(c, z.object({
      decision: z.enum(['approved', 'rejected']),
      stateVersion: z.number().int().min(1),
      note: text(600).default(''),
    }));
    const row = (await db.one<Row>('SELECT * FROM spoc_cases WHERE id = ?', cid)) ?? no(404, 'SPOC case not found.');
    if (u.role !== 'admin' && row['org_id'] && String(row['org_id']) !== u.org_id) no(403, 'You can only decide SPOC cases inside your organisation.');
    if (String(row['state']) !== 'pending_spoc') no(409, `Case is already ${String(row['state'])}. Refresh the SPOC queue.`);
    if (Number(row['state_version']) !== b.stateVersion) no(409, 'State version conflict. Refresh the SPOC queue before deciding.');
    const nextVersion = b.stateVersion + 1;
    const now = Date.now();
    await db.tx(async () => {
      await db.run(
        'UPDATE spoc_cases SET state = ?, state_version = ?, decided_by = ?, decision_note = ?, updated_at = ? WHERE id = ? AND state_version = ?',
        b.decision, nextVersion, u.id, b.note, now, cid, b.stateVersion,
      );
      await db.audit(u.id, row['org_id'] ? String(row['org_id']) : null, `spoc.${b.decision}`, cid, { fromVersion: b.stateVersion, toVersion: nextVersion, note: b.note });
    });
    return c.json({ ok: true, id: cid, state: b.decision, stateVersion: nextVersion, updatedAt: now });
  });

  app.post('/spoc/cases/:id/publish', need(DESK), async (c) => {
    const u = c.get('user');
    const cid = c.req.param('id')!;
    const b = await body(c, z.object({
      stateVersion: z.number().int().min(1),
      advisoryNote: text(600).default(''),
    }));
    const row = (await db.one<Row>('SELECT * FROM spoc_cases WHERE id = ?', cid)) ?? no(404, 'SPOC case not found.');
    if (row['synthetic']) no(409, 'This case came from a made-up example, so it cannot be published.');
    if (u.role !== 'admin' && row['org_id'] && String(row['org_id']) !== u.org_id) no(403, 'You can only publish SPOC cases inside your organisation.');
    if (String(row['state']) !== 'approved') no(409, 'Only SPOC-approved cases can be published to the public feed.');
    if (Number(row['state_version']) !== b.stateVersion) no(409, 'State version conflict. Refresh the SPOC queue before publishing.');
    const nextVersion = b.stateVersion + 1;
    const now = Date.now();
    await db.tx(async () => {
      await db.run(
        `UPDATE spoc_cases SET state = 'published', state_version = ?, decision_note = CASE WHEN ? != '' THEN ? ELSE decision_note END, updated_at = ?, published_at = ? WHERE id = ? AND state_version = ?`,
        nextVersion, b.advisoryNote, b.advisoryNote, now, now, cid, b.stateVersion,
      );
      await db.audit(u.id, row['org_id'] ? String(row['org_id']) : null, 'spoc.published', cid, { fromVersion: b.stateVersion, toVersion: nextVersion });
    });
    return c.json({ ok: true, id: cid, state: 'published', stateVersion: nextVersion, publishedAt: now });
  });

  /** A change in the signal behind a case. After approval only a worse signal counts, and it goes back to a person. Anything milder is
   *  left out, so what gets published is always what was approved. */
  app.post('/spoc/cases/:id/signal', need(DESK), async (c) => {
    const u = c.get('user'), cid = c.req.param('id')!, b = await body(c, z.object({ stateVersion: z.number().int().min(1), severity: z.enum(['LOW', 'ELEVATED', 'CRITICAL']), summary: text(1000, 5), consensusScore: z.number().min(0).max(1), conflictScore: z.number().min(0).max(1) }));
    const row = (await db.one<Row>('SELECT * FROM spoc_cases WHERE id = ?', cid)) ?? no(404, 'SPOC case not found.');
    if (u.role !== 'admin' && row['org_id'] !== u.org_id) no(403, 'You can only change SPOC cases inside your organisation.');
    if (!['pending_spoc', 'approved'].includes(String(row['state']))) no(409, `Case is already ${String(row['state'])}.`);
    if (Number(row['state_version']) !== b.stateVersion) no(409, 'State version conflict. Refresh the SPOC queue.');
    const rank = ['LOW', 'ELEVATED', 'CRITICAL'], state = 'pending_spoc', next = b.stateVersion + 1;
    if (row['state'] === 'approved' && rank.indexOf(b.severity) <= rank.indexOf(String(row['severity']))) return c.json({ ok: true, id: cid, state: 'approved', stateVersion: b.stateVersion });
    await db.tx(async () => {
      await db.run('UPDATE spoc_cases SET severity = ?, summary = ?, consensus_score = ?, conflict_score = ?, state = ?, state_version = ?, updated_at = ? WHERE id = ?', b.severity, b.summary, b.consensusScore, b.conflictScore, state, next, Date.now(), cid);
      await db.audit(u.id, row['org_id'] ? String(row['org_id']) : null, 'spoc.signal', cid, { from: row['severity'], to: b.severity, state, toVersion: next });
    });
    return c.json({ ok: true, id: cid, state, stateVersion: next });
  });

  // ---- Reporting log: what a signed-in device saw, pulse by pulse ----
  const entry = z.object({ seq: z.number().int().min(1), at: z.number().int().min(0), kind: z.enum(['pulse', 'alert', 'update', 'decision', 'failure', 'status']), ref: text(80), text: z.string().max(1000), data: z.unknown().optional(), prev: z.string().regex(/^([0-9a-f]{64})?$/), hash: proof });
  app.post('/reporting/log', need(DESK), async (c) => {
    const u = c.get('user'), b = await body(c, z.object({ device: z.string().regex(/^[\w-]{8,60}$/), entries: z.array(entry).min(1).max(100) })), now = Date.now();
    if (!(await db.allow(`reporting:${u.id}`, 120, MIN))) no(429, 'Too many log records are arriving. They stay on this device for now.');
    if (!verifyLog(b.entries as LogEntry[])) no(400, 'These log records were changed or are not in order, so they were not saved.');
    const before = await db.one<{ hash: string }>('SELECT hash FROM reporting_log WHERE user_id = ? AND device = ? AND seq = ?', u.id, b.device, b.entries[0]!.seq - 1); if (before && before.hash !== b.entries[0]!.prev) no(409, 'These log records do not follow the ones already saved.');
    await db.tx(async () => { for (const e of b.entries) await db.run('INSERT OR IGNORE INTO reporting_log VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', u.id, u.org_id, b.device, e.seq, e.at, e.kind, e.ref, e.text, e.data === undefined ? null : JSON.stringify(e.data), e.prev, e.hash, now); });
    return c.json({ saved: b.entries.at(-1)!.seq });
  });
  app.get('/reporting/log', need([...DESK, 'auditor']), async (c) => {
    const u = c.get('user'), [w, a] = u.role === 'admin' ? ['1 = 1', []] : ['l.org_id = ?', [u.org_id!]], kind = c.req.query('kind');
    const rows = await db.all<Row>(`SELECT l.device, l.seq, l.at, l.kind, l.ref, l.text, l.data, l.prev, l.hash, l.received_at AS receivedAt, u.name AS person FROM reporting_log l JOIN users u ON u.id = l.user_id WHERE ${w}${kind ? ' AND l.kind = ?' : ''} ORDER BY l.received_at DESC, l.seq DESC LIMIT 200`, ...a, ...(kind ? [kind] : []));
    return c.json(rows.map((r) => ({ ...r, data: r['data'] ? JSON.parse(String(r['data'])) : undefined })));
  });

  // ---- Safety actions: every agent request goes through the rules in @mis/engine ----
  const asActor = (u: User): Actor => ({ kind: 'human', id: u.id, role: u.role, verified: true });
  const settle = (r: ActionResult): SafetyAction => (r.ok ? r.action : no(r.status, r.reason));
  const keep = async (a: SafetyAction, u: User, from: string) => {
    await db.tx(async () => {
      const row = await db.one<{ org_id: string | null; version: number }>('SELECT org_id, version FROM safety_actions WHERE id = ?', a.id), org = row ? row.org_id : u.org_id;
      if (row ? row.version !== a.version - 1 : from !== 'new') no(409, 'This action changed while you were looking at it. Read it again.');
      if (a.capability === 'publish_advisory' && a.state === 'submitted' && from === 'approved') await db.run('INSERT INTO advisories (id, org_id, title, message, level, area, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', token(12), org, a.args['title'], a.args['message'], a.args['level'], a.args['area'], Date.now());
      await db.run('INSERT INTO safety_actions VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state, version = excluded.version, body = excluded.body, updated_at = excluded.updated_at', a.id, org, a.owner, a.state, a.version, JSON.stringify(a), Date.now());
      await db.audit(u.id, org, `action.${a.state}`, a.id, { capability: a.capability, class: a.cls, agent: a.agent, from, to: a.state, version: a.version, argsHash: a.argsHash });
    });
  };
  app.post('/actions', async (c) => {
    const u = await session(c); if (!(await db.allow(`action:${u ? u.id : ip(c)}`, 60, MIN))) no(429, 'Too many requests. Try again in a minute.'); if (u?.role === 'auditor') no(403, 'Your role does not allow this.');
    const b = await body(c, z.object({ capability: text(60, 1), agent: text(60, 1), key: text(80, 6), args: z.record(z.string(), z.unknown()).default({}) })), a = settle(propose(b, u && asActor(u), Date.now())); if (!u || a.cls === 'READ') return c.json(a);
    const old = await db.one<{ body: string }>('SELECT body FROM safety_actions WHERE id = ?', a.id);
    if (old) { const o = JSON.parse(old.body) as SafetyAction; if (o.argsHash !== a.argsHash || o.capability !== a.capability || o.agent !== a.agent) no(409, 'This key was already used for a different request.'); return c.json(o); }
    await keep(a, u, 'new'); return c.json(a, 201);
  });
  const action = async (u: User, key: string) => { const r = await db.one<{ org_id: string | null; owner: string; body: string }>('SELECT org_id, owner, body FROM safety_actions WHERE id = ?', key); if (!r || !(r.owner === u.id || u.role === 'admin' || (r.org_id === u.org_id && [...DESK, 'auditor'].includes(u.role)))) no(404, 'This action does not exist or is not yours to see.'); return JSON.parse(r!.body) as SafetyAction; };
  app.get('/actions', need(ANY), async (c) => { const u = c.get('user'), [w, a] = u.role === 'admin' ? ['1 = 1', []] : u.role === 'responder' ? ['owner = ?', [u.id]] : ['org_id = ?', [u.org_id!]]; return c.json((await db.all<{ body: string }>(`SELECT body FROM safety_actions WHERE ${w} ORDER BY updated_at DESC LIMIT 100`, ...a)).map((r) => JSON.parse(r.body))); });
  app.get('/actions/:id', need(ANY), async (c) => c.json(await action(c.get('user'), c.req.param('id')!)));
  app.post('/actions/:id/step', need(ANY), async (c) => {
    const version = z.number().int().min(1), b = await body(c, z.discriminatedUnion('type', [z.object({ type: z.literal('consent'), version, given: z.boolean() }), z.object({ type: z.literal('decide'), version, outcome: z.enum(['approved', 'rejected']), note: text(600).default('') }), z.object({ type: z.literal('submit'), version, confirmed: z.boolean() }), z.object({ type: z.literal('acknowledge'), version, from: text(120), reference: text(120) })]));
    const u = c.get('user'), old = await action(u, c.req.param('id')!), a = settle(advance(old, b, asActor(u), Date.now())); await keep(a, u, old.state); return c.json(a);
  });

  app.get('/audit', need(['admin', 'auditor']), async (c) => { const u = c.get('user'), before = Number(c.req.query('before')) || Number.MAX_SAFE_INTEGER, w = u.role === 'admin' ? '1 = 1' : 'x.org_id = ?', a = u.role === 'admin' ? [] : [u.org_id!]; return c.json(await db.all(`SELECT x.seq, x.at, u.name AS actor, o.name AS organisation, x.action, x.target, x.detail FROM audit x LEFT JOIN users u ON u.id = x.actor LEFT JOIN organisations o ON o.id = x.org_id WHERE x.seq < ? AND ${w} ORDER BY x.seq DESC LIMIT 100`, before, ...a)); });
  app.get('/audit/verify', need(['admin', 'auditor']), async (c) => c.json(await db.verifyAudit()));
  return app;
}
