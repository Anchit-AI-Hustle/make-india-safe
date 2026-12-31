import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { analyse } from '@mis/engine';
import { loadModels, openFile } from '@mis/engine/browser';
import { EVENT_TYPES, type EngineEvent } from '@mis/engine/contract';
import { api, type Incident, type Me, type Org } from './api.ts';
import { Page, Sev } from './ui.tsx';

export function CrashStudioPage() {
  const [speedKmh, setSpeedKmh] = useState(80);
  const [surface, setSurface] = useState<'dry' | 'wet' | 'gravel'>('dry');
  const [reactionS, setReactionS] = useState(1.2);
  const [gapM, setGapM] = useState(55);

  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [err, setErr] = useState('');
  const [events, setEvents] = useState<EngineEvent[] | null>(null);

  const mu = surface === 'dry' ? 0.72 : surface === 'wet' ? 0.42 : 0.30;
  const vMs = speedKmh / 3.6;
  const reactionM = vMs * reactionS;
  const brakingM = (vMs * vMs) / (2 * mu * 9.81);
  const totalStopM = reactionM + brakingM;
  const safe = gapM >= totalStopM;
  const impactMs = safe ? 0 : Math.sqrt(Math.max(0, vMs * vMs - 2 * mu * 9.81 * Math.max(0, gapM - reactionM)));
  const impactKmh = impactMs * 3.6;

  const runRealAnalysis = async () => {
    if (!file) return;
    setBusy(true); setErr(''); setEvents(null); setProgress(0);
    try {
      setStage('Loading on-device AI models (D-FINE + DINOv2)...');
      const models = await loadModels(`${location.origin}/engine/v1/`, { audio: false }, (s) => setProgress(Math.round(s * 50)));
      setStage('Opening local video/picture on your device...');
      const src = await openFile(file);
      try {
        setStage('Analysing frames locally (nothing is uploaded)...');
        const res = await analyse(src, models, { scene: { zones: [] }, audio: false, sampleFps: 4 }, (p) => {
          const share = p.durationS ? p.t / p.durationS : 0;
          setProgress(50 + Math.round(share * 50));
        });
        setEvents(res.events);
        setStage(`Done (${models.runtime}). ${res.events.length} event(s) detected locally.`);
      } finally {
        src.close();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Analysis failed.');
      setStage('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      title="Crash Studio & On-Device Video Analysis"
      lead="Run real on-device AI detection (D-FINE + DINOv2) on local video or image files, or simulate highway braking and impact physics."
    >
      <div className="two">
        <section className="card">
          <h2>Real On-Device Video / Image Analysis</h2>
          <p className="hint">Footage stays on your device. Nothing is uploaded to any server.</p>
          <div className="field">
            <label htmlFor="cs-file">Choose a video or picture</label>
            <input id="cs-file" type="file" accept="video/*,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="row">
            <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void runRealAnalysis()}>
              {busy ? 'Analysing...' : 'Run Local AI Analysis'}
            </button>
          </div>
          {busy && <progress max={100} value={progress} />}
          {stage && <p className="hint" role="status">{stage}</p>}
          {err && <p className="note bad" role="alert">{err}</p>}
          {events && (
            events.length === 0
              ? <p className="note good">No hazard events detected above threshold in this clip.</p>
              : <ul className="lines">
                  {events.map((f, idx) => (
                    <li key={`${f.type}-${idx}`}>
                      <div>
                        <span className="row"><Sev of={EVENT_TYPES[f.type].severity} /><strong>{f.label}</strong></span>
                        <p>{f.explanation}</p>
                      </div>
                      <small>{Math.round(f.confidence * 100)}% | {f.startS.toFixed(1)}s</small>
                    </li>
                  ))}
                </ul>
          )}
        </section>

        <section className="card">
          <h2>Highway Crash &amp; Stopping Distance Simulator</h2>
          <div className="field">
            <label htmlFor="cs-speed">Vehicle speed: {speedKmh} km/h</label>
            <input id="cs-speed" type="range" min={30} max={140} step={5} value={speedKmh} onChange={(e) => setSpeedKmh(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="cs-surface">Road surface friction</label>
            <select id="cs-surface" value={surface} onChange={(e) => setSurface(e.target.value as 'dry' | 'wet' | 'gravel')}>
              <option value="dry">Dry Asphalt (mu = 0.72)</option>
              <option value="wet">Monsoon Wet Road (mu = 0.42)</option>
              <option value="gravel">Loose Gravel / Shoulder (mu = 0.30)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="cs-react">Driver reaction time: {reactionS.toFixed(1)} s</label>
            <input id="cs-react" type="range" min={0.6} max={2.5} step={0.1} value={reactionS} onChange={(e) => setReactionS(Number(e.target.value))} />
          </div>
          <div className="field">
            <label htmlFor="cs-gap">Distance to hazard: {gapM} m</label>
            <input id="cs-gap" type="range" min={15} max={180} step={5} value={gapM} onChange={(e) => setGapM(Number(e.target.value))} />
          </div>

          <p className={`note ${safe ? 'good' : 'bad'}`} role="status">
            <strong>{safe ? 'SAFE STOP POSSIBLE' : `COLLISION RISK (Est. impact ${impactKmh.toFixed(0)} km/h)`}</strong>
            {' '}Total stopping distance: {totalStopM.toFixed(1)} m (Reaction {reactionM.toFixed(1)} m + Braking {brakingM.toFixed(1)} m).
          </p>
        </section>
      </div>
    </Page>
  );
}

const BAYS = [
  { id: 'BAY-NCR-02', name: 'Kherki Daula, Gurugram', lat: 28.3951, lon: 76.9817, throughput: 54, note: 'Sits beside the toll plaza so the main highway lane never slows for screening.' },
  { id: 'BAY-NCR-03', name: 'Ghazipur, Delhi-UP Border', lat: 28.6284, lon: 77.3250, throughput: 62, note: 'State border commercial inspection bay.' },
  { id: 'BAY-SAM-01', name: 'Samruddhi, Karanja Stretch', lat: 20.65895, lon: 77.94414, throughput: 41, note: 'Commercial vehicles only, triggered by route anomaly.' },
  { id: 'BAY-ATT-01', name: 'Attari Cargo Lane', lat: 31.5975, lon: 74.5925, throughput: 73, note: 'Border cargo lane. X-ray supports a manual search; it does not replace it.' },
] as const;

const REALITY_CHECKS = [
  ['Hardware physics', 'A camera cannot do X-ray', 'X-ray needs a powered radiation source on one side and detectors on the other. It is a drive-through gantry, not a pole-mounted chip.'],
  ['Repeated exposure', 'Commuter dose limits', 'One low-dose scan can sit within limits. Commuters, children, or pregnant passengers scanned daily never consented to cumulative exposure.'],
  ['Throughput', '100+ vs 1,000+ vehicles/hr', 'A portal scans roughly 100 vehicles/hour, whereas a busy highway lane carries 1,000+, so blanket scanning causes severe gridlock.'],
  ['Material accuracy', 'Shape and density, not a label', 'X-ray shows density and shape, not a chemical label. Attari Rs 23 crore truck scanner missed contraband later caught by manual search.'],
  ['False alarms', '1% error = 1,000 stops/day', 'Scanning 1 lakh vehicles/day at a 1% false-positive rate pulls over 1,000 innocent drivers every single day.'],
  ['Privacy law', 'Article 21 (Puttaswamy)', 'Suspicionless blanket scanning must pass necessity and proportionality under the Supreme Court Puttaswamy judgment.'],
] as const;

export function SensorsXrayPage() {
  const [bayIdx, setBayIdx] = useState(0);
  const [mode, setMode] = useState<'dual' | 'organic' | 'metal' | 'thermal'>('dual');
  const cvRef = useRef<HTMLCanvasElement>(null);
  const go = useNavigate();
  const bay = BAYS[bayIdx]!;

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const w = cv.width, h = cv.height;
    ctx.fillStyle = mode === 'thermal' ? '#120826' : '#030812';
    ctx.fillRect(0, 0, w, h);

    // Truck container silhouette
    ctx.strokeStyle = mode === 'thermal' ? '#f59e0b' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 38, w - 130, h - 86);
    ctx.strokeRect(w - 90, 68, 58, h - 116);
    // Wheels
    for (const wx of [85, 130, w - 115, w - 58]) {
      ctx.beginPath(); ctx.arc(wx, h - 38, 16, 0, Math.PI * 2); ctx.stroke();
    }

    // Simulated cargo pallets (color-coded by Z-number or thermal)
    const pallets = [
      { x: 60, y: 65, bw: 95, bh: 75, kind: 'organic', label: 'ORG-Z7 (Produce)' },
      { x: 170, y: 58, bw: 110, bh: 82, kind: 'metal', label: 'HI-Z (Machinery)' },
      { x: 295, y: 74, bw: 90, bh: 66, kind: 'organic', label: 'ORG-ANOMALY (Review)' },
    ];
    for (const p of pallets) {
      let fill = 'rgba(56,189,248,0.28)';
      let stroke = '#38bdf8';
      if (mode === 'thermal') {
        fill = p.kind === 'metal' ? 'rgba(251,146,60,0.45)' : 'rgba(239,68,68,0.32)';
        stroke = '#fbbf24';
      } else if (p.kind === 'organic' && (mode === 'dual' || mode === 'organic')) {
        fill = 'rgba(249,115,22,0.42)';
        stroke = '#fb923c';
      } else if (p.kind === 'metal' && (mode === 'dual' || mode === 'metal')) {
        fill = 'rgba(59,130,246,0.48)';
        stroke = '#60a5fa';
      }
      ctx.fillStyle = fill;
      ctx.fillRect(p.x, p.y, p.bw, p.bh);
      ctx.strokeStyle = stroke;
      ctx.strokeRect(p.x, p.y, p.bw, p.bh);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '10px monospace';
      ctx.fillText(p.label, p.x + 6, p.y + 16);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(`SIMULATED DICOS / ${mode.toUpperCase()} | ${bay.id} (${bay.name})`, 14, 20);
  }, [bayIdx, mode, bay.id, bay.name]);

  return (
    <Page
      title="X-Ray, Thermal & Sensor Screening"
      lead="Interactive DICOS cargo X-Ray material overlay, LWIR thermal bay simulator, adapter readiness, and constitutional/physics limits."
    >
      <div className="two">
        <section className="card">
          <div className="row between">
            <h2>Cargo Screening Bay Simulator</h2>
            <span className="tag test">Simulation Mode</span>
          </div>
          <div className="row">
            {BAYS.map((b, i) => (
              <button key={b.id} type="button" className={`btn small ${bayIdx === i ? 'primary' : ''}`} onClick={() => setBayIdx(i)}>
                {b.name.split(',')[0]}
              </button>
            ))}
          </div>
          <div className="row">
            {(['dual', 'organic', 'metal', 'thermal'] as const).map((m) => (
              <button key={m} type="button" className={`btn small ${mode === m ? 'primary' : ''}`} onClick={() => setMode(m)}>
                {m === 'dual' ? 'Dual-Energy' : m === 'organic' ? 'Organic (Orange)' : m === 'metal' ? 'High-Z Metal' : 'LWIR Thermal'}
              </button>
            ))}
          </div>
          <canvas ref={cvRef} width={540} height={210} style={{ width: '100%', borderRadius: '6px', border: '1px solid var(--border)' }} aria-label={`Simulated ${mode} cargo scan at ${bay.name}`} />
          <p className="hint">{bay.note} Throughput target: {bay.throughput} vehicles/hour.</p>
          <button type="button" className="btn small" onClick={() => go(`/gods-eye?lat=${bay.lat}&lon=${bay.lon}&label=${encodeURIComponent(bay.name)}`)}>
            Inspect Bay in God's Eye
          </button>
        </section>

        <section className="card">
          <h2>Hardware Adapter Readiness</h2>
          <div className="scroll" tabIndex={0}>
            <table>
              <thead><tr><th>Adapter</th><th>Protocol</th><th>Status</th></tr></thead>
              <tbody>
                <tr><td>NHAI / ICCC CCTV</td><td>RTSP / ONVIF</td><td><span className="tag test">awaiting_credentials</span></td></tr>
                <tr><td>DICOS Cargo X-Ray</td><td>NEMA DICOS v02</td><td><span className="tag test">awaiting_credentials</span></td></tr>
                <tr><td>LWIR Thermal Array</td><td>Radiometric TCP</td><td><span className="tag test">awaiting_credentials</span></td></tr>
                <tr><td>Acoustic / ETD Trace</td><td>Signed HMAC Webhook</td><td><span className="tag test">awaiting_credentials</span></td></tr>
              </tbody>
            </table>
          </div>
          <p className="hint">Unverified sensor cues never trigger automated stops or dispatches. Every alert requires human review.</p>
        </section>
      </div>

      <section className="card">
        <h2>Physics, Throughput &amp; Article 21 Limits</h2>
        <div className="cards">
          {REALITY_CHECKS.map(([topic, title, body]) => (
            <div key={topic} className="card">
              <span className="tag">{topic}</span>
              <h3>{title}</h3>
              <p className="hint">{body}</p>
            </div>
          ))}
        </div>
      </section>
    </Page>
  );
}

const BENCHMARKS = [
  { id: 'REF-SAM', name: 'Samruddhi Mahamarg ITMS', date: 'Sep 2026', lat: 19.94215, lon: 74.97499, risk: 78, fact: 'Nearly 4,000 AI cameras covering 17 offence types across the expressway in a Rs 1,700 crore ITMS deployment.' },
  { id: 'REF-NAG', name: 'Project iRASTE Nagpur', date: '2021 to 2024', lat: 21.1185, lon: 79.0702, risk: 64, fact: '150 city buses with driver-alert ADAS had 41% fewer accidents than 250 without; mapped 33 urban greyspots.' },
  { id: 'REF-NHAI', name: 'NHAI Dashcam Analytics', date: 'Dec 2026', lat: 28.585, lon: 77.045, risk: 72, fact: 'Patrol-car dashcams cover nearly 50,000 km of national highways, logging 92,088 road defects in 2 months (72% fixed).' },
  { id: 'REF-ATT', name: 'Attari Border Truck Scanner', date: '2021 to 2022', lat: 31.60522, lon: 74.57955, risk: 85, fact: 'Rs 23 crore truck scanner missed contraband later found by manual search, showing why human checks remain essential.' },
] as const;

export function RoadSafetyPage() {
  const go = useNavigate();
  return (
    <Page
      title="Road Safety, Benchmarks & Greyspots"
      lead="Indian highway safety deployments, greyspot risk scores, and direct Street View 360 corridor inspection."
    >
      <section className="card">
        <h2>Corridor Risk &amp; Intervention Index</h2>
        <figure className="bars">
          <svg viewBox="0 0 360 110" role="img" aria-label="Corridor risk scores across Indian road safety benchmarks">
            {BENCHMARKS.map((b, i) => {
              const x = 15 + i * 86;
              const h = (b.risk / 100) * 72;
              return (
                <g key={b.id}>
                  <rect x={x} y={84 - h} width={54} height={h} rx="3" />
                  <text x={x + 27} y={98} textAnchor="middle">{b.id.replace('REF-', '')} ({b.risk})</text>
                </g>
              );
            })}
            <line x1="0" x2="360" y1="84.5" y2="84.5" />
          </svg>
        </figure>
      </section>

      <div className="cards">
        {BENCHMARKS.map((b) => (
          <section key={b.id} className="card">
            <div className="row between">
              <strong>{b.name}</strong>
              <span className="tag">{b.date}</span>
            </div>
            <p className="hint">{b.fact}</p>
            <button type="button" className="btn small primary" onClick={() => go(`/gods-eye?lat=${b.lat}&lon=${b.lon}&label=${encodeURIComponent(b.name)}`)}>
              Inspect in God's Eye 360
            </button>
          </section>
        ))}
      </div>
    </Page>
  );
}

type Unit = { id: string; code: string; kind: string; zone: string; status: 'standby' | 'dispatched' | 'on_scene'; incidentId: string | null; incidentRef: string | null };
type ReadinessCheck = { id: string; label: string; checked: number };
type PublicOps = { metrics: { openIncidents: number; responseUnits: number; availableUnits: number }; notices: { id: string; title: string; message: string; level: string; area: string }[] };

const TAXONOMY = [
  ['MV Act Sec 184', 'Dangerous / wrong-way driving', 'Critical', 'Rs 5,000 fine + license review'],
  ['MV Act Sec 128/129', 'Triple riding / no helmet', 'Medium', 'Rs 1,000 to Rs 2,000 e-Challan'],
  ['BNS Sec 281', 'Rash driving endangering life', 'High', 'Police FIR + human verification'],
  ['BSA Sec 63', 'Admissible electronic evidence', 'Required', 'SHA-256 hash + signed chain of custody'],
] as const;

export function DispatchDefensePage() {
  const [mode, setMode] = useState<'loading' | 'public' | 'staff' | 'denied'>('loading');
  const [units, setUnits] = useState<Unit[]>([]);
  const [checks, setChecks] = useState<ReadinessCheck[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [organisations, setOrganisations] = useState<Org[]>([]);
  const [selectedOrg, setSelectedOrg] = useState('');
  const [publicOps, setPublicOps] = useState<PublicOps | null>(null);
  const [role, setRole] = useState<Me['user']['role'] | null>(null);
  const [incidentChoices, setIncidentChoices] = useState<Record<string, string>>({});
  const [newUnit, setNewUnit] = useState({ code: '', kind: '', zone: '' });
  const [newCheck, setNewCheck] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setError('');
    try {
      const session = await api.get<{ signedIn: boolean }>('/session');
      if (!session.signedIn) {
        setPublicOps(await api.get<PublicOps>('/public/ops'));
        setMode('public');
        return;
      }
      try {
        const [me, responseUnits, readiness, result, orgs] = await Promise.all([
          api.get<Me>('/me'),
          api.get<Unit[]>('/dispatch/units'),
          api.get<ReadinessCheck[]>('/dispatch/checks'),
          api.get<{ items: Incident[] }>('/ops/cases'),
          api.get<Org[]>('/organisations'),
        ]);
        setRole(me.user.role);
        setUnits(responseUnits);
        setChecks(readiness);
        setIncidents(result.items);
        setOrganisations(orgs);
        setSelectedOrg((current) => current || me.organisation?.id || orgs[0]?.id || '');
        setMode('staff');
      } catch (e) {
        if ('status' in (e as object) && (e as { status: number }).status === 403) {
          setMode('denied');
          return;
        }
        throw e;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The service could not load dispatch status.');
      setMode('public');
    }
  };

  useEffect(() => { void refresh(); }, []);

  const perform = async (operation: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await operation();
      await refresh();
    } catch (e) {
      await refresh();
      setError(e instanceof Error ? e.message : 'The service could not complete this request.');
    } finally {
      setBusy(false);
    }
  };

  const writable = role === 'admin' || role === 'supervisor' || role === 'operator';
  const lead = role === 'admin' || role === 'supervisor';

  return (
    <Page
      title="Emergency Dispatch, Taxonomy & Civil Defense"
      lead="Authenticated dispatch and civil defense readiness records. This board does not contact emergency services."
    >
      {error && <p className="error" role="alert">{error}</p>}
      {mode === 'loading' && <p role="status">Loading dispatch status...</p>}
      {(mode === 'public' || mode === 'denied') && (
        <section className="card">
          <h2>Public operations status</h2>
          {publicOps ? (
            <div className="row">
              <span>Active incidents: <strong>{publicOps.metrics.openIncidents}</strong></span>
              <span>Response units: <strong>{publicOps.metrics.responseUnits}</strong></span>
              <span>Available units: <strong>{publicOps.metrics.availableUnits}</strong></span>
            </div>
          ) : <p>Public operations status is not available right now.</p>}
          {publicOps?.notices.map((notice) => <article className="card" key={notice.id}><strong>{notice.title}</strong><p>{notice.message}</p><small>{notice.area}</small></article>)}
          {mode === 'denied' ? <p>Your signed-in role cannot access dispatch controls.</p> : <p><strong>Staff Sign-In Required for Enforcement &amp; Dispatch.</strong></p>}
          <div className="row"><a className="btn primary" href="/control">Staff sign in</a><a className="btn" href="tel:112">Call 112</a></div>
        </section>
      )}
      {mode === 'staff' && (
      <div className="two">
        <section className="card">
          <h2>Response Units</h2>
          {lead && organisations.length > 1 && (
            <label>Organization for new records
              <select value={selectedOrg} onChange={(event) => setSelectedOrg(event.target.value)}>
                <option value="">Select organization</option>
                {organisations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </select>
            </label>
          )}
          {units.length === 0 && <p>No response units are registered for this organization.</p>}
          <ul className="lines">
            {units.map((unit) => (
              <li key={unit.id}>
                <div>
                  <strong>{unit.code}</strong> <span className="hint">({unit.kind})</span>
                  <p>{unit.zone} · {unit.status}{unit.incidentRef ? ` · ${unit.incidentRef}` : ''}</p>
                  {writable && unit.status !== 'standby' && (
                    <label>Incident
                      <select value={incidentChoices[unit.id] ?? unit.incidentId ?? ''} onChange={(event) => setIncidentChoices((current) => ({ ...current, [unit.id]: event.target.value }))}>
                        <option value="">Select incident</option>
                        {incidents.filter((incident) => ['verified', 'assigned', 'acknowledged', 'on_scene'].includes(incident.state)).map((incident) => <option key={incident.id} value={incident.id}>{incident.ref} · {incident.label}</option>)}
                      </select>
                    </label>
                  )}
                  {writable && unit.status === 'standby' && (
                    <label>Incident for dispatch
                      <select value={incidentChoices[unit.id] ?? ''} onChange={(event) => setIncidentChoices((current) => ({ ...current, [unit.id]: event.target.value }))}>
                        <option value="">Select incident</option>
                        {incidents.filter((incident) => ['verified', 'assigned', 'acknowledged', 'on_scene'].includes(incident.state)).map((incident) => <option key={incident.id} value={incident.id}>{incident.ref} · {incident.label}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                {writable && (
                  <div className="row">
                    {unit.status === 'standby' && <button type="button" className="btn small primary" disabled={busy || !incidentChoices[unit.id]} onClick={() => void perform(() => api.post(`/dispatch/units/${unit.id}/status`, { status: 'dispatched', incidentId: incidentChoices[unit.id] }))}>Dispatch</button>}
                    {unit.status === 'dispatched' && <button type="button" className="btn small primary" disabled={busy || !(incidentChoices[unit.id] ?? unit.incidentId)} onClick={() => void perform(() => api.post(`/dispatch/units/${unit.id}/status`, { status: 'on_scene', incidentId: incidentChoices[unit.id] ?? unit.incidentId }))}>Mark on scene</button>}
                    {unit.status !== 'standby' && <button type="button" className="btn small" disabled={busy} onClick={() => void perform(() => api.post(`/dispatch/units/${unit.id}/status`, { status: 'standby', incidentId: null }))}>Set standby</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {lead && (
            <form className="row" onSubmit={(event) => { event.preventDefault(); void perform(async () => { await api.post('/dispatch/units', { ...newUnit, ...(selectedOrg ? { orgId: selectedOrg } : {}) }); setNewUnit({ code: '', kind: '', zone: '' }); }); }}>
              <label>Unit code<input required value={newUnit.code} onChange={(event) => setNewUnit((current) => ({ ...current, code: event.target.value }))} /></label>
              <label>Unit type<input required value={newUnit.kind} onChange={(event) => setNewUnit((current) => ({ ...current, kind: event.target.value }))} /></label>
              <label>Zone<input required value={newUnit.zone} onChange={(event) => setNewUnit((current) => ({ ...current, zone: event.target.value }))} /></label>
              <button className="btn primary" disabled={busy || (role === 'admin' && !selectedOrg)}>Add response unit</button>
            </form>
          )}
        </section>

        <section className="card">
          <h2>Civil Defense Readiness</h2>
          {checks.length === 0 && <p>No readiness checks have been configured.</p>}
          {checks.map((check) => (
            <label key={check.id} className="check">
              <input type="checkbox" checked={Boolean(check.checked)} disabled={!lead || busy} onChange={(event) => {
                const checked = event.currentTarget.checked;
                setChecks((current) => current.map((item) => item.id === check.id ? { ...item, checked: checked ? 1 : 0 } : item));
                void perform(() => api.post(`/dispatch/checks/${check.id}`, { checked }));
              }} />
              <span>{check.label}</span>
            </label>
          ))}
          {lead && (
            <form className="row" onSubmit={(event) => { event.preventDefault(); void perform(async () => { await api.post('/dispatch/checks', { label: newCheck, ...(selectedOrg ? { orgId: selectedOrg } : {}) }); setNewCheck(''); }); }}>
              <label>New readiness check<input required minLength={3} maxLength={120} value={newCheck} onChange={(event) => setNewCheck(event.target.value)} /></label>
              <button className="btn" disabled={busy || (role === 'admin' && !selectedOrg)}>Add check</button>
            </form>
          )}
          <h2>Legal &amp; Threat Taxonomy</h2>
          <div className="scroll" tabIndex={0}>
            <table>
              <thead><tr><th>Code</th><th>Offence / Standard</th><th>Action</th></tr></thead>
              <tbody>
                {TAXONOMY.map(([code, desc, _sev, action]) => (
                  <tr key={code}><td><strong>{code}</strong></td><td>{desc}</td><td>{action}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      )}
    </Page>
  );
}
