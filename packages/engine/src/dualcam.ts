// Dual-camera, multi-agent safety intelligence engine (India-only scope).
// Runs locally on-device: zero raw video upload, zero facial recognition, zero automated accusations or 112 auto-dispatch.

export type CameraId = 'cam_user_facing' | 'cam_front_facing';
export type QualityGate = 'ok' | 'degraded' | 'unsupported';
export type TriageSeverity = 'LOW' | 'ELEVATED' | 'CRITICAL';

export type AgentId =
  | 'body_gesture_agent'
  | 'hand_object_agent'
  | 'vehicle_compliance_agent'
  | 'perimeter_threat_agent'
  | 'vitals_proxy_agent'
  | 'speech_lip_anomaly_agent';

export type CoordinatorId = 'triage_coordinator' | 'spoc_advisor';

export interface AgentMeta {
  id: AgentId | CoordinatorId;
  display_name: string;
  short_name: string;
  role: string;
  cameras: CameraId[];
  model_version: string;
  limitations: string;
}

export const DUAL_CAM_RIG = {
  rig_mode: 'dual_cam_paired' as const,
  camera_count: 2 as const,
  cameras: ['cam_user_facing', 'cam_front_facing'] as const,
  blind_spot_flag: true as const,
  blind_spots: [
    'Left and right lateral flanks outside lens field of view',
    'Rear 180-degree arc behind the rig or vehicle',
    'Under-desk, under-chassis, and occluded cabin regions',
  ] as const,
  coverage_note:
    'Two directional cameras only (dual_cam_paired). Not 360-degree coverage; explicit blind spots remain.',
  region: 'IN' as const,
  region_label: 'India only (112 ERSS / MV Act / BNS / BSA Sec 63)',
};

export type DualCamRig = typeof DUAL_CAM_RIG;

export const AGENT_REGISTRY: Record<AgentId | CoordinatorId, AgentMeta> = {
  body_gesture_agent: {
    id: 'body_gesture_agent',
    display_name: 'Mudra Mitra (Body & Posture Watch)',
    short_name: 'Mudra Mitra',
    role: 'Pose keypoints and temporal kinematics for posture shifts, falls, aggression cues, and slumping.',
    cameras: ['cam_user_facing'],
    model_version: 'pose-kinematics-tcn-v1.0',
    limitations: 'Requires clear upper-body framing (0.4m to 4.5m). Slumping or posture shift is never proof of intoxication or illness.',
  },
  hand_object_agent: {
    id: 'hand_object_agent',
    display_name: 'Haath Nazar (Hand & Object Watch)',
    short_name: 'Haath Nazar',
    role: 'Hand and object proximity/persistence for reaching, concealing, unattended bags, and handheld device distraction.',
    cameras: ['cam_user_facing', 'cam_front_facing'],
    model_version: 'hand-obj-proximity-v1.0',
    limitations: 'Occluded hands or poor cabin light degrade tracking. Reaching or object handling requires human context.',
  },
  vehicle_compliance_agent: {
    id: 'vehicle_compliance_agent',
    display_name: 'Sadak Sathi (Road & Lane Compliance)',
    short_name: 'Sadak Sathi',
    role: 'Homography-calibrated forward trajectories and lane/signal rules for weaving, lane drift, stop-line, and wrong-way movement.',
    cameras: ['cam_front_facing'],
    model_version: 'homography-lane-v1.0',
    limitations: 'Requires ground-plane homography calibration. Uncalibrated cameras are marked degraded and cannot support fine review.',
  },
  perimeter_threat_agent: {
    id: 'perimeter_threat_agent',
    display_name: 'Seema Prahari (Perimeter & Crowd Guard)',
    short_name: 'Seema Prahari',
    role: 'Occupancy, crowd density divergence, and dwell-time survival for restricted zone breach, abandoned objects, and surges.',
    cameras: ['cam_front_facing'],
    model_version: 'perimeter-dwell-v1.0',
    limitations: 'Only covers forward field of view. Cannot detect lateral or rear perimeter entry; never identifies individuals.',
  },
  vitals_proxy_agent: {
    id: 'vitals_proxy_agent',
    display_name: 'Swasthya Sanket (Vitals Proxy Watch)',
    short_name: 'Swasthya Sanket',
    role: 'Optical/thermal ROI signal with strict SNR gate for non-diagnostic breathing and pulse proxies.',
    cameras: ['cam_user_facing'],
    model_version: 'optical-snr-vitals-v1.0',
    limitations: 'Hard-gated by optical/thermal SNR >= 12 dB and distance <= 1.8m. Non-medical proxy only; unsupported under motion or low light.',
  },
  speech_lip_anomaly_agent: {
    id: 'speech_lip_anomaly_agent',
    display_name: 'Vaani Sanket (Audio & Lip Corroboration)',
    short_name: 'Vaani Sanket',
    role: 'VAD audio events and mouth-ROI motion energy for strictly non-evidentiary corroboration.',
    cameras: ['cam_user_facing'],
    model_version: 'vad-mouth-energy-v1.0',
    limitations: 'Non-evidentiary corroboration only. Never treated as verified lip-reading, accusation, or legal proof.',
  },
  triage_coordinator: {
    id: 'triage_coordinator',
    display_name: 'Suraksha Samanvayak (Triage Coordinator)',
    short_name: 'Suraksha Samanvayak',
    role: 'Multi-agent consensus, conflict scoring, deduplication, TTL, and severity triage across both cameras.',
    cameras: ['cam_user_facing', 'cam_front_facing'],
    model_version: 'neuro-san-fusion-v1.0',
    limitations: 'Aggregates sensor agents with uncertainty weighting; never triggers automatic dispatch or enforcement.',
  },
  spoc_advisor: {
    id: 'spoc_advisor',
    display_name: 'SPOC Salahkar (SOP & Escalation Advisor)',
    short_name: 'SPOC Salahkar',
    role: 'Deterministic India-only trigger-to-SOP recommendations queued for human SPOC approval.',
    cameras: ['cam_user_facing', 'cam_front_facing'],
    model_version: 'india-sop-matrix-v1.0',
    limitations: 'Produces advisory SOP briefs only. Human SPOC approval is mandatory before dispatch or public advisory.',
  },
};

export interface PoseFeatures {
  slump_ratio: number; // 0..1
  fall_velocity: number; // 0..1
  aggression_kinematics: number; // 0..1
  keypoint_conf: number; // 0..1
}

export interface HandObjectFeatures {
  reach_persistence_s: number;
  concealment_score: number; // 0..1
  phone_use_score: number; // 0..1
  unattended_bag_s: number;
  track_conf: number; // 0..1
}

export interface VehicleFeatures {
  lateral_weave_m: number;
  lane_drift_ratio: number; // 0..1
  stop_line_crossed_red: boolean;
  wrong_way: boolean;
  speed_kmh?: number;
  speed_limit_kmh?: number;
}

export interface PerimeterFeatures {
  zone_breach: boolean;
  dwell_s: number;
  density_per_m2: number;
  density_divergence: number; // 0..1
  abandoned_object_s: number;
}

export interface VitalsFeatures {
  roi_snr_db: number;
  breathing_bpm?: number;
  pulse_bpm?: number;
  motion_artifact: number; // 0..1
}

export interface SpeechLipFeatures {
  vad_active: boolean;
  distress_energy: number; // 0..1
  mouth_roi_energy: number; // 0..1
  non_evidentiary_cue?: string;
}

export interface DualCamFrame {
  frame_id: string;
  timestamp_ms: number;
  camera: CameraId;
  width: number;
  height: number;
  fps: number;
  distance_m: number;
  illumination_lux?: number;
  homography_calibrated?: boolean;
  thermal_or_ir_available?: boolean;
  audio_snr_db?: number;
  pose?: PoseFeatures;
  hands?: HandObjectFeatures;
  vehicle?: VehicleFeatures;
  perimeter?: PerimeterFeatures;
  vitals?: VitalsFeatures;
  speech_lip?: SpeechLipFeatures;
}

export interface AgentOutput {
  agent: AgentId;
  display_name: string;
  camera: CameraId;
  model_version: string;
  score: number;
  uncertainty: number;
  quality_gate: QualityGate;
  sensor_distance_ok: boolean;
  calibration_ok: boolean;
  evidentiary: false;
  triggers: string[];
  rationale: string;
  limitations: string;
}

export interface SopRecommendation {
  trigger_key: string;
  title: string;
  domain: 'perimeter_security' | 'road_compliance' | 'suspected_impairment_cue' | 'public_distress';
  severity: TriageSeverity;
  region: 'IN';
  recommended_actions: string[];
  blocked_misuse: string[];
  helplines_in: string[];
  legal_basis_in: string;
  requires_spoc_approval: true;
  auto_dispatch: false;
}

export interface TriageDecision {
  coordinator: 'triage_coordinator';
  display_name: string;
  severity: TriageSeverity;
  consensus_score: number;
  conflict_score: number;
  dedup_key: string;
  ttl_ms: number;
  primary_trigger: string;
  active_triggers: string[];
  corroborating_agents: AgentId[];
  degraded_agents: AgentId[];
  unsupported_agents: AgentId[];
  blind_spot_flag: true;
  region: 'IN';
  requires_spoc_approval: true;
  auto_dispatch: false;
  summary: string;
}

export interface DualCamRunResult {
  rig: DualCamRig;
  mode: 'offline' | 'stream';
  frames_processed: number;
  agent_outputs: AgentOutput[];
  triage: TriageDecision;
  sop: SopRecommendation;
  processed_at_ms: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

export const TRIGGER_SOP_MATRIX: Record<string, Omit<SopRecommendation, 'severity' | 'region' | 'requires_spoc_approval' | 'auto_dispatch'>> = {
  perimeter_zone_breach: {
    trigger_key: 'perimeter_zone_breach',
    title: 'Perimeter Anomaly / Restricted Zone Triage',
    domain: 'perimeter_security',
    recommended_actions: [
      'Route dual-cam clip summary to authorised human SPOC for immediate visual verification.',
      'Confirm whether entry is authorised staff or maintenance before escalating.',
      'If confirmed as a security breach, prepare manual 112 ERSS / local control room brief.',
    ],
    blocked_misuse: [
      'Zero facial recognition or identity watchlist matching.',
      'Never accuse a person of criminal intent from automated motion cues alone.',
      'Never auto-dispatch 112 without SPOC approval.',
    ],
    helplines_in: ['112', '100'],
    legal_basis_in: 'India Perimeter Security SOP & BSA Sec 63 hash-logged record.',
  },
  unattended_object_dwell: {
    trigger_key: 'unattended_object_dwell',
    title: 'Unattended Object Dwell-Time Triage',
    domain: 'perimeter_security',
    recommended_actions: [
      'Human SPOC reviews forward camera timeline to verify owner departure.',
      'Maintain a calm 50-metre safe standoff without touching or moving the item.',
      'Prepare manual 112 / transit security specialist call brief upon SPOC approval.',
    ],
    blocked_misuse: [
      'Never instruct bystanders to open or inspect an unattended bag.',
      'Never claim 360-degree coverage beyond cam_front_facing field of view.',
    ],
    helplines_in: ['112', '100'],
    legal_basis_in: 'Indian Transit Security SOP & 112 ERSS.',
  },
  crowd_surge_divergence: {
    trigger_key: 'crowd_surge_divergence',
    title: 'Crowd Density Divergence & Surge Prevention',
    domain: 'public_distress',
    recommended_actions: [
      'SPOC verifies choke-point density on cam_front_facing.',
      'Coordinate ground marshals to open secondary exits and pause upstream entry.',
      'Publish calm SPOC-approved public rerouting advisory.',
    ],
    blocked_misuse: [
      'Never broadcast unverified alarmist alerts that can trigger panic.',
      'Zero biometric tracking of peaceful attendees.',
    ],
    helplines_in: ['112', '108'],
    legal_basis_in: 'NDMA Crowd Management Guidelines (India).',
  },
  wrong_way_or_signal_violation: {
    trigger_key: 'wrong_way_or_signal_violation',
    title: 'Road-Regulation Compliance & Wrong-Way Hazard',
    domain: 'road_compliance',
    recommended_actions: [
      'Verify homography calibration and forward camera evidence before SPOC review.',
      'Prepare 1033 National Highway Patrol / local traffic marshal advisory brief.',
      'If SPOC approves, publish geo-rounded driver caution to prevent collisions.',
    ],
    blocked_misuse: [
      'Zero automated e-Challan or binding MV Act fines without human authority review.',
      'Uncalibrated camera output cannot be used for speed or lane enforcement.',
    ],
    helplines_in: ['1033', '112', '108'],
    legal_basis_in: 'Motor Vehicles Act Sec 184 / 177 & BSA Sec 63 (India).',
  },
  suspected_impairment_or_distraction: {
    trigger_key: 'suspected_impairment_or_distraction',
    title: 'Suspected Impaired Driving or Medical Distraction Cues (Non-Evidentiary)',
    domain: 'suspected_impairment_cue',
    recommended_actions: [
      'Treat combined cabin posture/hand cues and lane weaving as safety risk cues only, NOT proof of intoxication or drug use.',
      'Prompt gentle in-cabin safety check-in or route to human SPOC for welfare review.',
      'If subject appears unresponsive in a moving or stopped vehicle, prepare manual 108 Ambulance / 112 ERSS brief.',
    ],
    blocked_misuse: [
      'NEVER classify intoxication, substance use, or medical diagnosis as fact from CCTV/optical cameras.',
      'NEVER issue automated fines or punitive police dispatch.',
    ],
    helplines_in: ['108', '112', '1033'],
    legal_basis_in: 'Good Samaritan Protection (MV Act Sec 134A) & Article 21 proportionality.',
  },
  posture_fall_or_slump: {
    trigger_key: 'posture_fall_or_slump',
    title: 'Posture Fall / Slump Welfare Check',
    domain: 'public_distress',
    recommended_actions: [
      'Human SPOC checks whether subject is unresponsive vs resting safely.',
      'Offer calm check-in and prepare 108 Trauma Ambulance / 112 ERSS brief if help is needed.',
      'Protect personal dignity: never publish raw footage of a distressed or injured person.',
    ],
    blocked_misuse: [
      'Do not treat sleeping or resting as an emergency without verification.',
      'Zero automated emergency calls without human SPOC confirmation.',
    ],
    helplines_in: ['108', '112'],
    legal_basis_in: 'Article 21 Right to Life & MV Act Sec 134A.',
  },
  distress_corroborated: {
    trigger_key: 'distress_corroborated',
    title: 'Public Distress / Discreet Assistance Triage',
    domain: 'public_distress',
    recommended_actions: [
      'Human SPOC reviews corroborated posture/proximity/audio cues calmly.',
      'Offer discreet assistance pathway: 112 ERSS, 181 Women Helpline, or 14416 Tele-MANAS for emotional distress.',
      'Keep reporter details private and log decision in immutable audit trail.',
    ],
    blocked_misuse: [
      'Audio/lip cues alone are strictly non-evidentiary and never prove intent or crime.',
      'Route depressive or self-harm cues to 14416 Tele-MANAS care, never enforcement.',
    ],
    helplines_in: ['112', '181', '14416'],
    legal_basis_in: 'India ERSS 112, 181 Women Helpline & Tele-MANAS 14416 care protocol.',
  },
  routine_monitoring: {
    trigger_key: 'routine_monitoring',
    title: 'Normal Dual-Camera Observation (No Escalation)',
    domain: 'public_distress',
    recommended_actions: [
      'Continue local on-device monitoring with blind-spot awareness.',
      'No SPOC escalation or public advisory needed at current signal levels.',
    ],
    blocked_misuse: [
      'Do not upload raw video frames during routine monitoring.',
    ],
    helplines_in: ['112'],
    legal_basis_in: 'Privacy-by-design data minimisation (India).',
  },
};

export function runBodyGestureAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.body_gesture_agent;
  const distOk = frame.distance_m >= 0.4 && frame.distance_m <= 4.5;
  const luxOk = frame.illumination_lux === undefined || frame.illumination_lux >= 15;
  if (frame.camera !== 'cam_user_facing' || !frame.pose) {
    return {
      agent: 'body_gesture_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: true,
      evidentiary: false,
      triggers: [],
      rationale: 'Pose keypoints require cam_user_facing with upper-body framing.',
      limitations: meta.limitations,
    };
  }
  const p = frame.pose;
  const quality_gate: QualityGate =
    !distOk || p.keypoint_conf < 0.45 ? 'unsupported' : !luxOk || p.keypoint_conf < 0.7 ? 'degraded' : 'ok';
  const raw = Math.max(p.fall_velocity, p.slump_ratio * 0.9, p.aggression_kinematics * 0.95);
  const score = quality_gate === 'unsupported' ? 0 : round3(clamp01(raw * (quality_gate === 'degraded' ? 0.8 : 1)));
  const uncertainty = round3(clamp01(1 - p.keypoint_conf + (quality_gate === 'degraded' ? 0.2 : 0)));
  const triggers: string[] = [];
  if (quality_gate !== 'unsupported') {
    if (p.fall_velocity >= 0.65 || p.slump_ratio >= 0.7) triggers.push('posture_fall_or_slump');
    if (p.aggression_kinematics >= 0.68) triggers.push('distress_corroborated');
    if (p.slump_ratio >= 0.55) triggers.push('suspected_impairment_or_distraction');
  }
  return {
    agent: 'body_gesture_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: true,
    evidentiary: false,
    triggers,
    rationale:
      triggers.length > 0
        ? `Pose kinematics elevated (slump=${round3(p.slump_ratio)}, fall=${round3(p.fall_velocity)}, aggression=${round3(p.aggression_kinematics)}).`
        : 'Upper-body posture kinematics within normal range.',
    limitations: meta.limitations,
  };
}

export function runHandObjectAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.hand_object_agent;
  const distOk = frame.distance_m >= 0.3 && frame.distance_m <= 6.0;
  if (!frame.hands) {
    return {
      agent: 'hand_object_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: true,
      evidentiary: false,
      triggers: [],
      rationale: 'No hand/object track features present on this frame.',
      limitations: meta.limitations,
    };
  }
  const h = frame.hands;
  const quality_gate: QualityGate =
    !distOk || h.track_conf < 0.4 ? 'unsupported' : h.track_conf < 0.68 ? 'degraded' : 'ok';
  const reachNorm = clamp01(h.reach_persistence_s / 12);
  const bagNorm = clamp01(h.unattended_bag_s / 90);
  const raw = Math.max(reachNorm * 0.75, h.concealment_score * 0.85, h.phone_use_score * 0.8, bagNorm);
  const score = quality_gate === 'unsupported' ? 0 : round3(clamp01(raw * (quality_gate === 'degraded' ? 0.82 : 1)));
  const uncertainty = round3(clamp01(1 - h.track_conf + (quality_gate === 'degraded' ? 0.18 : 0)));
  const triggers: string[] = [];
  if (quality_gate !== 'unsupported') {
    if (h.unattended_bag_s >= 60) triggers.push('unattended_object_dwell');
    if (h.phone_use_score >= 0.65 || h.reach_persistence_s >= 8) triggers.push('suspected_impairment_or_distraction');
    if (h.concealment_score >= 0.75) triggers.push('perimeter_zone_breach');
  }
  return {
    agent: 'hand_object_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: true,
    evidentiary: false,
    triggers,
    rationale:
      triggers.length > 0
        ? `Hand/object persistence cue (phone=${round3(h.phone_use_score)}, bag_dwell=${h.unattended_bag_s}s, conceal=${round3(h.concealment_score)}).`
        : 'Hand and object tracks within routine bounds.',
    limitations: meta.limitations,
  };
}

export function runVehicleComplianceAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.vehicle_compliance_agent;
  const distOk = frame.distance_m >= 2.0 && frame.distance_m <= 80.0;
  const calOk = Boolean(frame.homography_calibrated);
  if (frame.camera !== 'cam_front_facing' || !frame.vehicle) {
    return {
      agent: 'vehicle_compliance_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: calOk,
      evidentiary: false,
      triggers: [],
      rationale: 'Vehicle compliance requires cam_front_facing with road trajectory features.',
      limitations: meta.limitations,
    };
  }
  const v = frame.vehicle;
  const quality_gate: QualityGate = !distOk ? 'unsupported' : !calOk ? 'degraded' : 'ok';
  const weaveNorm = clamp01(v.lateral_weave_m / 1.4);
  const overspeed =
    v.speed_kmh !== undefined && v.speed_limit_kmh !== undefined && v.speed_limit_kmh > 0
      ? clamp01((v.speed_kmh - v.speed_limit_kmh) / 30)
      : 0;
  const raw = Math.max(
    v.wrong_way ? 0.92 : 0,
    v.stop_line_crossed_red ? 0.86 : 0,
    weaveNorm * 0.85,
    v.lane_drift_ratio * 0.8,
    overspeed * 0.78,
  );
  const score = quality_gate === 'unsupported' ? 0 : round3(clamp01(raw * (calOk ? 1 : 0.72)));
  const uncertainty = round3(clamp01(calOk ? 0.16 : 0.48));
  const triggers: string[] = [];
  if (quality_gate !== 'unsupported') {
    if (v.wrong_way || v.stop_line_crossed_red || overspeed >= 0.5) triggers.push('wrong_way_or_signal_violation');
    if (v.lateral_weave_m >= 0.75 || v.lane_drift_ratio >= 0.6) triggers.push('suspected_impairment_or_distraction');
  }
  return {
    agent: 'vehicle_compliance_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: calOk,
    evidentiary: false,
    triggers,
    rationale:
      triggers.length > 0
        ? `Forward trajectory anomaly (wrong_way=${v.wrong_way}, red_stop=${v.stop_line_crossed_red}, weave=${v.lateral_weave_m}m, cal=${calOk}).`
        : 'Forward lane and signal compliance within normal bounds.',
    limitations: meta.limitations,
  };
}

export function runPerimeterThreatAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.perimeter_threat_agent;
  const distOk = frame.distance_m >= 1.5 && frame.distance_m <= 60.0;
  if (frame.camera !== 'cam_front_facing' || !frame.perimeter) {
    return {
      agent: 'perimeter_threat_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: Boolean(frame.homography_calibrated),
      evidentiary: false,
      triggers: [],
      rationale: 'Perimeter occupancy and dwell analysis requires cam_front_facing.',
      limitations: meta.limitations,
    };
  }
  const p = frame.perimeter;
  const luxOk = frame.illumination_lux === undefined || frame.illumination_lux >= 10;
  const quality_gate: QualityGate = !distOk ? 'unsupported' : !luxOk ? 'degraded' : 'ok';
  const dwellSurvival = 1 - Math.exp(-Math.max(0, p.dwell_s) / 45);
  const bagSurvival = 1 - Math.exp(-Math.max(0, p.abandoned_object_s) / 60);
  const surge = clamp01(Math.max(p.density_divergence, (p.density_per_m2 - 2.5) / 3.5));
  const raw = Math.max(p.zone_breach ? 0.85 : 0, dwellSurvival * 0.78, bagSurvival * 0.88, surge * 0.9);
  const score = quality_gate === 'unsupported' ? 0 : round3(clamp01(raw * (quality_gate === 'degraded' ? 0.82 : 1)));
  const uncertainty = round3(clamp01(quality_gate === 'ok' ? 0.18 : 0.42));
  const triggers: string[] = [];
  if (quality_gate !== 'unsupported') {
    if (p.zone_breach || p.dwell_s >= 60) triggers.push('perimeter_zone_breach');
    if (p.abandoned_object_s >= 75) triggers.push('unattended_object_dwell');
    if (surge >= 0.65) triggers.push('crowd_surge_divergence');
  }
  return {
    agent: 'perimeter_threat_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: Boolean(frame.homography_calibrated),
    evidentiary: false,
    triggers,
    rationale:
      triggers.length > 0
        ? `Perimeter/crowd signal (breach=${p.zone_breach}, dwell=${p.dwell_s}s, abandoned=${p.abandoned_object_s}s, density=${p.density_per_m2}/m2).`
        : 'Forward perimeter occupancy and crowd flow within normal range.',
    limitations: meta.limitations,
  };
}

export function runVitalsProxyAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.vitals_proxy_agent;
  const distOk = frame.distance_m >= 0.35 && frame.distance_m <= 1.8;
  const calOk = Boolean(frame.thermal_or_ir_available);
  if (frame.camera !== 'cam_user_facing' || !frame.vitals) {
    return {
      agent: 'vitals_proxy_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: calOk,
      evidentiary: false,
      triggers: [],
      rationale: 'Vitals proxy requires close-range cam_user_facing ROI.',
      limitations: meta.limitations,
    };
  }
  const v = frame.vitals;
  // Hard SNR and motion gate: never guess vitals from noisy RGB video.
  const snrHardPass = v.roi_snr_db >= 12 && distOk && v.motion_artifact <= 0.35;
  if (!snrHardPass) {
    return {
      agent: 'vitals_proxy_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 0.95,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: calOk,
      evidentiary: false,
      triggers: [],
      rationale: `Hard SNR gate blocked proxy output (SNR=${v.roi_snr_db}dB, dist=${frame.distance_m}m, motion=${round3(v.motion_artifact)}).`,
      limitations: meta.limitations,
    };
  }
  const quality_gate: QualityGate = calOk && v.roi_snr_db >= 16 ? 'ok' : 'degraded';
  const breathOut =
    v.breathing_bpm !== undefined && (v.breathing_bpm < 8 || v.breathing_bpm > 28) ? 0.72 : 0;
  const pulseOut = v.pulse_bpm !== undefined && (v.pulse_bpm < 48 || v.pulse_bpm > 130) ? 0.68 : 0;
  const score = round3(clamp01(Math.max(breathOut, pulseOut) * (quality_gate === 'degraded' ? 0.8 : 1)));
  const uncertainty = round3(clamp01(quality_gate === 'ok' ? 0.25 : 0.45));
  const triggers: string[] = [];
  if (score >= 0.55) triggers.push('posture_fall_or_slump');
  return {
    agent: 'vitals_proxy_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: calOk,
    evidentiary: false,
    triggers,
    rationale:
      score >= 0.55
        ? `Non-diagnostic vitals proxy out-of-band (SNR=${v.roi_snr_db}dB); requires human welfare check.`
        : `Non-diagnostic vitals proxy within expected band (SNR=${v.roi_snr_db}dB).`,
    limitations: meta.limitations,
  };
}

export function runSpeechLipAnomalyAgent(frame: DualCamFrame): AgentOutput {
  const meta = AGENT_REGISTRY.speech_lip_anomaly_agent;
  const distOk = frame.distance_m >= 0.35 && frame.distance_m <= 2.5;
  const audioOk = frame.audio_snr_db === undefined || frame.audio_snr_db >= 8;
  if (frame.camera !== 'cam_user_facing' || !frame.speech_lip) {
    return {
      agent: 'speech_lip_anomaly_agent',
      display_name: meta.display_name,
      camera: frame.camera,
      model_version: meta.model_version,
      score: 0,
      uncertainty: 1,
      quality_gate: 'unsupported',
      sensor_distance_ok: distOk,
      calibration_ok: audioOk,
      evidentiary: false,
      triggers: [],
      rationale: 'Audio/mouth-ROI corroboration requires cam_user_facing.',
      limitations: meta.limitations,
    };
  }
  const s = frame.speech_lip;
  const quality_gate: QualityGate = !distOk ? 'unsupported' : !audioOk || !s.vad_active ? 'degraded' : 'ok';
  // Strictly non-evidentiary corroboration: cap standalone score at 0.65.
  const raw = Math.min(0.65, Math.max(s.distress_energy * 0.65, s.mouth_roi_energy * 0.55));
  const score = quality_gate === 'unsupported' ? 0 : round3(clamp01(raw * (quality_gate === 'degraded' ? 0.75 : 1)));
  const uncertainty = round3(clamp01(quality_gate === 'ok' ? 0.42 : 0.65));
  const triggers: string[] = [];
  if (quality_gate !== 'unsupported' && score >= 0.42) triggers.push('distress_corroborated');
  return {
    agent: 'speech_lip_anomaly_agent',
    display_name: meta.display_name,
    camera: frame.camera,
    model_version: meta.model_version,
    score,
    uncertainty,
    quality_gate,
    sensor_distance_ok: distOk,
    calibration_ok: audioOk,
    evidentiary: false,
    triggers,
    rationale:
      triggers.length > 0
        ? 'Non-evidentiary audio/mouth-ROI energy cue detected for corroboration only (never standalone proof).'
        : 'No elevated audio/mouth-ROI corroboration cue.',
    limitations: meta.limitations,
  };
}

export function evaluateFrameAgents(frame: DualCamFrame): AgentOutput[] {
  const outputs: AgentOutput[] = [];
  if (frame.camera === 'cam_user_facing') {
    outputs.push(
      runBodyGestureAgent(frame),
      runHandObjectAgent(frame),
      runVitalsProxyAgent(frame),
      runSpeechLipAnomalyAgent(frame),
    );
  } else {
    outputs.push(
      runVehicleComplianceAgent(frame),
      runPerimeterThreatAgent(frame),
      runHandObjectAgent(frame),
    );
  }
  return outputs;
}

export function triageCoordinator(
  outputs: AgentOutput[],
  opts?: { ttlMs?: number; threshold?: number },
): TriageDecision {
  const ttlMs = opts?.ttlMs ?? 120_000;
  const threshold = opts?.threshold ?? 0.5;

  const usable = outputs.filter((o) => o.quality_gate !== 'unsupported');
  const degraded = outputs.filter((o) => o.quality_gate === 'degraded').map((o) => o.agent);
  const unsupported = outputs.filter((o) => o.quality_gate === 'unsupported').map((o) => o.agent);

  // Deduplicate by agent keeping highest score per agent across the dual-camera pair.
  const bestByAgent = new Map<AgentId, AgentOutput>();
  for (const o of usable) {
    const prev = bestByAgent.get(o.agent);
    if (!prev || o.score > prev.score) bestByAgent.set(o.agent, o);
  }
  const activeAgents = [...bestByAgent.values()];

  let weightSum = 0;
  let weightedScore = 0;
  for (const a of activeAgents) {
    // Non-evidentiary speech/lip agent carries corroborative weight only (0.45x).
    const baseW = a.agent === 'speech_lip_anomaly_agent' ? 0.45 : 1.0;
    const gateW = a.quality_gate === 'ok' ? 1.0 : 0.65;
    const w = baseW * gateW * Math.max(0.2, 1 - a.uncertainty);
    weightSum += w;
    weightedScore += a.score * w;
  }

  const maxScore = activeAgents.reduce((m, a) => Math.max(m, a.score), 0);
  const meanScore = weightSum > 0 ? weightedScore / weightSum : 0;
  // Consensus blends peak evidence with weighted multi-agent agreement among corroborating agents.
  const corroborating = activeAgents.filter((a) => a.score >= threshold);
  const hasOkCorroborator = corroborating.some((a) => a.quality_gate === 'ok' && a.agent !== 'speech_lip_anomaly_agent');
  let corrW = 0;
  let corrSum = 0;
  for (const a of corroborating) {
    const baseW = a.agent === 'speech_lip_anomaly_agent' ? 0.45 : 1.0;
    const gateW = a.quality_gate === 'ok' ? 1.0 : 0.65;
    const w = baseW * gateW * Math.max(0.2, 1 - a.uncertainty);
    corrW += w;
    corrSum += a.score * w;
  }
  const corrMean = corrW > 0 ? corrSum / corrW : 0;
  const consensus_score = round3(
    clamp01(corroborating.length >= 2 ? maxScore * 0.5 + corrMean * 0.5 : maxScore * 0.6 + meanScore * 0.25),
  );

  // Conflict score measures spread between top score and mean + degraded ratio.
  const spread = activeAgents.length >= 2 ? Math.abs(maxScore - meanScore) : 0;
  const degradedRatio = outputs.length > 0 ? degraded.length / outputs.length : 0;
  const conflict_score = round3(clamp01(spread * 0.75 + degradedRatio * 0.35));

  const triggerCounts = new Map<string, number>();
  for (const a of corroborating) {
    for (const t of a.triggers) triggerCounts.set(t, (triggerCounts.get(t) ?? 0) + 1);
  }
  const TRIGGER_PRIORITY: Record<string, number> = {
    perimeter_zone_breach: 1,
    unattended_object_dwell: 2,
    crowd_surge_divergence: 3,
    wrong_way_or_signal_violation: 4,
    posture_fall_or_slump: 5,
    aggression_kinematics: 6,
    concealed_object_or_reach: 7,
    suspected_impairment_or_distraction: 8,
    vocal_or_lip_distress_cue: 9,
  };
  const active_triggers = [...triggerCounts.entries()]
    .sort((a, b) =>
      b[1] - a[1]
      || (TRIGGER_PRIORITY[a[0]] ?? 99) - (TRIGGER_PRIORITY[b[0]] ?? 99)
      || a[0].localeCompare(b[0]),
    )
    .map(([t]) => t);

  const primary_trigger = active_triggers[0] ?? 'routine_monitoring';

  let severity: TriageSeverity = 'LOW';
  if (consensus_score >= 0.7 && corroborating.length >= 2 && hasOkCorroborator) {
    severity = 'CRITICAL';
  } else if (consensus_score >= threshold && hasOkCorroborator) {
    severity = 'ELEVATED';
  } else if (corroborating.length >= 2 && consensus_score >= 0.45) {
    severity = 'ELEVATED';
  }

  const dedup_key = `IN:${primary_trigger}:${severity}:${corroborating.map((c) => c.agent).sort().join('+') || 'none'}`;
  const summary =
    primary_trigger === 'routine_monitoring'
      ? 'No actionable multi-agent trigger above threshold. Continuing local on-device dual-camera watch.'
      : `Suraksha Samanvayak triaged ${primary_trigger} at ${severity} (consensus ${Math.round(consensus_score * 100)}%, conflict ${Math.round(conflict_score * 100)}%) across ${corroborating.length} corroborating agent(s). Human SPOC approval required.`;

  return {
    coordinator: 'triage_coordinator',
    display_name: AGENT_REGISTRY.triage_coordinator.display_name,
    severity,
    consensus_score,
    conflict_score,
    dedup_key,
    ttl_ms: ttlMs,
    primary_trigger,
    active_triggers,
    corroborating_agents: corroborating.map((c) => c.agent),
    degraded_agents: [...new Set(degraded)],
    unsupported_agents: [...new Set(unsupported)],
    blind_spot_flag: true,
    region: 'IN',
    requires_spoc_approval: true,
    auto_dispatch: false,
    summary,
  };
}

export function spocAdvisor(triage: TriageDecision): SopRecommendation {
  const base = TRIGGER_SOP_MATRIX[triage.primary_trigger] ?? TRIGGER_SOP_MATRIX['routine_monitoring']!;
  return {
    ...base,
    severity: triage.severity,
    region: 'IN',
    requires_spoc_approval: true,
    auto_dispatch: false,
  };
}

export async function runDualCam(
  frames: Iterable<DualCamFrame> | AsyncIterable<DualCamFrame>,
  options: { mode: 'offline' | 'stream'; threshold?: number; ttlMs?: number } = { mode: 'offline' },
): Promise<DualCamRunResult> {
  const allOutputs: AgentOutput[] = [];
  let framesProcessed = 0;

  if (Symbol.asyncIterator in frames) {
    for await (const frame of frames as AsyncIterable<DualCamFrame>) {
      framesProcessed++;
      allOutputs.push(...evaluateFrameAgents(frame));
    }
  } else {
    for (const frame of frames as Iterable<DualCamFrame>) {
      framesProcessed++;
      allOutputs.push(...evaluateFrameAgents(frame));
    }
  }

  const triage = triageCoordinator(allOutputs, {
    threshold: options.threshold,
    ttlMs: options.ttlMs,
  });
  const sop = spocAdvisor(triage);

  return {
    rig: DUAL_CAM_RIG,
    mode: options.mode,
    frames_processed: framesProcessed,
    agent_outputs: allOutputs,
    triage,
    sop,
    processed_at_ms: Date.now(),
  };
}
