import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from './ui.tsx';

type OrchestratorState =
  | 'proposed'
  | 'awaiting_consent'
  | 'awaiting_human_review'
  | 'approved'
  | 'submitted'
  | 'acknowledged'
  | 'rejected'
  | 'failed';

interface WorkflowDef {
  id: string;
  name: string;
  agent: string;
  sampleInput: string;
  flow: string;
  stages: string[];
  helplines: string;
  blocked: string;
}

const WORKFLOWS: WorkflowDef[] = [
  {
    id: 'sakhi',
    name: 'Sakhi Suraksha - Women Safety',
    agent: 'womens_safety_agent',
    sampleInput: 'Discreet SOS triggered near Hauz Khas Metro Gate 3, New Delhi at 22:35 IST (simulated).',
    flow: 'Discreet SOS -> consent-controlled trusted contacts -> voluntary check-in -> human-reviewed assessment -> 112/181 guidance -> privacy-preserving record. Identity and location never exposed publicly without consent.',
    stages: [
      'Observed: Discreet SOS signal received (no public broadcast, zero facial recognition).',
      'Consent check: Trusted-contact alert stays awaiting_consent until visitor confirms.',
      'Guidance: emergency_guidance_agent prepares 112 / 181 Women Helpline manual call brief.',
      'Human gate: SPOC review required before any responder escalation (awaiting_human_review).',
    ],
    helplines: '112 / 181',
    blocked: 'Zero facial recognition, zero public identity/location exposure, zero auto-dial.',
  },
  {
    id: 'sadak',
    name: 'Sadak Sathi - Road Safety (Flagship Demo)',
    agent: 'road_and_fire_agent',
    sampleInput: 'Simulated Delhi road accident & wrong-way obstruction on Outer Ring Road Km 12.',
    flow: 'Crash/obstruction/wrong-way signal -> location corroboration -> confidence and uncertainty -> emergency-lane guidance -> manual 108/112/1033 call brief -> secondary-accident prevention. No automated fines or accusations.',
    stages: [
      'Observed: cam_front_facing detects wrong-way trajectory and lane obstruction (simulated).',
      'Corroboration: location_and_routing_agent verifies corridor and emergency access lane.',
      'Guidance: emergency_guidance_agent drafts 108 / 112 / 1033 manual call brief.',
      'Human gate: Public advisory and any enforcement review held at awaiting_human_review.',
    ],
    helplines: '108 / 112 / 1033',
    blocked: 'Zero automated e-Challan/fines, zero automated intoxication accusations, zero auto-dispatch.',
  },
  {
    id: 'agni',
    name: 'Agni Rakshak - Fire and Disaster',
    agent: 'road_and_fire_agent',
    sampleInput: 'Simulated smoke & elevated thermal signature at Nehru Place basement parking, New Delhi.',
    flow: 'Smoke/fire plus environmental plus citizen signals -> corroboration -> evacuation guidance -> call brief -> human-reviewed advisory. Never evacuate on unverified model output.',
    stages: [
      'Observed: Optical smoke cue + citizen report received (confidence 0.84, uncertainty 0.16).',
      'Corroboration: External peer QuakeShield Desk consulted for coarse environmental hazard telemetry.',
      'Guidance: Stair evacuation guidance (stay low, no lifts) + manual 101 / 112 call brief.',
      'Human gate: Mass evacuation advisory held at awaiting_human_review until SPOC confirms.',
    ],
    helplines: '101 / 112',
    blocked: 'Never trigger panic evacuation on unverified single-sensor model output; zero blanket human X-ray.',
  },
  {
    id: 'parivar',
    name: 'Parivar Mitra - Child and Elderly',
    agent: 'family_and_elderly_agent',
    sampleInput: 'Simulated missed voluntary check-in for elderly parent near GK-2 Market, New Delhi.',
    flow: 'Voluntary check-ins -> trusted contacts -> welfare assistance -> consent-based location -> missing-person guidance. No covert tracking.',
    stages: [
      'Observed: Voluntary family check-in marked needs_callback (stored locally in browser).',
      'Consent check: Location sharing remains strictly opt-in (awaiting_consent).',
      'Guidance: Trusted family contact callback prompt + 1098 Childline / 112 / 108 welfare steps.',
      'Human gate: Escalation to 112 / 1098 requires explicit family or SPOC confirmation.',
    ],
    helplines: '1098 / 112 / 108',
    blocked: 'Zero covert always-on tracking; never expose family phone numbers publicly.',
  },
  {
    id: 'jan',
    name: 'Jan Suraksha - Crowd Safety',
    agent: 'dual_cam_triage_agent',
    sampleInput: 'Simulated crowd density 5.4 pax/m2 and divergence 0.88 at Dadar West Footbridge, Mumbai.',
    flow: 'Density and bottleneck indicators -> flow analysis -> exit and access-lane guidance -> human-reviewed advisory -> calm rerouting. Never identify peaceful attendees or infer criminal intent.',
    stages: [
      'Observed: Seema Prahari reports high density divergence (anonymous count only, zero PII).',
      'Corroboration: Autonomous sync confirms choke-point pressure across peers.',
      'Guidance: Open secondary exits, pause upstream entry calmly, keep 108 ambulance lane clear.',
      'Human gate: Calm public rerouting advisory held at awaiting_human_review.',
    ],
    helplines: '112 / 108',
    blocked: 'Zero facial identification of attendees; never broadcast unverified alarmist panic alerts.',
  },
  {
    id: 'nagrik',
    name: 'Nagrik Setu - Civic Hazards',
    agent: 'civic_and_escalation_agent',
    sampleInput: 'Simulated fallen live wire & waterlogged underpass near Minto Bridge, New Delhi.',
    flow: 'Citizen hazard report -> structured traceable record -> location/category validation -> human review -> municipal referral only with real authorised integration -> resolution tracking. Never claim a report reached an authority without confirmed receipt.',
    stages: [
      'Observed: Citizen report validated for category and coarse India location.',
      'Integrity: evidence_integrity_agent computes SHA-256 hash (record integrity only, not truth).',
      'Human gate: Report logged at awaiting_human_review; internal approval != municipal receipt.',
      'Advisory: Caution commuters to avoid moving water and fallen wires; 1930 for cyber fraud.',
    ],
    helplines: '112 / 1930',
    blocked: 'Never expose reporter contact publicly; never claim municipal receipt without real acknowledgement.',
  },
];

const AGENTS = [
  'make_india_safe_coordinator',
  'womens_safety_agent',
  'road_and_fire_agent',
  'family_and_elderly_agent',
  'civic_and_escalation_agent',
  'dual_cam_triage_agent',
  'emergency_guidance_agent',
  'location_and_routing_agent',
  'evidence_integrity_agent',
  'public_advisory_agent',
];

const DEMO_STAGES = [
  'Signal received: simulated Delhi road accident, Outer Ring Road (clearly labelled simulated)',
  'Detection: Sadak Sathi flags crash plus obstruction, confidence 0.82, uncertainty 0.18 stated',
  'Verification: second camera and citizen report corroborate; no identity, no plate reading',
  'Location: location_and_routing_agent corroborates corridor and emergency lane',
  'Medical guidance: emergency_guidance_agent prepares 108/112 call brief for a human to place',
  'Road advisory: public_advisory_agent drafts privacy-preserving advisory, state proposed',
  'Coordinator brief: make_india_safe_coordinator summarises observed vs inferred vs corroborated',
  'Human approval: SPOC reviews; irreversible action stays awaiting_human_review until approved',
  'Approved advisory published only after approval; internal approval is not external acknowledgement',
  'Audit trail: evidence_integrity_agent records SHA-256 integrity hash (integrity only, not truth)',
];

export function WorkflowsPage() {
  const [stage, setStage] = useState(0);
  const [actionState, setActionState] = useState<OrchestratorState>('proposed');
  const [wfStates, setWfStates] = useState<Record<string, { ran: boolean; state: OrchestratorState }>>({});

  const runWorkflow = (id: string) => {
    setWfStates((prev) => ({ ...prev, [id]: { ran: true, state: 'awaiting_human_review' } }));
  };

  const decideWorkflow = (id: string, next: 'approved' | 'rejected') => {
    setWfStates((prev) => ({ ...prev, [id]: { ran: true, state: next } }));
  };

  return (
    <Page
      title="Open Agentic Safety Network - Six Workflows (India Only)"
      lead="Make India Safe: from isolated safety signals to coordinated, human-verified assistance. Detect, Understand, Verify, Assist, Coordinate, Prevent. Interoperable agentic infrastructure for public safety, India only."
    >
      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Flagship Demo: Simulated Delhi Road Accident (Sadak Sathi)</h2>
        <p>Clearly labelled simulated. Press run and watch each stage complete automatically; human SPOC approval gates the irreversible step.</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setStage(0);
              setActionState('proposed');
              DEMO_STAGES.forEach((_, i) =>
                setTimeout(() => {
                  setStage(i + 1);
                  if (i === 7) setActionState('awaiting_human_review');
                }, 400 * (i + 1)),
              );
            }}
          >
            Run flagship demo
          </button>
          <button
            type="button"
            className="btn"
            disabled={actionState !== 'awaiting_human_review'}
            onClick={() => setActionState('approved')}
          >
            Human SPOC approve advisory
          </button>
          <button
            type="button"
            className="btn"
            disabled={actionState !== 'awaiting_human_review'}
            onClick={() => setActionState('rejected')}
          >
            Human SPOC reject
          </button>
          <span role="status">
            Orchestrator state: <strong>{actionState}</strong>
          </span>
        </div>
        <ol style={{ marginTop: '0.6rem' }}>
          {DEMO_STAGES.slice(0, stage).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {stage >= DEMO_STAGES.length && actionState === 'approved' && (
          <p className="note good">
            <strong>Demo complete:</strong> advisory approved by human SPOC, audit integrity hash recorded. No auto-dispatch, no automated fine, no automatic 112 contact. Internal approval is not external agency acknowledgement.
          </p>
        )}
      </section>

      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Six Complete Workflows (Interactive Sample Verification)</h2>
        <p className="hint">Run any workflow with its sample India input to inspect stage-wise outputs, human SPOC approval gate, and blocked misuse guardrails.</p>
        <div className="grid">
          {WORKFLOWS.map((w) => {
            const st = wfStates[w.id];
            return (
              <article key={w.id} className="card" aria-label={w.name}>
                <div className="row between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
                  <h3 style={{ margin: 0 }}>{w.name}</h3>
                  <span className="tag">{st ? st.state : 'proposed'}</span>
                </div>
                <p className="muted" style={{ fontSize: '0.84rem', margin: '0.3rem 0' }}>
                  Specialist: <code>{w.agent}</code> | Helplines: <strong>{w.helplines}</strong>
                </p>
                <p style={{ fontSize: '0.88rem' }}>{w.flow}</p>
                <p className="muted" style={{ fontSize: '0.82rem' }}>
                  <strong>Sample Input:</strong> {w.sampleInput}
                </p>
                <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                  <button type="button" className="btn small primary" onClick={() => runWorkflow(w.id)}>
                    Run {w.id} sample
                  </button>
                  {st?.state === 'awaiting_human_review' && (
                    <>
                      <button type="button" className="btn small" onClick={() => decideWorkflow(w.id, 'approved')}>
                        SPOC Approve
                      </button>
                      <button type="button" className="btn small" onClick={() => decideWorkflow(w.id, 'rejected')}>
                        SPOC Reject
                      </button>
                    </>
                  )}
                </div>
                {st?.ran && (
                  <div style={{ marginTop: '0.6rem', fontSize: '0.84rem' }}>
                    <ol style={{ paddingLeft: '1.1rem', margin: '0.25rem 0' }}>
                      {w.stages.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                    <p className="muted" style={{ marginTop: '0.35rem' }}>
                      <strong>Blocked misuse:</strong> {w.blocked}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Ten-Agent Network &amp; Safety Action Orchestrator</h2>
        <p><strong>10 Discoverable Agents:</strong> {AGENTS.join(', ')}.</p>
        <p>
          Public discovery: <a href="/agent-manifest.json">agent manifest</a>,{' '}
          <a href="/make_india_safe.network.json">network JSON</a>,{' '}
          <a href="/make_india_safe.hocon">HOCON</a>,{' '}
          <a href="/site-actions.js">site actions</a>. External peer: QuakeShield Desk
          (independently deployed at <code>ngominhtam1998.github.io</code>) linked in the manifest with closed peer policy and visitor consent.
        </p>
        <p>
          Action classes: <strong>READ</strong>, <strong>WRITE</strong>, <strong>IRREVERSIBLE</strong>. Orchestrator states: <code>proposed</code>, <code>awaiting_consent</code>, <code>awaiting_human_review</code>, <code>approved</code>, <code>submitted</code>, <code>acknowledged</code>, <code>rejected</code>, <code>failed</code>. Irreversible actions never execute merely because an agent requests them.
        </p>
        <p>
          Live surfaces: <Link to="/alerts">Automated Alerts</Link>,{' '}
          <Link to="/dual-cam">Dual-Cam SPOC</Link>, <Link to="/agentic-web">Open Agentic Web</Link>,{' '}
          <Link to="/pitch-deck">Pitch Deck</Link>.
        </p>
      </section>

      <section className="card">
        <h2>Safety and Privacy Restrictions</h2>
        <p>
          No facial recognition, biometric matching, covert tracking, automated accusations,
          automatic fines, automatic police dispatch, unverified broadcasts, or unsupported
          360 claims. Observed input, inference, corroboration, confidence, uncertainty,
          human decision and actual result are always distinguished.
        </p>
      </section>
    </Page>
  );
}
