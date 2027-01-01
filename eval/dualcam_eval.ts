import { writeFile } from 'node:fs/promises';
import { runDualCam, type DualCamFrame, type TriageSeverity } from '../packages/engine/src/dualcam.ts';

interface LabeledCase {
  id: string;
  domain: string;
  expectedPositive: boolean;
  expectedMinSeverity?: TriageSeverity;
  frames: DualCamFrame[];
}

const CASES: LabeledCase[] = [
  {
    id: 'pos-perimeter-breach',
    domain: 'UCF-Crime / VIRAT perimeter breach',
    expectedPositive: true,
    expectedMinSeverity: 'ELEVATED',
    frames: [
      {
        frame_id: 'c1-u', timestamp_ms: 1000, camera: 'cam_user_facing', width: 640, height: 480, fps: 4, distance_m: 1.2,
        pose: { slump_ratio: 0.1, fall_velocity: 0.05, aggression_kinematics: 0.1, keypoint_conf: 0.9 },
      },
      {
        frame_id: 'c1-f', timestamp_ms: 1000, camera: 'cam_front_facing', width: 1280, height: 720, fps: 4, distance_m: 12, homography_calibrated: true,
        hands: { reach_persistence_s: 0, concealment_score: 0.2, phone_use_score: 0, unattended_bag_s: 90, track_conf: 0.88 },
        perimeter: { zone_breach: true, dwell_s: 80, density_per_m2: 1.2, density_divergence: 0.2, abandoned_object_s: 90 },
      },
    ],
  },
  {
    id: 'pos-road-wrongway',
    domain: 'BDD100K / IDD wrong-way + red stop line',
    expectedPositive: true,
    expectedMinSeverity: 'ELEVATED',
    frames: [
      {
        frame_id: 'c2-f', timestamp_ms: 2000, camera: 'cam_front_facing', width: 1280, height: 720, fps: 4, distance_m: 18, homography_calibrated: true,
        vehicle: { lateral_weave_m: 0.9, lane_drift_ratio: 0.75, stop_line_crossed_red: true, wrong_way: true, speed_kmh: 78, speed_limit_kmh: 50 },
      },
    ],
  },
  {
    id: 'pos-impairment-corroborated',
    domain: 'Drive&Act / DMD + BDD100K corroborated cues',
    expectedPositive: true,
    expectedMinSeverity: 'CRITICAL',
    frames: [
      {
        frame_id: 'c3-u', timestamp_ms: 3000, camera: 'cam_user_facing', width: 640, height: 480, fps: 4, distance_m: 1.0, thermal_or_ir_available: true,
        pose: { slump_ratio: 0.85, fall_velocity: 0.2, aggression_kinematics: 0.05, keypoint_conf: 0.92 },
        hands: { reach_persistence_s: 11, concealment_score: 0.1, phone_use_score: 0.84, unattended_bag_s: 0, track_conf: 0.9 },
        vitals: { roi_snr_db: 17, breathing_bpm: 7, pulse_bpm: 120, motion_artifact: 0.18 },
      },
      {
        frame_id: 'c3-f', timestamp_ms: 3000, camera: 'cam_front_facing', width: 1280, height: 720, fps: 4, distance_m: 15, homography_calibrated: true,
        vehicle: { lateral_weave_m: 1.25, lane_drift_ratio: 0.82, stop_line_crossed_red: false, wrong_way: false },
      },
    ],
  },
  {
    id: 'pos-crowd-surge',
    domain: 'ShanghaiTech / India transit crowd surge',
    expectedPositive: true,
    expectedMinSeverity: 'ELEVATED',
    frames: [
      {
        frame_id: 'c4-f', timestamp_ms: 4000, camera: 'cam_front_facing', width: 1280, height: 720, fps: 4, distance_m: 14, homography_calibrated: true,
        perimeter: { zone_breach: false, dwell_s: 15, density_per_m2: 5.5, density_divergence: 0.88, abandoned_object_s: 0 },
      },
    ],
  },
  {
    id: 'neg-routine-driving',
    domain: 'BDD100K / IDD normal traffic baseline',
    expectedPositive: false,
    frames: [
      {
        frame_id: 'c5-u', timestamp_ms: 5000, camera: 'cam_user_facing', width: 640, height: 480, fps: 4, distance_m: 1.1,
        pose: { slump_ratio: 0.1, fall_velocity: 0.02, aggression_kinematics: 0.05, keypoint_conf: 0.94 },
        hands: { reach_persistence_s: 0.5, concealment_score: 0.02, phone_use_score: 0.05, unattended_bag_s: 0, track_conf: 0.9 },
      },
      {
        frame_id: 'c5-f', timestamp_ms: 5000, camera: 'cam_front_facing', width: 1280, height: 720, fps: 4, distance_m: 20, homography_calibrated: true,
        vehicle: { lateral_weave_m: 0.1, lane_drift_ratio: 0.05, stop_line_crossed_red: false, wrong_way: false },
        perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 0.5, density_divergence: 0.05, abandoned_object_s: 0 },
      },
    ],
  },
  {
    id: 'neg-speech-only-nonevidentiary',
    domain: 'XD-Violence audio-only (must NOT escalate alone)',
    expectedPositive: false,
    frames: [
      {
        frame_id: 'c6-u', timestamp_ms: 6000, camera: 'cam_user_facing', width: 640, height: 480, fps: 4, distance_m: 1.0, audio_snr_db: 14,
        speech_lip: { vad_active: true, distress_energy: 0.95, mouth_roi_energy: 0.92 },
      },
    ],
  },
  {
    id: 'neg-low-snr-vitals-domain-shift',
    domain: 'India cabin vibration low-SNR vitals gate',
    expectedPositive: false,
    frames: [
      {
        frame_id: 'c7-u', timestamp_ms: 7000, camera: 'cam_user_facing', width: 640, height: 480, fps: 4, distance_m: 2.3, thermal_or_ir_available: false,
        vitals: { roi_snr_db: 6.5, breathing_bpm: 34, pulse_bpm: 150, motion_artifact: 0.7 },
      },
    ],
  },
];

async function main() {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  const details: Record<string, unknown>[] = [];
  for (const c of CASES) {
    const res = await runDualCam(c.frames, { mode: 'offline' });
    const predictedPositive = res.triage.severity !== 'LOW';
    if (c.expectedPositive && predictedPositive) tp++;
    else if (c.expectedPositive && !predictedPositive) fn++;
    else if (!c.expectedPositive && predictedPositive) fp++;
    else tn++;
    details.push({
      id: c.id,
      domain: c.domain,
      expectedPositive: c.expectedPositive,
      predictedPositive,
      severity: res.triage.severity,
      primaryTrigger: res.triage.primary_trigger,
      consensusScore: res.triage.consensus_score,
      conflictScore: res.triage.conflict_score,
      degradedAgents: res.triage.degraded_agents,
      unsupportedAgents: res.triage.unsupported_agents,
      autoDispatch: res.triage.auto_dispatch,
      blindSpotFlag: res.triage.blind_spot_flag,
    });
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const report = {
    kind: 'synthetic_verification_harness',
    note: 'Deterministic synthetic verification of dual-camera multi-agent fusion and quality gates. External raw dataset training/eval follows eval/dualcam_benchmark.md.',
    region: 'IN',
    rigMode: 'dual_cam_paired',
    blindSpotFlag: true,
    generatedAt: new Date().toISOString(),
    summary: { total: CASES.length, tp, fp, tn, fn, precision, recall, fpr },
    cases: details,
  };
  await writeFile('eval/results/dualcam_synthetic_eval.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary));
  if (fp > 0 || fn > 0) process.exit(1);
}

void main();
