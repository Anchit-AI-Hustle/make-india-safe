import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from './ui.tsx';

const WORKFLOWS = [
  { id: 'sakhi', name: 'Sakhi Suraksha - Women Safety', flow: 'Discreet SOS -> consent-controlled trusted contacts -> voluntary check-in -> human-reviewed assessment -> 112/181 guidance -> privacy-preserving record. Identity and location never exposed publicly without consent.' },
  { id: 'sadak', name: 'Sadak Sathi - Road Safety (flagship demo)', flow: 'Crash/obstruction/wrong-way signal -> location corroboration -> confidence and uncertainty -> emergency-lane guidance -> manual 108/112/1033 call brief -> secondary-accident prevention. No automated fines or accusations.' },
  { id: 'agni', name: 'Agni Rakshak - Fire and Disaster', flow: 'Smoke/fire plus environmental plus citizen signals -> corroboration -> evacuation guidance -> call brief -> human-reviewed advisory. Never evacuate on unverified model output.' },
  { id: 'parivar', name: 'Parivar Mitra - Child and Elderly', flow: 'Voluntary check-ins -> trusted contacts -> welfare assistance -> consent-based location -> missing-person guidance. No covert tracking.' },
  { id: 'jan', name: 'Jan Suraksha - Crowd Safety', flow: 'Density and bottleneck indicators -> flow analysis -> exit and access-lane guidance -> human-reviewed advisory -> calm rerouting. Never identify peaceful attendees or infer criminal intent.' },
  { id: 'nagrik', name: 'Nagrik Setu - Civic Hazards', flow: 'Citizen hazard report -> structured traceable record -> location/category validation -> human review -> municipal referral only with real authorised integration -> resolution tracking. Never claim a report reached an authority without confirmed receipt.' },
];

const AGENTS = [
  'make_india_safe_coordinator', 'womens_safety_agent', 'road_and_fire_agent',
  'family_and_elderly_agent', 'civic_and_escalation_agent', 'dual_cam_triage_agent',
  'emergency_guidance_agent', 'location_and_routing_agent', 'evidence_integrity_agent',
  'public_advisory_agent',
];

const DEMO_STAGES = [
  'Signal received: simulated Delhi road accident, Outer Ring Road (clearly labelled simulated)',
  'Detection: Sadak Sathi flags crash plus obstruction, confidence 0.82, uncertainty stated',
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
  const [actionState, setActionState] = useState('proposed');
  return (
    <Page
      title="Open Agentic Safety Network - Six Workflows"
      lead="Make India Safe: from isolated safety signals to coordinated, human-verified assistance. Detect, Understand, Verify, Assist, Coordinate, Prevent. Interoperable agentic infrastructure for public safety, India only."
    >
      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Flagship demo: simulated Delhi road accident</h2>
        <p>Clearly labelled simulated. Press run and watch each stage complete automatically; human approval gates the irreversible step.</p>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => {
            setStage(0); setActionState('proposed');
            DEMO_STAGES.forEach((_, i) => setTimeout(() => {
              setStage(i + 1);
              if (i === 7) setActionState('awaiting_human_review');
            }, 700 * (i + 1)));
          }}>Run flagship demo</button>
          <button type="button" className="btn" disabled={actionState !== 'awaiting_human_review'} onClick={() => setActionState('approved')}>
            Human SPOC approve advisory
          </button>
          <span role="status">Action state: <strong>{actionState}</strong></span>
        </div>
        <ol>
          {DEMO_STAGES.slice(0, stage).map((s) => <li key={s}>{s}</li>)}
        </ol>
        {stage >= DEMO_STAGES.length && actionState === 'approved' && (
          <p><strong>Demo complete:</strong> advisory approved by human, audit recorded. No dispatch, no fine, no automatic 112 contact.</p>
        )}
      </section>

      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Six complete workflows</h2>
        {WORKFLOWS.map((w) => (
          <article key={w.id} style={{ marginBottom: '0.75rem' }}>
            <h3>{w.name}</h3>
            <p>{w.flow}</p>
          </article>
        ))}
      </section>

      <section className="card" style={{ marginBottom: '1rem' }}>
        <h2>Ten-agent network and interoperability</h2>
        <p>{AGENTS.join(', ')}.</p>
        <p>
          Public discovery: <a href="/agent-manifest.json">agent manifest</a>,{' '}
          <a href="/make_india_safe.network.json">network JSON</a>,{' '}
          <a href="/make_india_safe.hocon">HOCON</a>,{' '}
          <a href="/site-actions.js">site actions</a>. External peer: QuakeShield Desk
          (independently deployed) linked in the manifest with closed peer policy and visitor consent.
        </p>
        <p>
          Action classes: READ, WRITE, IRREVERSIBLE. States: proposed, awaiting_consent,
          awaiting_human_review, approved, submitted, acknowledged, rejected, failed.
          Irreversible actions never execute merely because an agent requests them.
        </p>
        <p>
          Live surfaces: <Link to="/alerts">Automated Alerts</Link>,{' '}
          <Link to="/dual-cam">Dual-Cam SPOC</Link>, <Link to="/agentic-web">Open Agentic Web</Link>,{' '}
          <Link to="/pitch-deck">Pitch Deck</Link>.
        </p>
      </section>

      <section className="card">
        <h2>Safety and privacy restrictions</h2>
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
