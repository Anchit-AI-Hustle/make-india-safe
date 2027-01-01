/**
 * Dual-camera multi-agent triage, engine/v1 additive module.
 *
 * Design follows the configuration-driven agent-network pattern popularised
 * by Cognizant Neuro-SAN: specialist agents are declared in a manifest with
 * capabilities and routing, a coordinator fuses their outputs, and private
 * feature data travels on a separate channel that never enters prompts or
 * public output. Here the specialists are versioned deterministic models and
 * rules, not raw LLM guesses, and every output is an observation for a human
 * SPOC to check. Nothing here identifies a person, proves an offence, or
 * dispatches anyone.
 */

export const DUAL_CAM_CONTRACT = 'dual-cam/v1' as const;
export type CameraId = 'cam_user_facing' | 'cam_front_facing';
export type QualityGate = 'ok' | 'degraded' | 'unsupported';
export type TriageSeverity = 'LOW' | 'ELEVATED' | 'CRITICAL';
export type AgentId =
  | 'body_gesture_agent' | 'hand_object_agent' | 'vehicle_compliance_agent'
  | 'perimeter_threat_agent' | 'vitals_proxy_agent' | 'speech_lip_anomaly_agent';

export interface CameraHealth {
  id: CameraId;
  role: string;
  online: boolean;
  fps: number;
  /** Estimated subject distance in metres, null when unknown. */
  distanceM: number | null;
  calibrated: boolean;
  /** 0 to 1 share of the frame that is usable (light, blur, occlusion). */
  frameQuality: number;
}

export interface DualCamRig {
  mode: 'dual_cam_paired';
  /** Two directional cameras never cover 360 degrees. Always true. */
  blind_spot_flag: true;
  blindSpotDisclosure: string;
  cameras: [CameraHealth, CameraHealth];
}

/** Numeric features extracted on-device. Raw frames never leave the edge. */
export interface AgentFeatures {
  // body_gesture_agent: pose kinematics, each 0 to 1 unless noted
  postureShift?: number; fallVelocity?: number; aggressionMotion?: number; slumpAngleDeg?: number;
  // hand_object_agent
  reachPersistence?: number; concealmentMotion?: number; unattendedObjectSeconds?: number; deviceUse?: number;
  // vehicle_compliance_agent
  laneDrift?: number; weaving?: number; wrongWay?: number; redLightCrossing?: number; stopLineViolation?: number;
  // perimeter_threat_agent
  zoneBreach?: number; densityDivergence?: number; dwellSeconds?: number; crowdSurge?: number;
  // vitals_proxy_agent: hard-gated proxies, never a medical reading
  breathingRateBpm?: number; pulseBpm?: number; vitalsSnrDb?: number;
  // speech_lip_anomaly_agent: corroboration only, never transcription or proof
  audioDistress?: number; mouthMotionEnergy?: number; shoutEnergy?: number;
}

export interface AgentOutput {
  agent: AgentId;
  displayName: string;
  modelVersion: string;
  camera: CameraId;
  /** 0 to 1 observation score. Not a probability that an offence happened. */
  score: number;
  uncertainty: number;
  quality_gate: QualityGate;
  sensor_distance_ok: boolean;
  calibration_ok: boolean;
  triggers: string[];
  explanation: string;
  /** Non-evidentiary agents can corroborate but never raise severity alone. */
  evidentiary: boolean;
}

export interface AgentManifestEntry {
  agent: AgentId;
  /** Relatable Indian Hindi-English display name for the frontend. */
  displayName: string;
  displayMeaning: string;
  modelVersion: string;
  cameras: CameraId[];
  method: string;
  evidentiary: boolean;
  maxDistanceM: number;
  needsCalibration: boolean;
  benchmarkDatasets: string[];
}

/** Configuration-driven network manifest. Add or retune agents here, not in call sites. */
export const AGENT_NETWORK: AgentManifestEntry[] = [
  { agent: 'body_gesture_agent', displayName: 'Sharir Sanket', displayMeaning: 'Body and posture signals', modelVersion: 'pose-tcn/0.3.0', cameras: ['cam_user_facing', 'cam_front_facing'], method: 'Pose keypoints with temporal kinematics (TCN/ST-GCN family)', evidentiary: true, maxDistanceM: 12, needsCalibration: false, benchmarkDatasets: ['NTU RGB+D', 'UCF-Crime', 'XD-Violence', 'Drive&Act'] },
  { agent: 'hand_object_agent', displayName: 'Haath Nazar', displayMeaning: 'Hands and objects watch', modelVersion: 'hand-object-track/0.3.0', cameras: ['cam_user_facing', 'cam_front_facing'], method: 'Hand and object tracking with proximity and persistence', evidentiary: true, maxDistanceM: 10, needsCalibration: false, benchmarkDatasets: ['VIRAT', 'UCF-Crime', 'Drive&Act'] },
  { agent: 'vehicle_compliance_agent', displayName: 'Sadak Niyam', displayMeaning: 'Road rules watch', modelVersion: 'homography-rules/0.3.0', cameras: ['cam_front_facing'], method: 'Homography-calibrated trajectories with lane and signal rules', evidentiary: true, maxDistanceM: 60, needsCalibration: true, benchmarkDatasets: ['BDD100K', 'DMD'] },
  { agent: 'perimeter_threat_agent', displayName: 'Suraksha Ghera', displayMeaning: 'Perimeter safety ring', modelVersion: 'occupancy-dwell/0.3.0', cameras: ['cam_front_facing', 'cam_user_facing'], method: 'Occupancy, density divergence and dwell-time survival', evidentiary: true, maxDistanceM: 40, needsCalibration: true, benchmarkDatasets: ['ShanghaiTech', 'VIRAT', 'UCF-Crime'] },
  { agent: 'vitals_proxy_agent', displayName: 'Saans Sanket', displayMeaning: 'Breathing signal proxy', modelVersion: 'optical-roi-snr/0.2.0', cameras: ['cam_user_facing'], method: 'Optical ROI signal with SNR hard gate; proxy only, never a medical reading', evidentiary: false, maxDistanceM: 3, needsCalibration: false, benchmarkDatasets: ['Drive&Act'] },
  { agent: 'speech_lip_anomaly_agent', displayName: 'Awaaz Sanket', displayMeaning: 'Voice and distress cues', modelVersion: 'vad-mouth-motion/0.2.0', cameras: ['cam_user_facing'], method: 'Voice activity and mouth-ROI motion energy; corroboration only, no lip-reading', evidentiary: false, maxDistanceM: 6, needsCalibration: false, benchmarkDatasets: ['XD-Violence'] },
];

export const SENSOR_LIMITATIONS = [
  'Two directional cameras are dual_cam_paired with blind spots. This is never 360-degree coverage.',
  'No facial recognition, identity matching, watchlist lookup or persistent personal profile.',
  'Lip movement, speech cues, vitals proxies and impairment-like cues are non-evidentiary corroboration only. They never prove intoxication, drug use, medical impairment or any offence.',
  'Scores are observation scores for human review, not probabilities and not legal proof.',
  'Nothing here replaces 112, auto-dispatches responders, or issues fines. A human SPOC approves every action.',
  'Raw video stays on the edge device by default. Only agent scores, triggers and chosen evidence stills leave it.',
] as const;

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));
const ramp = (value: number, low: number, high: number) => clamp01((value - low) / (high - low));

function gateFor(entry: AgentManifestEntry, cam: CameraHealth): { quality_gate: QualityGate; sensor_distance_ok: boolean; calibration_ok: boolean } {
  const sensor_distance_ok = cam.distanceM !== null && cam.distanceM <= entry.maxDistanceM;
  const calibration_ok = !entry.needsCalibration || cam.calibrated;
  if (!cam.online || cam.fps < 2 || cam.frameQuality < 0.25) return { quality_gate: 'unsupported', sensor_distance_ok, calibration_ok };
  if (!sensor_distance_ok || !calibration_ok || cam.frameQuality < 0.6 || cam.fps < 6) return { quality_gate: 'degraded', sensor_distance_ok, calibration_ok };
  return { quality_gate: 'ok', sensor_distance_ok, calibration_ok };
}

function finish(entry: AgentManifestEntry, cam: CameraHealth, rawScore: number, triggers: string[], explanation: string): AgentOutput {
  const gate = gateFor(entry, cam);
  const qualityPenalty = gate.quality_gate === 'ok' ? 0 : gate.quality_gate === 'degraded' ? 0.35 : 1;
  const score = gate.quality_gate === 'unsupported' ? 0 : clamp01(rawScore * (1 - qualityPenalty * 0.5));
  const uncertainty = clamp01(0.15 + qualityPenalty * 0.55 + (1 - cam.frameQuality) * 0.25);
  return {
    agent: entry.agent, displayName: entry.displayName, modelVersion: entry.modelVersion, camera: cam.id,
    score: Math.round(score * 1000) / 1000, uncertainty: Math.round(uncertainty * 1000) / 1000,
    ...gate, triggers: gate.quality_gate === 'unsupported' ? [] : triggers,
    explanation: gate.quality_gate === 'unsupported' ? 'Sensor quality is unsupported for this agent, so it reports no observation.' : explanation,
    evidentiary: entry.evidentiary,
  };
}

/** Run every specialist agent routed to the cameras in the rig. Deterministic and versioned. */
export function runDualCamAgents(rig: DualCamRig, features: Partial<Record<CameraId, AgentFeatures>>): AgentOutput[] {
  const outputs: AgentOutput[] = [];
  for (const entry of AGENT_NETWORK) {
    for (const cam of rig.cameras) {
      if (!entry.cameras.includes(cam.id)) continue;
      const f = features[cam.id] ?? {};
      switch (entry.agent) {
        case 'body_gesture_agent': {
          const fall = ramp(f.fallVelocity ?? 0, 0.4, 0.9);
          const slump = ramp(f.slumpAngleDeg ?? 0, 35, 70);
          const score = Math.max(fall, slump * 0.85, (f.aggressionMotion ?? 0) * 0.9, (f.postureShift ?? 0) * 0.6);
          const triggers = [fall > 0.5 && 'possible_fall', slump > 0.5 && 'slumping_posture', (f.aggressionMotion ?? 0) > 0.6 && 'aggressive_motion'].filter(Boolean) as string[];
          outputs.push(finish(entry, cam, score, triggers, 'Pose kinematics suggest a fall, slump or aggressive motion pattern for a person to check.'));
          break;
        }
        case 'hand_object_agent': {
          const unattended = ramp(f.unattendedObjectSeconds ?? 0, 20, 120);
          const score = Math.max(unattended, (f.concealmentMotion ?? 0) * 0.85, (f.reachPersistence ?? 0) * 0.7, (f.deviceUse ?? 0) * 0.65);
          const triggers = [unattended > 0.4 && 'unattended_object', (f.concealmentMotion ?? 0) > 0.6 && 'concealing_motion', (f.deviceUse ?? 0) > 0.6 && 'handheld_device_use'].filter(Boolean) as string[];
          outputs.push(finish(entry, cam, score, triggers, 'Hand and object tracking suggests reaching, concealing, device use or an unattended object.'));
          break;
        }
        case 'vehicle_compliance_agent': {
          const score = Math.max(f.wrongWay ?? 0, f.redLightCrossing ?? 0, f.stopLineViolation ?? 0, (f.weaving ?? 0) * 0.85, (f.laneDrift ?? 0) * 0.75);
          const triggers = [(f.wrongWay ?? 0) > 0.5 && 'wrong_way_movement', (f.redLightCrossing ?? 0) > 0.5 && 'red_light_crossing', (f.stopLineViolation ?? 0) > 0.5 && 'stop_line_violation', (f.weaving ?? 0) > 0.6 && 'weaving', (f.laneDrift ?? 0) > 0.6 && 'lane_drift'].filter(Boolean) as string[];
          outputs.push(finish(entry, cam, score, triggers, 'Calibrated trajectories suggest a lane, signal or direction rule issue. Weaving and drift are distraction or impairment-like cues only, never proof of impairment.'));
          break;
        }
        case 'perimeter_threat_agent': {
          const dwell = ramp(f.dwellSeconds ?? 0, 60, 300);
          const score = Math.max(f.zoneBreach ?? 0, (f.crowdSurge ?? 0) * 0.9, (f.densityDivergence ?? 0) * 0.8, dwell * 0.6);
          const triggers = [(f.zoneBreach ?? 0) > 0.5 && 'zone_breach', (f.crowdSurge ?? 0) > 0.6 && 'crowd_surge', (f.densityDivergence ?? 0) > 0.6 && 'density_divergence', dwell > 0.5 && 'long_dwell'].filter(Boolean) as string[];
          outputs.push(finish(entry, cam, score, triggers, 'Occupancy and dwell analysis suggests a zone breach, surge or abandoned-object pattern.'));
          break;
        }
        case 'vitals_proxy_agent': {
          const snrOk = (f.vitalsSnrDb ?? 0) >= 6;
          const breathingAbnormal = f.breathingRateBpm !== undefined && (f.breathingRateBpm < 6 || f.breathingRateBpm > 30);
          const pulseAbnormal = f.pulseBpm !== undefined && (f.pulseBpm < 40 || f.pulseBpm > 130);
          const score = snrOk && (breathingAbnormal || pulseAbnormal) ? 0.7 : 0;
          outputs.push(finish(entry, cam, score, score ? ['vitals_proxy_abnormal'] : [], snrOk
            ? 'Optical breathing or pulse proxy is outside the usual range. This is not a medical reading and needs a human welfare check.'
            : 'Vitals proxy signal-to-noise is below the hard gate, so no proxy is reported.'));
          break;
        }
        case 'speech_lip_anomaly_agent': {
          const score = Math.max((f.audioDistress ?? 0) * 0.85, (f.shoutEnergy ?? 0) * 0.7, (f.mouthMotionEnergy ?? 0) * 0.45);
          const triggers = [(f.audioDistress ?? 0) > 0.6 && 'distress_audio_cue', (f.shoutEnergy ?? 0) > 0.6 && 'shouting_cue'].filter(Boolean) as string[];
          outputs.push(finish(entry, cam, score, triggers, 'Audio and mouth-motion cues may corroborate distress. No lip-reading, transcription or accusation is made.'));
          break;
        }
      }
    }
  }
  return outputs;
}

export interface TriggerSop { trigger: string; sop: string; severityFloor: TriageSeverity; requiresSpoc: true }

/** Deterministic trigger-to-SOP mapping. The SPOC approves; the system never auto-dispatches. */
export const TRIGGER_MATRIX: TriggerSop[] = [
  { trigger: 'possible_fall', sop: 'SPOC reviews clip, calls the site contact, and requests a welfare check. Call 112 if a person is unresponsive.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'slumping_posture', sop: 'SPOC checks for medical distress or fatigue and contacts the operator or site staff. No impairment conclusion.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'aggressive_motion', sop: 'SPOC reviews, alerts site security to observe from a safe distance, and calls 112 if violence is confirmed.', severityFloor: 'CRITICAL', requiresSpoc: true },
  { trigger: 'unattended_object', sop: 'SPOC reviews, keeps people away from the object, and follows the site suspicious-object SOP. Do not touch it.', severityFloor: 'CRITICAL', requiresSpoc: true },
  { trigger: 'concealing_motion', sop: 'SPOC reviews and asks site security to observe. No accusation without human confirmation.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'handheld_device_use', sop: 'SPOC reviews before any road-safety follow-up. No automated fine.', severityFloor: 'LOW', requiresSpoc: true },
  { trigger: 'wrong_way_movement', sop: 'SPOC verifies direction, warns the corridor operator, and shares a public advisory only after approval.', severityFloor: 'CRITICAL', requiresSpoc: true },
  { trigger: 'red_light_crossing', sop: 'SPOC verifies signal state and trajectory before any enforcement referral. No automated challan.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'stop_line_violation', sop: 'SPOC verifies stop-line calibration before any enforcement referral.', severityFloor: 'LOW', requiresSpoc: true },
  { trigger: 'weaving', sop: 'SPOC reviews for distraction, fatigue or medical cues and considers a safe-stop welfare check. Never label as intoxication.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'lane_drift', sop: 'SPOC reviews lane calibration and driver welfare cues before any follow-up.', severityFloor: 'LOW', requiresSpoc: true },
  { trigger: 'zone_breach', sop: 'SPOC verifies the restricted zone, alerts site security, and calls 112 if a threat is confirmed.', severityFloor: 'CRITICAL', requiresSpoc: true },
  { trigger: 'crowd_surge', sop: 'SPOC reviews density, opens egress guidance, and publishes an advisory only after approval.', severityFloor: 'CRITICAL', requiresSpoc: true },
  { trigger: 'density_divergence', sop: 'SPOC reviews crowd flow and prepares egress guidance.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'long_dwell', sop: 'SPOC reviews for welfare or abandoned-object context before sending anyone.', severityFloor: 'LOW', requiresSpoc: true },
  { trigger: 'vitals_proxy_abnormal', sop: 'SPOC requests a human welfare check. The proxy is not a medical reading.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'distress_audio_cue', sop: 'SPOC corroborates with video and site contact before escalation. Audio alone proves nothing.', severityFloor: 'ELEVATED', requiresSpoc: true },
  { trigger: 'shouting_cue', sop: 'SPOC corroborates with video before escalation.', severityFloor: 'LOW', requiresSpoc: true },
];

export interface TriageResult {
  contract: typeof DUAL_CAM_CONTRACT;
  severity: TriageSeverity;
  consensusScore: number;
  conflictScore: number;
  uncertainty: number;
  activeTriggers: string[];
  recommendedSops: TriggerSop[];
  corroboratingAgents: AgentId[];
  suppressedAgents: AgentId[];
  blind_spot_flag: true;
  ttlSeconds: number;
  dedupeKey: string;
  spocRequired: true;
  limitations: readonly string[];
}

const SEVERITY_RANK: Record<TriageSeverity, number> = { LOW: 0, ELEVATED: 1, CRITICAL: 2 };

/**
 * Samanvay Saathi (triage_coordinator) plus SPOC Salahkar (spoc_advisor): consensus and conflict scoring,
 * deduplication key, TTL, and deterministic SOP recommendations for SPOC
 * approval. Non-evidentiary agents corroborate but cannot raise severity.
 */
export function triageDualCam(outputs: AgentOutput[], threshold = 0.55): TriageResult {
  const usable = outputs.filter((o) => o.quality_gate !== 'unsupported');
  const suppressed = outputs.filter((o) => o.quality_gate === 'unsupported').map((o) => o.agent);
  const evidentiary = usable.filter((o) => o.evidentiary);
  const corroborating = usable.filter((o) => !o.evidentiary && o.score >= threshold).map((o) => o.agent);
  const active = evidentiary.filter((o) => o.score >= threshold);
  const triggers = [...new Set(active.flatMap((o) => o.triggers))];
  const sops = TRIGGER_MATRIX.filter((t) => triggers.includes(t.trigger));
  let severity: TriageSeverity = 'LOW';
  for (const sop of sops) if (SEVERITY_RANK[sop.severityFloor] > SEVERITY_RANK[severity]) severity = sop.severityFloor;
  const scores = evidentiary.map((o) => o.score);
  const consensusScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 1000) / 1000 : 0;
  const spread = scores.length ? Math.max(...scores) - Math.min(...scores) : 0;
  const conflictScore = Math.round(clamp01(spread * (active.length && evidentiary.length > active.length ? 1 : 0.4)) * 1000) / 1000;
  const uncertainty = usable.length ? Math.round((usable.reduce((a, o) => a + o.uncertainty, 0) / usable.length) * 1000) / 1000 : 1;
  return {
    contract: DUAL_CAM_CONTRACT, severity, consensusScore, conflictScore, uncertainty,
    activeTriggers: triggers, recommendedSops: sops,
    corroboratingAgents: [...new Set(corroborating)], suppressedAgents: [...new Set(suppressed)],
    blind_spot_flag: true,
    ttlSeconds: severity === 'CRITICAL' ? 300 : severity === 'ELEVATED' ? 900 : 3600,
    dedupeKey: [...triggers].sort().join('+') || 'no-trigger',
    spocRequired: true, limitations: SENSOR_LIMITATIONS,
  };
}

export function dualCamHealth(rig: DualCamRig) {
  return {
    mode: rig.mode, blind_spot_flag: rig.blind_spot_flag, blindSpotDisclosure: rig.blindSpotDisclosure,
    cameras: rig.cameras.map((c) => ({ ...c, healthy: c.online && c.fps >= 6 && c.frameQuality >= 0.6 })),
    agentNetwork: AGENT_NETWORK,
    limitations: SENSOR_LIMITATIONS,
  };
}
