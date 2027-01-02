/** The one reporting loop in the browser. Every page that shows alerts, scores or the log reads from here, so they can never disagree. */
import { useSyncExternalStore } from 'react';
import { inIndia, kmBetween, nearMe, onRoute, PLACES, PULSE_MS, Reporter, samplePulse, type Actor, type Outcome, type PersonalItem, type Place, type PulseInput, type SafetyAlert, type Spot, type UpdateKind } from '@mis/engine/safety';
import type { DualCamFrame } from '@mis/engine';
import { api, ApiError, type Me, type PublicData } from './api.ts';

const KEY = 'mis_reporting_v1', ROUTE = 'mis_route_v2', DEVICE = 'mis_device_v1', STORY = 60, DESK = ['admin', 'supervisor', 'operator'];
export interface Route { from: string; to: string; depart: string; saved: boolean }
export interface PersonalNews { key: string; at: number; about: 'near' | 'route'; item: PersonalItem }
type Spotting = { state: 'sample' | 'asking' | 'on' | 'denied' | 'abroad'; spot: Spot };
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const SAMPLE_ROUTE: Route = { from: 'gk2', to: 'cyber-city', depart: '09:00', saved: false }, place = (id: string): Place => PLACES.find((p) => p.id === id) ?? PLACES[0]!;

let reporter = new Reporter(), version = 0, started = false, leading = false, step = 0, cameraOff = false, kept = true, busy = false, saving = false, turn = 0, asking: 'now' | 'later' | null = null, line: Promise<unknown> = Promise.resolve();
let live: { frames: DualCamFrame[]; stats: PulseInput['stats']; at: number } | null = null, server: 'unknown' | 'none' | 'signed-out' | 'ready' = 'unknown', me: Me | null = null, synced = 0;
let cases: Record<string, { id: string; version: number; sent: number }> = {}, route: Route = SAMPLE_ROUTE, where: Spotting = { state: 'sample', spot: place('gk2') }, news: PersonalNews[] = [], told = new Map<string, number>(), radius = 5;
const watching = new Set<() => void>(), changed = () => { version++; watching.forEach((f) => f()); };

const LOUD: UpdateKind[] = ['detected', 'escalated', 'signal_returned', 'review_again', 'signal_cleared', 'resolved', 'expired'];
const canNotify = () => typeof Notification !== 'undefined';
async function notify(title: string, body: string, tag: string) {
  if (!canNotify() || Notification.permission !== 'granted') return;
  // Phones only allow notifications through the service worker.
  try { const w = await navigator.serviceWorker?.getRegistration(); if (w) await w.showNotification(title, { body, tag, icon: '/icon-192.png' }); else new Notification(title, { body, tag, icon: '/icon-192.png' }); reporter.fault('notification', false, '', 'Notifications work again.', Date.now()); }
  catch { reporter.fault('notification', true, 'The browser refused to show a notification. Alerts still appear on this page.', '', Date.now()); }
}

function pulse() {
  if (!leading || !reporter.running) return; const at = Date.now(), told = new Set(reporter.alerts.flatMap((a) => a.updates));
  const input: PulseInput = live ? { source: 'live', place: 'This device', frames: at - live.at < PULSE_MS ? live.frames : [], ...(live.stats ? { stats: live.stats } : {}) } : samplePulse(step, at);
  if (cameraOff && !live) input.frames = input.frames.filter((f) => f.camera !== 'cam_front_facing'); reporter.pulse(input, at); personal(at); if (!live) step++;
  for (const a of reporter.alerts) for (const u of a.updates) if (!told.has(u) && LOUD.includes(u.kind)) void notify(`${a.source === 'sample' ? 'Sample alert' : 'Alert'}: ${a.severity}`, `${u.text} ${a.place}`, a.id);
  const ok = keep(); reporter.fault('storage:device', !ok, 'This browser refused to store the log. It will be lost when the page closes.', 'This browser is storing the log again.', at); kept = ok; changed(); void sync();
}
/** Updates for a real position or a saved route are shown, and never logged. They would give away where the person is. */
function personal(at: number) {
  const ms = (step % STORY) * PULSE_MS, from = place(route.from), to = place(route.to), now: [PersonalNews['about'], PersonalItem][] = [...nearMe(where.spot, radius, ms).map((i) => ['near', i] as [PersonalNews['about'], PersonalItem]), ...onRoute(from, to, route.depart, ms).items.map((i) => ['route', i] as [PersonalNews['about'], PersonalItem])];
  if (step % STORY === 0) told.clear();
  for (const [about, item] of now) { const k = `${about}:${item.id}`; if (told.get(k) === item.phase) continue; told.set(k, item.phase); news = [{ key: `${k}:${item.phase}:${at}`, at, about, item }, ...news].slice(0, 12); if (about === 'near' ? where.state !== 'on' : !route.saved) reporter.write('update', `Made-up ${about === 'near' ? 'update near you' : 'route update'}: ${item.where}. ${item.text}${item.delayMin ? ` About ${item.delayMin} minutes longer.` : ''}`, at, k); void notify(`Sample ${about === 'near' ? 'alert near you' : 'route update'}`, `${item.where}: ${item.text}`, k); }
}

/** Works out whether a server is there, and who is asking. The static copy of this site answers "connected: false". */
async function look() {
  const was = server; try { const p = await api.get<PublicData>('/public'); if (p.connected === false) server = 'none'; else { me = (await api.get<{ signedIn: boolean }>('/session')).signedIn ? await api.get<Me>('/me') : null; server = me && DESK.includes(me.user.role) ? 'ready' : 'signed-out'; } } catch { server = 'none'; me = null; }
  if (leading) reporter.fault('storage:server', server !== 'ready', server === 'none' ? 'No server storage is connected. The log is kept on this device only.' : 'Nobody from the control room is signed in, so the log is kept on this device only.', 'The log is being saved on the server.', Date.now()); if (was !== server) { saving = false; changed(); } if (leading && server === 'ready' && Object.keys(cases).length) await solo(refreshCases);
}
/** One thing at a time goes to the server, so a decision and a signal cannot pass each other. */
function solo<T>(work: () => Promise<T>): Promise<T> { const mine = line.then(work); line = mine.catch(() => {}); return mine; }
const keep = () => put(KEY, { ...reporter.save(), cases, synced, running: reporter.running, liveAt: live ? live.at : null });
async function sync() {
  if (!leading || server !== 'ready' || busy) return; busy = true;
  await solo(async () => {
    const wait = reporter.log.filter((l) => l.seq > synced).slice(0, 100);
    if (wait.length >= 5 || wait.some((l) => l.kind !== 'pulse')) try { synced = (await api.post<{ saved: number }>('/reporting/log', { device: deviceId(), entries: wait })).saved; saving = true; reporter.fault('storage:sync', false, '', 'The server is accepting the log again.', Date.now()); } catch (e) { saving = false; reporter.fault('storage:sync', true, `The server did not save the latest records: ${(e as Error).message}`, '', Date.now()); }
    // Cases go separately, so a refused log never holds back an alert.
    try { for (const a of reporter.alerts) if (a.source === 'live' && (a.state === 'awaiting_human_review' || (a.state === 'approved' && cases[a.id]))) await send(a); reporter.fault('cases:sync', false, '', 'The control room queue is up to date again.', Date.now()); }
    catch (e) { if (e instanceof ApiError && e.status === 409) await refreshCases(); else reporter.fault('cases:sync', true, `An alert did not reach the control room queue: ${(e as Error).message}`, '', Date.now()); }
  }).finally(() => { busy = false; changed(); });
}
/** Brings the control room's copy of a live alert up to date. Made-up alerts never leave this device. */
async function send(a: SafetyAlert) {
  const c = cases[a.id], sent = a.version, body = { severity: a.severity, summary: `Estimated from movement and brightness only. ${a.title}. Found ${a.found.join(', ').replaceAll('_', ' ')}.`, consensusScore: a.consensus, conflictScore: a.conflict }; if (c?.sent === sent) return;
  if (c) cases[a.id] = { ...c, version: (await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/signal`, { ...body, stateVersion: c.version })).stateVersion, sent };
  else { const r = await api.post<{ id: string; stateVersion: number }>('/spoc/cases', { ...body, triggerKey: a.found[0], place: a.place, agents: a.agents, sop: { title: a.title, recommended_actions: a.procedure, helplines_in: a.helplines }, alertId: a.id }); cases[a.id] = { id: r.id, version: r.stateVersion, sent }; }
}
/** Somebody decided in the control room. Their decision is the real one, so this device takes it over, for the severity they saw and no more. */
async function refreshCases() {
  const list = (await api.get<{ cases: { id: string; state: string; stateVersion: number; severity: SafetyAlert['severity'] }[] }>('/spoc/cases').catch(() => ({ cases: [] }))).cases, by: Actor = { kind: 'human', id: 'the control room', role: 'operator', verified: true };
  for (const a of reporter.alerts) {
    const c = cases[a.id], s = c && list.find((x) => x.id === c.id); if (!c || !s) continue; cases[a.id] = { ...c, version: s.stateVersion };
    if (a.state === 'awaiting_human_review' && s.state !== 'pending_spoc') reporter.decide(a.id, s.state === 'rejected' ? 'rejected' : 'approved', { version: a.version, actor: by, severity: s.severity }, Date.now());
    if (a.state === 'approved' && s.state === 'published') reporter.publish(a.id, { version: a.version, actor: by, confirmed: true, done: true }, Date.now());
  }
}
const deviceId = () => { let d = read<string>(DEVICE); if (!d) { d = crypto.randomUUID(); put(DEVICE, d); } return d; };
const YOU: Actor = { kind: 'human', id: 'You', role: 'operator', verified: false }, staff = (): Actor => (me ? { kind: 'human', id: me.user.name, role: me.user.role, verified: true } : YOU);
const CHANGED: Outcome = { ok: false, status: 409, reason: 'This alert changed while you were looking at it. Read it again before you decide.' };
const ELSEWHERE: Outcome = { ok: false, status: 409, reason: 'Another tab is running the reporting. Use that tab, or close it first.' };
const done = (r: Outcome) => { keep(); changed(); return r; };

type Saved = ReturnType<Reporter['save']> & { cases?: typeof cases; synced?: number; running?: boolean; liveAt?: number | null };
function load() { const s = read<Saved>(KEY); if (s?.log) { reporter = Reporter.restore(s); reporter.running = s.running ?? true; cases = s.cases ?? {}; synced = s.synced ?? 0; } return s; }
/**
 * Only one tab runs the loop: the one you looked at last. The others follow what it writes. A tab that is reading live cameras
 * keeps the loop, because no other tab can see what its cameras see. The others then wait their turn.
 */
function lead() {
  if (leading || asking === 'now') return;
  const take = () => { const s = load(); leading = true; if (s?.liveAt && !live) reporter.write('failure', 'The live cameras are no longer being read. The page that read them was closed, reloaded or stopped by the browser.', Date.now(), 'reporting'); pulse(); };
  if (!navigator.locks) { take(); return; }
  const liveAt = read<Saved>(KEY)?.liveAt, wait = !live && !!liveAt && Date.now() - liveAt < PULSE_MS * 3; if (wait && asking === 'later') return;
  const mine = ++turn; asking = wait ? 'later' : 'now';
  void navigator.locks.request('mis-reporting', wait ? {} : { steal: true }, () => { if (mine !== turn) return; asking = null; take(); return new Promise<void>(() => {}); }).catch(() => { if (mine !== turn) return; asking = null; leading = false; changed(); });
}

export const reporting = {
  start() {
    if (started) return; started = true;
    // Earlier versions of this page wrote the person's position into their log, so what they left behind is removed.
    for (const k of ['mis_reporting_log_v1', 'mis_alert_spoc_queue_v1', 'mis_my_route_v1']) try { localStorage.removeItem(k); } catch { /* nothing was stored */ }
    route = read<Route>(ROUTE) ?? SAMPLE_ROUTE; lead(); setInterval(pulse, PULSE_MS); setInterval(() => { if (leading) reporter.watchdog(Date.now()); changed(); }, 1000); void look(); setInterval(() => void look(), 30_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lead(); }); addEventListener('focus', lead); addEventListener('storage', (e) => { if (e.key === KEY && !leading) { load(); changed(); } });
  },
  pause() { if (!leading) return; reporter.pause(Date.now()); keep(); changed(); }, resume() { if (!leading) return; reporter.resume(Date.now()); keep(); pulse(); },
  cameraOff(off: boolean) { cameraOff = off; pulse(); },
  live(frames: DualCamFrame[], stats: PulseInput['stats']) { if (!leading) lead(); const first = !live; live = { frames, stats, at: Date.now() }; if (first) { reporter.write('status', 'Now reading the live cameras. Scores are estimated from movement and brightness only.', Date.now(), 'reporting'); pulse(); } },
  liveEnd() { if (!live) return; live = null; reporter.write('status', 'The live cameras were switched off. Back to the made-up sample feed.', Date.now(), 'reporting'); pulse(); },
  async askNotify() { if (!canNotify()) { reporter.write('failure', 'This browser has no notifications. Alerts still appear on this page.', Date.now(), 'notification'); changed(); return; } const p = await Notification.requestPermission(); reporter.write(p === 'granted' ? 'status' : 'failure', p === 'granted' ? 'Notifications were switched on.' : 'Notifications were not allowed. Alerts still appear on this page.', Date.now(), 'notification'); changed(); },
  askPlace() {
    where = { ...where, state: 'asking' }; changed(); const end = (w: Spotting, kind: 'status' | 'failure', text: string) => { where = w; told.clear(); reporter.write(kind, text, Date.now(), 'location'); changed(); };
    if (!navigator.geolocation) { end({ state: 'denied', spot: place('gk2') }, 'failure', 'This browser cannot give a location. The sample place is used.'); return; }
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { const spot = { lat: c.latitude, lon: c.longitude }; if (inIndia(spot)) end({ state: 'on', spot }, 'status', 'Location was allowed. It stays on this device, and is not written in this log.'); else end({ state: 'abroad', spot: place('gk2') }, 'failure', 'The location is outside India. This service is for India only, so the sample place is used.'); }, () => end({ state: 'denied', spot: place('gk2') }, 'failure', 'Location was not allowed. The sample place is used.'), { timeout: 10_000 });
  },
  setRadius(km: number) { radius = km; told.clear(); changed(); },
  saveRoute(r: Omit<Route, 'saved'>) { route = { ...r, saved: true }; news = news.filter((n) => n.about !== 'route'); for (const k of [...told.keys()]) if (k.startsWith('route')) told.delete(k); const ok = put(ROUTE, route); reporter.write(ok ? 'status' : 'failure', ok ? 'A daily route was saved on this device.' : 'The route could not be saved on this device.', Date.now(), 'route'); personal(Date.now()); changed(); },
  /** A live alert is decided on the server, and this device then writes down what the server accepted. A made-up alert is practice, on this device only. */
  async decide(a: SafetyAlert, outcome: 'approved' | 'rejected', note: string, seen: number): Promise<Outcome> {
    if (!leading) return ELSEWHERE; if (a.source === 'sample') return done(reporter.decide(a.id, outcome, { version: seen, actor: YOU, note }, Date.now()));
    if (server !== 'ready') return { ok: false, status: 403, reason: 'Only signed-in control room staff can decide on a live camera alert.' };
    return solo(async () => {
      const now = () => reporter.alerts.find((x) => x.id === a.id), stale = () => { const x = now(); return !x || x.version !== seen || x.state !== 'awaiting_human_review'; }, { severity } = a; if (stale()) return CHANGED;
      try { await send(now()!); if (stale()) return CHANGED; const c = cases[a.id]!; cases[a.id] = { ...c, version: (await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/decide`, { decision: outcome, stateVersion: c.version, note })).stateVersion }; }
      catch (e) { if (e instanceof ApiError && e.status === 409) await refreshCases(); return done({ ok: false, status: 409, reason: (e as Error).message }); }
      return done(reporter.decide(a.id, outcome, { version: now()?.version ?? 0, actor: staff(), note, severity }, Date.now()));
    });
  },
  async publish(a: SafetyAlert, seen: number): Promise<Outcome> {
    if (!leading) return ELSEWHERE; if (a.source === 'sample') return done(reporter.publish(a.id, { version: seen, actor: YOU, confirmed: true }, Date.now()));
    if (server !== 'ready') return { ok: false, status: 403, reason: 'Only signed-in control room staff can publish.' };
    return solo(async () => {
      const x = reporter.alerts.find((y) => y.id === a.id), c = cases[a.id]; if (!x || !c || x.version !== seen || x.state !== 'approved') return CHANGED;
      try { cases[a.id] = { ...c, version: (await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/publish`, { stateVersion: c.version })).stateVersion }; }
      catch (e) { if (e instanceof ApiError && e.status === 409) await refreshCases(); return done({ ok: false, status: 409, reason: (e as Error).message }); }
      // It is public now, whatever has happened to the alert meanwhile, so that is what gets written down.
      return done(reporter.publish(a.id, { version: seen, actor: staff(), confirmed: true, done: true }, Date.now()));
    });
  },
  export() { return { exportedAt: new Date().toISOString(), region: 'IN', note: 'Written on this device. Entries marked as sample or made-up are not real events. The hashes show later changes, not that an entry is true.', device: deviceId(), dropped: reporter.dropped, alerts: reporter.alerts, log: reporter.log }; },
  erase() { reporter = new Reporter(); cases = {}; synced = 0; news = []; told.clear(); step = 0; try { localStorage.removeItem(KEY); localStorage.removeItem(DEVICE); } catch { /* nothing was stored */ } reporter.write('status', 'The log on this device was deleted by a person.', Date.now(), 'reporting'); reporter.fault('storage:server', server !== 'ready', 'The log is kept on this device only.', '', Date.now()); changed(); },
  note(kind: 'update' | 'decision', text: string, ref: string) { reporter.write(kind, text, Date.now(), ref); changed(); },
  async signedIn() { if (server === 'unknown') await look(); return server !== 'none' && me !== null && me.user.role !== 'auditor'; },
  summary() { const s = snap(); return { status: started ? s.status : { running: false, note: 'Reporting starts when the Alerts page is opened.' }, source: s.isLive ? 'live cameras, estimated from movement and brightness' : 'made-up sample feed', logKept: s.storage, alerts: s.alerts.slice(0, 5).map((a) => ({ id: a.id, madeUp: a.source === 'sample', title: a.title, severity: a.severity, state: a.state, version: a.version, consensus: a.consensus, conflict: a.conflict, found: a.found, agents: a.agents, decision: a.decision, externalAcknowledgement: a.externalAcknowledgement, latest: a.updates.at(-1) })), log: s.log.slice(-10).map(({ at, kind, text }) => ({ at, kind, text })) }; },
  look: () => void look(),
};
export type Storage = 'server' | 'device' | 'none';
const snap = () => ({ status: reporter.status(Date.now()), last: reporter.last, alerts: [...reporter.alerts].reverse(), log: reporter.log, dropped: reporter.dropped, storage: (!kept ? 'none' : server === 'ready' && saving ? 'server' : 'device') as Storage, server, staff: server === 'ready' ? me!.user.name : null, leading, elsewhere: asking === 'later', cameraOff, isLive: live !== null, route, where, radius, news, plan: onRoute(place(route.from), place(route.to), route.depart, (step % STORY) * PULSE_MS), covered: nearMeCovered(), permission: canNotify() ? Notification.permission : ('unsupported' as const) });
const nearMeCovered = () => nearMe(where.spot, radius, STORY * PULSE_MS).length > 0 || kmBetween(where.spot, place('gk2')) < 60;
let held = -1, shot: ReturnType<typeof snap>;
export const useReporting = () => useSyncExternalStore((f) => { watching.add(f); return () => watching.delete(f); }, () => { if (held !== version) { held = version; shot = snap(); } return shot; });
