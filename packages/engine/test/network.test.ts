import { describe, expect, it } from 'vitest';
import { AGENTS } from '../src/agents.ts';
import { advance, CAPABILITIES, NEVER, propose, type Propose, type SafetyAction } from '../src/orchestrator.ts';
import { kmBetween, nearMe, onRoute, PLACES } from '../src/personal.ts';
import { WORKFLOWS } from '../src/workflows.ts';

const T = Date.UTC(2027, 0, 2), person = { kind: 'human' as const, id: 'citizen', role: 'public', verified: false }, spoc = { kind: 'human' as const, id: 'spoc', role: 'operator', verified: true }, bot = { kind: 'agent' as const, id: 'public_advisory_agent', role: 'operator', verified: true };
const notice: Propose = { capability: 'publish_advisory', agent: 'public_advisory_agent', key: 'k-000001', args: { title: 'Road blocked', message: 'Keep left and slow down near the flyover.', level: 'caution', area: 'Outer Ring Road' } };
const act = (r: ReturnType<typeof propose>): SafetyAction => { if (!r.ok) throw new Error(r.reason); return r.action; };

describe('C. orchestrator', () => {
  it('runs a READ at once', () => { const a = act(propose({ capability: 'get_helplines', agent: 'emergency_guidance_agent', key: 'k-read-1', args: {} }, null, T)); expect(a.cls).toBe('READ'); expect(a.state).toBe('submitted'); expect(JSON.stringify(a.result)).toContain('112'); });
  it('checks a WRITE before it runs', () => {
    const w = { capability: 'record_hazard', agent: 'civic_and_escalation_agent', key: 'k-write-1' } as const;
    expect(propose({ ...w, args: { category: 'pothole' } }, person, T)).toMatchObject({ ok: false, status: 400 }); expect(propose({ ...w, args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the left lane', lat: 48.8, lon: 2.3 } }, person, T)).toMatchObject({ ok: false, status: 400 });
    expect(propose({ ...w, args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the left lane', lat: 28.52, lon: 77.21, aadhaar: '1' } }, person, T)).toMatchObject({ ok: false, status: 400 });
    expect(propose({ ...w, args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the left lane', lat: 28.52, lon: 77.21 } }, null, T)).toMatchObject({ ok: false, status: 401 });
    expect(act(propose({ ...w, args: { category: 'pothole', place: 'Saket', description: 'Deep hole in the left lane', lat: 28.52, lon: 77.21 } }, person, T)).state).toBe('submitted');
  });
  it('never runs an IRREVERSIBLE action without a person, a role, the right version and a clear yes', () => {
    const a = act(propose(notice, person, T)); expect(a.state).toBe('awaiting_human_review'); expect(a.result).toBeNull();
    expect(advance(a, { type: 'submit', version: a.version, confirmed: true }, spoc, T)).toMatchObject({ ok: false, status: 409 });
    for (const who of [bot, person]) expect(advance(a, { type: 'decide', version: a.version, outcome: 'approved' }, who, T)).toMatchObject({ ok: false, status: 403 });
    expect(advance(a, { type: 'decide', version: 99, outcome: 'approved' }, spoc, T)).toMatchObject({ ok: false, status: 409 });
    const b = act(advance(a, { type: 'decide', version: a.version, outcome: 'approved' }, spoc, T)); expect(b.state).toBe('approved'); expect(b.result).toBeNull();
    expect(advance(b, { type: 'submit', version: b.version, confirmed: false }, spoc, T)).toMatchObject({ ok: false, status: 428 });
    const c = act(advance(b, { type: 'submit', version: b.version, confirmed: true }, spoc, T)); expect(c.state).toBe('submitted'); expect(c.receipt).toBeNull();
    expect(c.history.map((h) => h.state)).toEqual(['proposed', 'awaiting_human_review', 'approved', 'submitted']);
  });
  it('is only acknowledged with an outside receipt', () => {
    let a = act(propose(notice, person, T)); a = act(advance(a, { type: 'decide', version: a.version, outcome: 'approved' }, spoc, T)); a = act(advance(a, { type: 'submit', version: a.version, confirmed: true }, spoc, T));
    expect(advance(a, { type: 'acknowledge', version: a.version, from: '', reference: '' }, spoc, T)).toMatchObject({ ok: false, status: 400 }); expect(act(advance(a, { type: 'acknowledge', version: a.version, from: 'Traffic police desk', reference: 'TP/12' }, spoc, T)).state).toBe('acknowledged');
  });
  it('asks the person concerned first when consent is needed, and stops at no', () => {
    const p: Propose = { capability: 'share_case_with_responder', agent: 'womens_safety_agent', key: 'k-share-1', args: { summary: 'Wants a call back', shareLocation: false } }, a = act(propose(p, person, T)); expect(a.state).toBe('awaiting_consent');
    expect(advance(a, { type: 'decide', version: a.version, outcome: 'approved' }, spoc, T).ok).toBe(false); expect(advance(a, { type: 'consent', version: a.version, given: true }, spoc, T)).toMatchObject({ ok: false, status: 403 });
    expect(act(advance(a, { type: 'consent', version: a.version, given: true }, person, T)).state).toBe('awaiting_human_review'); expect(act(advance(a, { type: 'consent', version: a.version, given: false }, person, T)).state).toBe('rejected');
  });
  it('fails honestly when nobody is connected to receive it', () => {
    let a = act(propose({ capability: 'refer_to_authority', agent: 'civic_and_escalation_agent', key: 'k-refer-1', args: { authority: 'Municipal body', summary: 'Open manhole near the school gate' } }, person, T)); a = act(advance(a, { type: 'decide', version: a.version, outcome: 'approved' }, spoc, T)); a = act(advance(a, { type: 'submit', version: a.version, confirmed: true }, spoc, T));
    expect(a.state).toBe('failed'); expect(JSON.stringify(a.result)).toMatch(/nothing was sent/i);
  });
  it('refuses what is never allowed, what is unknown, and an agent outside its permissions', () => { for (const capability of NEVER) expect(propose({ ...notice, capability }, spoc, T)).toMatchObject({ ok: false, status: 403 }); expect(propose({ ...notice, capability: 'nope' }, spoc, T)).toMatchObject({ ok: false, status: 404 }); expect(propose({ ...notice, agent: 'evidence_integrity_agent' }, spoc, T)).toMatchObject({ ok: false, status: 403 }); });
});

describe('ten agents', () => {
  it('each has a full contract, and only real capabilities and real delegates', () => {
    expect(AGENTS).toHaveLength(10); const ids = AGENTS.map((a) => a.id); expect(new Set(ids).size).toBe(10);
    for (const a of AGENTS) { for (const k of ['name', 'purpose', 'onFailure', 'provenance', 'uncertainty', 'audit'] as const) expect(a[k].length, `${a.id} ${k}`).toBeGreaterThan(10); expect(a.input.additionalProperties).toBe(false); expect(a.output.additionalProperties).toBe(false); for (const d of a.delegatesTo) expect(ids).toContain(d); for (const c of a.capabilities) expect(CAPABILITIES[c]?.agents, `${a.id} ${c}`).toContain(a.id); }
    for (const [n, c] of Object.entries(CAPABILITIES)) for (const g of c.agents) expect(AGENTS.find((a) => a.id === g)?.capabilities, `${n} ${g}`).toContain(n);
  });
});

describe('C. six workflows on their own sample', () => {
  it('there are six', () => expect(WORKFLOWS.map((w) => w.id)).toEqual(['sakhi', 'sadak', 'agni', 'parivar', 'jan', 'nagrik']));
  for (const w of WORKFLOWS) it(`${w.id}: labelled stages, a gated action, nothing forbidden`, () => {
    const r = w.run(w.sample as never, T); expect(r.steps.length).toBeGreaterThanOrEqual(5); expect(r.steps.every((s) => s.text.length > 10 && AGENTS.some((a) => a.id === s.agent))).toBe(true);
    for (const b of ['observed', 'inference', 'recommendation']) expect(r.steps.some((s) => s.basis === b), b).toBe(true); expect(r.helplines.length).toBeGreaterThan(0);
    const a = act(propose({ ...r.action!, key: `wf-${w.id}-0001` }, person, T)); expect(a.cls).toBe('IRREVERSIBLE'); expect(['awaiting_consent', 'awaiting_human_review']).toContain(a.state); expect(NEVER).not.toContain(a.capability); expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
  });
  const run = (id: string, over: object) => { const w = WORKFLOWS.find((x) => x.id === id)!; return w.run({ ...(w.sample as object), ...over } as never, T); };
  it('sadak: the sample is CRITICAL and corroborated by the engine, not by a script', () => { const t = run('sadak', {}).steps.map((s) => s.text).join(' '); expect(t).toMatch(/CRITICAL/); expect(t).toMatch(/Sadak Sathi 0\.92/); });
  it('agni: one signal alone never leads to evacuation advice', () => { const r = run('agni', { smokeScore: 0.9, airTemperatureC: 30, citizenReports: 0 }); expect(r.action).toBeNull(); expect(r.steps.map((s) => s.text).join(' ')).toMatch(/do not evacuate on this alone/i); });
  it('sakhi: without consent nothing is shared, and the numbers are still shown', () => { const r = run('sakhi', { mayShare: false }); expect(r.action).toBeNull(); expect(r.helplines).toContain('181'); });
  it('parivar: location stays out unless it was agreed', () => { expect(run('parivar', { mayShareLocation: false }).action!.args['shareLocation']).toBe(false); });
  it('jan: a calm crowd needs nothing', () => expect(run('jan', { densityPerM2: 0.8, divergence: 0.1 }).action).toBeNull());
  it('nagrik: a place outside India is refused', () => { const r = run('nagrik', { lat: 48.8, lon: 2.3 }); expect(r.action).toBeNull(); expect(r.steps.map((s) => s.text).join(' ')).toMatch(/outside India/); });
});

describe('D. near me and my route', () => {
  const gk = PLACES.find((p) => p.id === 'gk2')!, cyber = PLACES.find((p) => p.id === 'cyber-city')!, s = (n: number) => n * 1000;
  it('measures distance', () => expect(kmBetween({ lat: 28.6139, lon: 77.209 }, { lat: 19.076, lon: 72.8777 })).toBeCloseTo(1148, -1));
  it('reports a made-up accident near the person with a distance and what to do, then says it is over', () => {
    expect(nearMe(gk, 5, s(0))).toEqual([]); const a = nearMe(gk, 5, s(6))[0]!; expect(a.km).toBeGreaterThan(0); expect(a.km).toBeLessThan(5); expect(a).toMatchObject({ severity: 'ELEVATED', resolved: false }); expect(a.todo.length).toBeGreaterThan(5); expect(a.avoid.length).toBeGreaterThan(5);
    const z = nearMe(gk, 5, s(60)).find((x) => x.id === a.id)!; expect(z.resolved).toBe(true); expect(nearMe({ lat: 19.07, lon: 72.87 }, 5, s(6))).toEqual([]);
  });
  it('covers congestion, accident, closure, delay and another way on the saved route, then clears', () => {
    const kinds = new Set<string>(); let most = 0; for (let i = 0; i < 90; i++) { const r = onRoute(gk, cyber, '09:00', s(i)); r.items.forEach((x) => kinds.add(x.kind)); most = Math.max(most, r.delayMin); if (r.delayMin) { expect(r.alternate).toBeTruthy(); expect(r.leaveBy < '09:00').toBe(true); } }
    expect([...kinds].sort()).toEqual(['accident', 'closure', 'congestion']); expect(most).toBeGreaterThan(10); expect(onRoute(gk, cyber, '09:00', s(120)).delayMin).toBe(0);
  });
  it('has nothing to say about a route the sample does not cover', () => { const a = PLACES.find((p) => p.id === 'bkc')!, b = PLACES.find((p) => p.id === 'andheri')!; expect(onRoute(a, b, '09:00', s(20)).items).toEqual([]); });
  it('leaves before midnight the day before when it has to', () => expect(onRoute(gk, cyber, '00:05', s(20)).leaveBy).toMatch(/^23:/));
});
