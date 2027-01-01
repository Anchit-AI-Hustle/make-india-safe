import { describe, expect, it } from 'vitest';
import {
  AGENT_REGISTRY,
  DUAL_CAM_RIG,
  runBodyGestureAgent,
  runDualCam,
  runPerimeterThreatAgent,
  runSpeechLipAnomalyAgent,
  runVehicleComplianceAgent,
  runVitalsProxyAgent,
  spocAdvisor,
  triageCoordinator,
  type DualCamFrame,
} from '../src/dualcam.ts';

describe('dual-camera multi-agent engine (India-only)', () => {
  it('enforces dual_cam_paired with blind_spot_flag and India-only region', () => {
    expect(DUAL_CAM_RIG.rig_mode).toBe('dual_cam_paired');
    expect(DUAL_CAM_RIG.camera_count).toBe(2);
    expect(DUAL_CAM_RIG.blind_spot_flag).toBe(true);
    expect(DUAL_CAM_RIG.blind_spots.length).toBeGreaterThanOrEqual(3);
    expect(DUAL_CAM_RIG.region).toBe('IN');
    expect(AGENT_REGISTRY.body_gesture_agent.display_name).toContain('Mudra Mitra');
    expect(AGENT_REGISTRY.triage_coordinator.display_name).toContain('Suraksha Samanvayak');
    expect(AGENT_REGISTRY.spoc_advisor.display_name).toContain('SPOC Salahkar');
  });

  it('hard-gates vitals_proxy_agent when SNR or distance fails', () => {
    const lowSnrFrame: DualCamFrame = {
      frame_id: 'v1',
      timestamp_ms: Date.now(),
      camera: 'cam_user_facing',
      width: 640,
      height: 480,
      fps: 4,
      distance_m: 2.6,
      thermal_or_ir_available: false,
      vitals: { roi_snr_db: 7.2, breathing_bpm: 32, pulse_bpm: 145, motion_artifact: 0.6 },
    };
    const out = runVitalsProxyAgent(lowSnrFrame);
    expect(out.quality_gate).toBe('unsupported');
    expect(out.score).toBe(0);
    expect(out.sensor_distance_ok).toBe(false);
    expect(out.evidentiary).toBe(false);
  });

  it('marks vehicle_compliance_agent degraded when homography is uncalibrated', () => {
    const frame: DualCamFrame = {
      frame_id: 'r1',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      width: 1280,
      height: 720,
      fps: 4,
      distance_m: 15,
      homography_calibrated: false,
      vehicle: { lateral_weave_m: 1.1, lane_drift_ratio: 0.75, stop_line_crossed_red: true, wrong_way: false },
    };
    const out = runVehicleComplianceAgent(frame);
    expect(out.quality_gate).toBe('degraded');
    expect(out.calibration_ok).toBe(false);
    expect(out.triggers).toContain('wrong_way_or_signal_violation');
    expect(out.evidentiary).toBe(false);
  });

  it('keeps speech_lip_anomaly_agent strictly non-evidentiary and capped', () => {
    const frame: DualCamFrame = {
      frame_id: 's1',
      timestamp_ms: Date.now(),
      camera: 'cam_user_facing',
      width: 640,
      height: 480,
      fps: 4,
      distance_m: 1.0,
      audio_snr_db: 14,
      speech_lip: { vad_active: true, distress_energy: 0.99, mouth_roi_energy: 0.95 },
    };
    const out = runSpeechLipAnomalyAgent(frame);
    expect(out.evidentiary).toBe(false);
    expect(out.score).toBeLessThanOrEqual(0.65);
    const triage = triageCoordinator([out]);
    expect(triage.severity).toBe('LOW'); // Cannot escalate alone without corroborator
    expect(triage.auto_dispatch).toBe(false);
  });

  it('fuses multi-agent corroboration across both cameras into CRITICAL + SPOC SOP', async () => {
    const userFrame: DualCamFrame = {
      frame_id: 'u1',
      timestamp_ms: Date.now(),
      camera: 'cam_user_facing',
      width: 640,
      height: 480,
      fps: 4,
      distance_m: 1.1,
      illumination_lux: 150,
      pose: { slump_ratio: 0.82, fall_velocity: 0.3, aggression_kinematics: 0.1, keypoint_conf: 0.91 },
      hands: { reach_persistence_s: 10, concealment_score: 0.1, phone_use_score: 0.82, unattended_bag_s: 0, track_conf: 0.88 },
    };
    const frontFrame: DualCamFrame = {
      frame_id: 'f1',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      width: 1280,
      height: 720,
      fps: 4,
      distance_m: 14,
      homography_calibrated: true,
      vehicle: { lateral_weave_m: 1.25, lane_drift_ratio: 0.85, stop_line_crossed_red: false, wrong_way: false },
      perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 0.5, density_divergence: 0.1, abandoned_object_s: 0 },
    };
    const res = await runDualCam([userFrame, frontFrame], { mode: 'offline' });
    expect(res.frames_processed).toBe(2);
    expect(res.triage.severity).toBe('CRITICAL');
    expect(res.triage.primary_trigger).toBe('suspected_impairment_or_distraction');
    expect(res.triage.requires_spoc_approval).toBe(true);
    expect(res.triage.auto_dispatch).toBe(false);
    expect(res.sop.helplines_in).toContain('108');
    expect(res.sop.region).toBe('IN');
  });

  it('supports async stream mode and perimeter breach triage', async () => {
    async function* streamGen(): AsyncGenerator<DualCamFrame> {
      yield {
        frame_id: 'p1',
        timestamp_ms: Date.now(),
        camera: 'cam_front_facing',
        width: 1280,
        height: 720,
        fps: 4,
        distance_m: 10,
        homography_calibrated: true,
        perimeter: { zone_breach: true, dwell_s: 90, density_per_m2: 1.2, density_divergence: 0.2, abandoned_object_s: 0 },
      };
    }
    const res = await runDualCam(streamGen(), { mode: 'stream' });
    expect(res.mode).toBe('stream');
    expect(res.triage.primary_trigger).toBe('perimeter_zone_breach');
    const sop = spocAdvisor(res.triage);
    expect(sop.helplines_in).toContain('112');
    expect(sop.auto_dispatch).toBe(false);

    const bodyOut = runBodyGestureAgent({
      frame_id: 'b1',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      width: 640,
      height: 480,
      fps: 4,
      distance_m: 5,
    });
    expect(bodyOut.quality_gate).toBe('unsupported');

    const perOut = runPerimeterThreatAgent({
      frame_id: 'p2',
      timestamp_ms: Date.now(),
      camera: 'cam_front_facing',
      width: 1280,
      height: 720,
      fps: 4,
      distance_m: 12,
      homography_calibrated: true,
      perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 5.5, density_divergence: 0.85, abandoned_object_s: 0 },
    });
    expect(perOut.triggers).toContain('crowd_surge_divergence');
  });
});
