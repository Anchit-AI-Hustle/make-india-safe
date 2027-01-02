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

let reporter = new Reporter(), version = 0, started = false, leading = false, step = 0, cameraOff = false, kept = true, busy = false;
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
  if (!leading || !reporter.running) return; const at = Date.now(), seen = new Map(reporter.alerts.map((a) => [a.id, a.updates.length]));
  const input: PulseInput = live ? { source: 'live', place: 'This device', frames: at - live.at < PULSE_MS ? live.frames : [], ...(live.stats ? { stats: live.stats } : {}) } : samplePulse(step, at);
  if (cameraOff && !live) input.frames = input.frames.filter((f) => f.camera !== 'cam_front_facing'); reporter.pulse(input, at); personal(at); if (!live) step++;
  for (const a of reporter.alerts) for (const u of a.updates.slice(seen.get(a.id) ?? 0)) if (LOUD.includes(u.kind)) void notify(`${a.source === 'sample' ? 'Sample alert' : 'Alert'}: ${a.severity}`, `${u.text} ${a.place}`, a.id);
  const ok = put(KEY, { ...reporter.save(), cases, synced }); reporter.fault('storage:device', !ok, 'This browser refused to store the log. It will be lost when the page closes.', 'This browser is storing the log again.', at); kept = ok; changed(); void sync();
}
function personal(at: number) {
  const ms = (step % STORY) * PULSE_MS, from = place(route.from), to = place(route.to), now: [PersonalNews['about'], PersonalItem][] = [...nearMe(where.spot, radius, ms).map((i) => ['near', i] as [PersonalNews['about'], PersonalItem]), ...onRoute(from, to, route.depart, ms).items.map((i) => ['route', i] as [PersonalNews['about'], PersonalItem])];
  if (step % STORY === 0) told.clear();
  for (const [about, item] of now) { const k = `${about}:${item.id}`; if (told.get(k) === item.phase) continue; told.set(k, item.phase); news = [{ key: `${k}:${item.phase}:${at}`, at, about, item }, ...news].slice(0, 12); reporter.write('update', `Made-up ${about === 'near' ? 'update near you' : 'route update'}: ${item.where}. ${item.text}${item.delayMin ? ` About ${item.delayMin} minutes longer.` : ''}`, at, k); void notify(`Sample ${about === 'near' ? 'alert near you' : 'route update'}`, `${item.where}: ${item.text}`, k); }
}

/** Works out whether a server is there, and who is asking. The static copy of this site answers "connected: false". */
async function look() {
  const was = server; try { const p = await api.get<PublicData>('/public'); if (p.connected === false) server = 'none'; else { me = (await api.get<{ signedIn: boolean }>('/session')).signedIn ? await api.get<Me>('/me') : null; server = me && DESK.includes(me.user.role) ? 'ready' : 'signed-out'; } } catch { server = 'none'; me = null; }
  if (leading) reporter.fault('storage:server', server !== 'ready', server === 'none' ? 'No server storage is connected. The log is kept on this device only.' : 'Nobody from the control room is signed in, so the log is kept on this device only.', 'The log is being saved on the server.', Date.now()); if (was !== server) changed();
}
async function sync() {
  if (!leading || server !== 'ready' || busy) return; busy = true;
  try {
    const wait = reporter.log.filter((l) => l.seq > synced).slice(0, 100); if (wait.length >= 5 || wait.some((l) => l.kind !== 'pulse')) synced = (await api.post<{ saved: number }>('/reporting/log', { device: deviceId(), entries: wait })).saved;
    for (const a of reporter.alerts) {
      const c = cases[a.id], body = { severity: a.severity, summary: `${a.source === 'sample' ? 'Made-up example. ' : 'Estimated from movement and brightness only. '}${a.title}. Found ${a.found.join(', ').replaceAll('_', ' ')}.`, consensusScore: a.consensus, conflictScore: a.conflict };
      if (!c && a.state === 'awaiting_human_review') { const sent = a.version, r = await api.post<{ id: string; stateVersion: number }>('/spoc/cases', { ...body, triggerKey: a.found[0], place: a.place, agents: a.agents, sop: { title: a.title, recommended_actions: a.procedure, helplines_in: a.helplines }, synthetic: a.source === 'sample', alertId: a.id }); cases[a.id] = { id: r.id, version: r.stateVersion, sent }; }
      else if (c && c.sent !== a.version && ['awaiting_human_review', 'approved'].includes(a.state)) { const sent = a.version, r = await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/signal`, { ...body, stateVersion: c.version }); cases[a.id] = { ...c, version: r.stateVersion, sent }; }
    }
    reporter.fault('storage:sync', false, '', 'The server is accepting the log again.', Date.now());
  } catch (e) { if (e instanceof ApiError && e.status === 409) await refreshCases(); reporter.fault('storage:sync', true, `The server did not save the latest records: ${(e as Error).message}`, '', Date.now()); } finally { busy = false; changed(); }
}
/** Somebody decided in the control room. Their decision is the real one, so this device takes it over. */
async function refreshCases() {
  const list = (await api.get<{ cases: { id: string; state: string; stateVersion: number }[] }>('/spoc/cases').catch(() => ({ cases: [] }))).cases;
  for (const a of reporter.alerts) { const c = cases[a.id], s = c && list.find((x) => x.id === c.id); if (!c || !s) continue; cases[a.id] = { ...c, version: s.stateVersion, sent: a.version }; if (a.state === 'awaiting_human_review' && (s.state === 'approved' || s.state === 'rejected')) { reporter.decide(a.id, s.state, { version: a.version, actor: { kind: 'human', id: 'the control room', role: 'operator', verified: true } }, Date.now()); cases[a.id]!.sent = a.version; } }
}
const deviceId = () => { let d = read<string>(DEVICE); if (!d) { d = crypto.randomUUID(); put(DEVICE, d); } return d; };
const actor = (): Actor => (me && server === 'ready' ? { kind: 'human', id: me.user.name, role: me.user.role, verified: true } : { kind: 'human', id: 'You', role: 'operator', verified: false });

function load() { const s = read<ReturnType<Reporter['save']> & { cases?: typeof cases; synced?: number }>(KEY); if (s?.log) { const on = reporter.running; reporter = Reporter.restore(s); reporter.running = on; cases = s.cases ?? {}; synced = s.synced ?? 0; } }
/** Only one tab runs the loop: the one you looked at last. The others follow what it writes. */
function lead() {
  if (leading) return; const take = () => { load(); leading = true; pulse(); };
  if (!navigator.locks) { take(); return; }
  void navigator.locks.request('mis-reporting', { steal: true }, () => { take(); return new Promise<void>(() => {}); }).catch(() => { leading = false; changed(); });
}

export const reporting = {
  start() {
    if (started) return; started = true; 
    // Earlier versions of this page wrote the person's position into their log, so what they left behind is removed.
    for (const k of ['mis_reporting_log_v1', 'mis_alert_spoc_queue_v1', 'mis_my_route_v1']) try { localStorage.removeItem(k); } catch { /* nothing was stored */ }
    route = read<Route>(ROUTE) ?? SAMPLE_ROUTE; lead(); setInterval(pulse, PULSE_MS); setInterval(() => { if (leading) reporter.watchdog(Date.now()); changed(); }, 1000); void look(); setInterval(() => void look(), 30_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lead(); }); addEventListener('focus', lead); addEventListener('storage', (e) => { if (e.key === KEY && !leading) { load(); changed(); } });
  },
  pause() { reporter.pause(Date.now()); put(KEY, { ...reporter.save(), cases, synced }); changed(); }, resume() { reporter.resume(Date.now()); pulse(); },
  cameraOff(off: boolean) { cameraOff = off; pulse(); },
  live(frames: DualCamFrame[], stats: PulseInput['stats']) { const first = !live; live = { frames, stats, at: Date.now() }; if (first) { reporter.write('status', 'Now reading the live cameras. Scores are estimated from movement and brightness only.', Date.now(), 'reporting'); pulse(); } },
  liveEnd() { if (!live) return; live = null; reporter.write('status', 'The live cameras were switched off. Back to the made-up sample feed.', Date.now(), 'reporting'); pulse(); },
  async askNotify() { if (!canNotify()) { reporter.write('failure', 'This browser has no notifications. Alerts still appear on this page.', Date.now(), 'notification'); changed(); return; } const p = await Notification.requestPermission(); reporter.write(p === 'granted' ? 'status' : 'failure', p === 'granted' ? 'Notifications were switched on.' : 'Notifications were not allowed. Alerts still appear on this page.', Date.now(), 'notification'); changed(); },
  askPlace() {
    where = { ...where, state: 'asking' }; changed(); const end = (w: Spotting, kind: 'status' | 'failure', text: string) => { where = w; told.clear(); reporter.write(kind, text, Date.now(), 'location'); changed(); };
    if (!navigator.geolocation) { end({ state: 'denied', spot: place('gk2') }, 'failure', 'This browser cannot give a location. The sample place is used.'); return; }
    navigator.geolocation.getCurrentPosition(({ coords: c }) => { const spot = { lat: c.latitude, lon: c.longitude }; if (inIndia(spot)) end({ state: 'on', spot }, 'status', 'Location was allowed. It stays on this device, and is not written in this log.'); else end({ state: 'abroad', spot: place('gk2') }, 'failure', 'The location is outside India. This service is for India only, so the sample place is used.'); }, () => end({ state: 'denied', spot: place('gk2') }, 'failure', 'Location was not allowed. The sample place is used.'), { timeout: 10_000 });
  },
  setRadius(km: number) { radius = km; told.clear(); changed(); },
  saveRoute(r: Omit<Route, 'saved'>) { route = { ...r, saved: true }; news = news.filter((n) => n.about !== 'route'); for (const k of [...told.keys()]) if (k.startsWith('route')) told.delete(k); const ok = put(ROUTE, route); reporter.write(ok ? 'status' : 'failure', ok ? 'A daily route was saved on this device.' : 'The route could not be saved on this device.', Date.now(), 'route'); personal(Date.now()); changed(); },
  /** With a server, the server decides first. Without one, this is practice on this device, and is labelled as that. */
  async decide(a: SafetyAlert, outcome: 'approved' | 'rejected', note: string, seen: number): Promise<Outcome> {
    if (a.source === 'live' && server !== 'ready') return { ok: false, status: 403, reason: 'Only signed-in control room staff can decide on a live camera alert.' }; if (a.version !== seen) return { ok: false, status: 409, reason: 'This alert changed while you were looking at it. Read it again before you decide.' };
    const c = cases[a.id]; if (server === 'ready' && c) try { cases[a.id] = { ...c, version: (await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/decide`, { decision: outcome, stateVersion: c.version, note })).stateVersion }; } catch (e) { await refreshCases(); changed(); return { ok: false, status: 409, reason: (e as Error).message }; }
    const r = reporter.decide(a.id, outcome, { version: a.version, actor: actor(), note }, Date.now()); if (r.ok && cases[a.id]) cases[a.id]!.sent = r.alert.version; put(KEY, { ...reporter.save(), cases, synced }); changed(); return r;
  },
  async publish(a: SafetyAlert, seen: number): Promise<Outcome> {
    const c = cases[a.id]; if (a.source === 'live') { if (server !== 'ready' || !c) return { ok: false, status: 403, reason: 'Only signed-in control room staff can publish.' }; try { cases[a.id] = { ...c, version: (await api.post<{ stateVersion: number }>(`/spoc/cases/${c.id}/publish`, { stateVersion: c.version })).stateVersion }; } catch (e) { return { ok: false, status: 409, reason: (e as Error).message }; } }
    const r = reporter.publish(a.id, { version: seen, actor: actor(), confirmed: true }, Date.now()); put(KEY, { ...reporter.save(), cases, synced }); changed(); return r;
  },
  export() { return { exportedAt: new Date().toISOString(), region: 'IN', note: 'Written on this device. Entries marked as sample or made-up are not real events. The hashes show later changes, not that an entry is true.', device: deviceId(), dropped: reporter.dropped, alerts: reporter.alerts, log: reporter.log }; },
  erase() { reporter = new Reporter(); cases = {}; synced = 0; news = []; told.clear(); step = 0; try { localStorage.removeItem(KEY); localStorage.removeItem(DEVICE); } catch { /* nothing was stored */ } reporter.write('status', 'The log on this device was deleted by a person.', Date.now(), 'reporting'); reporter.fault('storage:server', server !== 'ready', 'The log is kept on this device only.', '', Date.now()); changed(); },
  note(kind: 'update' | 'decision', text: string, ref: string) { reporter.write(kind, text, Date.now(), ref); changed(); },
  async signedIn() { if (server === 'unknown') await look(); return server !== 'none' && me !== null && me.user.role !== 'auditor'; },
  summary() { const s = snap(); return { status: started ? s.status : { running: false, note: 'Reporting starts when the Alerts page is opened.' }, source: s.isLive ? 'live cameras, estimated from movement and brightness' : 'made-up sample feed', logKept: s.storage, alerts: s.alerts.slice(0, 5).map((a) => ({ id: a.id, madeUp: a.source === 'sample', title: a.title, severity: a.severity, state: a.state, version: a.version, consensus: a.consensus, conflict: a.conflict, found: a.found, agents: a.agents, decision: a.decision, externalAcknowledgement: a.externalAcknowledgement, latest: a.updates.at(-1) })), log: s.log.slice(-10).map(({ at, kind, text }) => ({ at, kind, text })) }; },
  look: () => void look(),
};
export type Storage = 'server' | 'device' | 'none';
const snap = () => ({ status: reporter.status(Date.now()), last: reporter.last, alerts: [...reporter.alerts].reverse(), log: reporter.log, dropped: reporter.dropped, storage: (!kept ? 'none' : server === 'ready' ? 'server' : 'device') as Storage, server, staff: server === 'ready' ? me!.user.name : null, leading, cameraOff, isLive: live !== null, route, where, radius, news, plan: onRoute(place(route.from), place(route.to), route.depart, (step % STORY) * PULSE_MS), covered: nearMeCovered(), permission: canNotify() ? Notification.permission : ('unsupported' as const) });
const nearMeCovered = () => nearMe(where.spot, radius, STORY * PULSE_MS).length > 0 || kmBetween(where.spot, place('gk2')) < 60;
let held = -1, shot: ReturnType<typeof snap>;
export const useReporting = () => useSyncExternalStore((f) => { watching.add(f); return () => watching.delete(f); }, () => { if (held !== version) { held = version; shot = snap(); } return shot; });
