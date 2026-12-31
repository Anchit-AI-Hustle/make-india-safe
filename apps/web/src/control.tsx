import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { FloatingAgentWidget } from './agent.tsx';
import { api, type Camera, type Category, type Incident, type Me, type Org, type Role } from './api.ts';
import { CORRIDOR_NODES, GodsEyeConsole, haversineKm, StreetView360Card, type TargetLock } from './godsEye.tsx';
import { PinMap, PlacePicker, type Pin } from './map.tsx';
import { ago, Dialog, Empty, Field, Form, Loaded, Mark, Page, Sev, span, St, TestTag, useLoad, when } from './ui.tsx';

export const useMe = () => useOutletContext<{ me: Me; refresh: () => Promise<void> }>();
export const DESK: Role[] = ['admin', 'supervisor', 'operator'], LEAD: Role[] = ['admin', 'supervisor'];
const ALL: Role[] = [...DESK, 'responder', 'auditor'], SEE: Role[] = [...DESK, 'auditor'];
const MENU: { to: string; label: string; roles: Role[] }[] = [
  { to: '/control', label: 'Overview', roles: ALL }, { to: '/control/incidents', label: 'Incidents', roles: ALL }, { to: '/control/analyse', label: 'Analyse video', roles: DESK }, { to: '/control/behavior-ai', label: 'Behavior AI', roles: DESK }, { to: '/control/map', label: 'Map', roles: SEE },
  { to: '/control/cameras', label: 'Cameras', roles: SEE }, { to: '/control/publish', label: 'Public site', roles: SEE }, { to: '/control/people', label: 'People', roles: SEE }, { to: '/control/records', label: 'Records', roles: ['admin', 'supervisor', 'auditor'] }, { to: '/control/settings', label: 'Settings', roles: ALL },
];
const ROLE: Record<Role, string> = { admin: 'Administrator', supervisor: 'Supervisor', operator: 'Operator', responder: 'Responder', auditor: 'Auditor' };
export const roleName = (r: Role) => ROLE[r];

export function ControlLayout({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  const [more, setMore] = useState(false), [bell, setBell] = useState(false), at = useLocation(), items = MENU.filter((m) => m.roles.includes(me.user.role));
  useEffect(() => { setMore(false); }, [at.pathname]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void refresh(); }, 20_000); return () => clearInterval(t); }, [refresh]);
  const link = (m: (typeof MENU)[number]) => <NavLink key={m.to} to={m.to} end={m.to === '/control'}>{m.label}</NavLink>;
  return <div className="desk">
    <a className="skip" href="#main">Skip to the main content</a>
    <header className="top"><Link to="/control" className="brand"><Mark /><span>Make India Safe<small>Control room</small></span></Link>
      <div className="row"><button className="btn" onClick={() => setBell(true)}>Alerts{me.unread > 0 && <span className="count">{me.unread}<span className="sr"> unread</span></span>}</button><span className="who">{me.user.name}<small>{ROLE[me.user.role]}{me.organisation && `, ${me.organisation.name}`}</small></span></div></header>
    <div className="shell"><nav className="rail" aria-label="Control room">{items.map(link)}<Link to="/">View public site</Link></nav><main id="main" tabIndex={-1}><Outlet context={{ me, refresh }} /></main></div>
    <nav className="tabs" aria-label="Control room, short menu">{items.slice(0, items.length > 5 ? 4 : 5).map(link)}{items.length > 5 && <button aria-expanded={more} onClick={() => setMore(true)}>More</button>}</nav>
    {more && <Dialog title="Menu" onClose={() => setMore(false)}><nav className="menu" aria-label="All pages">{items.map(link)}<Link to="/">View public site</Link></nav></Dialog>}
    {bell && <Alerts onClose={() => { setBell(false); void refresh(); }} />}
    <FloatingAgentWidget />
  </div>;
}
function Alerts({ onClose }: { onClose: () => void }) {
  const list = useLoad(() => api.get<{ id: number; incidentId: string | null; at: number; text: string; readAt: number | null }[]>('/alerts'), []), go = useNavigate();
  useEffect(() => { if (list.data?.some((a) => !a.readAt)) void api.post('/alerts/read').catch(() => {}); }, [list.data]);
  return <Dialog title="Alerts" onClose={onClose}><Loaded of={list} empty={<Empty title="No alerts" />}>{(a) => <ul className="lines">{a.map((x) => <li key={x.id} className={x.readAt ? '' : 'unread'}><button className="linkish" onClick={() => { if (x.incidentId) { onClose(); go(`/control/incidents/${x.incidentId}`); } }}>{x.text}</button><small>{ago(x.at)}</small></li>)}</ul>}</Loaded></Dialog>;
}

interface Overview { toCheck: number; active: number; overdue: number; resolved30d: number; dismissed30d: number; averageCheckMs: number | null; averageCloseMs: number | null; cameras: { total: number; online: number }; urgent: Incident[]; daily: { day: string; n: number }[] }
export function OverviewPage() {
  const { me, refresh } = useMe(), d = useLoad(() => api.get<Overview>('/overview'), [], 15_000), role = me.user.role;
  return <Page title={role === 'responder' ? 'My work' : 'Overview'} lead={me.organisation ? `${me.organisation.name}${me.organisation.area ? `, ${me.organisation.area}` : ''}` : 'All organisations'} actions={role === 'responder' ? <button className={`btn ${me.user.onDuty ? '' : 'primary'}`} onClick={async () => { await api.post('/me/duty', { on: !me.user.onDuty }); await refresh(); }}>{me.user.onDuty ? 'Go off duty' : 'Go on duty'}</button> : undefined}>
    {role === 'admin' && <FirstSteps />}
    <Loaded of={d}>{(o) => <>
      <dl className="figures"><Figure n={o.toCheck} label="Waiting to be checked" to="/control/incidents?state=new" hot={o.toCheck > 0} /><Figure n={o.active} label="Verified and open" to="/control/incidents?state=open" /><Figure n={o.overdue} label="Past their time limit" to="/control/incidents?state=open" hot={o.overdue > 0} />{role !== 'responder' && <Figure n={`${o.cameras.online} of ${o.cameras.total}`} label="Cameras connected" to="/control/cameras" />}</dl>
      <div className="two"><section className="card"><h2>Most urgent</h2>{o.urgent.length ? <IncidentLines items={o.urgent} /> : <Empty title="Nothing is open"><p>{role === 'responder' ? 'Work assigned to you appears here.' : 'Analyse a video or connect a camera to start.'}</p></Empty>}</section>
        <section className="card"><h2>Last 14 days</h2><Bars rows={o.daily} /><dl className="facts"><dt>Average time to check</dt><dd>{span(o.averageCheckMs)}</dd><dt>Average time to close</dt><dd>{span(o.averageCloseMs)}</dd><dt>Resolved in 30 days</dt><dd>{o.resolved30d}</dd><dt>Dismissed in 30 days</dt><dd>{o.dismissed30d}</dd></dl><p className="hint">Test footage is never counted.</p></section></div>
    </>}</Loaded></Page>;
}
const Figure = ({ n, label, to, hot }: { n: number | string; label: string; to: string; hot?: boolean }) => <div className={hot ? 'hot' : ''}><dt>{label}</dt><dd><Link to={to}>{n}</Link></dd></div>;
function Bars({ rows }: { rows: { day: string; n: number }[] }) {
  if (!rows.length) return <p className="hint">No incidents yet.</p>;
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() + 19_800_000 - (13 - i) * 86_400_000).toISOString().slice(0, 10)), of = new Map(rows.map((r) => [r.day, r.n])), max = Math.max(...rows.map((r) => r.n)), w = 280 / 14;
  return <figure className="bars"><svg viewBox="0 0 280 92" role="img" aria-label={`Incidents each day. ${rows.map((r) => `${r.day}: ${r.n}`).join(', ')}`}>{days.map((d, i) => { const n = of.get(d) ?? 0, h = n ? Math.max(3, (n / max) * 70) : 0; return <g key={d}><rect x={i * w + 2} y={74 - h} width={w - 4} height={h} rx="2"><title>{`${d}: ${n}`}</title></rect></g>; })}<line x1="0" x2="280" y1="74.5" y2="74.5" /><text x="0" y="89">{days[0]!.slice(5)}</text><text x="280" y="89" textAnchor="end">Today</text></svg><figcaption className="hint">Highest day: {max}</figcaption></figure>;
}
function FirstSteps() {
  const s = useLoad(async () => { const [o, p, c] = await Promise.all([api.get<Org[]>('/organisations'), api.get<{ role: Role }[]>('/people'), api.get<Camera[]>('/cameras')]); return { orgs: o.length, people: p.length, responders: p.filter((x) => x.role === 'responder').length, cameras: c.length }; }, []);
  if (!s.data) return null; const steps: [boolean, string, string][] = [[s.data.orgs > 0, 'Add your first organisation', '/control/people'], [s.data.responders > 0, 'Invite a responder, so incidents can be assigned', '/control/people'], [s.data.cameras > 0, 'Add a camera you are authorised to use', '/control/cameras']];
  if (steps.every(([ok]) => ok)) return null;
  return <section className="card steps"><h2>Finish setting up</h2><ol>{steps.map(([ok, t, to]) => <li key={t} className={ok ? 'done' : ''}>{ok ? <>{t} <span className="tag st-resolved">Done</span></> : <Link to={to}>{t}</Link>}</li>)}</ol></section>;
}

export const IncidentLines = ({ items }: { items: Incident[] }) => <ul className="incidents">{items.map((i) => <li key={i.id}><Link to={`/control/incidents/${i.id}`}><span className="row"><Sev of={i.severity} /><strong>{i.label}</strong>{!!i.synthetic && <TestTag />}{i.escalation > 0 && !['resolved', 'dismissed'].includes(i.state) && <span className="tag late">Overdue</span>}</span><span>{i.place || 'Place not given'}</span><small><St of={i.state} /> {i.ref}, {ago(i.occurredAt)}{i.assignee && `, ${i.assignee}`}{i.seen > 1 && `, seen ${i.seen} times`}</small></Link></li>)}</ul>;

export function IncidentsPage() {
  const { me } = useMe(), loc = useLocation(), go = useNavigate(), q = useMemo(() => new URLSearchParams(loc.search), [loc.search]), [page, setPage] = useState(0), [add, setAdd] = useState(false);
  const cats = useLoad(() => api.get<Category[]>('/categories'), []), list = useLoad(() => api.get<{ total: number; items: Incident[] }>(`/incidents?${q}&page=${page}`), [q, page], 15_000);
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); if (v) n.set(k, v); else n.delete(k); setPage(0); go({ search: n.toString() }, { replace: true }); };
  const pick = (k: string, label: string, opts: [string, string][]) => <label className="filter">{label}<select value={q.get(k) ?? ''} onChange={(e) => set(k, e.target.value)}><option value="">Any</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return <Page title="Incidents" lead="Each one is an observation until a person verifies it." actions={DESK.includes(me.user.role) && <button className="btn primary" onClick={() => setAdd(true)}>Add by hand</button>}>
    <div className="filters">{pick('state', 'State', [['open', 'All open'], ['new', 'To check'], ['verified', 'Verified'], ['assigned', 'Assigned'], ['acknowledged', 'Accepted'], ['on_scene', 'On scene'], ['closed', 'Closed']])}{pick('severity', 'Severity', [['critical', 'Critical'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']])}{pick('origin', 'Source', [['analysis', 'Video analysis'], ['camera', 'Live camera'], ['public', 'Public report'], ['manual', 'Entered by hand']])}{pick('category', 'Category', (cats.data ?? []).map((c) => [c.id, c.label]))}<form className="filter" role="search" onSubmit={(e) => { e.preventDefault(); set('q', String(new FormData(e.currentTarget).get('q') ?? '')); }}><label>Search<input name="q" type="search" defaultValue={q.get('q') ?? ''} placeholder="Reference, place or words" /></label></form></div>
    <Loaded of={list}>{(d) => d.items.length ? <><p className="hint">{d.total} found</p><IncidentLines items={d.items} />{d.total > 50 && <div className="row"><button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Newer</button><span>Page {page + 1} of {Math.ceil(d.total / 50)}</span><button className="btn" disabled={(page + 1) * 50 >= d.total} onClick={() => setPage(page + 1)}>Older</button></div>}</> : <Empty title="No incidents match">{q.size > 0 ? <button className="btn" onClick={() => go({ search: '' })}>Clear the filters</button> : <p>Incidents come from video analysis, live cameras, public reports, or being added by hand.</p>}</Empty>}</Loaded>
    {add && <AddIncident cats={cats.data ?? []} onClose={() => setAdd(false)} />}
  </Page>;
}
export function OrgField({ me }: { me: Me }) {
  const orgs = useLoad(() => api.get<Org[]>('/organisations'), []); if (me.user.role !== 'admin') return null;
  return <Field label="Organisation">{(a) => <select {...a} name="orgId" required defaultValue=""><option value="" disabled>{orgs.data && !orgs.data.length ? 'Add an organisation first, under People' : 'Choose one'}</option>{orgs.data?.filter((o) => o.active).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</Field>;
}
function AddIncident({ cats, onClose }: { cats: Category[]; onClose: () => void }) {
  const { me } = useMe(), go = useNavigate(), [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  return <Dialog title="Add an incident" onClose={onClose}><Form submit="Add incident" onSend={async (f) => { const r = await api.post<{ id: string }>('/incidents', { ...(f['orgId'] ? { orgId: f['orgId'] } : {}), category: f['category'], severity: f['severity'], summary: f['summary'], place: f['place'], lat: pos?.lat ?? null, lon: pos?.lon ?? null }); go(`/control/incidents/${r.id}`); }}>
    <OrgField me={me} /><Field label="Category">{(a) => <select {...a} name="category" required defaultValue=""><option value="" disabled>Choose one</option>{cats.filter((c) => c.active && c.grp !== 'audio').map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}</Field>
    <Field label="Severity">{(a) => <select {...a} name="severity" defaultValue="medium"><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>}</Field>
    <Field label="What was seen" hint="Describe what happened, not who you think is guilty.">{(a) => <textarea {...a} name="summary" rows={3} minLength={5} maxLength={2000} required />}</Field><Field label="Place">{(a) => <input {...a} name="place" minLength={2} maxLength={160} required />}</Field><PlacePicker value={pos} onChange={setPos} /></Form></Dialog>;
}

export function MapPage() {
  const go = useNavigate(), [view, setView] = useState<'open' | 'hotspots'>('open');
  const [target, setTarget] = useState<TargetLock>({ lat: 28.5417, lon: 77.2387, zoom: 5, label: 'Outer Ring Rd / Greater Kailash-2, New Delhi', heading: 95 });
  const [hasLocked, setHasLocked] = useState(false);
  const [mapStatus, setMapStatus] = useState<string | undefined>(undefined);
  const svRef = useRef<HTMLElement>(null);
  const d = useLoad(async () => { const [i, c, h] = await Promise.all([api.get<{ items: Incident[] }>('/incidents?state=open'), api.get<Camera[]>('/cameras'), api.get<{ lat: number; lon: number; n: number; serious: number; latest: number }[]>('/hotspots?days=90')]); return { i: i.items, c, h }; }, [], 30_000);
  const pins = useMemo<Pin[]>(() => !d.data ? [] : view === 'open' ? [
    ...CORRIDOR_NODES.map((n): Pin => ({ id: `g/${n.id}`, lat: n.lat, lon: n.lon, tone: n.region === 'india' ? 'camera' : 'info', title: `${n.id}: ${n.name}`, text: `${n.city}, ${n.country} (${n.auth})`, size: 6, bearing: n.bearing })),
    ...d.data.c.filter((c) => c.active).map((c): Pin => ({ id: `c/${c.id}`, lat: c.lat, lon: c.lon, tone: c.online ? 'camera' : 'off', title: c.name, text: c.online ? 'Camera, connected' : 'Camera, not connected', size: 7 })),
    ...d.data.i.filter((i) => i.lat !== null).map((i): Pin => ({ id: `i/${i.id}`, lat: i.lat!, lon: i.lon!, tone: i.severity, title: i.label, text: `${i.place}. ${ago(i.occurredAt)}` }))
  ] : d.data.h.map((h, n): Pin => ({ id: `h/${n}`, lat: h.lat, lon: h.lon, tone: h.serious > 1 ? 'critical' : 'medium', title: `${h.n} verified incidents`, text: `${h.serious} high or critical. Latest ${when(h.latest)}`, size: Math.min(26, 8 + h.n * 2) })), [d.data, view]);
  const nearbyPeers = useMemo(() => {
    const all = [
      ...(d.data?.c.filter((c) => c.active).map((c) => ({ lat: c.lat, lon: c.lon })) ?? []),
      ...CORRIDOR_NODES.map((n) => ({ lat: n.lat, lon: n.lon })),
    ];
    return all
      .map((p) => ({ ...p, dist: haversineKm(target.lat, target.lon, p.lat, p.lon) }))
      .filter((p) => p.dist <= 50 && p.dist > 0.02)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3)
      .map(({ lat, lon }) => ({ lat, lon }));
  }, [d.data?.c, target.lat, target.lon]);
  return <Page title="God's Eye Map" lead={view === 'open' ? 'India-first & Global corridor triangulation, real Satellite HD aerials, FoV cones, open incidents, cameras, and side-by-side Real Street View 360.' : 'Places with verified incidents in the last 90 days, grouped to about 500 metres.'} actions={<div className="seg" role="group" aria-label="What to show"><button aria-pressed={view === 'open'} onClick={() => setView('open')}>Open now</button><button aria-pressed={view === 'hotspots'} onClick={() => setView('hotspots')}>Repeat places</button></div>}>
    <Loaded of={d}>{(x) => <>
      <GodsEyeConsole cameras={x.c} target={target} externalStatus={mapStatus} onTargetChange={(t) => { setTarget(t); setHasLocked(true); }} onOpenStreetView={() => svRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })} />
      <div className="ge-split ge-mode-split">
        <PinMap key={view} pins={pins} tall keepIndiaView satelliteDefault focus={hasLocked ? { lat: target.lat, lon: target.lon, zoom: target.zoom, label: target.label, peers: nearbyPeers } : null} onPick={(p) => { setTarget((prev) => ({ ...prev, lat: p.lat, lon: p.lon, zoom: 20, label: `Clicked Street (${p.lat.toFixed(4)}, ${p.lon.toFixed(4)})` })); setMapStatus(`LOCKED (MAP CLICK): ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`); setHasLocked(true); }} label={view === 'open' ? 'Gods Eye map of corridors, incidents and cameras' : 'Map of places with repeated incidents'} {...(view === 'open' ? { onOpen: (id: string) => { const [k, v] = id.split('/'); if (k === 'i') go(`/control/incidents/${v}`); else if (k === 'c') go('/control/cameras'); else if (k === 'g') { const n = CORRIDOR_NODES.find((z) => z.id === v); if (n) { setTarget({ lat: n.lat, lon: n.lon, zoom: 20, label: `${n.id} - ${n.name}`, heading: n.bearing }); setMapStatus(`LOCKED: ${n.id} (${n.city}, ${n.country})`); setHasLocked(true); } } } } : {})} />
        <StreetView360Card cardRef={svRef} target={target} onRotate={(h) => setTarget((prev) => ({ ...prev, heading: h }))} />
      </div>
      <ul className="legend">{view === 'open' ? <><li><i className="dot critical" />Critical</li><li><i className="dot high" />High</li><li><i className="dot medium" />Medium</li><li><i className="dot low" />Low</li><li><i className="dot camera" />Camera / India Corridor</li><li><i className="dot info" />Global Hub</li><li><i className="dot off" />Camera not connected</li></> : <li>A larger circle means more incidents.</li>}</ul>
      {view === 'open' ? <section className="card"><h2>Open incidents</h2>{x.i.length ? <IncidentLines items={x.i} /> : <Empty title="Nothing is open" />}</section> : <section className="card"><h2>Repeat places</h2>{x.h.length ? <ul className="lines">{x.h.slice(0, 20).map((h) => <li key={`${h.lat},${h.lon}`}><span><strong>{h.n}</strong> incidents, {h.serious} high or critical</span><a href={`https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=17/${h.lat}/${h.lon}`} target="_blank" rel="noreferrer">{h.lat}, {h.lon}</a></li>)}</ul> : <Empty title="No verified incidents with a position yet" />}</section>}</>}</Loaded>
  </Page>;
}
