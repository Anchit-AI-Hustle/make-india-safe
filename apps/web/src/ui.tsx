import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Severity } from '@mis/engine/contract';
import { api, ApiError, type Me, type Org, type State } from './api.ts';

const T = { timeZone: 'Asia/Kolkata' } as const;
export const when = (t: number) => new Date(t).toLocaleString('en-IN', { ...T, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export function ago(t: number) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : when(t); }
export const span = (ms: number | null) => (ms === null ? 'No data yet' : ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60000))} min` : `${(ms / 3_600_000).toFixed(1)} h`);
export const STATE: Record<State, string> = { new: 'To check', verified: 'Verified', dismissed: 'Dismissed', assigned: 'Assigned', acknowledged: 'Accepted', on_scene: 'On scene', resolved: 'Resolved' };
export const SEVERITY: Record<Severity, string> = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
export const ORIGIN = { analysis: 'Video analysis', camera: 'Live camera', public: 'Public report', manual: 'Entered by hand' };
export const HELPLINES = [['112', 'All emergencies'], ['100', 'Police'], ['101', 'Fire'], ['108', 'Ambulance'], ['1098', 'Child helpline'], ['1930', 'Cyber crime']] as const;

export const Sev = ({ of }: { of: Severity }) => <span className={`tag sev-${of}`}>{SEVERITY[of]}</span>;
export const St = ({ of }: { of: State }) => <span className={`tag st-${of}`}>{STATE[of]}</span>;
export const TestTag = () => <span className="tag test">Test footage</span>;

/** Loads something, keeps the last good answer while refreshing, and can refresh on a timer while the page is visible. */
export function useLoad<X>(load: () => Promise<X>, deps: unknown[], every = 0) {
  const [data, setData] = useState<X | null>(null), [error, setError] = useState<string | null>(null), turn = useRef(0);
  const reload = useCallback(async () => { const n = ++turn.current; try { const d = await load(); if (n === turn.current) { setData(d); setError(null); } } catch (e) { if (n === turn.current) setError((e as Error).message); } }, deps);
  useEffect(() => { setData(null); void reload(); return () => { turn.current++; }; }, [reload]);
  useEffect(() => { if (!every) return; const t = setInterval(() => { if (!document.hidden) void reload(); }, every); return () => clearInterval(t); }, [reload, every]);
  return { data, error, reload };
}
export function Loaded<X>({ of, children, empty }: { of: { data: X | null; error: string | null; reload(): void }; children: (d: X) => ReactNode; empty?: ReactNode }) {
  if (of.data === null) return of.error ? <div className="note bad" role="alert"><p>{of.error}</p><button className="btn" onClick={() => of.reload()}>Try again</button></div> : <p className="loading" role="status">Loading</p>;
  return <>{of.error && <p className="note warn" role="status">Showing the last update. {of.error}</p>}{Array.isArray(of.data) && !of.data.length && empty ? empty : children(of.data)}</>;
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h3>{title}</h3>{children}</div>;

export function Page({ title, lead, actions, children }: { title: string; lead?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} | Make India Safe`; }, [title]);
  return <><header className="page-head"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div>{actions && <div className="row">{actions}</div>}</header>{children}</>;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: (p: { id: string; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId(); return <div className="field"><label htmlFor={id}>{label}</label>{hint && <p className="hint" id={`${id}h`}>{hint}</p>}{children({ id, ...(hint ? { 'aria-describedby': `${id}h` } : {}) })}</div>;
}
/** A form that shows one clear error, cannot be sent twice, and hands its fields over by name. */
export function Form({ onSend, submit, children, danger, className = '' }: { onSend: (f: Record<string, string>, form: HTMLFormElement) => Promise<unknown>; submit: string; children: ReactNode; danger?: boolean; className?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const go = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (busy) return; const form = e.currentTarget; setBusy(true); setError(null);
    try { await onSend(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)])), form); }
    catch (x) { const f = x instanceof ApiError ? x.fields[0] : undefined; setError(f ? `${(x as Error).message} Check "${f.field}".` : (x as Error).message); } finally { setBusy(false); }
  };
  return <form className={`form ${className}`} onSubmit={go}>{children}{error && <p className="note bad" role="alert">{error}</p>}<div><button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy}>{busy ? 'Working' : submit}</button></div></form>;
}
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}><header className="row between"><h2>{title}</h2><button className="btn small" onClick={onClose}>Close</button></header>{children}</dialog>;
}
export const Switch = ({ on, label, hint, onChange, disabled }: { on: boolean; label: string; hint?: string; onChange: (v: boolean) => void; disabled?: boolean }) => <label className="switch"><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span><strong>{label}</strong>{hint && <small>{hint}</small>}</span></label>;
export const Mark = () => <svg className="mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></svg>;

export function OrgField({ me }: { me: Me }) {
  const orgs = useLoad(() => api.get<Org[]>('/organisations'), []); if (me.user.role !== 'admin') return null;
  return <Field label="Organisation">{(a) => <select {...a} name="orgId" required defaultValue=""><option value="" disabled>{orgs.data && !orgs.data.length ? 'Add an organisation first, under People' : 'Choose one'}</option>{orgs.data?.filter((o) => o.active).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</Field>;
}
