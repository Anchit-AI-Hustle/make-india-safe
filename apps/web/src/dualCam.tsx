import { useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_NETWORK, runDualCamAgents, SENSOR_LIMITATIONS, triageDualCam, type AgentFeatures, type CameraId, type DualCamRig } from '@mis/engine/dual-cam';
import { Page } from './ui.tsx';

const RIG: DualCamRig = {
  mode: 'dual_cam_paired', blind_spot_flag: true,
  blindSpotDisclosure: 'Two directional cameras only: cam_user_facing and cam_front_facing. Blind spots exist on both sides and behind. This is never 360-degree coverage.',
  cameras: [
    { id: 'cam_user_facing', role: 'Operator upper body, hands, posture, cabin context', online: true, fps: 12, distanceM: 1.2, calibrated: true, frameQuality: 0.9 },
    { id: 'cam_front_facing', role: 'Forward scene, lane and traffic context, surroundings', online: true, fps: 12, distanceM: 18, calibrated: true, frameQuality: 0.85 },
  ],
};

const SCENARIOS: { id: string; label: string; features: Partial<Record<CameraId, AgentFeatures>> }[] = [
  { id: 'calm', label: 'Calm cabin, clear road', features: { cam_user_facing: { postureShift: 0.1 }, cam_front_facing: { laneDrift: 0.1 } } },
  { id: 'distress', label: 'Slumping operator, weaving vehicle', features: { cam_user_facing: { slumpAngleDeg: 62, audioDistress: 0.8, breathingRateBpm: 34, vitalsSnrDb: 10 }, cam_front_facing: { weaving: 0.85, laneDrift: 0.7 } } },
  { id: 'perimeter', label: 'Zone breach and unattended bag', features: { cam_user_facing: { concealmentMotion: 0.7 }, cam_front_facing: { zoneBreach: 0.95, unattendedObjectSeconds: 180, densityDivergence: 0.7 } } },
  { id: 'road', label: 'Wrong-way and red-light risk', features: { cam_front_facing: { wrongWay: 0.95, redLightCrossing: 0.8 } } },
];


interface LiveStats { motion: number; centroidX: number; centroidY: number; brightness: number; presence: boolean; trackId: string | null }

function analyseFrame(video: HTMLVideoElement, prev: { data: Uint8ClampedArray | null }): LiveStats {
  const canvas = document.createElement('canvas');
  canvas.width = 96; canvas.height = 54;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0, 96, 54);
  const frame = ctx.getImageData(0, 0, 96, 54).data;
  let changed = 0, sumX = 0, sumY = 0, bright = 0;
  const total = 96 * 54;
  for (let i = 0; i < total; i++) {
    const r = frame[i * 4]!, g = frame[i * 4 + 1]!, b = frame[i * 4 + 2]!;
    bright += (r + g + b) / 3;
    if (prev.data) {
      const diff = Math.abs(r - prev.data[i * 4]!) + Math.abs(g - prev.data[i * 4 + 1]!) + Math.abs(b - prev.data[i * 4 + 2]!);
      if (diff > 60) { changed++; sumX += i % 96; sumY += Math.floor(i / 96); }
    }
  }
  prev.data = new Uint8ClampedArray(frame);
  const motion = changed / total;
  return {
    motion,
    centroidX: changed ? sumX / changed / 96 : 0.5,
    centroidY: changed ? sumY / changed / 54 : 0.5,
    brightness: bright / total / 255,
    presence: motion > 0.004,
    trackId: motion > 0.004 ? 'anonymous-track-1' : null,
  };
}

interface QueueItem { id: number; severity: string; triggers: string[]; state: string; stateVersion: number; at?: string; evidence?: string }
interface AuditEntry { at: string; action: string; detail: string }
const STORE_KEY = 'mis_dual_cam_spoc_v1';
function loadStore(): { queue: QueueItem[]; audit: AuditEntry[] } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) { const parsed = JSON.parse(raw) as { queue: QueueItem[]; audit: AuditEntry[] }; return { queue: parsed.queue ?? [], audit: parsed.audit ?? [] }; }
  } catch { /* storage unavailable */ }
  return { queue: [], audit: [] };
}

export function DualCamPage() {
  const [view, setView] = useState<CameraId>('cam_user_facing');
  const [scenarioId, setScenarioId] = useState('distress');
  const [threshold, setThreshold] = useState(0.55);
  const [layer, setLayer] = useState('all');
  const [queue, setQueue] = useState<QueueItem[]>(() => loadStore().queue);
  const [audit, setAudit] = useState<AuditEntry[]>(() => loadStore().audit);
  const [confirm, setConfirm] = useState<{ item: QueueItem; decision: string } | null>(null);
  const [live, setLive] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveFeatures, setLiveFeatures] = useState<Partial<Record<CameraId, AgentFeatures>> | null>(null);
  const [liveStats, setLiveStats] = useState<Partial<Record<CameraId, LiveStats>>>({});
  const [alertsOn, setAlertsOn] = useState(false);
  const videoRefs = useRef<Partial<Record<CameraId, HTMLVideoElement | null>>>({});
  const streamsRef = useRef<MediaStream[]>([]);
  const prevRef = useRef<Record<CameraId, { data: Uint8ClampedArray | null }>>({
    cam_user_facing: { data: null }, cam_front_facing: { data: null },
  });
  const queuedKeysRef = useRef<Set<string>>(new Set());
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]!;
  const outputs = useMemo(() => runDualCamAgents(RIG, live && liveFeatures ? liveFeatures : scenario.features), [scenario, live, liveFeatures]);
  const triage = useMemo(() => triageDualCam(outputs, threshold), [outputs, threshold]);
  const shown = outputs.filter((o) => layer === 'all' || o.agent === layer);
  const cam = RIG.cameras.find((c) => c.id === view)!;

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ queue, audit })); } catch { /* storage full or unavailable */ }
  }, [queue, audit]);

  const logAudit = (action: string, detail: string) =>
    setAudit((a) => [{ at: new Date().toISOString(), action, detail }, ...a].slice(0, 200));

  const captureEvidence = (): string | undefined => {
    const video = videoRefs.current.cam_user_facing ?? videoRefs.current.cam_front_facing;
    if (!video || video.readyState < 2) return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    canvas.getContext('2d')!.drawImage(video, 0, 0, 320, 180);
    return canvas.toDataURL('image/jpeg', 0.7);
  };

  useEffect(() => {
    if (!live || !alertsOn || triage.severity === 'LOW' || !triage.activeTriggers.length) return;
    if (queuedKeysRef.current.has(triage.dedupeKey)) return;
    queuedKeysRef.current.add(triage.dedupeKey);
    setQueue((q) => [...q, { id: (q.at(-1)?.id ?? 0) + 1, severity: triage.severity, triggers: triage.activeTriggers, state: 'pending_spoc', stateVersion: 1, at: new Date().toISOString() }]);
    logAudit('spoc.auto_queue', `${triage.severity}: ${triage.activeTriggers.join(', ')}`);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`Make India Safe ${triage.severity} alert`, { body: `SPOC review needed: ${triage.activeTriggers.join(', ')}` });
    }
  }, [live, alertsOn, triage]);


  const stopCameras = () => {
    streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    streamsRef.current = [];
    setLive(false); setLiveFeatures(null); setLiveStats({});
  };

  const startCameras = async () => {
    setLiveError('');
    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const open = async (facingMode: string, deviceId?: string) => navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode },
        audio: false,
      });
      const userStream = await open('user', cams[0]?.deviceId);
      let frontStream: MediaStream | null = null;
      try { frontStream = await open('environment', cams[1]?.deviceId); } catch { frontStream = null; }
      streamsRef.current = frontStream ? [userStream, frontStream] : [userStream];
      if (videoRefs.current.cam_user_facing) videoRefs.current.cam_user_facing.srcObject = userStream;
      if (frontStream && videoRefs.current.cam_front_facing) videoRefs.current.cam_front_facing.srcObject = frontStream;
      if (!frontStream) setLiveError('Only one camera could be opened. The second view stays offline until another camera is connected or permission allows both. Blind spots remain.');
      setLive(true);
    } catch {
      setLiveError('Camera permission was denied or no camera was found. Allow camera access in the browser address bar, then press Start live cameras again.');
    }
  };

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      const stats: Partial<Record<CameraId, LiveStats>> = {};
      (Object.keys(videoRefs.current) as CameraId[]).forEach((id) => {
        const video = videoRefs.current[id];
        if (video && video.readyState >= 2 && video.srcObject) stats[id] = analyseFrame(video, prevRef.current[id]);
      });
      if (!Object.keys(stats).length) return;
      setLiveStats(stats);
      const user = stats.cam_user_facing, front = stats.cam_front_facing;
      setLiveFeatures({
        cam_user_facing: user ? {
          postureShift: Math.min(1, user.motion * 14),
          aggressionMotion: Math.min(1, Math.max(0, user.motion - 0.05) * 10),
          fallVelocity: user.centroidY > 0.72 && user.motion > 0.03 ? 0.8 : 0,
          slumpAngleDeg: user.centroidY > 0.62 ? 55 : 15,
          concealmentMotion: Math.min(1, Math.max(0, user.motion - 0.02) * 8),
        } : {},
        cam_front_facing: front ? {
          densityDivergence: Math.min(1, front.motion * 12),
          crowdSurge: Math.min(1, Math.max(0, front.motion - 0.06) * 9),
          laneDrift: Math.min(1, Math.abs(front.centroidX - 0.5) * 1.6),
          weaving: Math.min(1, Math.max(0, front.motion - 0.03) * 7),
          zoneBreach: front.presence && front.centroidY > 0.55 ? 0.75 : 0,
        } : {},
      });
    }, 500);
    return () => clearInterval(timer);
  }, [live]);

  useEffect(() => () => { streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop())); }, []);

  const queueForSpoc = () => {
    setQueue((q) => [...q, {
      id: (q.at(-1)?.id ?? 0) + 1, severity: triage.severity, triggers: triage.activeTriggers,
      state: 'pending_spoc', stateVersion: 1, at: new Date().toISOString(), evidence: captureEvidence(),
    }]);
    logAudit('spoc.queue', `${triage.severity}: ${triage.activeTriggers.join(', ')}`);
  };
  const decide = () => {
    if (!confirm) return;
    setQueue((q) => q.map((item) => item.id === confirm.item.id
      ? { ...item, state: confirm.decision, stateVersion: item.stateVersion + 1 } : item));
    logAudit(`spoc.${confirm.decision}`, `item ${confirm.item.id} version ${confirm.item.stateVersion}`);
    setConfirm(null);
  };

  return (
    <Page title="Dual-Camera Multi-Agent Triage">
      <p className="note bad" role="alert"><strong>Blind spots:</strong> {RIG.blindSpotDisclosure}</p>
      <p>
        Six versioned specialist agents - Sharir Sanket, Haath Nazar, Sadak Niyam, Suraksha Ghera, Saans Sanket and Awaaz Sanket - run on-device, coordinated by Samanvay Saathi with SPOC Salahkar recommending the SOP, over two cameras, a coordinator fuses consensus and conflict,
        and a SPOC approves every action. Raw video stays on the edge. Scores are observations for human review,
        never proof of an offence, intoxication or medical impairment. This does not replace 112.
      </p>

      <div className="row" role="group" aria-label="Camera view">
        {RIG.cameras.map((c) => (
          <button key={c.id} type="button" className={view === c.id ? 'btn' : 'btn ghost'} onClick={() => setView(c.id)}>
            {c.id === 'cam_user_facing' ? 'User-facing camera' : 'Front-facing camera'}
          </button>
        ))}
      </div>

      <section aria-label="Live cameras">
        <h2>Live cameras and full analysis</h2>
        <p>
          Press start and allow camera access. Frames are analysed on this device only; raw video is not uploaded.
          Presence is tracked anonymously (for example anonymous-track-1). There is no face recognition or identity matching:
          identification here means identifying the event, zone and anonymous track for the SPOC, never naming a person.
        </p>
        <div className="row">
          {!live
            ? <button type="button" className="btn" onClick={() => void startCameras()}>Start live cameras</button>
            : <button type="button" className="btn" onClick={stopCameras}>Stop live cameras</button>}
          <button type="button" className="btn ghost" onClick={() => {
            setAlertsOn(true);
            if ('Notification' in window) void Notification.requestPermission();
          }}>Enable full alerting to SPOC queue</button>
        </div>
        {liveError && <p className="note bad" role="alert">{liveError}</p>}
        {alertsOn && <p role="status">Full alerting on: ELEVATED and CRITICAL live triage is auto-queued for SPOC approval, once per trigger set.</p>}
        <div className="row">
          {RIG.cameras.map((c) => (
            <figure key={c.id}>
              <video
                ref={(el) => { videoRefs.current[c.id] = el; }}
                autoPlay playsInline muted
                aria-label={c.id === 'cam_user_facing' ? 'Live user-facing camera' : 'Live front-facing camera'}
                style={{ width: '100%', maxWidth: 480, aspectRatio: '16 / 9', background: '#000', borderRadius: 12 }}
              />
              <figcaption>
                {c.id === 'cam_user_facing' ? 'User-facing camera' : 'Front-facing camera'} -{' '}
                {liveStats[c.id]
                  ? `motion ${Math.round(liveStats[c.id]!.motion * 100)}%, brightness ${Math.round(liveStats[c.id]!.brightness * 100)}%, ${liveStats[c.id]!.presence ? `presence ${liveStats[c.id]!.trackId}` : 'no presence'}`
                  : live ? 'waiting for frames' : 'offline'}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section aria-label="Camera health">
        <h2>{cam.id}</h2>
        <p>{cam.role}. {cam.online ? 'Online' : 'Offline'}, {cam.fps} fps, subject about {cam.distanceM} m, {cam.calibrated ? 'calibrated' : 'not calibrated'}, frame quality {Math.round(cam.frameQuality * 100)}%.</p>
      </section>

      <label>Scenario{' '}
        <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
          {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label>Confidence threshold {threshold.toFixed(2)}{' '}
        <input type="range" min={0.3} max={0.9} step={0.05} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
      </label>
      <label>Agent layer{' '}
        <select value={layer} onChange={(e) => setLayer(e.target.value)}>
          <option value="all">All agents</option>
          {AGENT_NETWORK.map((a) => <option key={a.agent} value={a.agent}>{a.displayName} ({a.displayMeaning})</option>)}
        </select>
      </label>

      <section aria-label="Agent scores">
        <h2>Agent scores</h2>
        {shown.map((o) => (
          <article key={`${o.agent}-${o.camera}`}>
            <h3>{o.displayName} <small>{o.agent} - {o.modelVersion} on {o.camera}</small></h3>
            <meter min={0} max={1} value={o.score} aria-label={`${o.agent} score`} />
            <p>
              Score {o.score.toFixed(2)}, uncertainty {o.uncertainty.toFixed(2)}, quality gate {o.quality_gate},
              distance {o.sensor_distance_ok ? 'ok' : 'out of range'}, calibration {o.calibration_ok ? 'ok' : 'missing'}
              {o.evidentiary ? '' : ', non-evidentiary corroboration only'}.
            </p>
            <p>{o.explanation}{o.triggers.length ? ` Triggers: ${o.triggers.join(', ')}.` : ''}</p>
          </article>
        ))}
      </section>

      <section aria-label="Triage and SPOC recommendation">
        <h2>Triage: {triage.severity}</h2>
        <p>
          Consensus {triage.consensusScore.toFixed(2)}, conflict {triage.conflictScore.toFixed(2)},
          uncertainty {triage.uncertainty.toFixed(2)}, TTL {triage.ttlSeconds} seconds, dedupe key {triage.dedupeKey}.
        </p>
        {triage.recommendedSops.length ? (
          <ul>{triage.recommendedSops.map((s) => <li key={s.trigger}><strong>{s.trigger}:</strong> {s.sop}</li>)}</ul>
        ) : <p>No trigger crossed the threshold. Nothing is queued.</p>}
        <button type="button" className="btn" disabled={!triage.activeTriggers.length} onClick={queueForSpoc}>
          Queue for SPOC approval
        </button>
      </section>

      <section aria-label="SPOC approval queue">
        <h2>SPOC approval queue</h2>
        {queue.length === 0 ? <p>Queue is empty. Published advisories are the only public output.</p> : (
          <ul>
            {queue.map((item) => (
              <li key={item.id}>
                #{item.id} {item.severity} - {item.triggers.join(', ') || 'no triggers'} - {item.state} (version {item.stateVersion}){' '}
                {item.evidence && <img src={item.evidence} alt="Evidence still captured on device" width={160} />} {item.state === 'pending_spoc' && <>
                  <button type="button" onClick={() => setConfirm({ item, decision: 'approved' })}>Approve SOP</button>{' '}
                  <button type="button" onClick={() => setConfirm({ item, decision: 'rejected' })}>Reject</button>
                </>}
                {item.state === 'approved' && (
                  <button type="button" onClick={() => setConfirm({ item, decision: 'published' })}>Publish advisory</button>
                )}
                {(item.state === 'approved' || item.state === 'published') && (
                  <span>
                    {' '}Team send-out (SPOC approved): <a href="tel:112">Call 112</a>, <a href="tel:108">Ambulance 108</a>,{' '}
                    <a href="tel:101">Fire 101</a>. Brief: {item.severity} - {item.triggers.join(', ')}. Send the nearest site team to observe safely; do not confront.
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirm && (
        <div role="dialog" aria-modal="true" aria-label="Confirm SPOC decision">
          <h2>Confirm {confirm.decision}</h2>
          <p>This is irreversible and recorded in the audit log. It does not auto-dispatch anyone or replace 112.</p>
          <button type="button" className="btn" onClick={decide}>Confirm {confirm.decision}</button>{' '}
          <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}

      <section aria-label="Stored audit log">
        <h2>Stored audit log</h2>
        <p>Queue, decisions and evidence stills are stored in this browser (localStorage) and restored on reload. Server storage activates when the worker D1 binding is attached; the same state machine and audit shape are used there.</p>
        <button type="button" className="btn ghost" onClick={() => {
          const blob = new Blob([JSON.stringify({ queue, audit }, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'make-india-safe-spoc-export.json'; a.click();
          URL.revokeObjectURL(a.href);
        }}>Export queue and audit JSON</button>
        {audit.length === 0 ? <p>No audit entries yet.</p> : (
          <ul>{audit.slice(0, 20).map((entry, i) => <li key={i}>{entry.at} - {entry.action} - {entry.detail}</li>)}</ul>
        )}
      </section>

      <section aria-label="Sensor limitations">
        <h2>Sensor limitations</h2>
        <ul>{SENSOR_LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </Page>
  );
}
