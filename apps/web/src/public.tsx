import { nameRuntimeParts } from './runtimeA11y.ts';
import { StatusBar } from './statusBar.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { FloatingAgentWidget } from './agent.tsx';
import { api, type PublicData } from './api.ts';
import { CameraNote, useCameras } from './cameras.tsx';
import { GodsEye, PlaceCard, linkProblem, targetFromUrl } from './godsEye.tsx';
import { PLACES } from './places.ts';
import { PinMap, PlacePicker, type Pin } from './map.tsx';
import { ago, Dialog, Empty, Field, Form, HELPLINES, Loaded, Mark, Page, useLoad, when } from './ui.tsx';

const LEVEL = { danger: 'Danger', caution: 'Take care', info: 'For information' };
const GUIDES = [
  { title: 'Fire or smoke', steps: ['Leave straight away. Stay low, where the air is clearer.', 'Use the stairs, never the lift.', 'Call 101 or 112 once you are outside.', 'Do not go back in.'] },
  { title: 'Road crash', steps: ['Move to a safe place and switch on hazard lights.', 'Call 112 or 108. Give the road name and the nearest kilometre stone or landmark.', 'Do not move a badly hurt person unless fire or traffic puts them in danger.', 'The law protects people who stop to help.'] },
  { title: 'Flooded road', steps: ['Do not walk or drive through moving water.', 'Go to higher ground.', 'Stay away from fallen wires and electric poles.'] },
  { title: 'Earthquake', steps: ['Drop down, get under a strong table and hold on.', 'Keep away from glass and tall furniture.', 'When the shaking stops, walk to open ground.'] },
  { title: 'A bag or object that worries you', steps: ['Do not touch or move it.', 'Walk away and warn people nearby.', 'Call 112 from a distance and say exactly where it is.'] },
];

export const UNIFIED_NAV = [
  { to: '/', label: 'Home', code: 'CMD' },
  { to: '/gods-eye', label: "God's Eye", code: 'EYE' },
  { to: '/alerts', label: 'Alerts', code: 'ALT' },
  { to: '/workflows', label: 'Six Workflows', code: 'WFL' },
  { to: '/dual-cam', label: 'Dual-Cam SPOC', code: 'DUA' },
  { to: '/agentic-web', label: 'Open Agentic Web', code: 'OAW' },
  { to: '/agent', label: 'Suraksha Sahayak', code: 'AGT' },
  { to: '/behavior-ai', label: 'Behavior AI', code: 'BEH' },
  { to: '/playbooks', label: 'Right-Use Playbooks', code: 'PLY' },
  { to: '/crime-ops', label: 'Crime Ops', code: 'OPS' },
  { to: '/cameras', label: 'CCTV Wall', code: 'CAM' },
  { to: '/crash-studio', label: 'Crash Studio', code: 'VID' },
  { to: '/sensors', label: 'X-Ray & Sensors', code: 'XRY' },
  { to: '/road-safety', label: 'Road Safety', code: 'SAF' },
  { to: '/dispatch', label: 'Dispatch & 112', code: '112' },
  { to: '/report', label: 'Report Danger', code: 'RPT' },
  { to: '/guides', label: 'Safety Guides', code: 'GDE' },
  { to: '/privacy', label: 'Privacy', code: 'PRV' },
  { to: '/pitch-deck', label: 'Pitch Deck', code: 'DEC' },
  { to: '/get', label: 'Get the App', code: 'GET' },
] as const;

export function Helplines() { return <section aria-labelledby="hl"><h2 id="hl">Emergency numbers</h2><ul className="helplines">{HELPLINES.map(([n, l]) => <li key={n}><a href={`tel:${n}`}><strong>{n}</strong><span>{l}</span></a></li>)}</ul></section>; }

export function PublicLayout() {
  const data = useLoad(() => api.get<PublicData>('/public'), [], 60_000);
  const [more, setMore] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }));
  const at = useLocation();

  useEffect(() => { setMore(false); }, [at.pathname]);
  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })), 1000);
    return () => clearInterval(t);
  }, []);

  const link = (m: (typeof UNIFIED_NAV)[number]) => (
    <NavLink key={m.to} to={m.to} end={m.to === '/'}>
      <span className="cmd-code">{m.code}</span> {m.label}
    </NavLink>
  );

  return <div className="desk">
    <a className="skip" href="#main">Skip to the main content</a>
    <header className="top">
      <Link to="/" className="brand"><Mark /><span>Make India Safe<small>National Command &amp; Public Safety</small></span></Link>
      <div className="row">
        <span className="tag st-resolved">{clock} IST</span>
        <Link className="btn small" to="/control">Staff sign-in</Link>
        <a className="btn small call" href="tel:112">Call 112</a>
      </div>
    </header>
    <div className="shell">
      <nav className="rail" aria-label="Main navigation">
        {UNIFIED_NAV.map(link)}
        <Link to="/control"><span className="cmd-code">ADM</span> Staff Control Room</Link>
      </nav>
      <main id="main" tabIndex={-1}>
        {['/alerts', '/dual-cam', '/workflows', '/agentic-web'].includes(at.pathname) && <StatusBar />}
        <Outlet context={data} />
        <footer className="desk-foot">
          <p>This service does not replace 112. In an emergency, always call 112.</p>
          <p><Link to="/privacy">Privacy</Link><Link to="/guides">Guides</Link><Link to="/control">Staff sign-in</Link></p>
        </footer>
      </main>
    </div>
    <nav className="tabs" aria-label="Short navigation">
      {UNIFIED_NAV.slice(0, 4).map((m) => (
        <NavLink key={m.to} to={m.to} end={m.to === '/'}>{m.label.split(' ')[0]}</NavLink>
      ))}
      <button aria-expanded={more} onClick={() => setMore(true)}>More</button>
    </nav>
    {more && (
      <Dialog title="All Pages" onClose={() => setMore(false)}>
        <nav className="menu" aria-label="All pages">
          {UNIFIED_NAV.map(link)}
          <Link to="/control">Staff Control Room</Link>
        </nav>
      </Dialog>
    )}
    <FloatingAgentWidget />
  </div>;
}
const usePublic = () => useOutletContext<ReturnType<typeof useLoad<PublicData>>>();

export function Notices() {
  const d = usePublic();
  const go = useNavigate();
  const [quickQ, setQuickQ] = useState('');
  const [oawStatus, setOawStatus] = useState('Booting Open Agentic Web browser runtime...');
  const cams = useCameras();
  const ops = useLoad(() => api.get<{ connected?: boolean; openIncidents: number; verifiedCases: number; challansIssued: number; firDigests: number }>('/public/ops'), [], 60_000);
  // Without an answer there is no count, and a zero would read as "nothing is wrong".
  const counted = (n?: number) => (ops.data?.connected === false ? 'Not connected' : ops.error ? 'Not known' : typeof n === 'number' ? n : '...');
  const pendingCases = counted(ops.data?.openIncidents), challans = counted(ops.data?.challansIssued);
  const pins = useMemo(() => (d.data?.advisories ?? []).filter((a) => a.lat !== null).map((a) => ({ id: a.id, lat: a.lat!, lon: a.lon!, tone: ({ danger: 'critical', caution: 'medium', info: 'info' } as const)[a.level], title: a.title, text: a.area })), [d.data]);

  useEffect(() => {
    let active = true;
    const bootHomeRuntime = async () => {
      try {
        const origin = `${window.location.origin}/`;
        const mod = (await import(/* @vite-ignore */ `${origin}runtime/index.js`)) as {
          boot: (sel: string, opts: { originUrl: string; sandboxWorkerUrl: string }) => Promise<{
            engine: { mockLLM?: boolean; publisherFundedLLM?: boolean; byokKey?: string };
          }>;
        };
        if (!active) return;
        const booted = await mod.boot('#agent-app', {
          originUrl: origin,
          sandboxWorkerUrl: `${origin}runtime/sandbox-worker.js`,
        });
        nameRuntimeParts('#agent-app');
        if (!active) return;
        const eng = booted.engine;
        const needsKey = !eng.mockLLM && !eng.publisherFundedLLM && (!eng.byokKey || eng.byokKey === 'demo');
        setOawStatus(
          needsKey
            ? 'Open Agentic Web browser runtime ready. Expand AI model settings below to connect your own Otari, OpenRouter, or OpenAI-compatible key (BYOK).'
            : 'Open Agentic Web browser runtime connected to Make India Safe.',
        );
      } catch (e) {
        if (!active) return;
        setOawStatus('Browser runtime could not initialize here. You can still use all Make India Safe tools and helplines directly.');
        console.error('Home Open Agentic Web runtime boot error', e);
      }
    };
    void bootHomeRuntime();
    return () => { active = false; };
  }, []);

  const launchGodsEye = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickQ.trim();
    go(q ? `/gods-eye?q=${encodeURIComponent(q)}` : '/gods-eye');
  };

  const homeMapPins = useMemo<Pin[]>(() => PLACES.map((p): Pin => ({ id: p.id, lat: p.lat, lon: p.lon, tone: 'place', title: p.name, text: `${p.city}. A place to look at, no camera.`, size: 6 })), []);

  return <Page title="Make India Safe: The Open Agentic Safety Network" lead={d.data?.welcome || "Detect -> Understand -> Verify -> Assist -> Coordinate -> Prevent. Interoperable, privacy-first multi-agent public safety network for India with browser BYOK execution, dual-camera SPOC triage, and human-verified action gates."}>
    <section className="card" aria-labelledby="home-oaw-heading">
      <div className="row between">
        <div>
          <h2 id="home-oaw-heading">Suraksha Sahayak: Open Agentic Safety Network (BYOK)</h2>
          <p className="hint" role="status">{oawStatus}</p>
          <p className="hint">Ten agents, cross-origin partner linking with QuakeShield Desk after visitor consent, zero facial recognition, and human confirmation on irreversible actions.</p>
        </div>
        <div className="row">
          <Link className="btn small primary" to="/dual-cam">Dual-Cam SPOC</Link>
          <Link className="btn small" to="/agentic-web">Full Agent Hub</Link>
        </div>
      </div>
      <div id="agent-app" className="oaw-mount" aria-label="Make India Safe Open Agentic Web Assistant" />
    </section>

    <dl className="figures">
      <div><dt>Cameras connected</dt><dd><Link to="/cameras">{cams.state === 'ready' ? cams.cameras.filter((c) => c.online).length : cams.state === 'no-server' ? 0 : cams.state === 'checking' ? '...' : cams.state === 'failed' ? 'Not known' : 'Staff only'}</Link></dd></div>
      <div><dt>Places to look at</dt><dd><Link to="/gods-eye">{PLACES.length}</Link></dd></div>
      <div className={typeof pendingCases === 'number' && pendingCases > 0 ? 'hot' : ''}><dt>Open incidents</dt><dd><Link to="/crime-ops">{pendingCases}</Link></dd></div>
      <div><dt>Draft challans</dt><dd><Link to="/crime-ops">{challans}</Link></dd></div>
    </dl>

    <section className="card">
      <div className="row between">
        <div>
          <h2>Look at a place</h2>
          <p className="hint">Search a street or city in India, or tap the map, to see it from above and in 360. These are older pictures, not live cameras.</p>
        </div>
        <Link className="btn primary" to="/gods-eye">Open God's Eye</Link>
      </div>
      <form className="row" onSubmit={launchGodsEye}>
        <input
          style={{ flex: '1 1 16rem', width: 'auto' }}
          aria-label="Search for a place in India"
          placeholder="Street, landmark or city"
          value={quickQ}
          onChange={(e) => setQuickQ(e.target.value)}
        />
        <button type="submit" className="btn primary">Search</button>
      </form>
      <PinMap
        pins={homeMapPins}
        tall
        keepIndiaView
        satelliteDefault
        onOpen={(id) => go(`/gods-eye?place=${id}`)}
        onPick={(p) => go(`/gods-eye?lat=${p.lat}&lon=${p.lon}`)}
        label="Satellite map of India"
      />
      <div className="ge-grid">{PLACES.slice(0, 3).map((p) => <PlaceCard key={p.id} place={p}><Link className="btn small primary" to={`/gods-eye?place=${p.id}`}>Look around in 360</Link></PlaceCard>)}</div>
    </section>

    <div className="cards">
      <section className="card">
        <div className="row between"><h2>Open Agentic Network</h2><span className="tag st-resolved">BYOK Runtime</span></div>
        <p className="hint">Ten agents that other sites can find and ask, with a helper that runs in your browser, Citizen Companion SOS, Family Protection check-ins, and 6 end-to-end safety demos.</p>
        <Link className="btn primary" to="/agentic-web">Open Agentic Web Hub</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Suraksha Sahayak</h2><span className="tag st-resolved">Chat / Talk / Call</span></div>
        <p className="hint">Ask questions about AI assessment findings, verified accuracy metrics, BSA Sec 63 admissibility, and Indian safety law via text or voice.</p>
        <Link className="btn primary" to="/agent">Open Agent Mode</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Behavioral &amp; Threat AI</h2><span className="tag st-resolved">On-Device CV</span></div>
        <p className="hint">Looks for sudden movement and shouting, on your device. A person checks every result. It does not predict crime.</p>
        <Link className="btn primary" to="/behavior-ai">Open Behavior AI</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Right-Use Help Playbooks</h2><span className="tag st-resolved">8 Use Cases</span></div>
        <p className="hint">Interactive 5-stage prototype showing how detected signs are human-verified and turned into proportionate citizen help while blocking misuse.</p>
        <Link className="btn primary" to="/playbooks">Open Playbooks Prototype</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Staff Admin Control Room</h2><span className="tag st-resolved">9 Admin Modules</span></div>
        <p className="hint">Sign in for Incident Triage, AI Video Analysis, Cameras, Public Advisories, People &amp; Orgs, Tamper-Evident Audit Records, and Settings.</p>
        <Link className="btn primary" to="/control">Open Staff Control Room</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Dual-Cam SPOC Triage</h2><span className="tag st-resolved">India Only</span></div>
        <p className="hint">Two directional cameras (Mudra Mitra, Haath Nazar, Sadak Sathi, Seema Prahari, Swasthya Sanket, Vaani Sanket) fused by Suraksha Samanvayak with blind-spot disclosure and SPOC approval.</p>
        <Link className="btn primary" to="/dual-cam">Open Dual-Cam SPOC</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Crime Ops Pipeline</h2><span className="tag st-new">{typeof pendingCases === 'number' ? `${pendingCases} open` : pendingCases}</span></div>
        <p className="hint">Check incidents and prepare draft challans and FIR notes, with an audit log. Nothing is sent to the police.</p>
        <Link className="btn primary" to="/crime-ops">Open Crime Ops</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>CCTV Wall</h2><span className="tag">{PLACES.length} places</span></div>
        <p className="hint">Cameras that their owners have connected, this device's own camera, and places to look at. No outside camera is connected yet.</p>
        <Link className="btn primary" to="/cameras">Open CCTV Wall</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Crash Studio &amp; AI Video</h2><span className="tag">On-device AI</span></div>
        <p className="hint">Run local D-FINE + DINOv2 hazard detection on video/image files (zero upload) or simulate highway stopping distances.</p>
        <Link className="btn primary" to="/crash-studio">Open Crash Studio</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>X-Ray &amp; Sensors</h2><span className="tag test">4 Indian Bays</span></div>
        <p className="hint">Inspect DICOS cargo X-Ray material overlays, LWIR thermal bays (Kherki Daula, Ghazipur, Samruddhi, Attari), and Article 21 limits.</p>
        <Link className="btn primary" to="/sensors">Open X-Ray Console</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Road Safety &amp; Greyspots</h2><span className="tag">4 Benchmarks</span></div>
        <p className="hint">Samruddhi Mahamarg ITMS, Project iRASTE Nagpur, NHAI dashcam analytics, and Attari scanner risk scores with 360 inspection.</p>
        <Link className="btn primary" to="/road-safety">Open Road Safety</Link>
      </section>
      <section className="card">
        <div className="row between"><h2>Dispatch &amp; Civil Defense</h2><span className="tag st-resolved">112 ERSS</span></div>
        <p className="hint">Human-gated PCR/Fire/Ambulance/NDRF response unit board, MV Act/BNS/BSA Sec 63 taxonomy, and readiness checklist.</p>
        <Link className="btn primary" to="/dispatch">Open Dispatch Board</Link>
      </section>
    </div>

    <div className="public-grid">
      <section className="card" aria-label="Current notices">
        <h2>Official Safety Notices</h2>
        <Loaded of={d}>{(p) => <>
          {p.needsSetup && <p className="note warn">This service is not set up yet. No organisation is watching it, so please do not rely on it.</p>}
          {!p.show.advisories ? <Empty title="No notices are being published here yet"><p>For any emergency, call 112.</p></Empty> : !p.advisories.length ? <Empty title="There are no active notices"><p>When an authority publishes one, it appears here.</p></Empty>
            : <ul className="notices">{p.advisories.map((a) => <li key={a.id} className={`notice ${a.level}`}><p className="kicker">{LEVEL[a.level]}{a.area && `, ${a.area}`}</p><h3>{a.title}</h3><p>{a.message}</p><p className="hint">Published {ago(a.publishedAt!)}{a.expiresAt ? `. Ends ${when(a.expiresAt)}` : ''}.</p></li>)}</ul>}
          {p.show.map && pins.length > 0 && <><h3>Where</h3><PinMap pins={pins} label="Map of notices" /><p className="hint">Positions are rounded to about one kilometre.</p></>}
          {p.stats && <p className="hint">{p.stats.open} verified incidents are being handled now, and {p.stats.resolved30d} were closed in the last 30 days.</p>}
        </>}</Loaded>
      </section>
      <aside>
        <Helplines />
        <section className="card">
          <h2>Citizen Tools</h2>
          <p className="hint">Report non-emergency hazards, read offline first-minute safety guides, or review privacy protections.</p>
          <div className="row">
            <Link className="btn primary" to="/report">Report a danger</Link>
            <Link className="btn" to="/guides">Safety Guides</Link>
            <Link className="btn" to="/privacy">Privacy</Link>
          </div>
        </section>
      </aside>
    </div>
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
  <h2>If you only read notices or browse maps</h2><p>No account is needed and nothing about you is kept on our servers. Interactive map tiles and Street View 360 embeds load from Google Maps, Esri World Imagery, CARTO, and OpenStreetMap, and place searches use OpenStreetMap Nominatim; those providers see your IP address when their tiles or embeds load.</p>
  <h2>If you send a report</h2><p>Your description, the place and any contact detail go to the organisation you choose. Contact details are encrypted at rest with AES-256-GCM. If you search for a place by name, that query goes to OpenStreetMap Nominatim.</p>
  <h2>Suraksha Sahayak (Chat, Talk &amp; Call)</h2><p>In Talk and Call modes, microphone audio is processed by your browser's speech recognition engine and is not uploaded as raw audio to Make India Safe servers. Text questions and replies are stored in the session transcript so staff can review or attach verified summaries to an incident timeline. Public sessions cannot access private Control Room incidents.</p>
  <h2>Video &amp; on-device AI</h2><p>Staff must record who authorised each camera, and the legal basis for any other footage they use. Analysis happens on the staff member's own device or beside the camera. Raw video is not uploaded; only still pictures attached to an incident are uploaded, encrypted, and hashed with SHA-256.</p><p>There is no face recognition. The software points out possible events, and a person must check each one before any enforcement or dispatch action happens.</p>
  <h2>How long records are kept</h2><p>Dismissed incidents and pictures are deleted after a set number of days. Records needed for a legal case can be placed on legal hold. Opening an incident, viewing a picture, or running enforcement actions is recorded in a hash-chained audit log.</p>
</div></Page>;

export function GodsEyePublic() {
  const { search } = useLocation(), cams = useCameras();
  return <Page title="God's Eye View" lead="Look at any place in India from above and at street level. These are older pictures. Live pictures appear only for cameras whose owners connect them.">
    <GodsEye key={search} cameras={cams.cameras} start={targetFromUrl(search)} query={new URLSearchParams(search).get('q') ?? ''} problem={linkProblem(search)} label="Map of places and cameras">
      <ul className="legend"><li><i className="dot spot" />Place to look at, no camera</li><li><i className="dot camera" />Connected camera</li><li><i className="dot off" />Camera not connected</li></ul>
      <CameraNote state={cams.state} count={cams.cameras.length} />
    </GodsEye>
  </Page>;
}

