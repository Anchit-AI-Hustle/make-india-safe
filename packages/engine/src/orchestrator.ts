/**
 * The one set of rules for every action an agent can ask for. The website and the server both use it.
 *
 * READ runs at once. WRITE is checked, and then runs. IRREVERSIBLE waits for a person with a control room role, and then for a
 * clear yes. "submitted" means it was carried out inside this platform. "acknowledged" needs a receipt from outside it.
 */
import type { AgentName } from './agents.ts';
import type { Actor } from './reporting.ts';
import { inIndia } from './personal.ts';
import { sha256Hex } from './hash.ts';

export type ActionClass = 'READ' | 'WRITE' | 'IRREVERSIBLE';
export type ActionState = 'proposed' | 'awaiting_consent' | 'awaiting_human_review' | 'approved' | 'submitted' | 'acknowledged' | 'rejected' | 'failed';
type Field = { type: 'text'; min: number; max: number } | { type: 'choice'; of: string[] } | { type: 'yesno' } | { type: 'lat' | 'lon' };
type Args = Record<string, unknown>;
export interface Capability { cls: ActionClass; about: string; agents: AgentName[]; consent?: true; fields: Record<string, Field>; run: (args: Args) => { ok: boolean; [k: string]: unknown } }
export const HELPLINES = { '112': 'All emergencies', '100': 'Police', '101': 'Fire', '108': 'Ambulance', '181': "Women's helpline", '1098': 'Child helpline', '1033': 'National highways', '1930': 'Cyber crime', '14567': 'Elder line' } as const;
/** No role, agent or approval can turn these on. */
export const NEVER = ['identify_person', 'match_face', 'track_person', 'issue_fine', 'accuse_person', 'dispatch_police', 'call_112', 'broadcast_unverified'] as const;
const t = (min: number, max: number): Field => ({ type: 'text', min, max });

export const CAPABILITIES: Record<string, Capability> = {
  get_helplines: { cls: 'READ', about: 'Lists the emergency numbers for India.', agents: ['make_india_safe_coordinator', 'emergency_guidance_agent'], fields: {}, run: () => ({ ok: true, helplines: HELPLINES }) },
  check_location: { cls: 'READ', about: 'Checks that a point is inside India, and rounds it to about 1 km.', agents: ['location_and_routing_agent'], fields: { lat: { type: 'lat' }, lon: { type: 'lon' } }, run: (a) => ({ ok: true, inIndia: true, lat: a['lat'], lon: a['lon'] }) },
  seal_evidence: { cls: 'READ', about: 'Gives the SHA-256 of a text. It shows a later change, and proves nothing about whether the text is true.', agents: ['evidence_integrity_agent'], fields: { text: t(1, 4000) }, run: (a) => ({ ok: true, sha256: sha256Hex(String(a['text'])), proves: 'Integrity only' }) },
  prepare_call_brief: { cls: 'WRITE', about: 'Writes what to say on a call. A person makes the call.', agents: ['emergency_guidance_agent', 'road_and_fire_agent', 'dual_cam_triage_agent'], fields: { number: { type: 'choice', of: Object.keys(HELPLINES) }, place: t(2, 160), situation: t(5, 400) }, run: (a) => ({ ok: true, say: `I am calling about ${String(a['situation'])} The place is ${String(a['place'])}.`, dial: a['number'], note: 'Nobody has been called. Please make the call yourself.' }) },
  record_hazard: { cls: 'WRITE', about: 'Records a hazard a person reported. The point is rounded to about 1 km, so the place has to be described in words.', agents: ['civic_and_escalation_agent'], fields: { category: { type: 'choice', of: ['pothole', 'open_manhole', 'fallen_wire', 'flooding', 'broken_light', 'other'] }, place: t(2, 160), description: t(10, 600), lat: { type: 'lat' }, lon: { type: 'lon' } }, run: () => ({ ok: true, note: 'Recorded inside this platform. No authority has been told.' }) },
  record_checkin: { cls: 'WRITE', about: 'Records a welfare check-in the person chose to make.', agents: ['family_and_elderly_agent'], consent: true, fields: { label: t(2, 60), status: { type: 'choice', of: ['safe', 'needs_a_call', 'needs_urgent_help'] } }, run: () => ({ ok: true, note: 'Check-in recorded. Nobody has been contacted.' }) },
  share_case_with_responder: { cls: 'IRREVERSIBLE', about: 'Shares a case with the control room, after the person agrees and a human reviews it.', agents: ['womens_safety_agent', 'family_and_elderly_agent'], consent: true, fields: { summary: t(5, 400), shareLocation: { type: 'yesno' } }, run: (a) => ({ ok: true, note: `Shared inside this platform${a['shareLocation'] ? ', with the place' : ', without the place'}. No outside service was contacted.` }) },
  publish_advisory: { cls: 'IRREVERSIBLE', about: 'Hands over a public notice after a human approves it.', agents: ['public_advisory_agent'], fields: { title: t(4, 120), message: t(10, 600), level: { type: 'choice', of: ['info', 'caution', 'danger'] }, area: t(2, 120) }, run: () => ({ ok: true, note: 'Notice approved. It is not public until an administrator publishes it in the control room.' }) },
  refer_to_authority: { cls: 'IRREVERSIBLE', about: 'Refers a hazard to an authority, if one is connected.', agents: ['civic_and_escalation_agent'], fields: { authority: t(2, 120), summary: t(10, 600) }, run: () => ({ ok: false, note: 'No authority is connected to this platform, so nothing was sent. Please report it to them yourself.' }) },
};

export interface SafetyAction { id: string; key: string; capability: string; cls: ActionClass; agent: string; args: Args; argsHash: string; owner: string; state: ActionState; version: number; decision: { by: string; outcome: 'approved' | 'rejected'; note: string } | null; result: { ok: boolean; [k: string]: unknown } | null; receipt: { from: string; reference: string } | null; history: { state: ActionState; at: number; by: string }[] }
export interface Propose { capability: string; agent: string; key: string; args: Args }
export type Step = { type: 'consent'; version: number; given: boolean } | { type: 'decide'; version: number; outcome: 'approved' | 'rejected'; note?: string } | { type: 'submit'; version: number; confirmed: boolean } | { type: 'acknowledge'; version: number; from: string; reference: string };
export type ActionResult = { ok: true; action: SafetyAction } | { ok: false; status: 400 | 401 | 403 | 404 | 409 | 428; reason: string };
const no = (status: 400 | 401 | 403 | 404 | 409 | 428, reason: string): ActionResult => ({ ok: false, status, reason });
const REVIEWERS = ['admin', 'supervisor', 'operator'];
export const argsHash = (args: Args) => sha256Hex(JSON.stringify(Object.entries(args).sort(([a], [b]) => (a < b ? -1 : 1))));

function wrong(fields: Record<string, Field>, args: Args): string | null {
  for (const k of Object.keys(args)) if (!Object.hasOwn(fields, k)) return `"${k}" is not something this action takes.`;
  for (const [k, f] of Object.entries(fields)) {
    const v = args[k]; if (v === undefined) return `"${k}" is missing.`;
    if (f.type === 'text' && (typeof v !== 'string' || v.trim().length < f.min || v.length > f.max)) return `"${k}" must be ${f.min} to ${f.max} characters.`;
    if (f.type === 'choice' && !f.of.includes(v as string)) return `"${k}" must be one of ${f.of.join(', ')}.`; if (f.type === 'yesno' && typeof v !== 'boolean') return `"${k}" must be yes or no.`; if ((f.type === 'lat' || f.type === 'lon') && !Number.isFinite(v)) return `"${k}" must be a number.`;
  }
  return 'lat' in fields && !inIndia({ lat: Number(args['lat']), lon: Number(args['lon']) }) ? 'This place is outside India, and this service is for India only.' : null;
}
const move = (a: SafetyAction, state: ActionState, at: number, by: string, more: Partial<SafetyAction> = {}): SafetyAction => ({ ...a, ...more, state, version: a.version + 1, history: [...a.history, { state, at, by }] });
/** Exact points are rounded before anything is stored, hashed or sent. */
const coarse = (fields: Record<string, Field>, args: Args): Args => Object.fromEntries(Object.entries(args).map(([k, v]) => [k, fields[k]!.type === 'lat' || fields[k]!.type === 'lon' ? Math.round(Number(v) * 100) / 100 : v]));
const carryOut = (a: SafetyAction, at: number, by: string) => { const result = CAPABILITIES[a.capability]!.run(a.args); return move(a, result.ok ? 'submitted' : 'failed', at, by, { result }); };

export function propose(p: Propose, actor: Actor | null, at: number): ActionResult {
  if ((NEVER as readonly string[]).includes(p.capability)) return no(403, 'This platform never does that, whoever asks.');
  const c = Object.hasOwn(CAPABILITIES, p.capability) ? CAPABILITIES[p.capability]! : null; if (!c) return no(404, 'There is no such action.');
  if (!(c.agents as string[]).includes(p.agent)) return no(403, 'This agent is not allowed to ask for that.'); if (!/^[\w-]{6,80}$/.test(p.key)) return no(400, 'The request needs its own key, so that it cannot run twice.');
  const bad = wrong(c.fields, p.args); if (bad) return no(400, bad); if (c.cls !== 'READ' && !actor) return no(401, 'Sign in to continue.');
  const by = actor?.id ?? 'anyone', args = coarse(c.fields, p.args), a: SafetyAction = { id: `ACT-${sha256Hex(`${by}:${p.key}`).slice(0, 12).toUpperCase()}`, key: p.key, capability: p.capability, cls: c.cls, agent: p.agent, args, argsHash: argsHash(args), owner: by, state: 'proposed', version: 1, decision: null, result: null, receipt: null, history: [{ state: 'proposed', at, by: p.agent }] };
  return { ok: true, action: c.consent ? move(a, 'awaiting_consent', at, p.agent) : c.cls === 'IRREVERSIBLE' ? move(a, 'awaiting_human_review', at, p.agent) : carryOut(a, at, p.agent) };
}
export function advance(a: SafetyAction, s: Step, actor: Actor | null, at: number): ActionResult {
  if (!actor) return no(401, 'Sign in to continue.'); if (actor.kind !== 'human') return no(403, 'Only a person can do this.'); const reviewer = REVIEWERS.includes(actor.role);
  if (s.type === 'consent' ? actor.id !== a.owner : !reviewer) return no(403, s.type === 'consent' ? 'Only the person concerned can agree to this.' : 'Your role does not allow this.');
  const needs: Record<Step['type'], ActionState> = { consent: 'awaiting_consent', decide: 'awaiting_human_review', submit: 'approved', acknowledge: 'submitted' };
  if (a.state !== needs[s.type]) return no(409, `This action is ${a.state.replaceAll('_', ' ')}, so that step is not possible now.`); if (a.version !== s.version) return no(409, 'This action changed while you were looking at it. Read it again.');
  if (s.type === 'consent') return { ok: true, action: !s.given ? move(a, 'rejected', at, actor.id) : a.cls === 'IRREVERSIBLE' ? move(a, 'awaiting_human_review', at, actor.id) : carryOut(a, at, actor.id) };
  if (s.type === 'decide') return { ok: true, action: move(a, s.outcome, at, actor.id, { decision: { by: actor.id, outcome: s.outcome, note: s.note ?? '' } }) };
  if (s.type === 'submit') return s.confirmed ? { ok: true, action: carryOut(a, at, actor.id) } : no(428, 'This cannot be undone, so it needs a clear yes.');
  return s.from.trim() && s.reference.trim() ? { ok: true, action: move(a, 'acknowledged', at, actor.id, { receipt: { from: s.from, reference: s.reference } }) } : no(400, 'Enter who confirmed it and their reference number.');
}
