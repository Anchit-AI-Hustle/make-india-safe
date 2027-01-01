/**
 * Nervous-sync micro-agent layer.
 *
 * Inspired by the configuration-driven agent networks of Cognizant Neuro-SAN:
 * many small specialists, capability routing instead of one central prompt,
 * private feature data on a separate channel, and full observability. Here
 * every parameter and every smallest function is its own independent
 * micro-agent with its own score, uncertainty, quality gate, synaptic weight
 * and heartbeat. Micro-agents fire on a shared sync pulse, blend through
 * weighted synapses with temporal smoothing and cross-inhibition, and only
 * then feed the six named specialist agents and the triage coordinator.
 *
 * Accuracy note: blending many weak independent signals with uncertainty
 * weighting reduces variance, but no system is perfectly accurate. Scores
 * remain observations for human SPOC review, never proof.
 */
import type { AgentId, CameraId, DualCamFrame, QualityGate } from './dualcam.ts';

export type MicroAgentId =
  | 'motion_energy' | 'brightness_quality' | 'centroid_drift_x' | 'centroid_drop_y'
  | 'presence_track' | 'slump_ratio' | 'fall_velocity' | 'aggression_kinematics'
  | 'reach_persistence' | 'concealment' | 'phone_use' | 'unattended_bag'
  | 'lane_weave' | 'lane_drift' | 'stop_line_red' | 'wrong_way'
  | 'zone_breach' | 'dwell_time' | 'density' | 'density_divergence'
  | 'vitals_snr' | 'vitals_motion_artifact' | 'vad_activity' | 'distress_energy' | 'mouth_roi_energy';

export interface MicroAgentMeta {
  id: MicroAgentId;
  display_name: string;
  parent: AgentId | 'sensor_health';
  cameras: CameraId[];
  synapticWeight: number;
  /** Smoothing factor for temporal memory, 0 to 1. Higher remembers longer. */
  memory: number;
  evidentiary: boolean;
}

export const MICRO_AGENT_NETWORK: MicroAgentMeta[] = [
  { id: 'motion_energy', display_name: 'Gati Sanket (motion energy)', parent: 'sensor_health', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 0.6, memory: 0.5, evidentiary: true },
  { id: 'brightness_quality', display_name: 'Roshni Jaanch (light quality)', parent: 'sensor_health', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 0.4, memory: 0.8, evidentiary: false },
  { id: 'centroid_drift_x', display_name: 'Bhatkav Sanket (side drift)', parent: 'vehicle_compliance_agent', cameras: ['cam_front_facing'], synapticWeight: 0.7, memory: 0.6, evidentiary: true },
  { id: 'centroid_drop_y', display_name: 'Girwat Sanket (downward drop)', parent: 'body_gesture_agent', cameras: ['cam_user_facing'], synapticWeight: 0.8, memory: 0.4, evidentiary: true },
  { id: 'presence_track', display_name: 'Upasthiti Nazar (anonymous presence)', parent: 'perimeter_threat_agent', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 0.7, memory: 0.7, evidentiary: true },
  { id: 'slump_ratio', display_name: 'Jhukav Sanket (slump)', parent: 'body_gesture_agent', cameras: ['cam_user_facing'], synapticWeight: 1, memory: 0.7, evidentiary: true },
  { id: 'fall_velocity', display_name: 'Girne Ki Gati (fall velocity)', parent: 'body_gesture_agent', cameras: ['cam_user_facing'], synapticWeight: 1, memory: 0.3, evidentiary: true },
  { id: 'aggression_kinematics', display_name: 'Tez Harkat (aggressive motion)', parent: 'body_gesture_agent', cameras: ['cam_user_facing'], synapticWeight: 0.9, memory: 0.4, evidentiary: true },
  { id: 'reach_persistence', display_name: 'Haath Badhav (reaching)', parent: 'hand_object_agent', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 0.7, memory: 0.6, evidentiary: true },
  { id: 'concealment', display_name: 'Chhupav Sanket (concealing)', parent: 'hand_object_agent', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 0.9, memory: 0.5, evidentiary: true },
  { id: 'phone_use', display_name: 'Mobile Dhyaan (device distraction)', parent: 'hand_object_agent', cameras: ['cam_user_facing'], synapticWeight: 0.8, memory: 0.6, evidentiary: true },
  { id: 'unattended_bag', display_name: 'Lawaris Samaan (unattended object)', parent: 'hand_object_agent', cameras: ['cam_user_facing', 'cam_front_facing'], synapticWeight: 1, memory: 0.9, evidentiary: true },
  { id: 'lane_weave', display_name: 'Lehrati Chaad (weaving)', parent: 'vehicle_compliance_agent', cameras: ['cam_front_facing'], synapticWeight: 0.9, memory: 0.6, evidentiary: true },
  { id: 'lane_drift', display_name: 'Lane Bhatkav (lane drift)', parent: 'vehicle_compliance_agent', cameras: ['cam_front_facing'], synapticWeight: 0.8, memory: 0.6, evidentiary: true },
  { id: 'stop_line_red', display_name: 'Laal Batti Ullanghan (red crossing)', parent: 'vehicle_compliance_agent', cameras: ['cam_front_facing'], synapticWeight: 1, memory: 0.2, evidentiary: true },
  { id: 'wrong_way', display_name: 'Ulti Disha (wrong way)', parent: 'vehicle_compliance_agent', cameras: ['cam_front_facing'], synapticWeight: 1, memory: 0.3, evidentiary: true },
  { id: 'zone_breach', display_name: 'Seema Tod (zone breach)', parent: 'perimeter_threat_agent', cameras: ['cam_front_facing'], synapticWeight: 1, memory: 0.5, evidentiary: true },
  { id: 'dwell_time', display_name: 'Thahrav Samay (dwell time)', parent: 'perimeter_threat_agent', cameras: ['cam_front_facing'], synapticWeight: 0.7, memory: 0.9, evidentiary: true },
  { id: 'density', display_name: 'Bheed Ghanatva (crowd density)', parent: 'perimeter_threat_agent', cameras: ['cam_front_facing'], synapticWeight: 0.8, memory: 0.7, evidentiary: true },
  { id: 'density_divergence', display_name: 'Bheed Badlav (density divergence)', parent: 'perimeter_threat_agent', cameras: ['cam_front_facing'], synapticWeight: 0.9, memory: 0.5, evidentiary: true },
  { id: 'vitals_snr', display_name: 'Saans Signal Jaanch (vitals SNR)', parent: 'vitals_proxy_agent', cameras: ['cam_user_facing'], synapticWeight: 0.5, memory: 0.8, evidentiary: false },
  { id: 'vitals_motion_artifact', display_name: 'Harkat Badha (motion artifact)', parent: 'vitals_proxy_agent', cameras: ['cam_user_facing'], synapticWeight: 0.5, memory: 0.5, evidentiary: false },
  { id: 'vad_activity', display_name: 'Awaaz Sakriyata (voice activity)', parent: 'speech_lip_anomaly_agent', cameras: ['cam_user_facing'], synapticWeight: 0.5, memory: 0.4, evidentiary: false },
  { id: 'distress_energy', display_name: 'Takleef Awaaz (distress energy)', parent: 'speech_lip_anomaly_agent', cameras: ['cam_user_facing'], synapticWeight: 0.7, memory: 0.4, evidentiary: false },
  { id: 'mouth_roi_energy', display_name: 'Munh Harkat (mouth motion)', parent: 'speech_lip_anomaly_agent', cameras: ['cam_user_facing'], synapticWeight: 0.4, memory: 0.4, evidentiary: false },
];

export interface MicroSignal {
  id: MicroAgentId;
  display_name: string;
  parent: AgentId | 'sensor_health';
  camera: CameraId;
  raw: number;
  /** Temporally smoothed score after nervous sync. */
  score: number;
  uncertainty: number;
  quality_gate: QualityGate;
  synapticWeight: number;
  evidentiary: boolean;
  heartbeatMs: number;
}

export interface NervousSyncState {
  pulse: number;
  memory: Partial<Record<string, number>>;
}

export const newNervousSyncState = (): NervousSyncState => ({ pulse: 0, memory: {} });

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
const ramp = (v: number, lo: number, hi: number) => clamp01((v - lo) / (hi - lo));

function rawSignals(frame: DualCamFrame): Partial<Record<MicroAgentId, number>> {
  const out: Partial<Record<MicroAgentId, number>> = {};
  if (frame.pose) {
    out.slump_ratio = clamp01(frame.pose.slump_ratio);
    out.fall_velocity = clamp01(frame.pose.fall_velocity);
    out.aggression_kinematics = clamp01(frame.pose.aggression_kinematics);
  }
  if (frame.hands) {
    out.reach_persistence = ramp(frame.hands.reach_persistence_s, 3, 20);
    out.concealment = clamp01(frame.hands.concealment_score);
    out.phone_use = clamp01(frame.hands.phone_use_score);
    out.unattended_bag = ramp(frame.hands.unattended_bag_s, 20, 120);
  }
  if (frame.vehicle) {
    out.lane_weave = ramp(frame.vehicle.lateral_weave_m, 0.3, 1.5);
    out.lane_drift = clamp01(frame.vehicle.lane_drift_ratio);
    out.stop_line_red = frame.vehicle.stop_line_crossed_red ? 1 : 0;
    out.wrong_way = frame.vehicle.wrong_way ? 1 : 0;
  }
  if (frame.perimeter) {
    out.zone_breach = frame.perimeter.zone_breach ? 1 : 0;
    out.dwell_time = ramp(frame.perimeter.dwell_s, 60, 300);
    out.density = ramp(frame.perimeter.density_per_m2, 1.5, 4);
    out.density_divergence = clamp01(frame.perimeter.density_divergence);
    out.unattended_bag = Math.max(out.unattended_bag ?? 0, ramp(frame.perimeter.abandoned_object_s, 20, 120));
  }
  if (frame.vitals) {
    out.vitals_snr = ramp(frame.vitals.roi_snr_db, 6, 16);
    out.vitals_motion_artifact = clamp01(frame.vitals.motion_artifact);
  }
  if (frame.speech_lip) {
    out.vad_activity = frame.speech_lip.vad_active ? 1 : 0;
    out.distress_energy = clamp01(frame.speech_lip.distress_energy);
    out.mouth_roi_energy = clamp01(frame.speech_lip.mouth_roi_energy);
  }
  return out;
}

/**
 * One nervous-sync pulse: every micro-agent fires independently, temporal
 * memory smooths each signal, cross-inhibition suppresses a parent when its
 * children strongly disagree, and blended parent scores are returned with a
 * full observable trace.
 */
export function nervousSyncPulse(
  state: NervousSyncState,
  frames: DualCamFrame[],
  live?: Partial<Record<CameraId, { motion: number; brightness: number; centroidX: number; centroidY: number; presence: boolean }>>,
): { state: NervousSyncState; signals: MicroSignal[]; parentScores: Partial<Record<AgentId, number>>; syncQuality: number } {
  const started = Date.now();
  const signals: MicroSignal[] = [];
  const memory = { ...state.memory };

  for (const frame of frames) {
    const raws = rawSignals(frame);
    const liveStats = live?.[frame.camera];
    if (liveStats) {
      raws.motion_energy = clamp01(liveStats.motion * 12);
      raws.brightness_quality = clamp01(1 - Math.abs(liveStats.brightness - 0.5) * 1.6);
      raws.centroid_drift_x = clamp01(Math.abs(liveStats.centroidX - 0.5) * 1.8);
      raws.centroid_drop_y = ramp(liveStats.centroidY, 0.55, 0.85);
      raws.presence_track = liveStats.presence ? 1 : 0;
    }
    for (const meta of MICRO_AGENT_NETWORK) {
      if (!meta.cameras.includes(frame.camera)) continue;
      const raw = raws[meta.id];
      if (raw === undefined) continue;
      const key = `${frame.camera}:${meta.id}`;
      const previous = memory[key] ?? raw;
      const smoothed = clamp01(previous * meta.memory + raw * (1 - meta.memory));
      memory[key] = smoothed;
      const disagreement = Math.abs(raw - previous);
      const uncertainty = clamp01(0.12 + disagreement * 0.5);
      signals.push({
        id: meta.id, display_name: meta.display_name, parent: meta.parent, camera: frame.camera,
        raw: Math.round(raw * 1000) / 1000, score: Math.round(smoothed * 1000) / 1000,
        uncertainty: Math.round(uncertainty * 1000) / 1000,
        quality_gate: uncertainty > 0.65 ? 'degraded' : 'ok',
        synapticWeight: meta.synapticWeight, evidentiary: meta.evidentiary,
        heartbeatMs: Date.now() - started,
      });
    }
  }

  const parentScores: Partial<Record<AgentId, number>> = {};
  const parents = [...new Set(signals.map((s) => s.parent))].filter((p) => p !== 'sensor_health') as AgentId[];
  for (const parent of parents) {
    const children = signals.filter((s) => s.parent === parent);
    let weightSum = 0, weighted = 0;
    for (const child of children) {
      const w = child.synapticWeight * Math.max(0.15, 1 - child.uncertainty) * (child.evidentiary ? 1 : 0.5);
      weightSum += w; weighted += child.score * w;
    }
    const blended = weightSum ? weighted / weightSum : 0;
    const spread = children.length ? Math.max(...children.map((c) => c.score)) - Math.min(...children.map((c) => c.score)) : 0;
    // Cross-inhibition: strong internal disagreement dampens the parent.
    parentScores[parent] = Math.round(clamp01(blended * (1 - spread * 0.25)) * 1000) / 1000;
  }

  const syncQuality = signals.length
    ? Math.round((1 - signals.reduce((a, s) => a + s.uncertainty, 0) / signals.length) * 1000) / 1000
    : 0;
  return { state: { pulse: state.pulse + 1, memory }, signals, parentScores, syncQuality };
}
