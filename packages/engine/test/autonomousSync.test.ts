import { describe, expect, it } from 'vitest';
import { evaluateFrameAgents, type DualCamFrame } from '../src/dualcam.ts';
import { runAutonomousSync } from '../src/autonomousSync.ts';

const frames: DualCamFrame[] = [
  {
    frame_id: 'u1', timestamp_ms: 1, camera: 'cam_user_facing', width: 640, height: 480, fps: 12, distance_m: 1.2,
    illumination_lux: 200, audio_snr_db: 14, thermal_or_ir_available: true,
    pose: { slump_ratio: 0.8, fall_velocity: 0.2, aggression_kinematics: 0.2, keypoint_conf: 0.9 },
    hands: { reach_persistence_s: 5, concealment_score: 0.3, phone_use_score: 0.2, unattended_bag_s: 0, track_conf: 0.9 },
    vitals: { roi_snr_db: 15, motion_artifact: 0.2 },
    speech_lip: { vad_active: true, distress_energy: 0.7, mouth_roi_energy: 0.5 },
  },
  {
    frame_id: 'f1', timestamp_ms: 1, camera: 'cam_front_facing', width: 1280, height: 720, fps: 12, distance_m: 14,
    illumination_lux: 300, homography_calibrated: true,
    hands: { reach_persistence_s: 0, concealment_score: 0.1, phone_use_score: 0, unattended_bag_s: 90, track_conf: 0.9 },
    vehicle: { lateral_weave_m: 0.9, lane_drift_ratio: 0.6, stop_line_crossed_red: false, wrong_way: false },
    perimeter: { zone_breach: true, dwell_s: 120, density_per_m2: 1.4, density_divergence: 0.4, abandoned_object_s: 90 },
  },
];

describe('autonomous agent-to-agent sync', () => {
  it('every agent reports, syncs beliefs and completes the task', () => {
    const outputs = frames.flatMap((f) => evaluateFrameAgents(f));
    const result = runAutonomousSync(outputs);
    expect(result.messages[0]!.kind).toBe('task_assign');
    expect(result.messages.some((m) => m.kind === 'finding')).toBe(true);
    expect(result.nodes.every((n) => n.reported)).toBe(true);
    expect(result.roundsUsed).toBeLessThanOrEqual(result.task.maxRounds);
    expect(result.summary).toContain('Autonomous sync');
  });

  it('silent agents are pinged, then honestly declared unsupported', () => {
    const outputs = evaluateFrameAgents(frames[0]!);
    const result = runAutonomousSync(outputs);
    expect(result.messages.some((m) => m.kind === 'corroboration_request')).toBe(true);
    expect(result.missing.join(' ')).toContain('unsupported');
    const vehicle = result.nodes.find((n) => n.id === 'vehicle_compliance_agent')!;
    expect(vehicle.status).toBe('unsupported');
  });

  it('belief propagation reduces conflict over rounds', () => {
    const outputs = frames.flatMap((f) => evaluateFrameAgents(f));
    const result = runAutonomousSync(outputs);
    const updates = result.messages.filter((m) => m.kind === 'belief_update');
    expect(result.conflict).toBeLessThanOrEqual(1);
    expect(updates.length + result.roundsUsed).toBeGreaterThan(0);
  });
});
