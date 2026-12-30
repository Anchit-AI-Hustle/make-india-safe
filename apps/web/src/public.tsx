import { useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useOutletContext } from 'react-router';
import { api, type PublicData } from './api.ts';
import { CORRIDOR_NODES, GodsEyeConsole, haversineKm, StreetView360Card, type TargetLock } from './godsEye.tsx';
import { PinMap, PlacePicker, type Pin } from './map.tsx';
import { ago, Empty, Field, Form, HELPLINES, Loaded, Mark, Page, useLoad, when } from './ui.tsx';

const LEVEL = { danger: 'Danger', caution: 'Take care', info: 'For information' };
const GUIDES = [
  { title: 'Fire or smoke', steps: ['Leave straight away. Stay low, where the air is clearer.', 'Use the stairs, never the lift.', 'Call 101 or 112 once you are outside.', 'Do not go back in.'] },
  { title: 'Road crash', steps: ['Move to a safe place and switch on hazard lights.', 'Call 112 or 108. Give the road name and the nearest kilometre stone or landmark.', 'Do not move a badly hurt person unless fire or traffic puts them in danger.', 'The law protects people who stop to help.'] },
  { title: 'Flooded road', steps: ['Do not walk or drive through moving water.', 'Go to higher ground.', 'Stay away from fallen wires and electric poles.'] },
  { title: 'Earthquake', steps: ['Drop down, get under a strong table and hold on.', 'Keep away from glass and tall furniture.', 'When the shaking stops, walk to open ground.'] },
  { title: 'A bag or object that worries you', steps: ['Do not touch or move it.', 'Walk away and warn people nearby.', 'Call 112 from a distance and say exactly where it is.'] },
];

export function Helplines() { return <section aria-labelledby="hl"><h2 id="hl">Emergency numbers</h2><ul className="helplines">{HELPLINES.map(([n, l]) => <li key={n}><a href={`tel:${n}`}><strong>{n}</strong><span>{l}</span></a></li>)}</ul></section>; }

export function PublicLayout() {
  const data = useLoad(() => api.get<PublicData>('/public'), [], 60_000);
  return <div className="site">
    <a className="skip" href="#main">Skip to the main content</a>
    <header className="top"><Link to="/" className="brand"><Mark /><span>Make India Safe</span></Link>
      <nav aria-label="Main"><NavLink to="/" end>Notices</NavLink><NavLink to="/command">Command</NavLink><NavLink to="/gods-eye">God's Eye</NavLink><NavLink to="/report">Report</NavLink><NavLink to="/guides">Guides</NavLink></nav><a className="btn call" href="tel:112">Call 112</a></header>
    <main id="main" tabIndex={-1}><Outlet context={data} /></main>
    <footer><p>This service does not replace 112. In an emergency, always call.</p><p><Link to="/privacy">Privacy</Link><Link to="/command">Command Centre</Link><Link to="/control">Staff sign-in</Link></p></footer>
  </div>;
}
const usePublic = () => useOutletContext<ReturnType<typeof useLoad<PublicData>>>();

export function Notices() {
  const d = usePublic(), pins = useMemo(() => (d.data?.advisories ?? []).filter((a) => a.lat !== null).map((a) => ({ id: a.id, lat: a.lat!, lon: a.lon!, tone: ({ danger: 'critical', caution: 'medium', info: 'info' } as const)[a.level], title: a.title, text: a.area })), [d.data]);
  return <Page title="Safety notices" lead={d.data?.welcome}>
    <div className="public-grid"><section aria-label="Current notices"><Loaded of={d}>{(p) => <>
      {p.needsSetup && <p className="note warn">This service is not set up yet. No organisation is watching it, so please do not rely on it.</p>}
      {!p.show.advisories ? <Empty title="No notices are being published here yet"><p>For any emergency, call 112.</p></Empty> : !p.advisories.length ? <Empty title="There are no active notices"><p>When an authority publishes one, it appears here.</p></Empty>
        : <ul className="notices">{p.advisories.map((a) => <li key={a.id} className={`notice ${a.level}`}><p className="kicker">{LEVEL[a.level]}{a.area && `, ${a.area}`}</p><h2>{a.title}</h2><p>{a.message}</p><p className="hint">Published {ago(a.publishedAt!)}{a.expiresAt ? `. Ends ${when(a.expiresAt)}` : ''}.</p></li>)}</ul>}
      {p.show.map && pins.length > 0 && <><h2>Where</h2><PinMap pins={pins} label="Map of notices" /><p className="hint">Positions are rounded to about one kilometre.</p></>}
      {p.stats && <p className="hint">{p.stats.open} verified incidents are being handled now, and {p.stats.resolved30d} were closed in the last 30 days.</p>}
    </>}</Loaded></section>
    <aside><Helplines /><section className="card"><h2>National Command Centre</h2><p>Open God's Eye 360, Crime Ops, 19-Cam CCTV Wall, Crash Studio, X-Ray Screening, and 112 Dispatch.</p><div className="row"><Link className="btn primary" to="/command">Open Command Centre</Link><Link className="btn" to="/gods-eye">God's Eye</Link></div></section>{d.data?.show.reports && <section className="card"><h2>Seen something dangerous?</h2><p>If nobody is in immediate danger, send a report.</p><Link className="btn primary" to="/report">Report a danger</Link></section>}</aside></div>
  </Page>;
}

export function Report() {
  const d = usePublic(), [pos, setPos] = useState<{ lat: number; lon: number } | null>(null), [code, setCode] = useState<string | null>(null), [status, setStatus] = useState<{ status: string; receivedAt: number; updatedAt: number } | null>(null);
  return <Page title="Report a danger" lead="For something that needs attention but is not an emergency.">
    <p className="note bad">Is someone hurt or in danger now? <a href="tel:112">Call 112</a>. Reports here are not watched every minute.</p>
    <Loaded of={d}>{(p) => code ? <section className="card" role="status"><h2>Your report was sent</h2><p>Keep this code to see what happens next:</p><p className="code">{code}</p><p>Nobody else can see your report from this page.</p><button className="btn" onClick={() => { setCode(null); setPos(null); }}>Send another report</button></section>
      : !p.show.reports || !p.areas.length ? <Empty title="Reports are not being accepted here yet"><p>Call 112 for an emergency, or 100 to reach the police.</p></Empty>
        : <Form submit="Send report" className="card" onSend={async (f) => { const r = await api.post<{ code: string }>('/public/reports', { orgId: f['orgId'], category: f['category'], description: f['description'], place: f['place'], contact: f['contact'], lat: pos?.lat ?? null, lon: pos?.lon ?? null }); setCode(r.code); window.scrollTo(0, 0); }}>
          <Field label="What did you see?">{(a) => <select {...a} name="category" required defaultValue=""><option value="" disabled>Choose one</option>{p.categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>}</Field>
          <Field label="Describe it" hint="Say what is happening. Do not guess who someone is.">{(a) => <textarea {...a} name="description" rows={4} minLength={10} maxLength={2000} required />}</Field>
          <Field label="Where is it?" hint="A street, landmark or kilometre stone.">{(a) => <input {...a} name="place" minLength={2} maxLength={160} required />}</Field>
          <PlacePicker value={pos} onChange={setPos} />
          <Field label="Who should receive this?">{(a) => <select {...a} name="orgId" required defaultValue={p.areas.length === 1 ? p.areas[0]!.id : ''}><option value="" disabled>Choose one</option>{p.areas.map((o) => <option key={o.id} value={o.id}>{o.name}{o.area && `, ${o.area}`}</option>)}</select>}</Field>
          <Field label="Phone or email (optional)" hint="Stored encrypted. Only the staff handling your report can see it.">{(a) => <input {...a} name="contact" maxLength={120} autoComplete="tel" />}</Field>
        </Form>}</Loaded>
    <section className="card"><h2>Follow a report</h2><Form submit="Check" onSend={async (f) => { setStatus(null); setStatus(await api.get(`/public/reports/${encodeURIComponent(f['code']!)}`)); }}><Field label="Report code">{(a) => <input {...a} name="code" required minLength={6} maxLength={40} autoCapitalize="characters" autoComplete="off" />}</Field></Form>{status && <p className="note good" role="status">{status.status} Last change {ago(status.updatedAt)}.</p>}</section>
  </Page>;
}

export const Guides = () => <Page title="What to do" lead="Short steps for the first few minutes. These pages also open without a connection once you have visited them."><Helplines /><div className="cards">{GUIDES.map((g) => <section key={g.title} className="card"><h2>{g.title}</h2><ol>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol></section>)}</div></Page>;

export const Privacy = () => <Page title="Privacy"><div className="card prose">
  <h2>If you only read notices</h2><p>No account is needed and nothing about you is kept. The map pictures come from OpenStreetMap, which sees your internet address when the map loads.</p>
  <h2>If you send a report</h2><p>Your description, the place and any contact detail go to the organisation you choose. Contact details are encrypted. If you search for a place by name, that search goes to OpenStreetMap.</p>
  <h2>Video</h2><p>Staff must record who authorised each camera, and the legal basis for any other footage they use. Analysis happens on the staff member's own device or beside the camera. The video is not uploaded; only the still pictures attached to an incident are, and they are encrypted.</p><p>There is no face recognition. The software points out possible events, and a person must check each one before anything happens.</p>
  <h2>How long records are kept</h2><p>Dismissed incidents and pictures are deleted after a set number of days. Records needed for a legal case can be held longer. Opening an incident or a picture is recorded.</p>
</div></Page>;

export function GodsEyePublic() {
  const [target, setTarget] = useState<TargetLock>({ lat: 28.5417, lon: 77.2387, zoom: 5, label: 'Outer Ring Rd / Greater Kailash-2, New Delhi', heading: 95 });
  const [hasLocked, setHasLocked] = useState(false);
  const [mapStatus, setMapStatus] = useState<string | undefined>(undefined);
  const svRef = useRef<HTMLElement>(null);
  const pins = useMemo<Pin[]>(() => CORRIDOR_NODES.map((n): Pin => ({
    id: n.id, lat: n.lat, lon: n.lon, tone: n.region === 'india' ? 'camera' : 'info',
    title: `${n.id}: ${n.name}`, text: `${n.city}, ${n.country} (${n.auth})`, size: 6, bearing: n.bearing,
  })), []);
  const nearbyPeers = useMemo(() => CORRIDOR_NODES
    .map((n) => ({ lat: n.lat, lon: n.lon, dist: haversineKm(target.lat, target.lon, n.lat, n.lon) }))
    .filter((p) => p.dist <= 50 && p.dist > 0.02)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3)
    .map(({ lat, lon }) => ({ lat, lon })), [target.lat, target.lon]);
  return <Page title="God's Eye View" lead="India-first & Global public corridor grid, real Satellite HD aerials, FoV cones, and side-by-side Real Street View 360.">
    <GodsEyeConsole cameras={[]} target={target} externalStatus={mapStatus} onTargetChange={(t) => { setTarget(t); setHasLocked(true); }} onOpenStreetView={() => svRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })} />
    <div className="ge-split">
      <PinMap pins={pins} tall keepIndiaView focus={hasLocked ? { lat: target.lat, lon: target.lon, zoom: target.zoom, label: target.label, peers: nearbyPeers } : null} onPick={(p) => { setTarget((prev) => ({ ...prev, lat: p.lat, lon: p.lon, zoom: 19, label: `Clicked Street (${p.lat.toFixed(4)}, ${p.lon.toFixed(4)})` })); setMapStatus(`LOCKED (MAP CLICK): ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`); setHasLocked(true); }} onOpen={(id) => { const n = CORRIDOR_NODES.find((z) => z.id === id); if (n) { setTarget({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing }); setMapStatus(`LOCKED: ${n.id} (${n.city}, ${n.country})`); setHasLocked(true); } }} label="Gods Eye public corridor map" />
      <StreetView360Card cardRef={svRef} target={target} onRotate={(h) => setTarget((prev) => ({ ...prev, heading: h }))} />
    </div>
    <ul className="legend"><li><i className="dot camera" />India Corridor + FoV Cone</li><li><i className="dot info" />Global Hub + FoV Cone</li></ul>
  </Page>;
}
