import { useMemo, useState } from 'react';
import { AGENT_NETWORK, runDualCamAgents, SENSOR_LIMITATIONS, triageDualCam, type AgentFeatures, type CameraId, type DualCamRig } from '@mis/engine/dual-cam';
import { Page } from './ui.tsx';

const RIG: DualCamRig = {
  mode: 'dual_cam_paired', blind_spot_flag: true,
  blindSpotDisclosure: 'Two directional cameras only: cam_user_facing and cam_front_facing. Blind spots exist on both sides and behind. This is never 360-degree coverage.',
  cameras: [
    { id: 'cam_user_facing', role: 'Operator upper body, hands, posture, cabin context', online: true, fps: 12, distanceM: 1.2, calibrated: true, frameQuality: 0.9 },
    { id: 'cam_front_facing', role: 'Forward scene, lane and traffic context, surroundings', online: true, fps: 12, distanceM: 18, calibrated: true, frameQuality: 0.85 },
  ],
};

const SCENARIOS: { id: string; label: string; features: Partial<Record<CameraId, AgentFeatures>> }[] = [
  { id: 'calm', label: 'Calm cabin, clear road', features: { cam_user_facing: { postureShift: 0.1 }, cam_front_facing: { laneDrift: 0.1 } } },
  { id: 'distress', label: 'Slumping operator, weaving vehicle', features: { cam_user_facing: { slumpAngleDeg: 62, audioDistress: 0.8, breathingRateBpm: 34, vitalsSnrDb: 10 }, cam_front_facing: { weaving: 0.85, laneDrift: 0.7 } } },
  { id: 'perimeter', label: 'Zone breach and unattended bag', features: { cam_user_facing: { concealmentMotion: 0.7 }, cam_front_facing: { zoneBreach: 0.95, unattendedObjectSeconds: 180, densityDivergence: 0.7 } } },
  { id: 'road', label: 'Wrong-way and red-light risk', features: { cam_front_facing: { wrongWay: 0.95, redLightCrossing: 0.8 } } },
];

interface QueueItem { id: number; severity: string; triggers: string[]; state: string; stateVersion: number }

export function DualCamPage() {
  const [view, setView] = useState<CameraId>('cam_user_facing');
  const [scenarioId, setScenarioId] = useState('distress');
  const [threshold, setThreshold] = useState(0.55);
  const [layer, setLayer] = useState('all');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [confirm, setConfirm] = useState<{ item: QueueItem; decision: string } | null>(null);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]!;
  const outputs = useMemo(() => runDualCamAgents(RIG, scenario.features), [scenario]);
  const triage = useMemo(() => triageDualCam(outputs, threshold), [outputs, threshold]);
  const shown = outputs.filter((o) => layer === 'all' || o.agent === layer);
  const cam = RIG.cameras.find((c) => c.id === view)!;

  const queueForSpoc = () => setQueue((q) => [...q, {
    id: q.length + 1, severity: triage.severity, triggers: triage.activeTriggers,
    state: 'pending_spoc', stateVersion: 1,
  }]);
  const decide = () => {
    if (!confirm) return;
    setQueue((q) => q.map((item) => item.id === confirm.item.id
      ? { ...item, state: confirm.decision, stateVersion: item.stateVersion + 1 } : item));
    setConfirm(null);
  };

  return (
    <Page title="Dual-Camera Multi-Agent Triage">
      <p className="note bad" role="alert"><strong>Blind spots:</strong> {RIG.blindSpotDisclosure}</p>
      <p>
        Six versioned specialist agents - Sharir Sanket, Haath Nazar, Sadak Niyam, Suraksha Ghera, Saans Sanket and Awaaz Sanket - run on-device, coordinated by Samanvay Saathi with SPOC Salahkar recommending the SOP, over two cameras, a coordinator fuses consensus and conflict,
        and a SPOC approves every action. Raw video stays on the edge. Scores are observations for human review,
        never proof of an offence, intoxication or medical impairment. This does not replace 112.
      </p>

      <div className="row" role="group" aria-label="Camera view">
        {RIG.cameras.map((c) => (
          <button key={c.id} type="button" className={view === c.id ? 'btn' : 'btn ghost'} onClick={() => setView(c.id)}>
            {c.id === 'cam_user_facing' ? 'User-facing camera' : 'Front-facing camera'}
          </button>
        ))}
      </div>
      <section aria-label="Camera health">
        <h2>{cam.id}</h2>
        <p>{cam.role}. {cam.online ? 'Online' : 'Offline'}, {cam.fps} fps, subject about {cam.distanceM} m, {cam.calibrated ? 'calibrated' : 'not calibrated'}, frame quality {Math.round(cam.frameQuality * 100)}%.</p>
      </section>

      <label>Scenario{' '}
        <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
          {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label>Confidence threshold {threshold.toFixed(2)}{' '}
        <input type="range" min={0.3} max={0.9} step={0.05} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
      </label>
      <label>Agent layer{' '}
        <select value={layer} onChange={(e) => setLayer(e.target.value)}>
          <option value="all">All agents</option>
          {AGENT_NETWORK.map((a) => <option key={a.agent} value={a.agent}>{a.displayName} ({a.displayMeaning})</option>)}
        </select>
      </label>

      <section aria-label="Agent scores">
        <h2>Agent scores</h2>
        {shown.map((o) => (
          <article key={`${o.agent}-${o.camera}`}>
            <h3>{o.displayName} <small>{o.agent} - {o.modelVersion} on {o.camera}</small></h3>
            <meter min={0} max={1} value={o.score} aria-label={`${o.agent} score`} />
            <p>
              Score {o.score.toFixed(2)}, uncertainty {o.uncertainty.toFixed(2)}, quality gate {o.quality_gate},
              distance {o.sensor_distance_ok ? 'ok' : 'out of range'}, calibration {o.calibration_ok ? 'ok' : 'missing'}
              {o.evidentiary ? '' : ', non-evidentiary corroboration only'}.
            </p>
            <p>{o.explanation}{o.triggers.length ? ` Triggers: ${o.triggers.join(', ')}.` : ''}</p>
          </article>
        ))}
      </section>

      <section aria-label="Triage and SPOC recommendation">
        <h2>Triage: {triage.severity}</h2>
        <p>
          Consensus {triage.consensusScore.toFixed(2)}, conflict {triage.conflictScore.toFixed(2)},
          uncertainty {triage.uncertainty.toFixed(2)}, TTL {triage.ttlSeconds} seconds, dedupe key {triage.dedupeKey}.
        </p>
        {triage.recommendedSops.length ? (
          <ul>{triage.recommendedSops.map((s) => <li key={s.trigger}><strong>{s.trigger}:</strong> {s.sop}</li>)}</ul>
        ) : <p>No trigger crossed the threshold. Nothing is queued.</p>}
        <button type="button" className="btn" disabled={!triage.activeTriggers.length} onClick={queueForSpoc}>
          Queue for SPOC approval
        </button>
      </section>

      <section aria-label="SPOC approval queue">
        <h2>SPOC approval queue</h2>
        {queue.length === 0 ? <p>Queue is empty. Published advisories are the only public output.</p> : (
          <ul>
            {queue.map((item) => (
              <li key={item.id}>
                #{item.id} {item.severity} - {item.triggers.join(', ') || 'no triggers'} - {item.state} (version {item.stateVersion}){' '}
                {item.state === 'pending_spoc' && <>
                  <button type="button" onClick={() => setConfirm({ item, decision: 'approved' })}>Approve SOP</button>{' '}
                  <button type="button" onClick={() => setConfirm({ item, decision: 'rejected' })}>Reject</button>
                </>}
                {item.state === 'approved' && (
                  <button type="button" onClick={() => setConfirm({ item, decision: 'published' })}>Publish advisory</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirm && (
        <div role="dialog" aria-modal="true" aria-label="Confirm SPOC decision">
          <h2>Confirm {confirm.decision}</h2>
          <p>This is irreversible and recorded in the audit log. It does not auto-dispatch anyone or replace 112.</p>
          <button type="button" className="btn" onClick={decide}>Confirm {confirm.decision}</button>{' '}
          <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}

      <section aria-label="Sensor limitations">
        <h2>Sensor limitations</h2>
        <ul>{SENSOR_LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </Page>
  );
}
