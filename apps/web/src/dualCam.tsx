import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  AGENT_REGISTRY,
  DUAL_CAM_RIG,
  evaluateFrameAgents,
  nervousSyncPulse,
  runAutonomousSync,
  newNervousSyncState,
  type MicroSignal,
  type NervousSyncState,
  spocAdvisor,
  triageCoordinator,
  type AgentId,
  type AgentOutput,
  type CameraId,
  type DualCamFrame,
} from '@mis/engine';
import { api, ApiError } from './api.ts';
import { reporting } from './reporting.ts';
import { Dialog, Page, when } from './ui.tsx';

export const DUAL_CAM_STATE_KEY = 'mis_dualcam_ui_v1';

interface SpocCaseItem {
  id: string;
  triggerKey: string;
  severity: 'LOW' | 'ELEVATED' | 'CRITICAL';
  place: string;
  region: 'IN';
  summary: string;
  synthetic?: boolean;
  agents?: AgentOutput[];
  sop?: { title?: string; helplines_in?: string[]; recommended_actions?: string[] };
  consensusScore: number;
  conflictScore?: number;
  blindSpotFlag: boolean;
  state: 'pending_spoc' | 'approved' | 'rejected' | 'published';
  stateVersion: number;
  decisionNote?: string;
  createdAt?: number;
  updatedAt?: number;
  publishedAt?: number | null;
}

interface ScenarioPreset {
  id: string;
  label: string;
  place: string;
  description: string;
  frames: DualCamFrame[];
}

const INDIA_SCENARIOS: ScenarioPreset[] = [
  {
    id: 'perimeter_breach',
    label: 'Perimeter Anomaly & Unattended Bag (New Delhi)',
    place: 'Metro Gate 2 Restricted Zone, New Delhi',
    description: 'Forward camera detects restricted-zone dwell and unattended bag persistence. Requires human SPOC verification.',
    frames: [
      {
        frame_id: 'del-u-1', timestamp_ms: Date.now(), camera: 'cam_user_facing',
        width: 640, height: 480, fps: 4, distance_m: 1.2, illumination_lux: 140,
        thermal_or_ir_available: false, audio_snr_db: 11,
        pose: { slump_ratio: 0.12, fall_velocity: 0.05, aggression_kinematics: 0.15, keypoint_conf: 0.9 },
        hands: { reach_persistence_s: 2.0, concealment_score: 0.15, phone_use_score: 0.1, unattended_bag_s: 0, track_conf: 0.88 },
        vitals: { roi_snr_db: 8.5, motion_artifact: 0.45 },
        speech_lip: { vad_active: false, distress_energy: 0.1, mouth_roi_energy: 0.12 },
      },
      {
        frame_id: 'del-f-1', timestamp_ms: Date.now(), camera: 'cam_front_facing',
        width: 1280, height: 720, fps: 4, distance_m: 14, illumination_lux: 260,
        homography_calibrated: true,
        hands: { reach_persistence_s: 0, concealment_score: 0.2, phone_use_score: 0, unattended_bag_s: 95, track_conf: 0.89 },
        vehicle: { lateral_weave_m: 0.1, lane_drift_ratio: 0.05, stop_line_crossed_red: false, wrong_way: false },
        perimeter: { zone_breach: true, dwell_s: 88, density_per_m2: 1.4, density_divergence: 0.28, abandoned_object_s: 95 },
      },
    ],
  },
  {
    id: 'road_compliance',
    label: 'Road Compliance & Wrong-Way Hazard (Gurugram NH-48)',
    place: 'NH-48 Express Carriageway Km 24, Gurugram',
    description: 'Homography-calibrated forward camera flags wrong-way movement and red stop-line crossing. Zero automated challan.',
    frames: [
      {
        frame_id: 'ggn-u-1', timestamp_ms: Date.now(), camera: 'cam_user_facing',
        width: 640, height: 480, fps: 4, distance_m: 1.0, illumination_lux: 190,
        thermal_or_ir_available: false, audio_snr_db: 9,
        pose: { slump_ratio: 0.1, fall_velocity: 0.02, aggression_kinematics: 0.1, keypoint_conf: 0.92 },
        hands: { reach_persistence_s: 1.0, concealment_score: 0.05, phone_use_score: 0.2, unattended_bag_s: 0, track_conf: 0.9 },
        vitals: { roi_snr_db: 10.2, motion_artifact: 0.5 },
        speech_lip: { vad_active: true, distress_energy: 0.35, mouth_roi_energy: 0.3 },
      },
      {
        frame_id: 'ggn-f-1', timestamp_ms: Date.now(), camera: 'cam_front_facing',
        width: 1280, height: 720, fps: 4, distance_m: 22, illumination_lux: 420,
        homography_calibrated: true,
        vehicle: { lateral_weave_m: 0.95, lane_drift_ratio: 0.72, stop_line_crossed_red: true, wrong_way: true, speed_kmh: 82, speed_limit_kmh: 60 },
        perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 0.4, density_divergence: 0.1, abandoned_object_s: 0 },
      },
    ],
  },
  {
    id: 'suspected_impairment',
    label: 'Suspected Impairment / Medical Distraction Cues (Bengaluru)',
    place: 'Outer Ring Road Bellandur Corridor, Bengaluru',
    description: 'Cabin slump + prolonged handheld distraction corroborated with forward lane weaving. Non-evidentiary safety cues only.',
    frames: [
      {
        frame_id: 'blr-u-1', timestamp_ms: Date.now(), camera: 'cam_user_facing',
        width: 640, height: 480, fps: 4, distance_m: 1.0, illumination_lux: 110,
        thermal_or_ir_available: true, audio_snr_db: 13,
        pose: { slump_ratio: 0.84, fall_velocity: 0.32, aggression_kinematics: 0.08, keypoint_conf: 0.91 },
        hands: { reach_persistence_s: 11, concealment_score: 0.1, phone_use_score: 0.84, unattended_bag_s: 0, track_conf: 0.88 },
        vitals: { roi_snr_db: 16.5, breathing_bpm: 7, pulse_bpm: 118, motion_artifact: 0.22 },
        speech_lip: { vad_active: true, distress_energy: 0.52, mouth_roi_energy: 0.58 },
      },
      {
        frame_id: 'blr-f-1', timestamp_ms: Date.now(), camera: 'cam_front_facing',
        width: 1280, height: 720, fps: 4, distance_m: 15, illumination_lux: 240,
        homography_calibrated: true,
        vehicle: { lateral_weave_m: 1.28, lane_drift_ratio: 0.86, stop_line_crossed_red: false, wrong_way: false },
        perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 0.5, density_divergence: 0.1, abandoned_object_s: 0 },
      },
    ],
  },
  {
    id: 'public_distress',
    label: 'Public Distress & Crowd Surge (Mumbai)',
    place: 'Dadar West Footbridge Approach, Mumbai',
    description: 'High crowd density divergence on cam_front_facing with corroborated distress cues. Routes to SPOC and calm rerouting.',
    frames: [
      {
        frame_id: 'bom-u-1', timestamp_ms: Date.now(), camera: 'cam_user_facing',
        width: 640, height: 480, fps: 4, distance_m: 1.4, illumination_lux: 95,
        thermal_or_ir_available: false, audio_snr_db: 12,
        pose: { slump_ratio: 0.2, fall_velocity: 0.72, aggression_kinematics: 0.74, keypoint_conf: 0.85 },
        hands: { reach_persistence_s: 4, concealment_score: 0.1, phone_use_score: 0.15, unattended_bag_s: 0, track_conf: 0.82 },
        vitals: { roi_snr_db: 6.4, motion_artifact: 0.72 },
        speech_lip: { vad_active: true, distress_energy: 0.88, mouth_roi_energy: 0.82 },
      },
      {
        frame_id: 'bom-f-1', timestamp_ms: Date.now(), camera: 'cam_front_facing',
        width: 1280, height: 720, fps: 4, distance_m: 12, illumination_lux: 180,
        homography_calibrated: true,
        vehicle: { lateral_weave_m: 0.05, lane_drift_ratio: 0.05, stop_line_crossed_red: false, wrong_way: false },
        perimeter: { zone_breach: false, dwell_s: 20, density_per_m2: 5.4, density_divergence: 0.88, abandoned_object_s: 0 },
      },
    ],
  },
  {
    id: 'routine',
    label: 'Routine Observation (Normal Baseline)',
    place: 'Rajiv Chowk Concourse, New Delhi',
    description: 'All sensors within routine bounds. Demonstrates zero false-alarm escalation.',
    frames: [
      {
        frame_id: 'ok-u-1', timestamp_ms: Date.now(), camera: 'cam_user_facing',
        width: 640, height: 480, fps: 4, distance_m: 1.1, illumination_lux: 180,
        thermal_or_ir_available: false, audio_snr_db: 10,
        pose: { slump_ratio: 0.08, fall_velocity: 0.02, aggression_kinematics: 0.04, keypoint_conf: 0.94 },
        hands: { reach_persistence_s: 0.5, concealment_score: 0.02, phone_use_score: 0.05, unattended_bag_s: 0, track_conf: 0.91 },
        vitals: { roi_snr_db: 9.0, motion_artifact: 0.4 },
        speech_lip: { vad_active: false, distress_energy: 0.05, mouth_roi_energy: 0.06 },
      },
      {
        frame_id: 'ok-f-1', timestamp_ms: Date.now(), camera: 'cam_front_facing',
        width: 1280, height: 720, fps: 4, distance_m: 18, illumination_lux: 320,
        homography_calibrated: true,
        vehicle: { lateral_weave_m: 0.12, lane_drift_ratio: 0.08, stop_line_crossed_red: false, wrong_way: false },
        perimeter: { zone_breach: false, dwell_s: 5, density_per_m2: 0.8, density_divergence: 0.08, abandoned_object_s: 0 },
      },
    ],
  },
];

const ALL_AGENTS: AgentId[] = [
  'body_gesture_agent',
  'hand_object_agent',
  'vehicle_compliance_agent',
  'perimeter_threat_agent',
  'vitals_proxy_agent',
  'speech_lip_anomaly_agent',
];

type PendingModal =
  | { kind: 'queue' }
  | { kind: 'decide'; item: SpocCaseItem; decision: 'approved' | 'rejected' }
  | { kind: 'publish'; item: SpocCaseItem };

function loadUiPrefs() {
  try {
    const raw = localStorage.getItem(DUAL_CAM_STATE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as { cameraView?: 'paired' | CameraId; activeLayers?: AgentId[]; threshold?: number; scenarioId?: string };
      return {
        cameraView: p.cameraView ?? 'paired',
        activeLayers: Array.isArray(p.activeLayers) && p.activeLayers.length ? p.activeLayers : ALL_AGENTS,
        threshold: typeof p.threshold === 'number' ? p.threshold : 0.5,
        scenarioId: p.scenarioId ?? INDIA_SCENARIOS[0]!.id,
      };
    }
  } catch { /* ignore */ }
  return { cameraView: 'paired' as const, activeLayers: ALL_AGENTS, threshold: 0.5, scenarioId: INDIA_SCENARIOS[0]!.id };
}


interface LiveStats { motion: number; brightness: number; centroidX: number; centroidY: number; presence: boolean }

function analyseLiveFrame(video: HTMLVideoElement, prev: { data: Uint8ClampedArray | null }): LiveStats {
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
  return {
    motion: changed / total,
    brightness: bright / total / 255,
    centroidX: changed ? sumX / changed / 96 : 0.5,
    centroidY: changed ? sumY / changed / 54 : 0.5,
    presence: changed / total > 0.004,
  };
}

function liveFrames(stats: Partial<Record<CameraId, LiveStats>>): DualCamFrame[] {
  const now = Date.now();
  const frames: DualCamFrame[] = [];
  const user = stats.cam_user_facing, front = stats.cam_front_facing;
  if (user) frames.push({
    frame_id: `live-u-${now}`, timestamp_ms: now, camera: 'cam_user_facing',
    width: 640, height: 480, fps: 12, distance_m: 1.2, illumination_lux: Math.round(user.brightness * 400),
    pose: {
      slump_ratio: user.centroidY > 0.62 ? 0.75 : 0.15,
      fall_velocity: user.centroidY > 0.72 && user.motion > 0.03 ? 0.8 : 0.05,
      aggression_kinematics: Math.min(1, Math.max(0, user.motion - 0.05) * 10),
      keypoint_conf: user.presence ? 0.85 : 0.4,
    },
    hands: { reach_persistence_s: user.motion * 100, concealment_score: Math.min(1, Math.max(0, user.motion - 0.02) * 8), phone_use_score: 0, unattended_bag_s: 0, track_conf: 0.8 },
    vitals: { roi_snr_db: user.presence && user.motion < 0.02 ? 13 : 6, motion_artifact: Math.min(1, user.motion * 10) },
    speech_lip: { vad_active: false, distress_energy: 0, mouth_roi_energy: Math.min(1, user.motion * 6) },
  });
  if (front) frames.push({
    frame_id: `live-f-${now}`, timestamp_ms: now, camera: 'cam_front_facing',
    width: 1280, height: 720, fps: 12, distance_m: 14, illumination_lux: Math.round(front.brightness * 600),
    homography_calibrated: true,
    hands: { reach_persistence_s: 0, concealment_score: 0, phone_use_score: 0, unattended_bag_s: 0, track_conf: 0.8 },
    vehicle: { lateral_weave_m: Math.min(1.5, front.motion * 20), lane_drift_ratio: Math.min(1, Math.abs(front.centroidX - 0.5) * 1.6), stop_line_crossed_red: false, wrong_way: false },
    perimeter: { zone_breach: front.presence && front.centroidY > 0.55, dwell_s: front.presence ? 70 : 0, density_per_m2: front.motion * 30, density_divergence: Math.min(1, front.motion * 12), abandoned_object_s: 0 },
  });
  return frames;
}

function LiveCameras() {
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const [lost, setLost] = useState(false);
  const [stats, setStats] = useState<Partial<Record<CameraId, LiveStats>>>({});
  const [signals, setSignals] = useState<MicroSignal[]>([]);
  const [syncQuality, setSyncQuality] = useState(0);
  const [pulse, setPulse] = useState(0);
  const videoRefs = useRef<Partial<Record<CameraId, HTMLVideoElement | null>>>({});
  const streamsRef = useRef<MediaStream[]>([]);
  const prevRef = useRef<Record<CameraId, { data: Uint8ClampedArray | null }>>({ cam_user_facing: { data: null }, cam_front_facing: { data: null } });
  const syncRef = useRef<NervousSyncState>(newNervousSyncState());

  const stop = () => {
    streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    streamsRef.current = []; reporting.liveEnd(); setLive(false); setLost(false); setStats({}); setSignals([]);
  };

  const start = async () => {
    setError('');
    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const open = (facingMode: string, deviceId?: string) => navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode }, audio: false,
      });
      const userStream = await open('user', cams[0]?.deviceId);
      let frontStream: MediaStream | null = null;
      try { frontStream = await open('environment', cams[1]?.deviceId); } catch { frontStream = null; }
      streamsRef.current = frontStream ? [userStream, frontStream] : [userStream];
      if (videoRefs.current.cam_user_facing) videoRefs.current.cam_user_facing.srcObject = userStream;
      if (frontStream && videoRefs.current.cam_front_facing) videoRefs.current.cam_front_facing.srcObject = frontStream;
      if (!frontStream) setError('Only one camera could be opened. Connect a second camera for the front-facing view. Blind spots remain either way.');
      setLive(true);
    } catch {
      setError('Camera permission denied or no camera found. Allow camera access in the browser address bar, then press Start live cameras again.');
    }
  };

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      const next: Partial<Record<CameraId, LiveStats>> = {};
      (Object.keys(videoRefs.current) as CameraId[]).forEach((id) => {
        const video = videoRefs.current[id];
        // An unplugged camera leaves its last picture on the screen, which would look like a calm scene.
        const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
        if (video && video.readyState >= 2 && track?.readyState === 'live' && !track.muted) next[id] = analyseLiveFrame(video, prevRef.current[id]);
      });
      const frames = liveFrames(next); setStats(next); reporting.live(frames, next); setLost(frames.length < streamsRef.current.length);
      if (!frames.length) { setSignals([]); setSyncQuality(0); return; }
      const result = nervousSyncPulse(syncRef.current, frames, next);
      syncRef.current = result.state;
      setSignals(result.signals);
      setSyncQuality(result.syncQuality);
      setPulse(result.state.pulse);
      try {
        localStorage.setItem('mis_dualcam_live_v1', JSON.stringify({
          at: new Date().toISOString(), stats: next, pulse: result.state.pulse,
          syncQuality: result.syncQuality, parentScores: result.parentScores,
          signals: result.signals.map((s) => ({ id: s.id, score: s.score, uncertainty: s.uncertainty })),
        }));
      } catch { /* ignore */ }
    }, 500);
    return () => clearInterval(timer);
  }, [live]);

  useEffect(() => () => { reporting.liveEnd(); streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop())); }, []);

  const top = [...signals].sort((a, b) => b.score - a.score).slice(0, 8);
  return (
    <section className="card" aria-labelledby="live-cameras" style={{ marginTop: '1rem' }}>
      <h2 id="live-cameras">Live camera movement test (experimental)</h2>
      <p>
        This uses your real camera, but it only measures movement and brightness, twice a second. The scores below
        are estimated from those two numbers. They do not recognise falls, weapons, lane changes, zone breaches or
        vital signs. The scores go into the reporting log on this device, and staff who are signed in also save
        them on the server. Presence means movement was seen; there is no face recognition.
        Video never leaves this device.
      </p>
      <div className="row">
        {!live
          ? <button type="button" className="btn" onClick={() => void start()}>Start live cameras</button>
          : <button type="button" className="btn" onClick={stop}>Stop live cameras</button>}
        {live && <span role="status">Sync pulse {pulse}, sync quality {syncQuality.toFixed(2)}, {signals.length} micro-agents firing</span>}
      </div>
      {error && <p className="note bad" role="alert">{error}</p>}
      {live && lost && <p className="note bad" role="alert">A camera has stopped sending pictures. Its view is not being watched. Do not read this as all clear.</p>}
      <div className="row">
        {(['cam_user_facing', 'cam_front_facing'] as CameraId[]).map((id) => (
          <figure key={id}>
            <video
              ref={(el) => { videoRefs.current[id] = el; }}
              autoPlay playsInline muted
              aria-label={id === 'cam_user_facing' ? 'Live user-facing camera' : 'Live front-facing camera'}
              style={{ width: '100%', maxWidth: 480, aspectRatio: '16 / 9', background: '#000', borderRadius: 12 }}
            />
            <figcaption>
              {id} - {stats[id]
                ? `motion ${Math.round(stats[id]!.motion * 100)}%, brightness ${Math.round(stats[id]!.brightness * 100)}%, ${stats[id]!.presence ? 'anonymous presence tracked' : 'no presence'}`
                : live ? 'waiting for frames' : 'offline'}
            </figcaption>
          </figure>
        ))}
      </div>
      {top.length > 0 && (
        <ul>
          {top.map((signal) => (
            <li key={`${signal.camera}-${signal.id}`}>
              {signal.display_name} on {signal.camera}: score {signal.score.toFixed(2)}, uncertainty {signal.uncertainty.toFixed(2)}, gate {signal.quality_gate}
              {signal.evidentiary ? '' : ' (non-evidentiary)'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DualCamPage() {
  const initial = useMemo(() => loadUiPrefs(), []);
  const [cameraView, setCameraView] = useState<'paired' | CameraId>(initial.cameraView);
  const [activeLayers, setActiveLayers] = useState<AgentId[]>(initial.activeLayers);
  const [threshold, setThreshold] = useState<number>(initial.threshold);
  const [scenarioId, setScenarioId] = useState<string>(initial.scenarioId);

  const [cases, setCases] = useState<SpocCaseItem[]>([]);
  const [publicFeed, setPublicFeed] = useState<SpocCaseItem[]>([]);
  const [signedIn, setSignedIn] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [modal, setModal] = useState<PendingModal | null>(null);
  const [modalNote, setModalNote] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  const scenario = useMemo(
    () => INDIA_SCENARIOS.find((s) => s.id === scenarioId) ?? INDIA_SCENARIOS[0]!,
    [scenarioId],
  );

  // Run all 6 versioned data-science agents locally on-device.
  const allOutputs = useMemo(
    () => scenario.frames.flatMap((f) => evaluateFrameAgents(f)),
    [scenario],
  );

  const filteredOutputs = useMemo(
    () =>
      allOutputs.filter(
        (o) =>
          activeLayers.includes(o.agent) &&
          (cameraView === 'paired' || o.camera === cameraView),
      ),
    [allOutputs, activeLayers, cameraView],
  );

  const triage = useMemo(() => triageCoordinator(allOutputs, { threshold }), [allOutputs, threshold]);
  const autonomous = useMemo(() => runAutonomousSync(allOutputs), [allOutputs]);
  const sop = useMemo(() => spocAdvisor(triage), [triage]);

  // Persist UI state so Open Agentic Web site-actions.js stays synced.
  useEffect(() => {
    try {
      localStorage.setItem(
        DUAL_CAM_STATE_KEY,
        JSON.stringify({
          cameraView,
          activeLayers,
          threshold,
          scenarioId,
          rig: DUAL_CAM_RIG,
          agentOutputs: allOutputs,
          triage,
          sop,
        }),
      );
    } catch { /* ignore */ }
  }, [cameraView, activeLayers, threshold, scenarioId, allOutputs, triage, sop]);

  // Listen to Open Agentic Web action updates from site-actions.js.
  useEffect(() => {
    const onExt = () => {
      const next = loadUiPrefs();
      setCameraView(next.cameraView);
      setActiveLayers(next.activeLayers);
      setThreshold(next.threshold);
      setScenarioId(next.scenarioId);
    };
    window.addEventListener('mis-dualcam-update', onExt);
    return () => window.removeEventListener('mis-dualcam-update', onExt);
  }, []);

  const refreshFeeds = useCallback(async () => {
    try {
      const pub = await api.get<{ region: string; cases: SpocCaseItem[] }>('/public/spoc-feed');
      setPublicFeed(Array.isArray(pub.cases) ? pub.cases : []);
    } catch { /* ignore */ }
    try {
      const sess = await api.get<{ signedIn: boolean }>('/session');
      setSignedIn(Boolean(sess.signedIn));
      if (sess.signedIn) {
        const q = await api.get<{ region: string; cases: SpocCaseItem[] }>('/spoc/cases');
        setCases(Array.isArray(q.cases) ? q.cases : []);
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void refreshFeeds(); }, [refreshFeeds]);

  const toggleLayer = (id: AgentId) => {
    setActiveLayers((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id],
    );
  };

  const executeConfirmedAction = async () => {
    if (!modal) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (modal.kind === 'queue') {
        const res = await api.post<{ id: string; state: string; stateVersion: number }>('/spoc/cases', {
          triggerKey: triage.primary_trigger,
          severity: triage.severity,
          place: scenario.place,
          summary: modalNote.trim() || triage.summary,
          agents: allOutputs,
          sop,
          consensusScore: triage.consensus_score,
          conflictScore: triage.conflict_score,
          region: 'IN',
          synthetic: true,
        });
        setStatusMsg(`Queued SPOC case ${res.id} (state: ${res.state}, version ${res.stateVersion}).`);
      } else if (modal.kind === 'decide') {
        const res = await api.post<{ id: string; state: string; stateVersion: number }>(
          `/spoc/cases/${modal.item.id}/decide`,
          {
            decision: modal.decision,
            stateVersion: modal.item.stateVersion,
            note: modalNote.trim() || `SPOC ${modal.decision} after human review.`,
          },
        );
        setStatusMsg(`SPOC case ${res.id} marked ${res.state} (version ${res.stateVersion}).`);
      } else if (modal.kind === 'publish') {
        const res = await api.post<{ id: string; state: string; stateVersion: number }>(
          `/spoc/cases/${modal.item.id}/publish`,
          {
            stateVersion: modal.item.stateVersion,
            advisoryNote: modalNote.trim() || `SPOC-verified public safety advisory for ${modal.item.place}.`,
          },
        );
        setStatusMsg(`Published SPOC case ${res.id} to public feed (version ${res.stateVersion}).`);
      }
      setModal(null);
      setModalNote('');
      await refreshFeeds();
    } catch (e) {
      if (e instanceof ApiError) {
        setErrorMsg(`${e.status === 409 ? 'Optimistic concurrency conflict (409): ' : ''}${e.message}`);
      } else {
        setErrorMsg('Action failed. Ensure you are signed in to the Staff Control Room.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      title="Dual-Cam Multi-Agent Triage & SPOC Console (India Only)"
      lead="On-device dual-camera intelligence (cam_user_facing + cam_front_facing) coordinated by Suraksha Samanvayak and SPOC Salahkar with explicit sensor quality gates, blind-spot disclosures, and human SPOC approval."
    >
      {/* Explicit India-only + Blind-Spot Disclosure Banner */}
      <div className="note warn" role="region" aria-label="Dual-camera blind spot and India-only disclosure">
        <p>
          <strong>India Only ({DUAL_CAM_RIG.region}) | Hardware Mode: {DUAL_CAM_RIG.rig_mode} (blind_spot_flag: true)</strong>
        </p>
        <p>{DUAL_CAM_RIG.coverage_note}</p>
        <ul>
          {DUAL_CAM_RIG.blind_spots.map((b) => <li key={b}>{b}</li>)}
        </ul>
        <p>
          Zero facial recognition, zero PII tracking, zero raw video upload by default, zero automated accusations, and zero 112 auto-dispatch.
        </p>
      </div>

      {/* Stagewise Automated Pipeline Output Summary (Stages 1 -> 6) */}
      <section className="card" aria-labelledby="stagewise-pipeline" style={{ marginTop: '1rem' }}>
        <div className="row between">
          <h2 id="stagewise-pipeline" style={{ margin: 0 }}>Stagewise Automated Pipeline Output (Stages 1 to 6)</h2>
          <span className="tag st-resolved">Live Automated Flow</span>
        </div>
        <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem', listStyle: 'none', padding: 0, margin: '0.75rem 0 0' }}>
          <li className="card" style={{ margin: 0 }}>
            <strong>1. Edge Ingestion</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {scenario.frames.length} paired frames ({DUAL_CAM_RIG.rig_mode}, {DUAL_CAM_RIG.region}). Raw video stays on-device.
            </p>
          </li>
          <li className="card" style={{ margin: 0 }}>
            <strong>2. Six Data-Science Agents</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {allOutputs.filter((o) => o.quality_gate === 'ok').length} OK / {allOutputs.filter((o) => o.quality_gate === 'degraded').length} degraded / {allOutputs.filter((o) => o.quality_gate === 'unsupported').length} unsupported.
            </p>
          </li>
          <li className="card" style={{ margin: 0 }}>
            <strong>3. Autonomous Sync Bus</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {autonomous.roundsUsed} rounds, {autonomous.messages.length} peer messages ({autonomous.completed ? 'synced' : `${autonomous.missing.length} gap(s)`}).
            </p>
          </li>
          <li className="card" style={{ margin: 0 }}>
            <strong>4. Triage &amp; India SOP</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {triage.severity}: <code>{triage.primary_trigger}</code> (consensus {Math.round(triage.consensus_score * 100)}%, helplines {sop.helplines_in.join('/')}).
            </p>
          </li>
          <li className="card" style={{ margin: 0 }}>
            <strong>5. SPOC Approval Queue</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {signedIn ? `${cases.filter((c) => c.state === 'pending_spoc').length} pending / ${cases.filter((c) => c.state === 'approved').length} approved` : 'Staff sign-in required (human gate)'}.
            </p>
          </li>
          <li className="card" style={{ margin: 0 }}>
            <strong>6. Public Safety Feed</strong>
            <p className="muted" style={{ fontSize: '0.84rem', margin: '0.25rem 0 0' }}>
              {publicFeed.length} SPOC-published India advisories (pending &amp; synthetic cases hidden).
            </p>
          </li>
        </ol>
      </section>

      {/* Camera Switcher, Scenario Selector & Confidence Threshold */}
      <section className="card" aria-labelledby="dual-controls">
        <h2 id="dual-controls">Dual-Camera Switcher &amp; On-Device Telemetry Controls</h2>
        <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <button
            type="button"
            className={`btn small ${cameraView === 'paired' ? 'primary' : ''}`}
            onClick={() => setCameraView('paired')}
          >
            Paired Dual-Cam (2 Cameras)
          </button>
          <button
            type="button"
            className={`btn small ${cameraView === 'cam_user_facing' ? 'primary' : ''}`}
            onClick={() => setCameraView('cam_user_facing')}
          >
            cam_user_facing (Cabin / Upper Body)
          </button>
          <button
            type="button"
            className={`btn small ${cameraView === 'cam_front_facing' ? 'primary' : ''}`}
            onClick={() => setCameraView('cam_front_facing')}
          >
            cam_front_facing (Forward Scene / Road)
          </button>
        </div>

        <div className="row" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
          <label style={{ maxWidth: '100%', minWidth: 0 }}>
            <strong>Made-up example:</strong>{' '}
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} style={{ maxWidth: '100%' }}>
              {INDIA_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>

          <label style={{ maxWidth: '100%', minWidth: 0 }}>
            <strong>Triage Confidence Threshold: {Math.round(threshold * 100)}%</strong>{' '}
            <input
              type="range"
              min={0.25}
              max={0.85}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              style={{ maxWidth: '100%' }}
            />
          </label>
        </div>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          <strong>Every number below comes from this written example, not from a camera.</strong> Place: {scenario.place} | {scenario.description}
        </p>

        <div className="row" style={{ flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.75rem' }}>
          <span className="muted">Filter Agent Layers:</span>
          {ALL_AGENTS.map((aid) => {
            const on = activeLayers.includes(aid);
            return (
              <button
                key={aid}
                type="button"
                className={`btn small ${on ? 'primary' : ''}`}
                onClick={() => toggleLayer(aid)}
              >
                {AGENT_REGISTRY[aid].short_name}
              </button>
            );
          })}
        </div>
      </section>

      {/* 6 Independent Data-Science Agents */}
      <section aria-labelledby="agent-meters" style={{ marginTop: '1rem' }}>
        <h2 id="agent-meters">Independent Data-Science Agents (Versioned Models &amp; Quality Gates)</h2>
        <div className="grid">
          {filteredOutputs.map((out, idx) => (
            <article key={`${out.agent}-${out.camera}-${idx}`} className="card">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>{out.display_name}</h3>
                <span className={`tag ${out.quality_gate === 'ok' ? 'st-resolved' : out.quality_gate === 'degraded' ? 'sev-medium' : 'sev-critical'}`}>
                  Gate: {out.quality_gate.toUpperCase()}
                </span>
              </div>
              <p className="muted" style={{ fontSize: '0.85rem', margin: '0.25rem 0' }}>
                Camera: <code>{out.camera}</code> | Model: <code>{out.model_version}</code> | Evidentiary: <strong>No (advisory only)</strong>
              </p>
              <div style={{ margin: '0.5rem 0' }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span>Score: <strong>{Math.round(out.score * 100)}%</strong></span>
                  <span>Uncertainty: <strong>{Math.round(out.uncertainty * 100)}%</strong></span>
                </div>
                <progress value={out.score} max={1} style={{ width: '100%' }} aria-label={`${out.display_name} score`} />
              </div>
              <p style={{ fontSize: '0.85rem', margin: '0.25rem 0' }}>
                Distance OK: <strong>{out.sensor_distance_ok ? 'Yes' : 'No'}</strong> | Calibration OK: <strong>{out.calibration_ok ? 'Yes' : 'No'}</strong>
              </p>
              <p style={{ fontSize: '0.85rem' }}>{out.rationale}</p>
              <p className="muted" style={{ fontSize: '0.8rem' }}>Limitation: {out.limitations}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Multi-Agent Fusion (Suraksha Samanvayak) + SOP Advisor (SPOC Salahkar) */}
      <section className="card" aria-labelledby="triage-sop" style={{ marginTop: '1rem' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 id="triage-sop" style={{ margin: 0 }}>{triage.display_name} &amp; {AGENT_REGISTRY.spoc_advisor.display_name}</h2>
          <span className={`tag ${triage.severity === 'CRITICAL' ? 'sev-critical' : triage.severity === 'ELEVATED' ? 'sev-high' : 'st-resolved'}`}>
            Severity: {triage.severity}
          </span>
        </div>
        <p>{triage.summary}</p>
        <p className="muted" style={{ fontSize: '0.85rem', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          Consensus: <strong>{Math.round(triage.consensus_score * 100)}%</strong> | Conflict: <strong>{Math.round(triage.conflict_score * 100)}%</strong> | Dedup: <code>{triage.dedup_key}</code> | TTL: {Math.round(triage.ttl_ms / 1000)}s | Auto-Dispatch: <strong>Disabled</strong>
        </p>

        <div className="grid" style={{ marginTop: '0.75rem' }}>
          <div>
            <h3>Recommended India SOP: {sop.title}</h3>
            <ul>
              {sop.recommended_actions.map((step) => <li key={step}>{step}</li>)}
            </ul>
            <p>
              <strong>Indian Helplines:</strong> {sop.helplines_in.join(' / ')} | <strong>Legal Basis:</strong> {sop.legal_basis_in}
            </p>
          </div>
          <div>
            <h3>Blocked Misuse Guardrails</h3>
            <ul>
              {sop.blocked_misuse.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        </div>

        <div className="row" style={{ marginTop: '0.75rem', gap: '0.75rem', flexWrap: 'wrap' }}>
          {signedIn ? (
            <button
              type="button"
              className="btn primary"
              onClick={() => { setModalNote(triage.summary); setModal({ kind: 'queue' }); }}
            >
              Queue for SPOC Approval
            </button>
          ) : (
            <Link className="btn primary" to="/control">
              Staff Sign-In Required to Queue / Approve SPOC Cases
            </Link>
          )}
          <Link className="btn" to="/agentic-web">Open Suraksha Sahayak (Agentic Web)</Link>
        </div>
      </section>

      {statusMsg && <div className="note ok" role="status" style={{ marginTop: '0.75rem' }}><p>{statusMsg}</p></div>}
      {errorMsg && <div className="note bad" role="alert" style={{ marginTop: '0.75rem' }}><p>{errorMsg}</p></div>}


      <section className="card" aria-labelledby="autonomous-sync" style={{ marginTop: '1rem' }}>
        <h2 id="autonomous-sync">Autonomous Agent Sync - Task Completion</h2>
        <p>
          Every agent works autonomously and syncs with the others: Suraksha Samanvayak assigns the task, each
          specialist publishes findings, silent agents are pinged and honestly declared unsupported, beliefs sync
          from peer evidence each round, and SPOC Salahkar only declares completion when every required agent has
          reported and conflict is within limit. Human SPOC approval is still required before any action.
        </p>
        <p role="status"><strong>{autonomous.summary}</strong></p>
        {autonomous.missing.length > 0 && <p>Gaps stated honestly: {autonomous.missing.join('; ')}.</p>}
        <ul>
          {autonomous.nodes.map((node) => (
            <li key={node.id}>{node.display_name}: {node.status}, belief {node.belief.toFixed(2)}, uncertainty {node.uncertainty.toFixed(2)}</li>
          ))}
        </ul>
        <details>
          <summary>Agent-to-agent message trace ({autonomous.messages.length} messages, {autonomous.roundsUsed} rounds)</summary>
          <ul>
            {autonomous.messages.map((message, i) => (
              <li key={i}>Round {message.round} - {message.from} to {message.to} [{message.kind}]: {message.detail}</li>
            ))}
          </ul>
        </details>
      </section>

      <LiveCameras />

      {/* SPOC Approval Queue (Authenticated Staff) */}
      <section className="card" aria-labelledby="spoc-queue" style={{ marginTop: '1rem' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="spoc-queue" style={{ margin: 0 }}>SPOC Approval Queue (Optimistic Concurrency: state_version)</h2>
          <button type="button" className="btn small" onClick={() => void refreshFeeds()}>Refresh Queue</button>
        </div>
        {!signedIn ? (
          <p className="muted">Sign in as authorised Control Room staff to review pending SPOC cases, approve/reject SOP briefs, or publish public advisories.</p>
        ) : cases.length === 0 ? (
          <p className="muted">No SPOC cases queued yet. Use "Queue for SPOC Approval" above to test the full state machine.</p>
        ) : (
          <div className="grid" style={{ marginTop: '0.75rem' }}>
            {cases.map((c) => (
              <article key={c.id} className="card">
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{c.id} ({c.triggerKey})</strong>
                  <span className="tag">{c.state} (v{c.stateVersion})</span>
                  {c.synthetic && <span className="tag test">Made-up example</span>}
                </div>
                <p style={{ margin: '0.35rem 0' }}><strong>{c.place}</strong> | Severity: {c.severity} | Region: {c.region}</p>
                <p style={{ fontSize: '0.88rem' }}>{c.summary}</p>
                {c.decisionNote && <p className="muted" style={{ fontSize: '0.82rem' }}>SPOC Note: {c.decisionNote}</p>}
                <div className="row" style={{ gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  {c.state === 'pending_spoc' && (
                    <>
                      <button
                        type="button"
                        className="btn small primary"
                        onClick={() => { setModalNote(''); setModal({ kind: 'decide', item: c, decision: 'approved' }); }}
                      >
                        Approve SOP
                      </button>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => { setModalNote(''); setModal({ kind: 'decide', item: c, decision: 'rejected' }); }}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {c.state === 'approved' && !c.synthetic && (
                    <button
                      type="button"
                      className="btn small primary"
                      onClick={() => { setModalNote(''); setModal({ kind: 'publish', item: c }); }}
                    >
                      Publish Public Advisory
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Published-Only Public Feed */}
      <section className="card" aria-labelledby="pub-spoc-feed" style={{ marginTop: '1rem' }}>
        <h2 id="pub-spoc-feed">Published Public Safety Advisories (SPOC-Approved Only, India)</h2>
        {publicFeed.length === 0 ? (
          <p className="muted">No SPOC-approved advisories are currently published. Pending or rejected cases are strictly hidden from the public feed.</p>
        ) : (
          <div className="grid">
            {publicFeed.map((p) => (
              <article key={p.id} className="card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{p.place}</strong>
                  <span className="tag st-resolved">PUBLISHED (v{p.stateVersion})</span>
                </div>
                <p>{p.summary}</p>
                <p className="muted" style={{ fontSize: '0.82rem' }}>
                  Trigger: {p.triggerKey} | Severity: {p.severity} | Published: {p.publishedAt ? when(p.publishedAt) : 'Just now'}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Mandatory Confirmation Modal for Irreversible SPOC Actions */}
      {modal && (
        <Dialog
          title={
            modal.kind === 'queue'
              ? 'Confirm Queueing Case for SPOC Review'
              : modal.kind === 'decide'
                ? `Confirm SPOC ${modal.decision.toUpperCase()} (${modal.item.id})`
                : `Confirm Publishing Public Advisory (${modal.item.id})`
          }
          onClose={() => { if (!busy) setModal(null); }}
        >
          <p>
            {modal.kind === 'queue'
              ? 'This records an auditable SPOC triage case (pending_spoc, v1). It does NOT contact 112 or issue any fine automatically.'
              : modal.kind === 'decide'
                ? `This permanently transitions ${modal.item.id} from pending_spoc (v${modal.item.stateVersion}) to ${modal.decision} in the immutable audit log.`
                : `This publishes ${modal.item.id} (v${modal.item.stateVersion}) to the public India safety feed. Confirm no private PII or raw video is included.`}
          </p>
          <label style={{ display: 'block', margin: '0.75rem 0' }}>
            <span>SPOC Verification Note (logged in immutable audit trail)</span>
            <textarea
              rows={3}
              value={modalNote}
              onChange={(e) => setModalNote(e.target.value)}
              placeholder="Enter human verification rationale..."
              style={{ width: '100%', marginTop: '0.35rem' }}
            />
          </label>
          <div className="row" style={{ gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn" disabled={busy} onClick={() => setModal(null)}>Cancel</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void executeConfirmedAction()}>
              {busy ? 'Processing...' : 'Confirm Irreversible Action'}
            </button>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
