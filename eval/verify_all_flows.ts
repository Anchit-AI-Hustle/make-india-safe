import { readFile } from 'node:fs/promises';
import {
  evaluateFrameAgents,
  nervousSyncPulse,
  newNervousSyncState,
  runAutonomousSync,
  runVitalsProxyAgent,
  spocAdvisor,
  triageCoordinator,
  type DualCamFrame,
} from '../packages/engine/src/index.ts';

interface CheckResult {
  id: string;
  section: string;
  input: string;
  expected: string;
  actual: string;
  pass: boolean;
}

const results: CheckResult[] = [];
const record = (r: CheckResult) => results.push(r);

async function run() {
  const base = {
    width: 1280,
    height: 720,
    fps: 25,
    illumination_lux: 400,
    homography_calibrated: true,
    thermal_or_ir_available: true,
    audio_snr_db: 20,
  };

  // A1: ALERT sample
  const alertFrames: DualCamFrame[] = [
    {
      ...base,
      frame_id: 'a1-u',
      timestamp_ms: Date.now(),
      camera: 'cam_user_facing',
      distance_m: 1.2,
      pose: { slump_ratio: 0.85, fall_velocity: 0.2, aggression_kinematics: 0.2, keypoint_conf: 0.92 },
      hands: { reach_persistence_s: 3, concealment_score: 0.1, phone_use_score: 0.2, unattended_bag_s: 0, track_conf: 0.9 },
      vitals: { roi_snr_db: 17, breathing_bpm: 29, pulse_bpm: 122, motion_artifact: 0.15 },
      speech_lip: { vad_active: true, distress_energy: 0.8, mouth_roi_energy: 0.78 },
    },
    {
      ...base,
      frame_id: 'a1-f',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      distance_m: 15,
      vehicle: { lateral_weave_m: 0.9, lane_drift_ratio: 0.7, stop_line_crossed_red: false, wrong_way: true, speed_kmh: 55, speed_limit_kmh: 50 },
      perimeter: { zone_breach: true, dwell_s: 90, density_per_m2: 2.0, density_divergence: 0.4, abandoned_object_s: 90 },
      hands: { reach_persistence_s: 0, concealment_score: 0, phone_use_score: 0, unattended_bag_s: 90, track_conf: 0.9 },
    },
  ];
  const alertOuts = alertFrames.flatMap((f) => evaluateFrameAgents(f));
  const mudra = alertOuts.find((o) => o.agent === 'body_gesture_agent')!;
  const sadak = alertOuts.find((o) => o.agent === 'vehicle_compliance_agent')!;
  const seema = alertOuts.find((o) => o.agent === 'perimeter_threat_agent')!;
  const alertTriage = triageCoordinator(alertOuts);
  const alertSop = spocAdvisor(alertTriage);
  record({
    id: 'A1',
    section: 'Engine ALERT',
    input: 'slump 0.85, distress 0.8, wrong_way, weave 0.9, zone_breach, bag 90s',
    expected: 'Mudra ~0.77, Sadak ~0.92, Seema ~0.85, CRITICAL consensus >= 0.80, auto_dispatch false',
    actual: `Mudra=${mudra.score}, Sadak=${sadak.score}, Seema=${seema.score}, severity=${alertTriage.severity}, consensus=${alertTriage.consensus_score}, sop=${alertSop.trigger_key}, auto_dispatch=${alertTriage.auto_dispatch}`,
    pass:
      mudra.score >= 0.75 &&
      sadak.score >= 0.9 &&
      seema.score >= 0.84 &&
      alertTriage.severity === 'CRITICAL' &&
      alertTriage.consensus_score >= 0.8 &&
      alertTriage.auto_dispatch === false,
  });

  // A2: CALM sample
  const calmFrames: DualCamFrame[] = [
    {
      ...base,
      frame_id: 'a2-u',
      timestamp_ms: Date.now(),
      camera: 'cam_user_facing',
      distance_m: 1.2,
      pose: { slump_ratio: 0.08, fall_velocity: 0.02, aggression_kinematics: 0.05, keypoint_conf: 0.94 },
      hands: { reach_persistence_s: 0.5, concealment_score: 0.02, phone_use_score: 0.05, unattended_bag_s: 0, track_conf: 0.92 },
      vitals: { roi_snr_db: 17, breathing_bpm: 16, pulse_bpm: 74, motion_artifact: 0.1 },
      speech_lip: { vad_active: false, distress_energy: 0.05, mouth_roi_energy: 0.05 },
    },
    {
      ...base,
      frame_id: 'a2-f',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      distance_m: 18,
      vehicle: { lateral_weave_m: 0.1, lane_drift_ratio: 0.05, stop_line_crossed_red: false, wrong_way: false },
      perimeter: { zone_breach: false, dwell_s: 5, density_per_m2: 0.6, density_divergence: 0.05, abandoned_object_s: 0 },
    },
  ];
  const calmOuts = calmFrames.flatMap((f) => evaluateFrameAgents(f));
  const calmTriage = triageCoordinator(calmOuts);
  record({
    id: 'A2',
    section: 'Engine CALM',
    input: 'Routine normal dual-cam frames',
    expected: 'LOW severity, 0 active triggers',
    actual: `severity=${calmTriage.severity}, triggers=${calmTriage.active_triggers.length}`,
    pass: calmTriage.severity === 'LOW' && calmTriage.active_triggers.length === 0,
  });

  // A3: Quality-gate sample (vitals 2m, no thermal)
  const qgOut = runVitalsProxyAgent({
    ...base,
    frame_id: 'a3-u',
    timestamp_ms: Date.now(),
    camera: 'cam_user_facing',
    distance_m: 2.0,
    thermal_or_ir_available: false,
    vitals: { roi_snr_db: 8.0, breathing_bpm: 34, pulse_bpm: 148, motion_artifact: 0.6 },
  });
  record({
    id: 'A3',
    section: 'Engine Quality Gate',
    input: 'vitals at 2.0m, no thermal, SNR 8 dB',
    expected: 'quality_gate=unsupported, score=0, sensor_distance_ok=false',
    actual: `quality_gate=${qgOut.quality_gate}, score=${qgOut.score}, sensor_distance_ok=${qgOut.sensor_distance_ok}`,
    pass: qgOut.quality_gate === 'unsupported' && qgOut.score === 0 && qgOut.sensor_distance_ok === false,
  });

  // A4: Nervous-sync 25 micro-agents + smoothing
  const liveStats = {
    cam_user_facing: { motion: 0.25, brightness: 0.55, presence: true },
    cam_front_facing: { motion: 0.35, brightness: 0.65, presence: true },
  };
  const ns0 = newNervousSyncState();
  const p1 = nervousSyncPulse(ns0, alertFrames, liveStats);
  const p2 = nervousSyncPulse(p1.state, alertFrames, {
    cam_user_facing: { motion: 0.02, brightness: 0.6, presence: false },
    cam_front_facing: { motion: 0.02, brightness: 0.6, presence: false },
  });
  const unique1 = new Set(p1.signals.map((s) => s.id)).size;
  const unique2 = new Set(p2.signals.map((s) => s.id)).size;
  const smoothedCheck = unique1 === 25 && unique2 === 25;
  record({
    id: 'A4',
    section: 'Engine Nervous Sync',
    input: '2 pulses through nervousSyncPulse with paired frames + liveStats',
    expected: '25 unique micro-agents firing with temporal smoothing & syncQuality > 0',
    actual: `unique_micro_agents=${unique1}/${unique2} (${p1.signals.length} camera-signals), syncQuality=${p1.syncQuality.toFixed(2)}`,
    pass: smoothedCheck && p1.syncQuality > 0,
  });

  // A5: Autonomous sync silent-agent ping -> unsupported, belief propagation, trace
  const partialOuts = alertOuts.filter((o) => o.agent !== 'vitals_proxy_agent');
  const autoRes = runAutonomousSync(partialOuts);
  const vitalsNode = autoRes.nodes.find((n) => n.id === 'vitals_proxy_agent');
  record({
    id: 'A5',
    section: 'Engine Autonomous Sync',
    input: 'Silent vitals_proxy_agent omitted from outputs',
    expected: 'Silent agent pinged & marked unsupported, belief propagation + message trace present',
    actual: `vitals_status=${vitalsNode?.status}, rounds=${autoRes.roundsUsed}, messages=${autoRes.messages.length}, missing=${autoRes.missing.length}`,
    pass: vitalsNode?.status === 'unsupported' && autoRes.messages.length > 0 && autoRes.missing.length > 0,
  });

  // E1: Local manifest & 10-agent network validation
  const manifest = JSON.parse(await readFile('apps/web/public/agent-manifest.json', 'utf8'));
  const net = JSON.parse(await readFile('apps/web/public/make_india_safe.network.json', 'utf8'));
  const agentNames = (net.tools ?? [])
    .map((t: { name?: string }) => t.name)
    .filter((n: string) => n && !n.startsWith('website_') && !n.startsWith('https://'));
  record({
    id: 'E1',
    section: 'OAW 10-Agent Network',
    input: 'apps/web/public/make_india_safe.network.json + agent-manifest.json',
    expected: '10 named agents, 16 site actions, closed peer_policy with QuakeShield Desk',
    actual: `agents=${agentNames.length}, siteActions=${manifest.actions.agentTools.length}, peerPolicy=${manifest.peer_policy.mode}, peers=${manifest.allowed_peers.join(',')}`,
    pass:
      agentNames.length === 10 &&
      manifest.actions.agentTools.length === 16 &&
      manifest.peer_policy.mode === 'closed' &&
      manifest.allowed_peers.includes('https://ngominhtam1998.github.io'),
  });

  // E2: Live external peer round-trip discovery (QuakeShield Desk)
  let peerPass = false;
  let peerActual = '';
  try {
    const t0 = Date.now();
    const r = await fetch('https://ngominhtam1998.github.io/quakeshield-desk/agent-manifest.json', {
      signal: AbortSignal.timeout(8000),
    });
    const ms = Date.now() - t0;
    const j = r.ok ? ((await r.json()) as { brand?: string; networks?: { name?: string }[] }) : null;
    peerPass = r.ok && Boolean(j?.networks?.length);
    peerActual = `HTTP ${r.status} in ${ms}ms, brand="${j?.brand ?? 'n/a'}", network="${j?.networks?.[0]?.name ?? 'n/a'}"`;
  } catch (e) {
    peerActual = `Network error: ${String(e)}`;
  }
  record({
    id: 'E2',
    section: 'External Peer Round-Trip',
    input: 'GET https://ngominhtam1998.github.io/quakeshield-desk/agent-manifest.json',
    expected: 'HTTP 200 valid external Open Agentic Web manifest',
    actual: peerActual,
    pass: peerPass,
  });

  console.log(JSON.stringify({ total: results.length, passed: results.filter((r) => r.pass).length, results }, null, 2));
  if (results.some((r) => !r.pass)) process.exit(1);
}

void run();
