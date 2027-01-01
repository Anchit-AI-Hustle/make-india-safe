import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { analyse } from '@mis/engine';
import { loadModels, openFile } from '@mis/engine/browser';
import { EVENT_TYPES, type EngineEvent, type EngineResult } from '@mis/engine/contract';
import { AgentDrawerButton } from './agent.tsx';
import { api, ApiError } from './api.ts';
import { Page, Sev } from './ui.tsx';
import { ScanLens } from './scanLens.tsx';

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
  const [lastResult, setLastResult] = useState<EngineResult | null>(null);
  const [escalateMsg, setEscalateMsg] = useState('');
  const [escalating, setEscalating] = useState(false);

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
    setBusy(true); setErr(''); setEvents(null); setLastResult(null); setEscalateMsg(''); setProgress(0);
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
        setLastResult(res);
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

  const escalateToControlRoom = async () => {
    if (!lastResult || !events || events.length === 0) return;
    setEscalating(true);
    setEscalateMsg('');
    try {
      const r = await api.post<{ incidents: { id: string; ref: string }[] }>('/incidents/analysis', {
        place: file?.name ? `Crash Studio local clip (${file.name})` : 'Crash Studio local clip',
        basis: 'Authorized operator review escalated from Crash Studio on-device analysis',
        engine: {
          contract: lastResult.contract,
          version: lastResult.engineVersion,
          models: lastResult.models.map((m) => m.id),
          sourceSha256: lastResult.source.sha256,
          sampleFps: lastResult.settings.sampleFps,
        },
        events: events.slice(0, 10).map((e) => ({
          type: e.type,
          confidence: e.confidence,
          startS: e.startS,
          endS: e.endS,
          bbox: e.bbox,
          explanation: e.explanation,
          evidenceTimeS: e.evidenceTimeS,
        })),
      });
      setEscalateMsg(`Escalated to Control Room: ${r.incidents.map((x) => x.ref).join(', ')}.`);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setEscalateMsg('Sign in to Staff Control Room (/control) with operator privileges to escalate local detections.');
      } else {
        setEscalateMsg(e instanceof Error ? e.message : 'Escalation failed.');
      }
    } finally {
      setEscalating(false);
    }
  };

  const agentSnapshot = events
    ? {
        sourceName: file?.name ?? 'Crash Studio Clip',
        sha256: lastResult?.source.sha256 ?? null,
        events: events.map((e) => ({
          type: e.type,
          label: e.label,
          confidence: e.confidence,
          startS: e.startS,
          endS: e.endS,
          explanation: e.explanation,
        })),
      }
    : null;

  return (
    <Page
      title="Crash Studio & On-Device Video Analysis"
      lead="Run real on-device AI detection (D-FINE + DINOv2) on local video or image files, or simulate highway braking and impact physics."
      actions={
        <AgentDrawerButton
          label="Ask Agent about Crash Studio"
          contextType="assessment"
          snapshot={agentSnapshot}
        />
      }
    >
      <div className="two">
        <section className="card">
          <h2>Real On-Device Video / Image Analysis</h2>
          <p className="hint">Footage stays on your device. Nothing is uploaded unless an authenticated operator escalates verified events.</p>
          <div className="field">
            <label htmlFor="cs-file">Choose a video or picture</label>
            <input id="cs-file" type="file" accept="video/*,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="row">
            <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void runRealAnalysis()}>
              {busy ? 'Analysing...' : 'Run Local AI Analysis'}
            </button>
            {events && events.length > 0 && (
              <button type="button" className="btn" disabled={escalating} onClick={() => void escalateToControlRoom()}>
                {escalating ? 'Escalating...' : 'Escalate to Control Room'}
              </button>
            )}
          </div>
          {busy && <progress max={100} value={progress} />}
          {stage && <p className="hint" role="status">{stage}</p>}
          {err && <p className="note bad" role="alert">{err}</p>}
          {escalateMsg && <p className="note good" role="status">{escalateMsg}</p>}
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
  { id: 'BAY-NCR-02', name: 'Kherki Daula, Gurugram', lat: 28.3951, lon: 76.9817, note: 'Sits beside the toll plaza so the main highway lane never slows for screening.' },
  { id: 'BAY-NCR-03', name: 'Ghazipur, Delhi-UP Border', lat: 28.6284, lon: 77.3250, note: 'State border commercial inspection bay.' },
  { id: 'BAY-SAM-01', name: 'Samruddhi, Karanja Stretch', lat: 20.65895, lon: 77.94414, note: 'Commercial vehicles only, triggered by route anomaly.' },
  { id: 'BAY-ATT-01', name: 'Attari Cargo Lane', lat: 31.5975, lon: 74.5925, note: 'Border cargo lane. X-ray supports a manual search; it does not replace it.' },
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

    ctx.strokeStyle = mode === 'thermal' ? '#f59e0b' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 38, w - 130, h - 86);
    ctx.strokeRect(w - 90, 68, 58, h - 116);
    for (const wx of [85, 130, w - 115, w - 58]) {
      ctx.beginPath(); ctx.arc(wx, h - 38, 16, 0, Math.PI * 2); ctx.stroke();
    }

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
      lead="X-Ray Scan Lens analysis of authorised scanner images for weapons, device components and concealed dense material, plus thermal bay simulation, adapter readiness, and constitutional/physics limits."
      actions={<AgentDrawerButton label="Ask Agent about Article 21 & X-Ray" contextType="public" />}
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
          <p className="hint">{bay.note} This is a drawing, not a real scan, and no scanner is connected at this place.</p>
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

      <ScanLens />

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
  { id: 'REF-SAM', name: 'Samruddhi Mahamarg ITMS', date: 'Sep 2026', lat: 19.94215, lon: 74.97499, fact: 'Nearly 4,000 AI cameras covering 17 offence types across the expressway in a Rs 1,700 crore ITMS deployment.' },
  { id: 'REF-NAG', name: 'Project iRASTE Nagpur', date: '2021 to 2024', lat: 21.1185, lon: 79.0702, fact: '150 city buses with driver-alert ADAS had 41% fewer accidents than 250 without; mapped 33 urban greyspots.' },
  { id: 'REF-NHAI', name: 'NHAI Dashcam Analytics', date: 'Dec 2026', lat: 28.585, lon: 77.045, fact: 'Patrol-car dashcams cover nearly 50,000 km of national highways, logging 92,088 road defects in 2 months (72% fixed).' },
  { id: 'REF-ATT', name: 'Attari Border Truck Scanner', date: '2021 to 2022', lat: 31.60522, lon: 74.57955, fact: 'Rs 23 crore truck scanner missed contraband later found by manual search, showing why human checks remain essential.' },
] as const;

export function RoadSafetyPage() {
  const go = useNavigate();
  return (
    <Page
      title="Road Safety, Benchmarks & Greyspots"
      lead="Reported Indian road safety projects, with Street View of each place. The figures are as reported by others; this site has not checked them."
    >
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

interface Unit {
  id: string;
  callsign: string;
  kind: string;
  zone: string;
  status: 'standby' | 'dispatched' | 'on_scene';
  updatedAt: number;
}

interface ReadinessCheck {
  id: string;
  label: string;
  checked: boolean;
  updatedAt: number;
}

const STATUS_LABEL: Record<Unit['status'], string> = {
  standby: 'Standby',
  dispatched: 'Dispatched',
  on_scene: 'On Scene',
};

const TAXONOMY = [
  ['MV Act Sec 184', 'Dangerous / wrong-way driving', 'Critical', 'Rs 5,000 fine + license review'],
  ['MV Act Sec 128/129', 'Triple riding / no helmet', 'Medium', 'Rs 1,000 to Rs 2,000 e-Challan'],
  ['BNS Sec 281', 'Rash driving endangering life', 'High', 'Police FIR + human verification'],
  ['BSA Sec 63', 'Admissible electronic evidence', 'Required', 'SHA-256 hash + signed chain of custody'],
] as const;

export function DispatchDefensePage() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [checks, setChecks] = useState<ReadinessCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>(['All dispatches require authenticated operator confirmation.']);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [uRes, cRes] = await Promise.all([
        api.get<{ units: Unit[] }>('/dispatch/units'),
        api.get<{ checks: ReadinessCheck[] }>('/dispatch/checks'),
      ]);
      setUnits(uRes.units);
      setChecks(cRes.checks);
      setNeedsAuth(false);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setNeedsAuth(true);
      } else {
        setErr(e instanceof Error ? e.message : 'Could not load dispatch board.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const addUnit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    setErr('');
    try {
      await api.post('/dispatch/units', { code: String(f.get('code')), kind: String(f.get('kind')), zone: String(f.get('zone')) });
      form.reset();
      await loadBoard();
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not add the unit.');
    }
  };

  const removeUnit = async (u: Unit) => {
    setBusyId(u.id);
    setErr('');
    try {
      await api.del(`/dispatch/units/${u.id}`);
      await loadBoard();
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Could not remove the unit.');
    } finally {
      setBusyId(null);
    }
  };

  const cycleStatus = async (u: Unit) => {
    const next: Unit['status'] = u.status === 'standby' ? 'dispatched' : u.status === 'dispatched' ? 'on_scene' : 'standby';
    setBusyId(u.id);
    setErr('');
    try {
      await api.post(`/dispatch/units/${u.id}/status`, { status: next });
      setUnits((prev) => prev.map((x) => (x.id === u.id ? { ...x, status: next, updatedAt: Date.now() } : x)));
      setLog((l) => [`${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST: ${u.callsign} (${u.zone}) -> ${STATUS_LABEL[next]}`, ...l.slice(0, 7)]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update unit status.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleCheck = async (c: ReadinessCheck) => {
    setBusyId(c.id);
    setErr('');
    try {
      await api.post(`/dispatch/checks/${c.id}`, { checked: !c.checked });
      setChecks((prev) => prev.map((x) => (x.id === c.id ? { ...x, checked: !c.checked, updatedAt: Date.now() } : x)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update readiness check.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Page
      title="Emergency Dispatch, Taxonomy & Civil Defense"
      lead="A board for recording what your own units are doing. Changing a status here does not contact anyone: call 112, 101, 108 or 1033."
      actions={<AgentDrawerButton label="Ask Agent about 112 & Taxonomy" contextType="public" />}
    >
      {err && <p className="note bad" role="alert">{err}</p>}
      <div className="two">
        <section className="card">
          <h2>Response Units</h2>
          {loading ? (
            <p className="loading" role="status">Loading response units...</p>
          ) : needsAuth ? (
            <div className="note warn">
              <p><strong>Staff sign-in required.</strong> Response unit dispatch and civil defense readiness updates are restricted to authenticated Control Room staff and recorded in the audit trail.</p>
              <Link className="btn small primary" to="/control">Sign in to Staff Control Room</Link>
            </div>
          ) : (
            <>
              {units.length === 0 && <p className="hint">No units yet. A supervisor or administrator can add the units you really have.</p>}
              <ul className="lines">
                {units.map((u) => (
                  <li key={u.id}>
                    <div>
                      <strong>{u.callsign}</strong> <span className="hint">({u.kind})</span>
                      <p>{u.zone}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      className={`btn small ${u.status === 'standby' ? '' : 'primary'}`}
                      onClick={() => void cycleStatus(u)}
                    >
                      {STATUS_LABEL[u.status]}
                    </button>
                    {u.status === 'standby' && <button type="button" className="btn small" disabled={busyId === u.id} aria-label={`Remove ${u.callsign}`} onClick={() => void removeUnit(u)}>Remove</button>}
                  </li>
                ))}
              </ul>
              <form onSubmit={(e) => void addUnit(e)}>
                <div className="field"><label htmlFor="du-code">Call sign</label><input id="du-code" name="code" required minLength={2} maxLength={40} /></div>
                <div className="field"><label htmlFor="du-kind">Type of unit</label><input id="du-kind" name="kind" required minLength={2} maxLength={60} /></div>
                <div className="field"><label htmlFor="du-zone">Area covered</label><input id="du-zone" name="zone" required minLength={2} maxLength={80} /></div>
                <button type="submit" className="btn small primary">Add unit</button>
              </form>
              <pre aria-label="Dispatch activity log">{log.join('\n')}</pre>
            </>
          )}
        </section>

        <section className="card">
          <h2>Civil Defense Readiness</h2>
          {needsAuth ? (
            <p className="hint">Sign in to view and update organisation civil defense readiness checks.</p>
          ) : (
            checks.map((c) => (
              <label key={c.id} className="check">
                <input type="checkbox" checked={c.checked} disabled={busyId === c.id} onChange={() => void toggleCheck(c)} />
                <span>{c.label}</span>
              </label>
            ))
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
    </Page>
  );
}
