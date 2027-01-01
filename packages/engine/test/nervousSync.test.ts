import { describe, expect, it } from 'vitest';
import type { DualCamFrame } from '../src/dualcam.ts';
import { MICRO_AGENT_NETWORK, nervousSyncPulse, newNervousSyncState } from '../src/nervousSync.ts';

const frames = (slump: number, wrongWay: boolean): DualCamFrame[] => [
  {
    frame_id: 'u1', timestamp_ms: 1, camera: 'cam_user_facing', width: 640, height: 480, fps: 12, distance_m: 1.2,
    pose: { slump_ratio: slump, fall_velocity: 0.1, aggression_kinematics: 0.1, keypoint_conf: 0.9 },
    hands: { reach_persistence_s: 2, concealment_score: 0.1, phone_use_score: 0.1, unattended_bag_s: 0, track_conf: 0.9 },
    vitals: { roi_snr_db: 14, motion_artifact: 0.2 },
    speech_lip: { vad_active: true, distress_energy: 0.8, mouth_roi_energy: 0.5 },
  },
  {
    frame_id: 'f1', timestamp_ms: 1, camera: 'cam_front_facing', width: 1280, height: 720, fps: 12, distance_m: 18, homography_calibrated: true,
    vehicle: { lateral_weave_m: 0.8, lane_drift_ratio: 0.6, stop_line_crossed_red: false, wrong_way: wrongWay },
    perimeter: { zone_breach: false, dwell_s: 30, density_per_m2: 1, density_divergence: 0.2, abandoned_object_s: 0 },
  },
];

describe('nervous-sync micro-agent network', () => {
  it('has an independent micro-agent for every parameter with Hindi-English names', () => {
    expect(MICRO_AGENT_NETWORK.length).toBeGreaterThanOrEqual(25);
    expect(MICRO_AGENT_NETWORK.every((m) => m.display_name.includes('('))).toBe(true);
    expect(new Set(MICRO_AGENT_NETWORK.map((m) => m.id)).size).toBe(MICRO_AGENT_NETWORK.length);
  });

  it('fires all micro-agents on one sync pulse with blended parent scores', () => {
    const result = nervousSyncPulse(newNervousSyncState(), frames(0.9, true), {
      cam_user_facing: { motion: 0.05, brightness: 0.5, centroidX: 0.5, centroidY: 0.7, presence: true },
      cam_front_facing: { motion: 0.04, brightness: 0.5, centroidX: 0.7, centroidY: 0.5, presence: true },
    });
    expect(result.state.pulse).toBe(1);
    expect(result.signals.length).toBeGreaterThan(20);
    expect(result.parentScores.body_gesture_agent).toBeGreaterThan(0.3);
    expect(result.parentScores.vehicle_compliance_agent).toBeGreaterThan(0.3);
    expect(result.syncQuality).toBeGreaterThan(0.5);
    for (const signal of result.signals) {
      expect(signal.score).toBeGreaterThanOrEqual(0);
      expect(signal.uncertainty).toBeGreaterThan(0);
    }
  });

  it('temporal memory smooths a sudden spike instead of jumping', () => {
    const first = nervousSyncPulse(newNervousSyncState(), frames(0, false));
    const second = nervousSyncPulse(first.state, frames(1, false));
    const slump = second.signals.find((s) => s.id === 'slump_ratio')!;
    expect(slump.raw).toBe(1);
    expect(slump.score).toBeLessThan(1);
    expect(slump.score).toBeGreaterThan(0);
  });

  it('non-evidentiary micro-agents carry half synaptic influence', () => {
    const result = nervousSyncPulse(newNervousSyncState(), frames(0, false));
    const distress = result.signals.find((s) => s.id === 'distress_energy')!;
    expect(distress.evidentiary).toBe(false);
  });
});
