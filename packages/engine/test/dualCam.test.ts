import { describe, expect, it } from 'vitest';
import { AGENT_NETWORK, dualCamHealth, runDualCamAgents, triageDualCam, TRIGGER_MATRIX, type DualCamRig } from '../src/dualCam.ts';

const rig: DualCamRig = {
  mode: 'dual_cam_paired', blind_spot_flag: true,
  blindSpotDisclosure: 'Two directional cameras. Blind spots exist on both sides and behind.',
  cameras: [
    { id: 'cam_user_facing', role: 'operator upper body', online: true, fps: 12, distanceM: 1.2, calibrated: true, frameQuality: 0.9 },
    { id: 'cam_front_facing', role: 'forward scene', online: true, fps: 12, distanceM: 18, calibrated: true, frameQuality: 0.85 },
  ],
};

describe('dual-camera multi-agent triage', () => {
  it('declares a configuration-driven network of six versioned agents', () => {
    expect(AGENT_NETWORK).toHaveLength(6);
    expect(AGENT_NETWORK.every((a) => a.modelVersion.includes('/'))).toBe(true);
    expect(dualCamHealth(rig).blind_spot_flag).toBe(true);
  });

  it('every output carries score, uncertainty and quality gates', () => {
    const outputs = runDualCamAgents(rig, { cam_user_facing: { slumpAngleDeg: 60 }, cam_front_facing: { wrongWay: 0.9 } });
    expect(outputs.length).toBeGreaterThan(6);
    for (const o of outputs) {
      expect(o.score).toBeGreaterThanOrEqual(0);
      expect(o.uncertainty).toBeGreaterThan(0);
      expect(['ok', 'degraded', 'unsupported']).toContain(o.quality_gate);
      expect(typeof o.sensor_distance_ok).toBe('boolean');
      expect(typeof o.calibration_ok).toBe('boolean');
    }
  });

  it('wrong-way plus slump routes to SPOC at CRITICAL with deterministic SOPs', () => {
    const triage = triageDualCam(runDualCamAgents(rig, {
      cam_user_facing: { slumpAngleDeg: 65, audioDistress: 0.9 },
      cam_front_facing: { wrongWay: 0.95 },
    }));
    expect(triage.severity).toBe('CRITICAL');
    expect(triage.activeTriggers).toContain('wrong_way_movement');
    expect(triage.recommendedSops.every((s) => s.requiresSpoc)).toBe(true);
    expect(triage.spocRequired).toBe(true);
    expect(triage.blind_spot_flag).toBe(true);
  });

  it('non-evidentiary cues corroborate but never raise severity alone', () => {
    const triage = triageDualCam(runDualCamAgents(rig, {
      cam_user_facing: { audioDistress: 1, shoutEnergy: 1, breathingRateBpm: 40, vitalsSnrDb: 12 },
    }));
    expect(triage.severity).toBe('LOW');
    expect(triage.corroboratingAgents).toContain('speech_lip_anomaly_agent');
    expect(triage.activeTriggers).toHaveLength(0);
  });

  it('vitals proxy is hard-gated by SNR and distance', () => {
    const lowSnr = runDualCamAgents(rig, { cam_user_facing: { breathingRateBpm: 40, vitalsSnrDb: 2 } })
      .find((o) => o.agent === 'vitals_proxy_agent')!;
    expect(lowSnr.score).toBe(0);
    const far: DualCamRig = { ...rig, cameras: [{ ...rig.cameras[0], distanceM: 9 }, rig.cameras[1]] };
    const farOut = runDualCamAgents(far, { cam_user_facing: { breathingRateBpm: 40, vitalsSnrDb: 12 } })
      .find((o) => o.agent === 'vitals_proxy_agent')!;
    expect(farOut.sensor_distance_ok).toBe(false);
    expect(farOut.quality_gate).toBe('degraded');
  });

  it('unsupported sensors report no observation and are suppressed', () => {
    const dark: DualCamRig = { ...rig, cameras: [rig.cameras[0], { ...rig.cameras[1], frameQuality: 0.1 }] };
    const outputs = runDualCamAgents(dark, { cam_front_facing: { wrongWay: 1 } });
    const vehicle = outputs.find((o) => o.agent === 'vehicle_compliance_agent')!;
    expect(vehicle.quality_gate).toBe('unsupported');
    expect(vehicle.score).toBe(0);
    expect(triageDualCam(outputs).suppressedAgents).toContain('vehicle_compliance_agent');
  });

  it('trigger matrix covers every trigger the agents can emit', () => {
    const outputs = runDualCamAgents(rig, {
      cam_user_facing: { fallVelocity: 1, slumpAngleDeg: 80, aggressionMotion: 1, concealmentMotion: 1, deviceUse: 1, unattendedObjectSeconds: 300 },
      cam_front_facing: { wrongWay: 1, redLightCrossing: 1, stopLineViolation: 1, weaving: 1, laneDrift: 1, zoneBreach: 1, crowdSurge: 1, densityDivergence: 1, dwellSeconds: 600 },
    });
    const emitted = new Set(outputs.flatMap((o) => o.triggers));
    for (const trigger of emitted) expect(TRIGGER_MATRIX.some((t) => t.trigger === trigger)).toBe(true);
  });
});
