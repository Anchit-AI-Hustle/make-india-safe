import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { evaluateFrameAgents, triageCoordinator, type DualCamFrame } from '../src/dualcam.ts';
import { MICRO_AGENT_NETWORK } from '../src/nervousSync.ts';
import { Reporter, SAMPLE, samplePulse, STAGE_NAMES, verifyLog, type PulseInput } from '../src/reporting.ts';
import { sha256Hex } from '../src/hash.ts';

const T0 = Date.UTC(2027, 0, 2, 6, 0, 0), P = 3000;
const human = { kind: 'human' as const, id: 'spoc-1', role: 'operator', verified: true };
const at = (n: number) => T0 + n * P;
const feed = (kind: 'calm' | 'alert', now: number, edit: (f: DualCamFrame[]) => DualCamFrame[] = (f) => f): PulseInput => { const s = kind === 'calm' ? SAMPLE.calm(now) : SAMPLE.alert(now); return { ...s, frames: edit(s.frames) }; };
const best = (frames: DualCamFrame[]) => { const m: Record<string, number> = {}; for (const o of frames.flatMap(evaluateFrameAgents)) m[o.agent] = Math.max(m[o.agent] ?? 0, o.score); return m; };

describe('A. engine on the written samples', () => {
  it('ALERT sample gives the expected scores and a CRITICAL consensus', () => {
    const { frames } = SAMPLE.alert(T0), s = best(frames), t = triageCoordinator(frames.flatMap(evaluateFrameAgents));
    expect(s['body_gesture_agent']).toBeCloseTo(0.77, 1); expect(s['vehicle_compliance_agent']).toBeCloseTo(0.92, 2); expect(s['perimeter_threat_agent']).toBeCloseTo(0.85, 2);
    expect(t.severity).toBe('CRITICAL'); expect(Math.abs(t.consensus_score - 0.88)).toBeLessThan(0.05); expect(t.blind_spot_flag).toBe(true); expect(t.auto_dispatch).toBe(false);
  });
  it('CALM sample is LOW with no triggers', () => { const t = triageCoordinator(SAMPLE.calm(T0).frames.flatMap(evaluateFrameAgents)); expect([t.severity, t.active_triggers]).toEqual(['LOW', []]); });
  it('vitals at 2 m with no thermal sensor are unsupported with score 0', () => {
    const f = { ...SAMPLE.alert(T0).frames[0]!, distance_m: 2, thermal_or_ir_available: false }, v = evaluateFrameAgents(f).find((o) => o.agent === 'vitals_proxy_agent')!;
    expect([v.quality_gate, v.score]).toEqual(['unsupported', 0]);
  });
});

describe('B. continuous reporting', () => {
  it('every pulse reports all 11 stages in order with a time, and all 25 micro-agents', () => {
    const r = new Reporter(), p = r.pulse(feed('calm', at(0)), at(0));
    expect(STAGE_NAMES).toHaveLength(11); expect(p.stages.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(p.stages.every((s) => s.at === at(0) && s.output.length > 3)).toBe(true);
    expect(p.micro).toMatchObject({ firing: MICRO_AGENT_NETWORK.length, total: 25, silent: [] }); expect(p.camerasActive).toEqual(['cam_user_facing', 'cam_front_facing']); expect(p.framesAnalysed).toBe(2); expect(p.heartbeat).toBe('ok');
  });
  it('the sample feed raises an alert by itself within 12 seconds', () => {
    const r = new Reporter(); let first = -1; for (let i = 0; i < 5; i++) { r.pulse(samplePulse(i, at(i)), at(i)); if (first < 0 && r.alerts.length) first = i * P; }
    expect(first).toBeGreaterThanOrEqual(0); expect(first).toBeLessThanOrEqual(12_000); expect(r.alerts[0]!.severity).toBe('CRITICAL');
  });
  it('one alert carries every change: escalation, easing, clearing and return, never a duplicate', () => {
    const r = new Reporter(), slump = (f: DualCamFrame[]) => f.map((x) => (x.pose ? { ...x, pose: { ...x.pose, slump_ratio: 0.85 } } : x));
    r.pulse(feed('calm', at(0), slump), at(0)); expect(r.alerts).toHaveLength(1); const id = r.alerts[0]!.id; expect(r.alerts[0]!.severity).toBe('ELEVATED');
    r.pulse(feed('alert', at(1)), at(1)); r.pulse(feed('alert', at(2)), at(2)); r.pulse(feed('calm', at(3), slump), at(3)); r.pulse(feed('calm', at(4)), at(4)); r.pulse(feed('calm', at(5)), at(5)); r.pulse(feed('alert', at(6)), at(6));
    expect(r.alerts.map((a) => a.id)).toEqual([id]);
    const kinds = r.alerts[0]!.updates.map((u) => u.kind); for (const k of ['detected', 'corroborated', 'escalated', 'de_escalated', 'signal_cleared', 'signal_returned']) expect(kinds).toContain(k);
    expect(r.log.filter((l) => l.kind === 'update').every((l) => l.ref === id)).toBe(true);
  });
  it('an unchanged signal adds no update', () => { const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const n = r.alerts[0]!.updates.length, v = r.alerts[0]!.version; r.pulse(feed('alert', at(1)), at(1)); expect([r.alerts[0]!.updates.length, r.alerts[0]!.version]).toEqual([n, v]); });
  it('walks the life of an alert through a person, and never past one', () => {
    const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const a = r.alerts[0]!;
    expect(a.history.map((h) => h.state)).toEqual(['detected', 'corroborated', 'queued', 'awaiting_human_review']);
    expect(r.publish(a.id, { version: a.version, actor: human, confirmed: true }, at(0))).toMatchObject({ ok: false, status: 409 });
    expect(r.decide(a.id, 'approved', { version: a.version, actor: { ...human, kind: 'agent' } }, at(0))).toMatchObject({ ok: false, status: 403 });
    expect(r.decide(a.id, 'approved', { version: a.version, actor: { ...human, role: 'auditor' } }, at(0))).toMatchObject({ ok: false, status: 403 });
    expect(r.decide(a.id, 'approved', { version: a.version - 1, actor: human }, at(0))).toMatchObject({ ok: false, status: 409 });
    expect(r.decide(a.id, 'approved', { version: a.version, actor: human }, at(0)).ok).toBe(true);
    expect(r.publish(a.id, { version: a.version, actor: human, confirmed: false }, at(0))).toMatchObject({ ok: false, status: 428 });
    expect(r.publish(a.id, { version: a.version, actor: human, confirmed: true }, at(0)).ok).toBe(true);
    r.pulse(feed('calm', at(1)), at(1)); r.pulse(feed('calm', at(2)), at(2)); expect(a.state).toBe('resolved'); expect(a.externalAcknowledgement).toBeNull();
  });
  it('never closes an unreviewed alert just because the signal stopped; it expires unreviewed and says so', () => {
    const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); let i = 1; for (; i < 4; i++) r.pulse(feed('calm', at(i)), at(i)); expect(r.alerts[0]!.state).toBe('awaiting_human_review');
    for (; i < 45; i++) r.pulse(feed('calm', at(i)), at(i)); expect(r.alerts[0]!.state).toBe('expired'); expect(r.log.some((l) => l.kind === 'failure' && /no person decided/i.test(l.text))).toBe(true);
    r.pulse(feed('alert', at(i)), at(i)); expect(r.alerts).toHaveLength(2);
  });
  it('a worse signal after approval goes back to a person', () => {
    const r = new Reporter(), slump = (f: DualCamFrame[]) => f.map((x) => (x.pose ? { ...x, pose: { ...x.pose, slump_ratio: 0.85 } } : x)); r.pulse(feed('calm', at(0), slump), at(0)); const a = r.alerts[0]!;
    r.decide(a.id, 'approved', { version: a.version, actor: human }, at(0)); r.pulse(feed('alert', at(1)), at(1)); expect(a.state).toBe('awaiting_human_review');
  });
  it('a rejected alert stays quiet for the same signal', () => { const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const a = r.alerts[0]!; r.decide(a.id, 'rejected', { version: a.version, actor: human }, at(0)); r.pulse(feed('alert', at(1)), at(1)); expect(r.alerts).toHaveLength(1); expect(a.state).toBe('rejected'); });
});

describe('B. failures are events, never silence', () => {
  it('a silent camera is reported at once, and does not count as the danger clearing', () => {
    const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const front = (f: DualCamFrame[]) => f.filter((x) => x.camera === 'cam_user_facing');
    const p = r.pulse(feed('calm', at(1), front), at(1)); r.pulse(feed('calm', at(2), front), at(2)); expect(p.heartbeat).toBe('degraded'); expect(p.stages[0]!.status).toBe('degraded');
    expect(r.log.filter((l) => l.kind === 'failure' && l.text.includes('cam_front_facing'))).toHaveLength(1); expect(r.alerts[0]!.updates.some((u) => u.kind === 'signal_cleared')).toBe(false);
    r.pulse(feed('calm', at(3)), at(3)); expect(r.log.some((l) => l.kind === 'status' && /cam_front_facing.*again/.test(l.text))).toBe(true);
  });
  it('a silent agent is declared unsupported and its silent micro-agents are named', () => {
    const r = new Reporter(); r.pulse(feed('calm', at(0)), at(0)); const p = r.pulse(feed('calm', at(1), (f) => f.map(({ speech_lip: _s, ...x }) => x as DualCamFrame)), at(1));
    expect(p.micro.silent).toEqual(['vad_activity', 'distress_energy', 'mouth_roi_energy']); expect(p.unsupportedAgents).toContain('speech_lip_anomaly_agent'); expect(r.log.some((l) => l.kind === 'failure' && /Vaani Sanket.*not assumed safe/.test(l.text))).toBe(true);
  });
  it('no frames at all is a failure, not a calm reading', () => { const r = new Reporter(), p = r.pulse({ source: 'live', place: 'Test', frames: [] }, at(0)); expect(p.severity).toBe('UNKNOWN'); expect(p.stages).toHaveLength(11); expect(r.log.some((l) => l.kind === 'failure')).toBe(true); });
  it('a stop is an alert in itself, and so is a gap', () => {
    const r = new Reporter(); r.pulse(feed('calm', at(0)), at(0)); expect(r.status(at(1)).stopped).toBe(false); r.watchdog(at(4)); r.watchdog(at(5)); expect(r.status(at(4)).stopped).toBe(true);
    expect(r.log.filter((l) => l.kind === 'failure' && /stopped/i.test(l.text))).toHaveLength(1); r.pulse(feed('calm', at(20)), at(20)); expect(r.log.some((l) => l.kind === 'failure' && /gap/i.test(l.text))).toBe(true); expect(r.status(at(20)).stopped).toBe(false);
  });
  it('pause and resume are logged, and the header says paused', () => { const r = new Reporter(); r.pulse(feed('calm', at(0)), at(0)); r.pause(at(1)); expect(r.status(at(9))).toMatchObject({ running: false }); r.resume(at(9)); expect(r.log.filter((l) => l.kind === 'status').map((l) => l.text).join()).toMatch(/paused.*resumed/is); });
});

describe('B. the log', () => {
  it('hashes match the standard library', () => { for (const t of ['', 'abc', 'सुरक्षा', 'x'.repeat(200)]) expect(sha256Hex(t)).toBe(createHash('sha256').update(t).digest('hex')); });
  it('survives a reload, keeps its chain and finds an edit', () => {
    const r = new Reporter(); for (let i = 0; i < 12; i++) r.pulse(samplePulse(i, at(i)), at(i)); const back = Reporter.restore(JSON.parse(JSON.stringify(r.save()))); expect(back.log).toEqual(r.log); expect(back.alerts).toEqual(r.alerts);
    back.pulse(samplePulse(12, at(12)), at(12)); expect(verifyLog(back.log)).toBe(true); const bad = structuredClone(back.log); bad[3]!.text += '!'; expect(verifyLog(bad)).toBe(false);
  });
  it('has a limit, and says how much was dropped', () => { const r = new Reporter({ logLimit: 20 }); for (let i = 0; i < 40; i++) r.pulse(feed('calm', at(i)), at(i)); expect(r.log.length).toBeLessThanOrEqual(20); expect(r.dropped).toBeGreaterThan(0); expect(verifyLog(r.log)).toBe(true); });
  it('the sample feed shows its whole story without a press', () => {
    const r = new Reporter(); for (let i = 0; i < 60; i++) r.pulse(samplePulse(i, at(i)), at(i)); const kinds = new Set(r.alerts.flatMap((a) => a.updates.map((u) => u.kind)));
    for (const k of ['detected', 'escalated', 'de_escalated', 'signal_cleared', 'expired'] as const) expect(kinds.has(k)).toBe(true); expect(r.log.some((l) => l.kind === 'failure' && l.text.includes('cam_front_facing'))).toBe(true); expect(r.alerts).toHaveLength(1);
  });
});

describe('B. an alert is never lowered or cleared by silence', () => {
  const slump = (f: DualCamFrame[]) => f.map((x) => (x.pose ? { ...x, pose: { ...x.pose, slump_ratio: 0.85 } } : x)), noPose = (f: DualCamFrame[]) => f.map(({ pose: _p, ...x }) => x as DualCamFrame);
  it('an agent that goes silent keeps its alert open, even after approval', () => {
    const r = new Reporter(); r.pulse(feed('calm', at(0), slump), at(0)); const a = r.alerts[0]!; r.decide(a.id, 'approved', { version: a.version, actor: human }, at(0));
    for (let i = 1; i < 6; i++) r.pulse(feed('calm', at(i), noPose), at(i)); expect([a.state, a.signal]).toEqual(['approved', 'present']); expect(r.last!.stages[6]!.output).toMatch(/stays open.*cannot be called clear/);
    r.pulse(feed('calm', at(6)), at(6)); expect(a.state).toBe('approved'); r.pulse(feed('calm', at(7)), at(7)); expect(a.state).toBe('resolved');
  });
  it('an agent that goes silent does not lower the severity', () => {
    const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const a = r.alerts[0]!; expect(a.severity).toBe('CRITICAL');
    const only = (f: DualCamFrame[]) => slump(f).map(({ vehicle: _v, perimeter: _p, ...x }) => x as DualCamFrame); r.pulse(feed('calm', at(1), only), at(1)); expect(a.severity).toBe('CRITICAL'); expect(a.updates.some((u) => u.kind === 'de_escalated')).toBe(false);
    r.pulse(feed('calm', at(2), slump), at(2)); expect(a.severity).toBe('ELEVATED');
  });
  it('closing by time while an agent is silent is written down as a failure', () => {
    const r = new Reporter(); r.pulse(feed('calm', at(0), slump), at(0)); for (let i = 1; i < 45; i++) r.pulse(feed('calm', at(i), noPose), at(i));
    expect(r.alerts[0]!.state).toBe('expired'); expect(r.log.some((l) => l.kind === 'failure' && /not read this as all clear/i.test(l.text) && l.ref === r.alerts[0]!.id)).toBe(true);
  });
});

describe('B. a decision covers only what the person saw', () => {
  const slump = (f: DualCamFrame[]) => f.map((x) => (x.pose ? { ...x, pose: { ...x.pose, slump_ratio: 0.85 } } : x));
  it('an approval of the milder alert does not cover the worse one', () => {
    const r = new Reporter(); r.pulse(feed('calm', at(0), slump), at(0)); r.pulse(feed('alert', at(1)), at(1)); const a = r.alerts[0]!; expect(a.severity).toBe('CRITICAL');
    r.decide(a.id, 'approved', { version: a.version, actor: human, severity: 'ELEVATED' }, at(1)); expect(a.reviewedSeverity).toBe('ELEVATED'); r.pulse(feed('alert', at(2)), at(2)); expect(a.state).toBe('awaiting_human_review');
  });
  it('what the server already published is recorded, even if the alert changed meanwhile', () => {
    const r = new Reporter(); r.pulse(feed('alert', at(0)), at(0)); const a = r.alerts[0]!; r.decide(a.id, 'approved', { version: a.version, actor: human }, at(0)); const seen = a.version; r.pulse(feed('calm', at(1), slump), at(1)); expect(a.version).toBeGreaterThan(seen);
    expect(r.publish(a.id, { version: seen, actor: human, confirmed: true }, at(1))).toMatchObject({ ok: false, status: 409 }); expect(r.publish(a.id, { version: seen, actor: human, confirmed: true, done: true }, at(1)).ok).toBe(true); expect(a.state).toBe('published');
  });
});

describe('F. the log stays small', () => {
  it('writes every pulse, and the stages only when something changed or a minute has passed', () => {
    const r = new Reporter(); for (let i = 0; i < 41; i++) r.pulse(feed('calm', at(i)), at(i)); const p = r.log.filter((l) => l.kind === 'pulse'); expect(p).toHaveLength(41);
    expect(p.filter((l) => 'stages' in (l.data as object)).map((l) => l.ref)).toEqual(['pulse-1', 'pulse-21', 'pulse-41']); expect(p[5]!.data).toEqual({ source: 'sample', noChangeSince: 'pulse-1' });
  });
  it('an alert that flips back and forth keeps at most 60 updates, and its first one', () => {
    const r = new Reporter(), slump = (f: DualCamFrame[]) => f.map((x) => (x.pose ? { ...x, pose: { ...x.pose, slump_ratio: 0.85 } } : x)); for (let i = 0; i < 200; i++) r.pulse(i % 2 ? feed('alert', at(i)) : feed('calm', at(i), slump), at(i)); expect(r.alerts[0]!.updates).toHaveLength(60); expect(r.alerts[0]!.updates[0]!.kind).toBe('detected');
  });
});
