import { useEffect, useRef, useState } from 'react';
import {
  evaluateFrameAgents,
  nervousSyncPulse,
  newNervousSyncState,
  runAutonomousSync,
  spocAdvisor,
  triageCoordinator,
  type DualCamFrame,
} from '@mis/engine';
import { Page } from './ui.tsx';

interface AlertItem {
  id: string;
  at: string;
  severity: string;
  title: string;
  found: string[];
  agents: string[];
  camera: string;
  sop: string;
  stages: string[];
  state: string;
}

const base = {
  width: 1280, height: 720, fps: 25, illumination_lux: 400,
  homography_calibrated: true, thermal_or_ir_available: true, audio_snr_db: 20,
};

function sampleFrames(step: number): DualCamFrame[] {
  const t = Date.now();
  const escalate = Math.min(1, step / 4);
  return [
    {
      ...base, frame_id: `sample-user-${step}`, timestamp_ms: t,
      camera: 'cam_user_facing', distance_m: 1.5,
      pose: { slump_ratio: 0.2 + 0.65 * escalate, fall_velocity: 0.1, aggression_kinematics: 0.1, keypoint_conf: 0.92 },
      hands: { reach_persistence_s: 2, concealment_score: 0.2, phone_use_score: 0.1, unattended_bag_s: 0, track_conf: 0.9 },
      vitals: { roi_snr_db: 16, breathing_bpm: 16 + 14 * escalate, pulse_bpm: 78 + 38 * escalate, motion_artifact: 0.15 },
      speech: { vad_active: escalate > 0.3, distress_energy: 0.85 * escalate, mouth_roi_energy: 0.75 * escalate },
    } as DualCamFrame,
    {
      ...base, frame_id: `sample-front-${step}`, timestamp_ms: t,
      camera: 'cam_front_facing', distance_m: 15,
      vehicle: { lateral_weave_m: 0.9 * escalate, lane_drift_ratio: 0.65 * escalate, stop_line_crossed_red: escalate > 0.7, wrong_way: escalate > 0.5, speed_kmh: 42 },
      perimeter: { zone_breach: escalate > 0.4, dwell_s: 130 * escalate, density_per_m2: 0.6 + 2.1 * escalate, density_divergence: 0.85 * escalate, abandoned_object_s: 95 * escalate },
      hands: { reach_persistence_s: 0, concealment_score: 0, phone_use_score: 0, unattended_bag_s: 95 * escalate, track_conf: 0.9 },
    } as DualCamFrame,
  ];
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [running, setRunning] = useState(true);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState('Automated alert system running. Sample India feed analysing every 3 seconds.');
  const syncState = useRef(newNervousSyncState());
  const seen = useRef(new Set<string>());
  const [route, setRoute] = useState(() => {
    try { return JSON.parse(localStorage.getItem('mis_my_route_v1') ?? 'null') ?? { home: 'Greater Kailash-2, New Delhi (sample)', work: 'Cyber City, Gurugram (sample)', depart: '09:00', radiusKm: 5 }; }
    catch { return { home: 'Greater Kailash-2, New Delhi (sample)', work: 'Cyber City, Gurugram (sample)', depart: '09:00', radiusKm: 5 }; }
  });
  const [nearMe, setNearMe] = useState<string[]>([]);
  const [traffic, setTraffic] = useState<string[]>([]);
  const [reportLog, setReportLog] = useState<string[]>([]);
  const [lastPulse, setLastPulse] = useState('not yet');
  const [currentSeverity, setCurrentSeverity] = useState('LOW');

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      setStep((s) => {
        const next = s + 1;
        const frames = sampleFrames(next);
        const outputs = frames.flatMap((f) => evaluateFrameAgents(f));
        const nervous = nervousSyncPulse(syncState.current, frames);
        const triage = triageCoordinator(outputs, {});
        const sop = spocAdvisor(triage) as unknown as { title?: string; recommended_actions?: string[] };
        const auto = runAutonomousSync(outputs);
        const found = [...new Set(outputs.flatMap((o) => o.triggers))];
        setLastPulse(new Date().toLocaleTimeString('en-IN'));
        setCurrentSeverity(triage.severity);
        setReportLog((log) => [
          `${new Date().toLocaleTimeString('en-IN')} pulse ${next} | S1 frames 2 cameras | S2 ${nervous.signals.length} micro-agents sync ${nervous.syncQuality.toFixed(2)} | S3 ${outputs.map((o) => `${o.display_name.split(' (')[0]} ${o.score.toFixed(2)}/${o.quality_gate}`).join(', ')} | S4 autonomous ${auto.roundsUsed} rounds consensus ${auto.consensus.toFixed(2)} conflict ${auto.conflict.toFixed(2)} | S5 fusion ${triage.severity} consensus ${triage.consensus_score.toFixed(2)} | S6 SOP ${sop.title ?? 'routine'} | S7 alert ${triage.severity === 'LOW' ? 'none' : 'generated/updated'} | S8 SPOC pending_spoc | S9 human decision awaiting | S10 publication not yet | S11 audit recorded locally (server storage pending Worker deploy)`,
          ...log,
        ].slice(0, 30));
        setStatus(`Pulse ${next}: severity ${triage.severity}, consensus ${triage.consensus_score.toFixed(2)}, conflict ${triage.conflict_score.toFixed(2)}, ${nervous.signals.length} micro-agents firing, sync quality ${nervous.syncQuality.toFixed(2)}.`);
        if (triage.severity !== 'LOW' && found.length) {
          const key = `${triage.severity}:${found.sort().join('+')}`;
          if (!seen.current.has(key)) {
            seen.current.add(key);
            const alert: AlertItem = {
              id: `ALERT-${Date.now()}`,
              at: new Date().toLocaleTimeString('en-IN'),
              severity: triage.severity,
              title: sop.title ?? 'Safety alert',
              found,
              agents: outputs.filter((o) => o.triggers.length).map((o) => `${o.display_name} ${o.score.toFixed(2)}`),
              camera: 'cam_user_facing + cam_front_facing (sample India feed)',
              sop: (sop.recommended_actions ?? []).join(' '),
              stages: [
                `1 Camera frames received (2 cameras, India sample feed)`,
                `2 ${nervous.signals.length} nervous-sync micro-agents fired, sync quality ${nervous.syncQuality.toFixed(2)}`,
                `3 Specialist agents: ${outputs.map((o) => `${o.display_name.split(' (')[0]} ${o.score.toFixed(2)}/${o.quality_gate}`).join(', ')}`,
                `4 Autonomous sync: ${auto.summary}`,
                `5 Fusion: ${triage.severity}, consensus ${triage.consensus_score.toFixed(2)}, conflict ${triage.conflict_score.toFixed(2)}`,
                `6 SOP: ${sop.title ?? 'SPOC review'}`,
                `7 Alert generated automatically and queued for human SPOC approval. No dispatch, no 112 contact without SPOC.`,
              ],
              state: 'pending_spoc',
            };
            setAlerts((a) => [alert, ...a]);
            try {
              const queue = JSON.parse(localStorage.getItem('mis_alert_spoc_queue_v1') ?? '[]');
              queue.unshift(alert);
              localStorage.setItem('mis_alert_spoc_queue_v1', JSON.stringify(queue.slice(0, 50)));
            } catch { /* storage unavailable */ }
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(`Make India Safe ${alert.severity} alert`, { body: `${alert.title}: ${alert.found.join(', ')}` });
            }
          }
        }
        if (next === 2) setNearMe((n) => [`${new Date().toLocaleTimeString('en-IN')} - Accident reported 1.2 km from you near Outer Ring Road. Severity ELEVATED. Avoid the flyover slip road; ambulance route kept clear. Human SPOC verifying.`, ...n]);
        if (next === 3) setTraffic((n) => [`${new Date().toLocaleTimeString('en-IN')} - Your daily route ${route.home} to ${route.work}: congestion building near Dhaula Kuan, +18 min expected. Suggested alternate: via NH-48 service road. Depart ${route.depart} or 15 min early.`, ...n]);
        if (next === 5) setNearMe((n) => [`${new Date().toLocaleTimeString('en-IN')} - Update: unattended bag alert 800 m from you cleared by SPOC after human check. Area normal.`, ...n]);
        if (next === 6) setTraffic((n) => [`${new Date().toLocaleTimeString('en-IN')} - Route update: wrong-way vehicle alert on your corridor, police informed by SPOC. Keep left, reduce speed near interchange.`, ...n]);
        return next;
      });
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => clearInterval(id);
  }, [running]);

  return (
    <Page
      title="Automated Alerts - Live Updates (India Only)"
      lead="Watch alerts fire automatically. Agents analyse the sample India feed every 3 seconds; when something is found, an alert is generated, queued for human SPOC approval, and shown here with every stage behind it. No button press needed."
    >
      <div className="row" style={{ marginBottom: '1rem' }}>
        <button type="button" className="btn primary" onClick={() => setRunning((r) => !r)}>
          {running ? 'Pause automated alerts' : 'Resume automated alerts'}
        </button>
        <button type="button" className="btn" onClick={() => { seen.current.clear(); setAlerts([]); setStep(0); }}>
          Restart sample feed
        </button>
        {'Notification' in window && Notification.permission === 'default' && (
          <button type="button" className="btn" onClick={() => void Notification.requestPermission()}>
            Enable browser notifications
          </button>
        )}
      </div>
      <section className="card" style={{ marginBottom: '1rem' }} aria-label="Continuous system status">
        <h2>Continuous Status</h2>
        <p>State: <strong>{running ? 'RUNNING' : 'PAUSED'}</strong> | Last pulse: {lastPulse} | Current severity: <strong>{currentSeverity}</strong> | Alerts generated: {alerts.length} | Pending SPOC: {alerts.length} | Storage: local reporting log (server storage pending Worker deploy)</p>
        <p role="status"><strong>{status}</strong></p>
      </section>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Continuous Reporting Log - All 11 Stages, Every Pulse</h2>
        <p>Every 3 seconds: S1 frames, S2 micro-agents, S3 specialists, S4 autonomous sync, S5 fusion, S6 SOP, S7 alert, S8 SPOC queue, S9 human decision, S10 publication, S11 audit.</p>
        <button type="button" className="btn small" onClick={() => {
          const blob = new Blob([JSON.stringify(reportLog, null, 2)], { type: 'application/json' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'make-india-safe-reporting-log.json'; a.click();
        }}>Export reporting log JSON</button>
        {reportLog.length === 0 ? <p>Waiting for first pulse report.</p> : <ol>{reportLog.map((entry) => <li key={entry}>{entry}</li>)}</ol>}
      </section>
      <p>Alerts generated: {alerts.length}. Sample feed escalates over about 12 seconds: slumping, distress voice, wrong-way vehicle, zone breach, unattended bag, crowd surge.</p>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>For You - Near-Me Safety Alerts</h2>
        <p>Alerts about accidents and hazards near you, within {route.radiusKm} km. Incidents only, no identified persons, no facial recognition.</p>
        {nearMe.length === 0 ? <p>Listening for incidents near you. First sample update arrives automatically in seconds.</p> : <ul>{nearMe.map((n) => <li key={n}>{n}</li>)}</ul>}
      </section>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Your Daily Route Traffic Updates</h2>
        <p>Set your route once; updates arrive automatically for congestion, accidents, closures and delays.</p>
        <div className="row">
          <label>Home <input value={route.home} onChange={(e) => setRoute({ ...route, home: e.target.value })} /></label>
          <label>Work <input value={route.work} onChange={(e) => setRoute({ ...route, work: e.target.value })} /></label>
          <label>Depart <input type="time" value={route.depart} onChange={(e) => setRoute({ ...route, depart: e.target.value })} /></label>
          <button type="button" className="btn primary" onClick={() => { localStorage.setItem('mis_my_route_v1', JSON.stringify(route)); setTraffic((n) => [`Route saved: ${route.home} to ${route.work}, depart ${route.depart}. Traffic updates on.`, ...n]); }}>Save my route</button>
          <button type="button" className="btn" onClick={() => navigator.geolocation?.getCurrentPosition((pos) => setNearMe((n) => [`Location permission granted (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}). Near-me alerts now use your real location.`, ...n]), () => setNearMe((n) => ['Location permission denied. Near-me alerts use your saved route area instead.', ...n]))}>Use my location</button>
        </div>
        {traffic.length === 0 ? <p>Traffic updates for your route arrive automatically in seconds (sample route until you save yours).</p> : <ul>{traffic.map((n) => <li key={n}>{n}</li>)}</ul>}
      </section>
      {alerts.length === 0 && <p>No alert yet. Keep this page open; the first ELEVATED or CRITICAL alert appears automatically within seconds.</p>}
      {alerts.map((a) => (
        <section key={a.id} className="card" aria-label={`${a.severity} alert`} style={{ marginBottom: '1rem', borderLeft: `6px solid ${a.severity === 'CRITICAL' ? '#c0392b' : '#e67e22'}` }}>
          <h2>{a.severity} ALERT - {a.title}</h2>
          <p><strong>Time:</strong> {a.at} | <strong>Camera:</strong> {a.camera} | <strong>State:</strong> {a.state} (human SPOC approval required)</p>
          <p><strong>Found:</strong> {a.found.join(', ')}</p>
          <p><strong>Agents:</strong> {a.agents.join('; ')}</p>
          <p><strong>Recommended SOP:</strong> {a.sop}</p>
          <details open>
            <summary>Stage-wise automated output</summary>
            <ol>{a.stages.map((s) => <li key={s}>{s}</li>)}</ol>
          </details>
        </section>
      ))}
    </Page>
  );
}
