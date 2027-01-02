/**
 * Continuous reporting and alerting.
 *
 * Every pulse runs all eleven stages and writes them down, whether or not anything was found. One danger at one place is one
 * alert, and everything that later happens to it is an update on that alert. Anything that stops working is written down as a
 * failure, and is never read as "all clear". Only a person can approve, reject or publish. Nothing here contacts anyone.
 */
import { AGENT_REGISTRY, evaluateFrameAgents, spocAdvisor, triageCoordinator, type AgentId, type AgentOutput, type CameraId, type DualCamFrame, type TriageSeverity } from './dualcam.ts';
import { MICRO_AGENT_NETWORK, nervousSyncPulse, newNervousSyncState, type MicroAgentId, type NervousSyncState } from './nervousSync.ts';
import { runAutonomousSync } from './autonomousSync.ts';
import { sha256Hex } from './hash.ts';

export const PULSE_MS = 3000;
export const STAGE_NAMES = ['Camera frames', 'Micro-agents', 'Specialist agents', 'Agent sync', 'Fusion triage', 'Recommended procedure', 'Alert', 'SPOC queue', 'Human decision', 'Publication and resolution', 'Audit record'] as const;
/** What kind of statement a stage makes, so a guess is never shown as a fact. */
export type Basis = 'observed' | 'inference' | 'corroboration' | 'recommendation' | 'human decision' | 'actual result';
const BASIS: Basis[] = ['observed', 'observed', 'inference', 'corroboration', 'inference', 'recommendation', 'actual result', 'actual result', 'human decision', 'actual result', 'actual result'];
export type StageStatus = 'ok' | 'degraded' | 'unsupported' | 'waiting' | 'idle';
export interface Stage { n: number; name: string; at: number; status: StageStatus; basis: Basis; output: string; detail?: string[] }

export type Source = 'sample' | 'live';
type LiveStats = Partial<Record<CameraId, { motion: number; brightness: number; centroidX: number; centroidY: number; presence: boolean }>>;
export interface PulseInput { source: Source; place: string; frames: DualCamFrame[]; stats?: LiveStats }
export interface PulseReport {
  n: number; at: number; source: Source; place: string; camerasActive: CameraId[]; camerasSilent: CameraId[]; framesAnalysed: number; micro: { firing: number; total: number; silent: MicroAgentId[] };
  syncQuality: number; heartbeat: 'ok' | 'degraded'; severity: TriageSeverity | 'UNKNOWN'; consensus: number; conflict: number; unsupportedAgents: AgentId[]; stages: Stage[];
}

export type AlertState = 'detected' | 'corroborated' | 'queued' | 'awaiting_human_review' | 'approved' | 'rejected' | 'published' | 'resolved' | 'expired';
export type UpdateKind = 'detected' | 'corroborated' | 'escalated' | 'de_escalated' | 'evidence_changed' | 'conflict' | 'signal_cleared' | 'signal_returned' | 'approved' | 'rejected' | 'review_again' | 'published' | 'resolved' | 'expired';
export interface AlertUpdate { at: number; kind: UpdateKind; text: string; severity: TriageSeverity }
export interface SafetyAlert {
  id: string; key: string; version: number; createdAt: number; updatedAt: number; lastSeenAt: number; expiresAt: number; source: Source; place: string; cameras: CameraId[];
  severity: TriageSeverity; peak: TriageSeverity;
  /** How serious it was when a person decided. Anything worse needs a new decision. */
  reviewedSeverity: TriageSeverity | null;
  /** The agents this alert rests on. While one of them cannot be heard, the alert is neither lowered nor cleared. */
  watchers: AgentId[]; title: string; found: string[]; agents: { name: string; score: number; uncertainty: number }[]; consensus: number; conflict: number;
  procedure: string[]; helplines: string[]; state: AlertState; signal: 'present' | 'cleared'; clearPulses: number; history: { state: AlertState; at: number }[]; updates: AlertUpdate[]; stages: Stage[];
  decision: { by: string; verified: boolean; outcome: 'approved' | 'rejected'; note: string; at: number } | null; publication: 'none' | 'practice, on this device only' | 'public feed';
  /** Filled only when an outside authority has confirmed receipt. Nothing in this platform can fill it by itself. */
  externalAcknowledgement: string | null;
}
export type LogKind = 'pulse' | 'alert' | 'update' | 'decision' | 'failure' | 'status';
export interface LogEntry { seq: number; at: number; kind: LogKind; ref: string; text: string; data?: unknown; prev: string; hash: string }
export interface Actor { kind: 'human' | 'agent'; id: string; role: string; verified: boolean }
export type Outcome = { ok: true; alert: SafetyAlert } | { ok: false; status: 403 | 404 | 409 | 428; reason: string };
export interface ReporterState { pulses: number; alerts: SafetyAlert[]; log: LogEntry[]; dropped: number; generated: number; lastPulseAt: number | null; last: PulseReport | null }

const RANK: Record<TriageSeverity, number> = { LOW: 0, ELEVATED: 1, CRITICAL: 2 }, CAMERAS: CameraId[] = ['cam_user_facing', 'cam_front_facing'], DECIDERS = ['admin', 'supervisor', 'operator'];
const OPEN: AlertState[] = ['detected', 'corroborated', 'queued', 'awaiting_human_review', 'approved', 'rejected', 'published'];
const DETAIL_EVERY = 20, MAX_UPDATES = 60;
const words = (t: string) => t.replaceAll('_', ' '), two = (n: number) => n.toFixed(2);
const digest = (e: Omit<LogEntry, 'hash'>) => sha256Hex(JSON.stringify([e.prev, e.seq, e.at, e.kind, e.ref, e.text, e.data ?? null]));
export const verifyLog = (log: LogEntry[]) => log.every((e, i) => e.hash === digest(e) && (i === 0 || (e.prev === log[i - 1]!.hash && e.seq === log[i - 1]!.seq + 1)));

export class Reporter {
  alerts: SafetyAlert[] = []; log: LogEntry[] = []; dropped = 0; running = true; last: PulseReport | null = null;
  private pulses = 0; private generated = 0; private lastPulseAt: number | null = null; private stoppedAt: number | null = null; private sync: NervousSyncState = newNervousSyncState(); private down = new Set<string>(); private detailed = { key: '', n: 0 };
  private readonly pulseMs: number; private readonly ttlMs: number; private readonly logLimit: number;
  constructor(o: { pulseMs?: number; ttlMs?: number; logLimit?: number } = {}) { this.pulseMs = o.pulseMs ?? PULSE_MS; this.ttlMs = o.ttlMs ?? 120_000; this.logLimit = o.logLimit ?? 600; }

  save(): ReporterState { return { pulses: this.pulses, alerts: this.alerts, log: this.log, dropped: this.dropped, generated: this.generated, lastPulseAt: this.lastPulseAt, last: this.last }; }
  static restore(s: ReporterState, o: ConstructorParameters<typeof Reporter>[0] = {}): Reporter { const r = new Reporter(o); r.pulses = s.pulses; r.alerts = s.alerts.map((a) => ({ ...a, watchers: a.watchers ?? [] })); r.log = s.log; r.dropped = s.dropped; r.generated = s.generated; r.lastPulseAt = s.lastPulseAt; r.last = s.last; return r; }

  write(kind: LogKind, text: string, at: number, ref = '', data?: unknown): LogEntry {
    const last = this.log.at(-1), e = { seq: (last?.seq ?? 0) + 1, at, kind, ref, text, ...(data === undefined ? {} : { data }), prev: last?.hash ?? '' }, entry = { ...e, hash: digest(e) };
    this.log.push(entry); const extra = this.log.length - this.logLimit; if (extra > 0) { this.log.splice(0, extra); this.dropped += extra; } return entry;
  }
  /** Writes a failure once when it starts, and a note once when it ends. */
  fault(key: string, broken: boolean, failure: string, recovered: string, at: number) { if (broken && !this.down.has(key)) { this.down.add(key); this.write('failure', failure, at, key); } else if (!broken && this.down.delete(key)) this.write('status', recovered, at, key); }

  pause(at: number) { if (!this.running) return; this.running = false; this.write('status', 'Reporting was paused by a person. Nothing is being watched until it is resumed.', at, 'reporting'); }
  resume(at: number) { if (this.running) return; this.running = true; this.lastPulseAt = at; this.write('status', 'Reporting was resumed.', at, 'reporting'); }
  /** Call this on its own timer, so a stopped pulse is noticed by something other than the pulse. */
  watchdog(at: number) { const silent = this.running && this.lastPulseAt !== null && at - this.lastPulseAt > this.pulseMs * 3; if (silent && this.stoppedAt === null) { this.stoppedAt = at; this.write('failure', `Reporting has stopped. No pulse for ${Math.round((at - this.lastPulseAt!) / 1000)} seconds. Do not read this as all clear.`, at, 'reporting'); } return silent; }
  status(at: number) {
    return { running: this.running, stopped: this.running && this.lastPulseAt !== null && at - this.lastPulseAt > this.pulseMs * 3, lastPulseAt: this.lastPulseAt, pulses: this.pulses, severity: this.last?.severity ?? 'UNKNOWN', alertsGenerated: this.generated, pendingSpoc: this.alerts.filter((a) => a.state === 'awaiting_human_review').length, syncQuality: this.last?.syncQuality ?? 0, heartbeat: this.last?.heartbeat ?? 'degraded' };
  }

  pulse(input: PulseInput, at: number): PulseReport {
    if (this.lastPulseAt !== null && at - this.lastPulseAt > this.pulseMs * 3) this.write('failure', `There is a gap of ${Math.round((at - this.lastPulseAt) / 1000)} seconds in reporting. Nothing was watched in that time.`, at, 'reporting');
    this.stoppedAt = null; this.lastPulseAt = at; this.pulses++;
    const active = CAMERAS.filter((c) => input.frames.some((f) => f.camera === c)), silent = CAMERAS.filter((c) => !active.includes(c));
    for (const c of CAMERAS) this.fault(`camera:${c}`, silent.includes(c), `${c} sent no frame. Its view is not being watched and is not assumed safe.`, `${c} is sending frames again.`, at);

    const nervous = nervousSyncPulse(this.sync, input.frames, input.stats); this.sync = nervous.state;
    const firing = new Set(nervous.signals.map((s) => s.id)), quiet = MICRO_AGENT_NETWORK.filter((m) => !firing.has(m.id));
    const best = new Map<AgentId, AgentOutput>(); for (const o of input.frames.flatMap(evaluateFrameAgents)) { const p = best.get(o.agent); if (!p || (p.quality_gate === 'unsupported' && o.quality_gate !== 'unsupported') || (o.quality_gate !== 'unsupported' && o.score > p.score)) best.set(o.agent, o); }
    const ids = (Object.keys(AGENT_REGISTRY) as (keyof typeof AGENT_REGISTRY)[]).filter((k): k is AgentId => k !== 'triage_coordinator' && k !== 'spoc_advisor'), outputs = [...best.values()], unsupported = ids.filter((k) => (best.get(k)?.quality_gate ?? 'unsupported') === 'unsupported');
    for (const k of ids) { const name = AGENT_REGISTRY[k].short_name; this.fault(`agent:${k}`, unsupported.includes(k), `${name} has no usable signal and is marked unsupported. This is not assumed safe.`, `${name} is reporting again.`, at); }
    const auto = runAutonomousSync(outputs), triage = triageCoordinator(outputs, { ttlMs: this.ttlMs }), sop = spocAdvisor(triage), blind = input.frames.length === 0, found = blind ? [] : triage.active_triggers, severity = blind ? 'UNKNOWN' as const : triage.severity;
    const heartbeat = silent.length || unsupported.length ? 'degraded' as const : 'ok' as const;

    const stages: Stage[] = [], add = (status: StageStatus, output: string, detail?: string[]) => { const n = stages.length + 1; stages.push({ n, name: STAGE_NAMES[n - 1]!, at, status, basis: BASIS[n - 1]!, output, ...(detail ? { detail } : {}) }); };
    add(blind ? 'unsupported' : silent.length ? 'degraded' : 'ok', `${active.length} of ${CAMERAS.length} cameras active, ${input.frames.length} frames analysed (${input.source === 'sample' ? 'made-up sample feed' : 'live camera, movement and brightness only'}).${silent.length ? ` Silent: ${silent.join(', ')}.` : ''}`);
    add(blind ? 'unsupported' : quiet.length ? 'degraded' : 'ok', `${firing.size} of ${MICRO_AGENT_NETWORK.length} micro-agents firing, sync quality ${two(nervous.syncQuality)}.${quiet.length ? ` Silent: ${quiet.map((m) => words(m.id)).join(', ')}.` : ''}`, nervous.signals.map((s) => `${s.display_name}, ${s.camera}: score ${two(s.score)}, uncertainty ${two(s.uncertainty)}${s.evidentiary ? '' : ', not evidence'}`));
    add(unsupported.length ? 'degraded' : 'ok', `${ids.length - unsupported.length} of ${ids.length} specialist agents usable, ${outputs.filter((o) => o.triggers.length).length} with a trigger.`, ids.map((k) => { const o = best.get(k); return `${AGENT_REGISTRY[k].short_name}: score ${two(o?.score ?? 0)}, uncertainty ${two(o?.uncertainty ?? 1)}, quality ${o?.quality_gate ?? 'unsupported'}${o?.triggers.length ? `, ${o.triggers.map(words).join(', ')}` : ''}`; }));
    add(auto.completed && !auto.missing.length ? 'ok' : 'degraded', `${auto.roundsUsed} rounds, consensus ${two(auto.consensus)}, conflict ${two(auto.conflict)}, ${auto.messages.length} messages.${auto.missing.length ? ` Gaps: ${auto.missing.join('; ')}.` : ''}`, auto.messages.map((m) => `Round ${m.round}, ${m.from} to ${m.to}, ${words(m.kind)}: ${m.detail}`));
    add(blind ? 'unsupported' : 'ok', blind ? 'Severity unknown. There was nothing to analyse.' : `Severity ${triage.severity}, consensus ${two(triage.consensus_score)}, conflict ${two(triage.conflict_score)}. Same-alert key ${this.keyFor(input)}, kept ${this.ttlMs / 1000} seconds after the last sighting.`);
    add(found.length ? 'ok' : 'idle', found.length ? `${sop.title}. ${sop.recommended_actions[0]}` : blind ? 'None. Check the cameras.' : 'None needed. Keep watching.', found.length ? [...sop.recommended_actions, ...sop.blocked_misuse] : undefined);

    const { alert, text } = this.track(input, at, { severity, found, active, unsupported, triage, outputs, title: sop.title, procedure: sop.recommended_actions, helplines: sop.helplines_in }), waiting = this.alerts.filter((a) => a.state === 'awaiting_human_review'), open = alert ?? waiting.at(-1);
    add(alert ? 'ok' : 'idle', text, alert ? [`${alert.id}, version ${alert.version}, ${words(alert.state)}`] : undefined);
    add(waiting.length ? 'waiting' : 'idle', waiting.length ? `${waiting.length} waiting for a person: ${waiting.map((a) => a.id).join(', ')}.` : 'Nobody is being waited for.');
    add(waiting.length ? 'waiting' : open?.decision ? 'ok' : 'idle', open?.decision && open.state !== 'awaiting_human_review' ? `${open.decision.outcome} by ${open.decision.by}${open.decision.verified ? '' : ' (practice, identity not checked)'}.` : waiting.length ? 'No decision yet. Nothing goes further without one.' : 'None needed.');
    add(open?.publication !== 'none' && open ? 'ok' : 'idle', open ? `${open.publication === 'none' ? 'Not published' : `Published: ${open.publication}`}. Signal ${open.signal}. No outside authority has acknowledged it.` : 'Nothing published.');
    const prev = this.log.at(-1); add('ok', `Record ${(prev?.seq ?? 0) + 1} follows ${prev ? prev.hash.slice(0, 12) : 'nothing'}. The hash shows a record was not changed, not that it is true.`);
    const report: PulseReport = { n: this.pulses, at, source: input.source, place: input.place, camerasActive: active, camerasSilent: silent, framesAnalysed: input.frames.length, micro: { firing: firing.size, total: MICRO_AGENT_NETWORK.length, silent: quiet.map((m) => m.id) }, syncQuality: nervous.syncQuality, heartbeat, severity, consensus: triage.consensus_score, conflict: triage.conflict_score, unsupportedAgents: unsupported, stages };
    if (alert && alert.updatedAt === at) alert.stages = stages.map(({ detail: _d, ...s }) => s);
    // Every pulse is written. Its eleven stages are written out when something changed, and once a minute.
    const key = JSON.stringify([input.source, severity, found, stages.map((s) => s.status)]), full = key !== this.detailed.key || report.n - this.detailed.n >= DETAIL_EVERY; if (full) this.detailed = { key, n: report.n };
    this.write('pulse', `Pulse ${report.n}: ${severity}, ${active.length} cameras, ${input.frames.length} frames, ${firing.size} micro-agents, sync quality ${two(nervous.syncQuality)}, heartbeat ${heartbeat}.`, at, `pulse-${report.n}`, full ? { source: input.source, stages: stages.map((s) => `${s.n} ${s.name} [${s.status}] ${s.output}`) } : { source: input.source, noChangeSince: `pulse-${this.detailed.n}` });
    return (this.last = report);
  }

  /** One paired rig at one place is one key. Severity and triggers are left out on purpose, or every change would look like a new alert. */
  private keyFor(i: PulseInput) { return `IN:${i.source}:${i.place}`; }
  private move(a: SafetyAlert, state: AlertState, at: number) { a.state = state; a.history.push({ state, at }); }
  private update(a: SafetyAlert, kind: UpdateKind, text: string, at: number, log: LogKind = 'update') { a.version++; a.updatedAt = at; a.updates.push({ at, kind, text, severity: a.severity }); if (a.updates.length > MAX_UPDATES) a.updates.splice(1, 1); this.write(log, `${a.id}: ${text}`, at, a.id, { kind, severity: a.severity, state: a.state, version: a.version }); }

  private track(input: PulseInput, at: number, s: { severity: TriageSeverity | 'UNKNOWN'; found: string[]; active: CameraId[]; unsupported: AgentId[]; triage: ReturnType<typeof triageCoordinator>; outputs: AgentOutput[]; title: string; procedure: string[]; helplines: string[] }): { alert: SafetyAlert | null; text: string } {
    for (const a of this.alerts) if (OPEN.includes(a.state) && at >= a.expiresAt) { const unread = a.state === 'awaiting_human_review'; this.move(a, 'expired', at); this.update(a, 'expired', unread ? 'Expired before anyone looked at it. The signal had not been seen for its whole waiting time.' : 'Closed after its waiting time.', at); if (unread) this.write('failure', `${a.id} expired and no person decided on it.`, at, a.id);
      if (a.signal === 'present' && this.lost(a, s)) this.write('failure', `${a.id} closed while ${this.lost(a, s)} could not be heard. Do not read this as all clear.`, at, a.id); }
    const key = this.keyFor(input), hit = s.severity !== 'LOW' && s.severity !== 'UNKNOWN' && s.found.length > 0;
    let a = this.alerts.findLast((x) => x.key === key && OPEN.includes(x.state)) ?? null; const lost = a ? this.lost(a, s) : ''; let sev = (hit ? s.severity : 'LOW') as TriageSeverity;
    if (!hit) {
      if (!a) return { alert: null, text: s.severity === 'UNKNOWN' ? 'No alert could be judged, because nothing was seen.' : 'No alert needed.' };
      if (a.signal === 'cleared') return { alert: a, text: `${a.id}: the signal is still clear.` };
      if (lost) { a.clearPulses = 0; return { alert: a, text: `${a.id} stays open. It rests on ${lost}, which cannot be heard now, so it cannot be called clear.` }; }
      if (++a.clearPulses < 2) return { alert: a, text: `${a.id}: not seen in this pulse. One more is needed before it is called clear.` };
      a.signal = 'cleared'; a.severity = 'LOW'; this.update(a, 'signal_cleared', `The signal has not been seen for ${a.clearPulses} pulses.${a.state === 'awaiting_human_review' ? ' A person still needs to look at it.' : ''}`, at);
      if (a.state === 'approved' || a.state === 'published' || a.state === 'rejected') { this.move(a, 'resolved', at); this.update(a, 'resolved', 'Resolved: a person decided, and the signal is gone.', at); }
      return { alert: a, text: `${a.id}: signal cleared.` };
    }
    const agents = s.outputs.filter((o) => s.triage.corroborating_agents.includes(o.agent)).map((o) => ({ name: AGENT_REGISTRY[o.agent].short_name, score: o.score, uncertainty: o.uncertainty })), two2 = s.triage.corroborating_agents.length >= 2, seen = CAMERAS.filter((c) => s.outputs.some((o) => o.camera === c && o.triggers.length));
    const evidence = { found: s.found, agents, consensus: s.triage.consensus_score, conflict: s.triage.conflict_score, title: s.title, procedure: s.procedure, helplines: s.helplines };
    const held = a !== null && lost !== '' && RANK[sev] < RANK[a.severity]; if (held) sev = a!.severity; const raisers = s.outputs.filter((o) => o.triggers.length).map((o) => o.agent);
    const worse = a && (RANK[sev] > RANK[a.reviewedSeverity ?? 'CRITICAL']);
    if (a && worse && (a.state === 'rejected' || a.state === 'published')) { this.move(a, 'resolved', at); this.update(a, 'resolved', 'Closed, because a worse signal needs a new alert and a new decision.', at); a = null; }
    if (!a) {
      this.generated++; const id = `ALERT-${new Date(at).toISOString().slice(0, 10).replaceAll('-', '')}-${sha256Hex(`${key}:${at}:${this.generated}`).slice(0, 8).toUpperCase()}`;
      a = { id, key, version: 0, createdAt: at, updatedAt: at, lastSeenAt: at, expiresAt: at + this.ttlMs, source: input.source, place: input.place, cameras: seen, severity: sev, peak: sev, reviewedSeverity: null, watchers: [...new Set(raisers)], ...evidence, state: 'detected', signal: 'present', clearPulses: 0, history: [], updates: [], stages: [], decision: null, publication: 'none', externalAcknowledgement: null };
      this.alerts.push(a); if (this.alerts.length > 50) this.alerts.shift(); this.move(a, 'detected', at); this.update(a, 'detected', `${sev}: ${s.title}. Found ${s.found.map(words).join(', ')}.`, at, 'alert');
      if (two2) { this.move(a, 'corroborated', at); this.update(a, 'corroborated', `${agents.length} agents agree: ${agents.map((x) => x.name).join(', ')}.`, at); }
      this.move(a, 'queued', at); this.move(a, 'awaiting_human_review', at); return { alert: a, text: `New alert ${id}: ${sev}. ${s.title}.` };
    }
    const was = { severity: a.severity, signal: a.signal, found: a.found, agreed: a.updates.some((u) => u.kind === 'corroborated'), conflict: a.conflict }, n = a.version;
    Object.assign(a, evidence, { severity: sev, signal: 'present', clearPulses: 0, lastSeenAt: at, expiresAt: at + this.ttlMs, cameras: [...new Set([...a.cameras, ...seen])], watchers: [...new Set([...a.watchers.filter((w) => s.unsupported.includes(w)), ...raisers])] }); if (RANK[sev] > RANK[a.peak]) a.peak = sev;
    if (was.signal === 'cleared') this.update(a, 'signal_returned', `The signal is back at ${sev}.`, at); else if (RANK[sev] > RANK[was.severity]) this.update(a, 'escalated', `Went up from ${was.severity} to ${sev}.`, at); else if (RANK[sev] < RANK[was.severity]) this.update(a, 'de_escalated', `Came down from ${was.severity} to ${sev}.`, at);
    if (two2 && !was.agreed) { this.history(a, 'corroborated', at); this.update(a, 'corroborated', `${agents.length} agents agree: ${agents.map((x) => x.name).join(', ')}.`, at); }
    if (a.conflict > 0.4 && was.conflict <= 0.4) this.update(a, 'conflict', `The agents disagree (conflict ${two(a.conflict)}). Look closely before deciding.`, at);
    if (n === a.version && s.found.some((f) => !was.found.includes(f))) this.update(a, 'evidence_changed', `Also found ${s.found.filter((f) => !was.found.includes(f)).map(words).join(', ')}.`, at);
    if (worse && a.state === 'approved') { a.decision = null; a.reviewedSeverity = null; this.move(a, 'awaiting_human_review', at); this.update(a, 'review_again', 'It got worse after it was approved, so a person has to look again.', at); }
    return { alert: a, text: held ? `${a.id} stays at ${sev}. It rests on ${lost}, which cannot be heard now.` : a.version === n ? `${a.id}: no change, so no new alert.` : `${a.id} updated: ${a.updates.at(-1)!.text}` };
  }
  /** What this alert rests on and cannot be heard now. Empty when everything can. */
  private lost(a: SafetyAlert, s: { active: CameraId[]; unsupported: AgentId[] }) { return [...a.cameras.filter((c) => !s.active.includes(c)), ...a.watchers.filter((w) => s.unsupported.includes(w)).map((w) => AGENT_REGISTRY[w].short_name)].join(' and '); }
  /** Adds a step to the history without leaving the queue. */
  private history(a: SafetyAlert, state: AlertState, at: number) { a.history.splice(a.history.findIndex((h) => h.state === 'detected') + 1, 0, { state, at }); }

  private check(id: string, o: { version: number; actor: Actor }): Outcome {
    const a = this.alerts.find((x) => x.id === id); if (!a) return { ok: false, status: 404, reason: 'That alert does not exist here.' };
    if (o.actor.kind !== 'human' || !DECIDERS.includes(o.actor.role)) return { ok: false, status: 403, reason: 'Only a person with a control room role can do this.' };
    if (a.version !== o.version) return { ok: false, status: 409, reason: 'This alert changed while you were looking at it. Read it again before you decide.' }; return { ok: true, alert: a };
  }
  /** `severity` is what the person was looking at, if that differs from what is here now. */
  decide(id: string, outcome: 'approved' | 'rejected', o: { version: number; actor: Actor; note?: string; severity?: TriageSeverity }, at: number): Outcome {
    const c = this.check(id, o); if (!c.ok) return c; const a = c.alert; if (a.state !== 'awaiting_human_review') return { ok: false, status: 409, reason: `This alert is already ${words(a.state)}.` };
    a.decision = { by: o.actor.id, verified: o.actor.verified, outcome, note: o.note ?? '', at }; a.reviewedSeverity = o.severity ?? a.severity; this.move(a, outcome, at); this.update(a, outcome, `${outcome === 'approved' ? 'Approved' : 'Rejected'} by ${o.actor.id}${o.actor.verified ? '' : ' (practice, identity not checked)'}. This is a decision inside this platform. No authority has been told.`, at, 'decision');
    if (a.signal === 'cleared') { this.move(a, 'resolved', at); this.update(a, 'resolved', 'Resolved: a person decided, and the signal is gone.', at); } return c;
  }
  /** `done` means the server has already published it, so it is recorded even if the alert has changed since. */
  publish(id: string, o: { version: number; actor: Actor; confirmed: boolean; done?: true }, at: number): Outcome {
    const c = this.check(id, o.done ? { ...o, version: this.alerts.find((x) => x.id === id)?.version ?? 0 } : o); if (!c.ok) return c; const a = c.alert; if (a.state !== 'approved' && !o.done) return { ok: false, status: 409, reason: 'Only an approved alert can be published.' };
    if (!o.confirmed) return { ok: false, status: 428, reason: 'Publishing cannot be undone, so it needs a clear yes.' };
    a.publication = a.source === 'sample' || !o.actor.verified ? 'practice, on this device only' : 'public feed'; this.move(a, 'published', at); this.update(a, 'published', `Published: ${a.publication}.`, at, 'decision'); return c;
  }
}

// ---- The sample feed. Every number below is made up, and every alert that comes from it says so. ----
const PLACE = 'Example gate, New Delhi (made-up sample feed)', common = { width: 1280, height: 720, fps: 25, illumination_lux: 400, homography_calibrated: true, thermal_or_ir_available: true, audio_snr_db: 20 };
function scene(at: number, slump: number, rest: number): PulseInput {
  const on = rest >= 0.5;
  return { source: 'sample', place: PLACE, stats: { cam_user_facing: { motion: 0.02 + rest * 0.03, brightness: 0.5, centroidX: 0.5, centroidY: 0.5 + slump * 0.2, presence: true }, cam_front_facing: { motion: 0.02 + rest * 0.04, brightness: 0.5, centroidX: 0.5 + rest * 0.2, centroidY: 0.5, presence: true } }, frames: [
    { ...common, frame_id: `sample-user-${at}`, timestamp_ms: at, camera: 'cam_user_facing', distance_m: 1.5, pose: { slump_ratio: slump, fall_velocity: 0.05, aggression_kinematics: 0.05, keypoint_conf: 0.92 }, hands: { reach_persistence_s: 1, concealment_score: 0.05, phone_use_score: 0.05, unattended_bag_s: 0, track_conf: 0.9 }, vitals: { roi_snr_db: 16, breathing_bpm: 16, pulse_bpm: 78, motion_artifact: 0.1 }, speech_lip: { vad_active: on, distress_energy: 0.8 * rest, mouth_roi_energy: 0.5 * rest } },
    { ...common, frame_id: `sample-front-${at}`, timestamp_ms: at, camera: 'cam_front_facing', distance_m: 15, vehicle: { lateral_weave_m: 0.9 * rest, lane_drift_ratio: 0.5 * rest, stop_line_crossed_red: false, wrong_way: on }, hands: { reach_persistence_s: 0, concealment_score: 0, phone_use_score: 0, unattended_bag_s: 90 * rest, track_conf: 0.9 }, perimeter: { zone_breach: on, dwell_s: 10, density_per_m2: 0.8, density_divergence: 0.1, abandoned_object_s: 90 * rest } },
  ] };
}
export const SAMPLE = { calm: (at: number) => scene(at, 0.1, 0), watch: (at: number) => scene(at, 0.85, 0), alert: (at: number) => scene(at, 0.85, 1) };
/** A three-minute story on repeat: calm, one cue, full alert, a sensor failing, easing off, calm, then a camera dropping out. */
export function samplePulse(step: number, at: number): PulseInput {
  const n = step % 60, s = n < 1 ? SAMPLE.calm(at) : n < 3 ? SAMPLE.watch(at) : n < 9 ? SAMPLE.alert(at) : n < 11 ? SAMPLE.watch(at) : SAMPLE.calm(at);
  if (n === 6 || n === 7) for (const f of s.frames) { delete f.speech_lip; delete f.vitals; }
  return n >= 15 && n <= 17 ? { ...s, frames: s.frames.filter((f) => f.camera !== 'cam_front_facing') } : s;
}
