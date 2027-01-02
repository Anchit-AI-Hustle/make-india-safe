import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AgentDrawerButton } from './agent.tsx';
import { api } from './api.ts';
import { Page } from './ui.tsx';

interface PlaybookCase {
  id: string;
  code: string;
  category: string;
  severity: 'critical' | 'high' | 'medium';
  title: string;
  domain: string;
  signDetected: string;
  sourceModule: { label: string; to: string };
  locationSample: string;
  verifyChecklist: string[];
  rightActions: { id: string; label: string; detail: string; primary?: boolean }[];
  misuseBlocked: string[];
  citizenNotice: { level: 'danger' | 'caution' | 'info'; title: string; body: string };
  responderBrief: string;
  legalBasis: string;
  outcomeGoal: string;
}

const PLAYBOOKS: PlaybookCase[] = [
  {
    id: 'medical-collapse',
    code: 'UC-01',
    category: 'medical',
    severity: 'critical',
    title: 'Medical Collapse / Person Fallen',
    domain: 'Public Streets, Metro, Campuses & Senior Safety',
    signDetected: 'Sudden vertical posture drop + motionless state > 12s + optional vocal distress cue (non-identifying kinetics).',
    sourceModule: { label: 'Behavior AI', to: '/behavior-ai' },
    locationSample: 'South Delhi Metro Footbridge, Gate 2 (28.5417, 77.2387)',
    verifyChecklist: [
      'Confirm a person is down and not simply sitting, tying shoes, or resting safely.',
      'Check if bystanders are already assisting or if the person is unresponsive.',
      'Confirm exact nearest landmark/gate so the ambulance does not lose minutes.',
    ],
    rightActions: [
      { id: 'amb108', label: 'Prepare 108 / 112 Call & Handoff Brief (Manual Call)', detail: 'Prepares exact gate/landmark brief for the operator to call 108 or 112 directly. This platform never contacts 108/112 automatically.', primary: true },
      { id: 'firstaid', label: 'Alert Nearest Station / Campus First-Aider', detail: 'Provide immediate CPR/first-aid support during the golden minutes before 108 arrives.' },
      { id: 'clearlane', label: 'Clear Access Lane & Crowd Space', detail: 'Ask marshals to keep onlookers back so air and stretcher access stay clear.' },
      { id: 'dignity', label: 'Protect Dignity (Zero Public Video)', detail: 'Keep frames strictly internal; auto-expire once medical handover is confirmed.' },
    ],
    misuseBlocked: [
      'Never publish or share footage of a vulnerable or injured person publicly.',
      'Never assume intoxication or dismiss a fall without a human visual check.',
      'Never delay calling 108 waiting for identity details or paperwork.',
    ],
    citizenNotice: {
      level: 'info',
      title: 'Medical assistance in progress near Metro Gate 2',
      body: 'Emergency responders are reaching Gate 2. Please keep the approach lane clear so the ambulance can pass quickly.',
    },
    responderBrief: 'Verified unresponsive fall at Gate 2 footbridge approach. Clear ambulance bay on service road. First-aider alerted.',
    legalBasis: 'Good Samaritan protection (MV Act Sec 134A) & Article 21 right to life.',
    outcomeGoal: 'Ambulance reaches within golden minutes; citizen dignity fully protected.',
  },
  {
    id: 'road-crash-wrong-way',
    code: 'UC-02',
    category: 'wrong_way',
    severity: 'critical',
    title: 'Road Crash, Wrong-Way Vehicle & Highway Obstruction',
    domain: 'Expressways, National Highways & Ring Roads',
    signDetected: 'Opposite-direction vehicle trajectory, stopped vehicle in fast lane, cattle on carriageway, or impact cue.',
    sourceModule: { label: "God's Eye & Crash Studio", to: '/gods-eye' },
    locationSample: 'Outer Ring Rd / GK-2 Flyover km 4 (28.5417, 77.2387)',
    verifyChecklist: [
      'Confirm the hazard with a caller, a patrol or a connected camera. God\'s Eye and 360 pictures are older and only help you find the spot.',
      'Check whether lanes are blocked, fuel/smoke is visible, or secondary pileup risk exists.',
      'Confirm exact kilometre stone or flyover direction (carriageway side).',
    ],
    rightActions: [
      { id: 'patrol1033', label: 'Prepare 1033 Highway Patrol & 108 Call Brief (Manual Call)', detail: 'Prepares exact carriageway km-stone brief for operator call to 1033 / 108. No automated dispatch.', primary: true },
      { id: 'advisory', label: 'Publish Calm Geo-Rounded Driver Warning', detail: 'Warn approaching drivers to slow down and keep left (prevents secondary crashes).' },
      { id: 'challan', label: 'Human-Verified MV Act Sec 184 Record', detail: 'Only after operator verification, log BSA Sec 63 SHA-256 still for dangerous driving.' },
      { id: 'greyspot', label: 'Log Root-Cause Greyspot for NHAI / PWD', detail: 'Tag missing reflectors, broken median, or stray-cattle gap for permanent fix.' },
    ],
    misuseBlocked: [
      'Experimental crash AI never dispatches or issues challans automatically.',
      'No automated fine or license penalty without explicit human verification (HTTP 409 gate).',
      'No unverified panic alerts that could cause sudden highway braking.',
    ],
    citizenNotice: {
      level: 'danger',
      title: 'Obstruction on Outer Ring Rd near GK-2',
      body: 'Slow down near km 4 and keep left. Highway patrol and assistance are on the way. Call 112 or 1033 if you need help.',
    },
    responderBrief: 'Verified carriageway obstruction on eastbound flyover approach. High risk of secondary collision; deploy cones 200m upstream.',
    legalBasis: 'MV Act Sec 184 / 177, BSA Sec 63 SHA-256 still integrity, NHAI safety SOP.',
    outcomeGoal: 'Secondary pileups prevented, injured assisted fast, repeat greyspot fixed at root.',
  },
  {
    id: 'womens-safety-distress',
    code: 'UC-03',
    category: 'assault',
    severity: 'critical',
    title: 'Women\'s Safety, Harassment & Physical Altercation',
    domain: 'Transit Hubs, Night Corridors, Markets & Campuses',
    signDetected: 'Upper-zone vocal distress/altercation cue + torso/arm sudden strike surge + cornering or chasing movement pattern.',
    sourceModule: { label: 'Behavior AI', to: '/behavior-ai' },
    locationSample: 'Sector 18 Market Walkway, Noida (28.5708, 77.3261)',
    verifyChecklist: [
      'Verify whether movement is genuine distress/harassment vs friendly play or normal gesture.',
      'Check if a person is cornered, calling for help, or being followed along a dark corridor.',
      'Identify nearest well-lit safe point and closest PCR / Pink Patrol unit.',
    ],
    rightActions: [
      { id: 'pcr112', label: 'Prepare 112 PCR / 181 Helpline Call Brief (Manual Call)', detail: 'Prepares live corridor landmark and camera handoff brief for human call to 112 / 181.', primary: true },
      { id: 'lightpa', label: 'Activate Visible Deterrence (Patrol / Security Presence)', detail: 'Immediate human arrival de-escalates harm before physical injury occurs.' },
      { id: 'bsa63', label: 'Preserve BSA Sec 63 SHA-256 Still Only If Verified', detail: 'Keep tamper-evident evidence strictly under access-logged legal hold if offence occurs.' },
      { id: 'privacy', label: 'Zero Facial Profiling & Encrypted Survivor Contact', detail: 'Protect survivor identity; encrypt any contact details with AES-256-GCM.' },
    ],
    misuseBlocked: [
      'Zero facial recognition or biometric tracking of citizens.',
      'Expression or lip-movement cues are NEVER treated as proof of guilt or intent.',
      'Never auto-accuse or stop anyone without human verification and lawful police authority.',
    ],
    citizenNotice: {
      level: 'info',
      title: 'Increased patrol presence around Sector 18 walkway',
      body: '112 PCR teams are actively patrolling the corridor. For immediate help anywhere, call 112 or 181.',
    },
    responderBrief: 'Verified distress altercation near east market walkway. Patrol unit requested for immediate de-escalation and victim support.',
    legalBasis: 'BNS public-safety duties, Article 21 privacy proportionality, BSA Sec 63.',
    outcomeGoal: 'Harm stopped early through swift human presence; survivor dignity and legal evidence preserved.',
  },
  {
    id: 'fire-smoke-cargo',
    code: 'UC-04',
    category: 'fire',
    severity: 'critical',
    title: 'Fire, Smoke & Cargo / Sensor Screening Anomaly',
    domain: 'Markets, Warehouses, Toll Plazas & Border Bays',
    signDetected: 'Visible smoke/flame cue, LWIR thermal hotspot spike, or DICOS cargo material anomaly.',
    sourceModule: { label: 'X-Ray & Sensors', to: '/sensors' },
    locationSample: 'Ghazipur / Kherki Daula Screening Bay (28.6279, 77.3249)',
    verifyChecklist: [
      'Distinguish real fire/smoke from steam, exhaust, fog, or welding sparks.',
      'For cargo X-Ray/thermal cues, confirm manifest mismatch before requesting manual check.',
      'Identify nearest fire hydrant, evacuation exits, and upwind assembly area.',
    ],
    rightActions: [
      { id: 'fire101', label: 'Prepare 101 Fire & 112 ERSS Call Brief (Manual Call)', detail: 'Prepares bay entry and hazardous-material notes for the operator to call 101 / 112 directly.', primary: true },
      { id: 'evac', label: 'Publish Clear Evacuation & Smoke-Avoidance Notice', detail: 'Direct nearby citizens to stay low, use stairs, and keep fire lanes open.' },
      { id: 'manualbay', label: 'Lawful Human Secondary Cargo Inspection', detail: 'Follow Attari lesson: scanner flags anomalies, trained human officer conducts lawful check.' },
    ],
    misuseBlocked: [
      'No blanket suspicionless X-Ray scanning of people (Article 21 Puttaswamy limit).',
      'Unverified sensor alerts never trigger automated roadblocks or seizures.',
      'Never tell citizens to re-enter a smoke-filled structure.',
    ],
    citizenNotice: {
      level: 'danger',
      title: 'Fire and smoke reported near Ghazipur market bay',
      body: 'Move away from smoke to open ground, use stairs not lifts, and keep access roads clear for 101 Fire Tenders.',
    },
    responderBrief: 'Verified active smoke and thermal spike at Bay 2. Fire tender 101 and local police requested for perimeter clearance.',
    legalBasis: 'Disaster Management Act, Fire Service SOP, Article 21 proportionality.',
    outcomeGoal: 'Early containment before fire spreads; lawful, accurate cargo safety.',
  },
  {
    id: 'crowd-surge-stampede',
    code: 'UC-05',
    category: 'public_disturbance',
    severity: 'critical',
    title: 'Crowd Surge, Bottleneck & Festival / Event Safety',
    domain: 'Railway Stations, Temples, Stadiums & Festivals',
    signDetected: 'High crowd density + sudden directional panic wave in lower/torso movement zones + exit choke point.',
    sourceModule: { label: 'Behavior AI & God\'s Eye', to: '/behavior-ai' },
    locationSample: 'Major Railway Footbridge / Festival Gate 4',
    verifyChecklist: [
      'Verify crowd compression at stairways, barricades, or narrow exits.',
      'Check if an upstream rumour, train platform change, or blocked gate is causing pressure.',
      'Confirm secondary exits and holding areas are open and staffed.',
    ],
    rightActions: [
      { id: 'openexits', label: 'Open Secondary Exits & Pause Upstream Entry', detail: 'Relieve physical pressure calmly before density reaches dangerous crush levels.', primary: true },
      { id: 'calmnotice', label: 'Publish Calm Verified Rerouting Notice', detail: 'Verified official updates stop rumours that trigger stampedes.' },
      { id: 'standby108', label: 'Position 108 Ambulance & NDRF / Civil Defense', detail: 'Pre-stage medical and crowd-marshal teams at relief exits.' },
    ],
    misuseBlocked: [
      'Never broadcast unverified alarmist messages that trigger sudden running.',
      'Never use crowd density tools to identify or profile peaceful citizens or pilgrims.',
      'Never block exits to enforce ticketing when crowd pressure is rising.',
    ],
    citizenNotice: {
      level: 'caution',
      title: 'Heavy crowd near Gate 4 - use Gates 2 and 6',
      body: 'Gates 2 and 6 are open with shorter wait times. Please walk calmly and follow volunteer directions.',
    },
    responderBrief: 'Verified density bottleneck at Gate 4 footbridge. Open relief barricades immediately and pause inbound flow for 10 minutes.',
    legalBasis: 'NDMA Crowd Management Guidelines & Public Safety Order.',
    outcomeGoal: 'Zero crush injuries; calm, orderly movement across high-density gatherings.',
  },
  {
    id: 'unattended-bag',
    code: 'UC-06',
    category: 'suspicious_object',
    severity: 'high',
    title: 'Unattended Bag / Suspicious Object',
    domain: 'Airports, Bus Stands, Railway Platforms & Markets',
    signDetected: 'Stationary unattended bag/object detected beyond threshold time with no owner nearby.',
    sourceModule: { label: 'Analyse Video & Report', to: '/control/analyse' },
    locationSample: 'Central Bus Terminus Concourse, Pillar 9',
    verifyChecklist: [
      'Review preceding frames to confirm whether an owner walked away or is standing nearby.',
      'Confirm exact pillar/platform number and crowd proximity.',
      'Verify nearby staff can establish a calm 50-metre perimeter without touching the object.',
    ],
    rightActions: [
      { id: 'cordon', label: 'Calmly Clear Immediate Area (Do Not Touch)', detail: 'Guide people away smoothly without shouting or creating panic.', primary: true },
      { id: 'call112', label: 'Notify 112 / Trained Bomb Disposal & Security', detail: 'Share verified still and exact concourse coordinates.' },
      { id: 'pa', label: 'Announce Clear Detour Around Pillar 9', detail: 'Keep passengers safe while trained specialists inspect the item.' },
    ],
    misuseBlocked: [
      'Never instruct untrained staff or citizens to open or move the bag.',
      'Never trigger a full-station panic before verifying the bag is genuinely unattended.',
    ],
    citizenNotice: {
      level: 'caution',
      title: 'Keep clear of Bus Terminus Pillar 9',
      body: 'Security staff are checking an unattended item near Pillar 9. Please use the north concourse until cleared.',
    },
    responderBrief: 'Verified unattended bag at Pillar 9 for >10 minutes. Area cordoned calmly; specialist inspection requested.',
    legalBasis: 'Transit Security SOP & 112 ERSS coordination.',
    outcomeGoal: 'Fast, calm resolution with zero risk to bystanders.',
  },
  {
    id: 'traffic-discipline',
    code: 'UC-07',
    category: 'congestion',
    severity: 'high',
    title: 'Blocked Emergency Lanes & Civic Traffic Discipline',
    domain: 'City Junctions, Hospital Approaches & School Zones',
    signDetected: 'Emergency/hospital lane blocked, chronic junction gridlock, or repeat triple-riding/wrong-way violation.',
    sourceModule: { label: 'Crime Ops & CCTV Wall', to: '/crime-ops' },
    locationSample: 'BKC / AIIMS Hospital Approach Junction (19.0653, 72.8687)',
    verifyChecklist: [
      'Verify whether blockage is an active emergency/breakdown vs illegal parking/wrong-way.',
      'Check if an ambulance, fire tender, or school bus is stuck behind the blockage.',
      'Confirm clear visual evidence before any enforcement record.',
    ],
    rightActions: [
      { id: 'marshal', label: 'Dispatch Traffic Marshal to Clear Emergency Lane First', detail: 'Priority 1 is always restoring safe movement, not collecting fines.', primary: true },
      { id: 'echallan', label: 'Issue Human-Verified MV Act e-Challan (BSA Sec 63)', detail: 'Fair, consistent, evidence-backed enforcement builds lasting road discipline.' },
      { id: 'design', label: 'Report Repeat Bottleneck for Signal / Signage Fix', detail: 'Turn recurring violations into better road geometry and clear markings.' },
    ],
    misuseBlocked: [
      'Zero automated fines; every e-Challan requires named human verification and audit log.',
      'Never prioritize fine collection over clearing a blocked ambulance or assisting a broken-down driver.',
    ],
    citizenNotice: {
      level: 'info',
      title: 'Keep Hospital Approach Lane Clear',
      body: 'Heavy congestion near AIIMS approach. Traffic marshals are clearing the emergency lane - please use the outer ring detour.',
    },
    responderBrief: 'Verified emergency lane obstruction at hospital gate. Marshal needed immediately to clear approach for incoming 108 units.',
    legalBasis: 'Motor Vehicles Act (Sec 128/129/177/184), BSA Sec 63, transparent audit trail.',
    outcomeGoal: 'Predictable, fair road discipline; emergency lanes stay open; smoother daily commute.',
  },
  {
    id: 'municipal-hazard',
    code: 'UC-08',
    category: 'road_obstruction',
    severity: 'medium',
    title: 'Flooded Road, Fallen Tree & Broken Streetlight (Civic Care)',
    domain: 'Neighbourhoods, Monsoon Corridors & Municipal Wards',
    signDetected: 'Citizen hazard report with location pin or patrol dashcam defect detection (waterlogging, fallen wire/tree).',
    sourceModule: { label: 'Citizen Report & Road Safety', to: '/report' },
    locationSample: 'Temple Road Underpass / Ward 14',
    verifyChecklist: [
      'Confirm hazard location, severity, and live electrical/water danger.',
      'Check if multiple citizen reports cluster at the same underpass or ward.',
      'Keep reporter phone/email encrypted and strictly restricted to handling staff.',
    ],
    rightActions: [
      { id: 'wardteam', label: 'Assign Municipal / PWD / Electricity Response Crew', detail: 'Give named owner and SLA timer so the issue cannot vanish in a register.', primary: true },
      { id: 'detour', label: 'Publish Monsoon / Detour Safety Notice', detail: 'Warn drivers not to drive through moving water or near fallen wires.' },
      { id: 'trackcode', label: 'Update Citizen Report Tracking Code', detail: 'Citizens see real progress from Received -> Assigned -> Resolved, building trust.' },
    ],
    misuseBlocked: [
      'Never expose citizen reporter contact details publicly or to unauthorised staff.',
      'Never let civic hazards sit unassigned without automatic supervisor escalation.',
    ],
    citizenNotice: {
      level: 'caution',
      title: 'Waterlogging at Temple Road Underpass',
      body: 'Do not walk or drive through moving water and stay away from electric poles. Municipal drainage crew has been assigned.',
    },
    responderBrief: 'Verified waterlogging and fallen branch at Temple Road underpass. Electricity cut-off check and drainage pump required.',
    legalBasis: 'Municipal civic duty, encrypted citizen privacy (AES-256-GCM).',
    outcomeGoal: 'Everyday civic problems get fixed transparently; citizens trust the system.',
  },
];

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function PlaybooksPage() {
  const [selectedId, setSelectedId] = useState<string>(PLAYBOOKS[0]!.id);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [decision, setDecision] = useState<'pending' | 'verified' | 'dismissed'>('pending');
  const [selectedActions, setSelectedActions] = useState<Record<string, boolean>>({});
  const [receipt, setReceipt] = useState<{ at: string; hash: string; summary: string; incidentRef?: string } | null>(null);
  const [escalating, setEscalating] = useState(false);
  const [escalateMsg, setEscalateMsg] = useState('');

  const uc = useMemo(() => PLAYBOOKS.find((p) => p.id === selectedId) ?? PLAYBOOKS[0]!, [selectedId]);

  const selectCase = (id: string) => {
    setSelectedId(id);
    setChecked({});
    setDecision('pending');
    setSelectedActions({});
    setReceipt(null);
    setEscalateMsg('');
  };

  const allChecked = uc.verifyChecklist.every((_, i) => Boolean(checked[`${uc.id}-${i}`]));
  const chosenActions = uc.rightActions.filter((a) => selectedActions[a.id]);

  const verifyCase = async () => {
    setDecision('verified');
    const defaults: Record<string, boolean> = {};
    uc.rightActions.forEach((a) => { if (a.primary) defaults[a.id] = true; });
    setSelectedActions(defaults);
    const at = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
    const hash = await sha256Hex(JSON.stringify({ useCase: uc.code, decision: 'verified', at, checklist: uc.verifyChecklist.length }));
    setReceipt({ at, hash, summary: `Human verified ${uc.code} (${uc.title}). Proportionate help actions unlocked.` });
  };

  const dismissCase = async () => {
    setDecision('dismissed');
    setSelectedActions({});
    const at = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
    const hash = await sha256Hex(JSON.stringify({ useCase: uc.code, decision: 'dismissed_false_alarm', at }));
    setReceipt({ at, hash, summary: `Dismissed ${uc.code} as false alarm. No dispatch, no notice, temporary still discarded.` });
  };

  const runLiveEscalation = async () => {
    if (decision !== 'verified') return;
    setEscalating(true);
    setEscalateMsg('');
    try {
      const sess = await api.get<{ signedIn: boolean }>('/session');
      if (!sess.signedIn) {
        setEscalateMsg('Sign in via Staff Control Room (/setup -> 1-click Command Administrator) to save this verified playbook directly into the live Incident Queue.');
        return;
      }
      const orgs = await api.get<{ id: string; name: string }[]>('/organisations');
      const orgId = orgs[0]?.id;
      if (!orgId) {
        setEscalateMsg('No active organisation found in Control Room yet.');
        return;
      }
      const actionNames = chosenActions.map((a) => a.label).join('; ') || uc.rightActions[0]!.label;
      const created = await api.post<{ id: string; ref: string }>('/incidents', {
        orgId,
        category: uc.category,
        severity: uc.severity,
        place: uc.locationSample,
        summary: `[Right-Use Playbook ${uc.code}] ${uc.signDetected} Planned help: ${actionNames}`,
        synthetic: true,
      });
      const at = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
      const hash = await sha256Hex(JSON.stringify({ ref: created.ref, useCase: uc.code, actions: actionNames, at }));
      setReceipt({ at, hash, incidentRef: created.ref, summary: `Escalated ${uc.code} to live Control Room as ${created.ref} with audit trail.` });
      setEscalateMsg(`Saved to live Control Room queue as ${created.ref} (marked as test/playbook drill).`);
    } catch (e) {
      setEscalateMsg(e instanceof Error ? e.message : 'Could not reach Control Room.');
    } finally {
      setEscalating(false);
    }
  };

  return (
    <Page
      title="Right-Use Action & Help Playbooks"
      lead="Interactive end-to-end prototype showing how every detected sign and signal is verified by a human and turned into fast, lawful, proportionate help across all 8 Indian use cases - while blocking misuse by design."
      actions={
        <div className="row">
          <AgentDrawerButton label="Ask Agent about Right Use" contextType="public" />
          <Link className="btn small" to="/pitch-deck">View Pitch Deck</Link>
          <Link className="btn small primary" to="/setup">Open Admin Control Room</Link>
        </div>
      }
    >
      <section className="card">
        <div className="row between">
          <div>
            <h2>1. Choose Any Real-World Use Case (All 8 Domains)</h2>
            <p className="hint">Select a scenario to walk through the exact human-gated prototype from signal detection to citizen help and tamper-evident audit.</p>
          </div>
          <span className="tag st-resolved">8 / 8 Use Cases Covered</span>
        </div>
        <div className="pb-grid" role="tablist" aria-label="Use case playbooks">
          {PLAYBOOKS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={p.id === uc.id}
              className={`pb-tile ${p.id === uc.id ? 'active' : ''}`}
              onClick={() => selectCase(p.id)}
            >
              <div className="row between">
                <span className="cmd-code">{p.code}</span>
                <span className={`tag sev-${p.severity}`}>{p.severity}</span>
              </div>
              <strong>{p.title}</strong>
              <small>{p.domain}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="two">
        <section className="card">
          <div className="row between">
            <span className="cmd-code">STAGE 1 &amp; 2 | OBSERVE -&gt; HUMAN VERIFY</span>
            <Link className="btn small" to={uc.sourceModule.to}>Open {uc.sourceModule.label}</Link>
          </div>
          <h2>{uc.code}: {uc.title}</h2>
          <p className="hint"><strong>Domain:</strong> {uc.domain} | <strong>Sample Location:</strong> {uc.locationSample}</p>
          <div className="note warn">
            <p><strong>Sign / Signal Detected:</strong> {uc.signDetected}</p>
            <p style={{ marginTop: '.35rem' }}><strong>Rule:</strong> An AI cue is only an observation to look closer - never a verdict, accusation, or automatic dispatch.</p>
          </div>

          <h3>Mandatory Human Verification Checklist</h3>
          <div className="pb-checks">
            {uc.verifyChecklist.map((item, i) => {
              const key = `${uc.id}-${i}`;
              return (
                <label key={key} className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(checked[key])}
                    onChange={(e) => setChecked((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                  <span>{item}</span>
                </label>
              );
            })}
          </div>

          <div className="row">
            <button
              type="button"
              className="btn primary"
              disabled={!allChecked || decision === 'verified'}
              onClick={() => void verifyCase()}
            >
              {decision === 'verified' ? 'Verified by Human Operator' : 'Verify Real Danger & Unlock Help'}
            </button>
            <button type="button" className="btn" onClick={() => void dismissCase()}>
              Dismiss as False Alarm
            </button>
          </div>
          {!allChecked && decision === 'pending' && (
            <p className="hint">Complete all 3 human verification checks above to unlock proportionate help actions (mirrors our server-enforced HTTP 409 gate).</p>
          )}
        </section>

        <section className="card">
          <span className="cmd-code">STAGE 3 | PROPORTIONATE HELP VS BLOCKED MISUSE</span>
          <h2>Right-Use Actions to Help People</h2>
          {decision === 'pending' ? (
            <div className="note warn">
              <p><strong>Locked until human verification.</strong> Complete Stage 2 on the left to unlock responder dispatch, calm citizen notices, and lawful record keeping.</p>
            </div>
          ) : decision === 'dismissed' ? (
            <div className="note good">
              <p><strong>False alarm safely closed.</strong> No responder was wasted, no citizen was wrongly accused, and temporary frames are discarded.</p>
            </div>
          ) : (
            <>
              <p className="hint">Select the proportionate actions to help people right now:</p>
              <div className="pb-actions">
                {uc.rightActions.map((a) => (
                  <label key={a.id} className="pb-action-row">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedActions[a.id])}
                      onChange={(e) => setSelectedActions((prev) => ({ ...prev, [a.id]: e.target.checked }))}
                    />
                    <span>
                      <strong>{a.label}</strong>
                      <small style={{ display: 'block' }}>{a.detail}</small>
                    </span>
                  </label>
                ))}
              </div>
              <div className="row">
                <button type="button" className="btn primary" disabled={escalating} onClick={() => void runLiveEscalation()}>
                  {escalating ? 'Sending...' : 'Log Verified Drill to Live Control Room'}
                </button>
                <a className="btn call" href="tel:112">Call 112 (Real Emergency)</a>
              </div>
              {escalateMsg && <p className="note good" role="status">{escalateMsg}</p>}
            </>
          )}

          <h3>Misuse Blocked by Design (Constitutional Guardrails)</h3>
          <ul className="pb-guardrails">
            {uc.misuseBlocked.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="hint"><strong>Legal &amp; Policy Basis:</strong> {uc.legalBasis}</p>
        </section>
      </div>

      <div className="two">
        <section className="card">
          <span className="cmd-code">STAGE 4 | WHAT CITIZENS &amp; RESPONDERS RECEIVE</span>
          <h2>Calm Citizen Notice Preview (~1 km Rounded)</h2>
          <div className={`notice ${uc.citizenNotice.level}`}>
            <p className="kicker">{uc.citizenNotice.level === 'danger' ? 'Danger' : uc.citizenNotice.level === 'caution' ? 'Take care' : 'For information'} | Verified Official Notice</p>
            <h3>{uc.citizenNotice.title}</h3>
            <p>{uc.citizenNotice.body}</p>
            <p className="hint">Zero personal data or raw video shared. Coordinates rounded to protect privacy.</p>
          </div>
          <h3>Responder Dispatch Brief</h3>
          <p>{uc.responderBrief}</p>
          <p className="hint"><strong>Target Outcome:</strong> {uc.outcomeGoal}</p>
        </section>

        <section className="card">
          <span className="cmd-code">STAGE 5 | ACCOUNTABILITY &amp; TAMPER-EVIDENT AUDIT</span>
          <h2>Decision Receipt &amp; Next-Step Tools</h2>
          {receipt ? (
            <div className="note good" role="status">
              <p><strong>{receipt.summary}</strong></p>
              <p className="hint" style={{ marginTop: '.35rem' }}>
                Action Lifecycle: <strong>1. Recommended</strong> -&gt; <strong>2. User-Requested</strong> -&gt; <strong>3. Authorised</strong> -&gt; <strong>4. {receipt.incidentRef ? 'Transmitted to Control Room Drill' : 'Ready to Transmit'}</strong> -&gt; <strong>5. External 112/108/101 Confirmation: Manual Call Required</strong>
              </p>
              <p className="hint" style={{ marginTop: '.35rem' }}>Timestamp: {receipt.at}</p>
              <p className="hint">BSA Sec 63 SHA-256 Receipt: <code>{receipt.hash.slice(0, 24)}...</code> (proves integrity of the recorded decision log, not the truthfulness of the underlying detection).</p>
              {receipt.incidentRef && (
                <p style={{ marginTop: '.4rem' }}><Link className="btn small" to="/control/incidents">View {receipt.incidentRef} in Control Room</Link></p>
              )}
            </div>
          ) : (
            <p className="hint">Verify or dismiss the scenario above to generate a live cryptographic SHA-256 decision receipt.</p>
          )}
          <h3>Live Platform Modules Connected to This Workflow</h3>
          <div className="row">
            <Link className="btn small" to="/gods-eye">God's Eye Map</Link>
            <Link className="btn small" to="/behavior-ai">Behavior AI</Link>
            <Link className="btn small" to="/crime-ops">Crime Ops</Link>
            <Link className="btn small" to="/dispatch">112 Dispatch</Link>
            <Link className="btn small" to="/sensors">X-Ray &amp; Sensors</Link>
            <Link className="btn small" to="/report">Citizen Report</Link>
          </div>
        </section>
      </div>
    </Page>
  );
}
