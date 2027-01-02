/** Every action an agent asks for, from any page. With a signed-in person the server keeps them. Without one they are practice, kept in this browser. */
import { useSyncExternalStore } from 'react';
import { advance, AGENTS, propose, WORKFLOWS, type ActionResult, type Propose, type SafetyAction, type Step } from '@mis/engine/safety';
import { api, ApiError } from './api.ts';
import { reporting } from './reporting.ts';

const KEY = 'mis_actions_v1';
export type Kept = SafetyAction & { on: 'server' | 'device' };
let list: Kept[] = []; try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(v)) list = v as Kept[]; } catch { /* start empty */ }
const watching = new Set<() => void>();
const you = () => ({ kind: 'human' as const, id: 'You', role: 'operator', verified: false });
function keep(a: SafetyAction, on: Kept['on'], isNew: boolean) {
  const k: Kept = { ...a, on }; if (a.cls === 'READ') return k; list = [k, ...list.filter((x) => x.id !== a.id)].slice(0, 30); try { localStorage.setItem(KEY, JSON.stringify(list.filter((x) => x.on === 'device'))); } catch { /* kept until the page closes */ }
  reporting.note(a.history.at(-1)!.by === a.agent ? 'update' : 'decision', `${isNew ? 'Asked for' : 'Action'}: ${a.capability.replaceAll('_', ' ')}. Now ${a.state.replaceAll('_', ' ')}.${on === 'device' ? ' Practice, on this device only.' : ''}`, a.id); watching.forEach((f) => f()); return k;
}
const failed = (e: unknown): ActionResult => ({ ok: false, status: (e instanceof ApiError ? e.status : 409) as 409, reason: (e as Error).message });
export const actions = {
  /** `practice` is for made-up input. It stays on this device, whoever is signed in. */
  async ask(p: Propose, practice = false): Promise<ActionResult> {
    if (!practice && await reporting.signedIn()) try { const a = await api.post<SafetyAction>('/actions', p); keep(a, 'server', true); return { ok: true, action: a }; } catch (e) { return failed(e); }
    const r = propose(p, you(), Date.now()); if (!r.ok) return r; const old = list.find((x) => x.id === r.action.id);
    if (old) return old.argsHash === r.action.argsHash && old.capability === r.action.capability && old.agent === r.action.agent ? { ok: true, action: old } : { ok: false, status: 409, reason: 'This key was already used for a different request.' }; keep(r.action, 'device', true); return r;
  },
  async step(id: string, s: Step): Promise<ActionResult> {
    const old = list.find((x) => x.id === id); if (!old) return { ok: false, status: 404, reason: 'This action does not exist.' };
    if (old.on === 'server') try { const a = await api.post<SafetyAction>(`/actions/${id}/step`, s); keep(a, 'server', false); return { ok: true, action: a }; } catch (e) { return failed(e); }
    const r = advance(old, s, you(), Date.now()); if (r.ok) keep(r.action, 'device', false); return r;
  },
};
export const useActions = () => useSyncExternalStore((f) => { watching.add(f); return () => watching.delete(f); }, () => list);

/** What site-actions.js may reach. An agent can look and ask. There is no way to approve, submit or publish from here. */
(globalThis as Record<string, unknown>)['MIS_NETWORK'] = {
  status: () => reporting.summary(),
  agents: () => AGENTS,
  workflow: (id: string) => { const w = WORKFLOWS.find((x) => x.id === id); return w ? { ok: true, name: w.name, sample: w.sample, madeUp: true, ...w.run(w.sample, Date.now()) } : { ok: false, reason: 'There is no such workflow.' }; },
  propose: async (p: Propose) => { const r = await actions.ask(p); return r.ok ? { ok: true, id: r.action.id, class: r.action.cls, state: r.action.state, version: r.action.version, result: r.action.result, note: r.action.cls === 'IRREVERSIBLE' ? 'Nothing has happened yet. A person has to decide on the Six Workflows page.' : 'Checked and recorded.' } : { ok: false, status: r.status, reason: r.reason }; },
};
