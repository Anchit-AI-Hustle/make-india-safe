import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { nameRuntimeParts } from './runtimeA11y.ts';
import { PeerCall } from './peer.tsx';
import { Page } from './ui.tsx';

const STORAGE_KEY = 'mis_agentic_companion_v1';

interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
  savedAt: string;
}

interface WelfareCheckin {
  id: string;
  personName: string;
  location: string;
  status: 'safe' | 'needs_callback' | 'needs_urgent_help';
  at: string;
}

interface SubmittedReport {
  code: string;
  category: string;
  place: string;
  description: string;
  sha256: string;
  status: string;
  createdAt: string;
}

interface CompanionState {
  version: number;
  activeScenarioId: string;
  trustedContacts: TrustedContact[];
  welfareCheckins: WelfareCheckin[];
  submittedReports: SubmittedReport[];
}

const SIX_DEMOS = [
  {
    id: 'womens_sos',
    num: '01',
    title: "Women's Emergency Assistance",
    flow: 'Discreet SOS -> Human Verification -> Trusted Contact Alert Prep -> 112 / 181 Guidance',
    agent: 'womens_safety_agent',
    permission: 'read + write (local trusted contacts) + irreversible (user-confirmed report)',
    route: '/playbooks',
    routeLabel: 'Open Right-Use Playbook',
  },
  {
    id: 'road_accident',
    num: '02',
    title: 'Road Accident Response',
    flow: "Accident Signal -> Corroboration on God's Eye 360 -> 108 / 1033 Call Brief & Advisory",
    agent: 'road_and_fire_agent',
    permission: 'read + human verification required before any enforcement or advisory',
    route: '/gods-eye',
    routeLabel: "Open God's Eye 360",
  },
  {
    id: 'fire_evacuation',
    num: '03',
    title: 'Fire & Environmental Hazards',
    flow: 'Smoke / Thermal Signal -> Validation -> Stair Evacuation Guidance & 101 Call Brief',
    agent: 'road_and_fire_agent',
    permission: 'read + Article 21 proportionality (no blanket human X-Ray)',
    route: '/sensors',
    routeLabel: 'Open X-Ray & Sensors',
  },
  {
    id: 'child_elderly',
    num: '04',
    title: 'Child & Elderly Protection',
    flow: 'Voluntary Family Check-In -> Trusted Family Coordination -> 1098 / 112 Guidance',
    agent: 'family_and_elderly_agent',
    permission: 'write (browser-local voluntary check-in, zero covert tracking)',
    route: '/guides',
    routeLabel: 'Open Safety Guides',
  },
  {
    id: 'crowd_safety',
    num: '05',
    title: 'Crowd & Event Safety',
    flow: 'Crowd Density Indicators -> Human Verification -> Calm Rerouting & Exit Opening',
    agent: 'road_and_fire_agent',
    permission: 'read + human verification (zero facial identification of attendees)',
    route: '/behavior-ai',
    routeLabel: 'Open Behavior AI',
  },
  {
    id: 'infrastructure_hazard',
    num: '06',
    title: 'Public Infrastructure & Cyber Safety',
    flow: 'Citizen Report -> Hazard Verification -> Municipal / 1930 Referral -> Resolution Tracking',
    agent: 'civic_and_escalation_agent',
    permission: 'irreversible (mandatory confirmation dialog + SHA-256 record integrity)',
    route: '/report',
    routeLabel: 'Open Citizen Report',
  },
] as const;

function readCompanion(): CompanionState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CompanionState>;
      return {
        version: Number(p.version || 1),
        activeScenarioId: p.activeScenarioId || 'womens_sos',
        trustedContacts: Array.isArray(p.trustedContacts) ? p.trustedContacts : [],
        welfareCheckins: Array.isArray(p.welfareCheckins) ? p.welfareCheckins : [],
        submittedReports: Array.isArray(p.submittedReports) ? p.submittedReports : [],
      };
    }
  } catch { /* ignore */ }
  return { version: 1, activeScenarioId: 'womens_sos', trustedContacts: [], welfareCheckins: [], submittedReports: [] };
}

function writeCompanion(next: CompanionState) {
  const updated = { ...next, version: next.version + 1 };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('mis-agentic-update', { detail: updated }));
  return updated;
}

export function AgenticWebPage() {
  const [state, setState] = useState<CompanionState>(() => readCompanion());
  const [runtimeStatus, setRuntimeStatus] = useState('Booting Open Agentic Web browser runtime...');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRel, setContactRel] = useState('Family');
  const [checkPerson, setCheckPerson] = useState('');
  const [checkLoc, setCheckLoc] = useState('');
  const [checkStatus, setCheckStatus] = useState<WelfareCheckin['status']>('safe');
  const [discreetSos, setDiscreetSos] = useState(false);

  useEffect(() => {
    const onUpdate = () => setState(readCompanion());
    window.addEventListener('mis-agentic-update', onUpdate);
    return () => window.removeEventListener('mis-agentic-update', onUpdate);
  }, []);

  useEffect(() => {
    let active = true;
    const bootRuntime = async () => {
      try {
        const origin = `${window.location.origin}/`;
        const mod = (await import(/* @vite-ignore */ `${origin}runtime/index.js`)) as {
          boot: (sel: string, opts: { originUrl: string; sandboxWorkerUrl: string }) => Promise<{
            engine: { mockLLM?: boolean; publisherFundedLLM?: boolean; byokKey?: string };
          }>;
        };
        if (!active) return;
        const booted = await mod.boot('#agent-app', {
          originUrl: origin,
          sandboxWorkerUrl: `${origin}runtime/sandbox-worker.js`,
        });
        nameRuntimeParts('#agent-app');
        if (!active) return;
        const eng = booted.engine;
        const needsKey = !eng.mockLLM && !eng.publisherFundedLLM && (!eng.byokKey || eng.byokKey === 'demo');
        setRuntimeStatus(
          needsKey
            ? 'Open Agentic Web browser runtime ready. Expand AI model settings below to connect your own Otari, OpenRouter, or OpenAI-compatible key (BYOK).'
            : 'Open Agentic Web browser runtime connected to Make India Safe.',
        );
      } catch (e) {
        if (!active) return;
        setRuntimeStatus('Browser runtime could not initialize in this environment. All Citizen Companion, Family Protection, and Playbook tools below continue working offline.');
        console.error('Open Agentic Web runtime boot error', e);
      }
    };
    void bootRuntime();
    return () => { active = false; };
  }, []);

  const activeDemo = SIX_DEMOS.find((d) => d.id === state.activeScenarioId) ?? SIX_DEMOS[0]!;

  const addContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) return;
    const next = writeCompanion({
      ...state,
      trustedContacts: [
        {
          id: 'TC-' + Math.random().toString(36).slice(2, 7).toUpperCase(),
          name: contactName.trim(),
          phone: contactPhone.trim(),
          relation: contactRel.trim() || 'Family',
          savedAt: new Date().toISOString(),
        },
        ...state.trustedContacts.slice(0, 9),
      ],
    });
    setState(next);
    setContactName('');
    setContactPhone('');
  };

  const addCheckin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkPerson.trim() || !checkLoc.trim()) return;
    const next = writeCompanion({
      ...state,
      welfareCheckins: [
        {
          id: 'WC-' + Math.random().toString(36).slice(2, 7).toUpperCase(),
          personName: checkPerson.trim(),
          location: checkLoc.trim(),
          status: checkStatus,
          at: new Date().toISOString(),
        },
        ...state.welfareCheckins.slice(0, 14),
      ],
    });
    setState(next);
    setCheckPerson('');
    setCheckLoc('');
  };

  const switchDemo = (id: string) => {
    setState(writeCompanion({ ...state, activeScenarioId: id }));
  };

  return (
    <Page
      title="Suraksha Sahayak: Open Agentic Safety Network (India Only)"
      lead="Make India Safe as an India-only Open Agentic Web site (Cognizant Neuro SAN / AAOSA MVP spec): browser-executable multi-agent runtime, visitor-controlled BYOK LLM keys, explicit read/write/irreversible consent gates, Dual-Cam SPOC triage, and Citizen & Family Companion tools."
      actions={
        <div className="row">
          <Link className="btn small primary" to="/dual-cam">Dual-Cam SPOC Console</Link>
          <Link className="btn small" to="/playbooks">Right-Use Playbooks</Link>
          <Link className="btn small" to="/pitch-deck">Pitch Deck</Link>
          <a className="btn small call" href="tel:112">Call 112</a>
        </div>
      }
    >
      <section className="card">
        <div className="row between">
          <div>
            <h2>1. Suraksha Sahayak Multi-Agent Runtime (Neuro SAN / BYOK)</h2>
            <p className="hint" role="status">{runtimeStatus}</p>
            <p className="hint">Nine specialists work with the coordinator: <strong>Sakhi Suraksha</strong>, <strong>Sadak Agni Rakshak</strong>, <strong>Parivar Mitra</strong>, <strong>Nagrik Setu</strong>, <strong>Suraksha Samanvayak</strong>, <strong>Aapatkal Margdarshak</strong>, <strong>Marg Nirdeshak</strong>, <strong>Sakshya Rakshak</strong> and <strong>Jan Soochna Prabandhak</strong>.</p>
          </div>
          <span className="tag st-resolved">10 agents, 17 site actions, India only</span>
        </div>
        <div id="agent-app" className="oaw-mount" aria-label="Suraksha Sahayak Open Agentic Web Assistant" />
      </section>

      <PeerCall />

      <section className="card">
        <div className="row between">
          <div>
            <h2>2. Six Priority End-to-End Safety Demonstrations (India)</h2>
            <p className="hint">Core mission: Detect -&gt; Understand -&gt; Verify -&gt; Assist -&gt; Coordinate -&gt; Prevent. Select a scenario or ask Suraksha Sahayak to switch it via <code>website_select_demo_scenario</code>.</p>
          </div>
          <span className="tag">Safety Action Orchestrator</span>
        </div>
        <div className="pb-grid" role="tablist" aria-label="Six priority safety demonstrations">
          {SIX_DEMOS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={d.id === activeDemo.id}
              className={`pb-tile ${d.id === activeDemo.id ? 'active' : ''}`}
              onClick={() => switchDemo(d.id)}
            >
              <span className="cmd-code">DEMO {d.num}</span>
              <strong>{d.title}</strong>
              <small>{d.flow}</small>
            </button>
          ))}
        </div>
        <div className="note warn">
          <p><strong>Active Demo: {activeDemo.title}</strong> | Specialist: <code>{activeDemo.agent}</code></p>
          <p style={{ marginTop: '.3rem' }}><strong>Action Permission Boundary:</strong> {activeDemo.permission}</p>
          <div className="row" style={{ marginTop: '.55rem' }}>
            <Link className="btn small primary" to={activeDemo.route}>{activeDemo.routeLabel}</Link>
            <Link className="btn small" to="/dual-cam">Open Dual-Cam SPOC Triage</Link>
            <Link className="btn small" to="/playbooks">Walk Through 5-Stage Verification</Link>
          </div>
        </div>
      </section>

      <div className="two">
        <section className="card">
          <div className="row between">
            <h2>3. Citizen Safety Companion</h2>
            <button type="button" className={`btn small ${discreetSos ? 'call' : 'primary'}`} onClick={() => setDiscreetSos((v) => !v)}>
              {discreetSos ? 'Hide Discreet SOS Card' : 'Discreet SOS Assistance'}
            </button>
          </div>
          <p className="hint">Direct Indian helplines and browser-local trusted contacts (stored only in your browser, synced live with the agent runtime).</p>
          {discreetSos && (
            <div className="note bad" role="alert">
              <p><strong>Discreet Help Mode Active (This site does NOT call 112 automatically):</strong></p>
              <div className="row" style={{ marginTop: '.45rem' }}>
                <a className="btn small call" href="tel:112">Call 112 (Emergency)</a>
                <a className="btn small" href="tel:181">Call 181 (Women)</a>
                <a className="btn small" href="tel:108">Call 108 (Ambulance)</a>
                <a className="btn small" href="tel:1930">Call 1930 (Cyber Fraud)</a>
              </div>
              {state.trustedContacts.length > 0 && (
                <p className="hint" style={{ marginTop: '.45rem' }}>
                  Quick-call trusted contact:{' '}
                  {state.trustedContacts.slice(0, 2).map((c) => (
                    <a key={c.id} href={`tel:${c.phone}`} style={{ marginRight: '.75rem' }}>{c.name} ({c.relation})</a>
                  ))}
                </p>
              )}
            </div>
          )}

          <h3>Trusted Contacts (Browser-Local)</h3>
          <form className="row" onSubmit={addContact}>
            <input aria-label="Trusted contact name" placeholder="Name (e.g. Priya)" value={contactName} onChange={(e) => setContactName(e.target.value)} required style={{ flex: '1 1 8rem', width: 'auto' }} />
            <input aria-label="Trusted contact phone" placeholder="Phone (+91...)" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} required style={{ flex: '1 1 8rem', width: 'auto' }} />
            <input aria-label="Relationship" placeholder="Relation" value={contactRel} onChange={(e) => setContactRel(e.target.value)} style={{ flex: '0 1 6.5rem', width: 'auto' }} />
            <button type="submit" className="btn small primary">Save Contact</button>
          </form>
          {state.trustedContacts.length === 0 ? (
            <p className="hint">No trusted contacts saved yet. Add one here or ask the browser agent to save one.</p>
          ) : (
            <ul className="lines">
              {state.trustedContacts.map((c) => (
                <li key={c.id}>
                  <div><strong>{c.name}</strong> <span className="tag">{c.relation}</span><p>{c.phone}</p></div>
                  <a className="btn small" href={`tel:${c.phone}`}>Call</a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>4. Family, Child &amp; Elderly Protection</h2>
          <p className="hint">Voluntary family welfare check-ins (zero covert tracking). All records stay in your browser unless you explicitly report a hazard.</p>
          <form className="row" onSubmit={addCheckin}>
            <input aria-label="Family member name" placeholder="Member (e.g. Dad)" value={checkPerson} onChange={(e) => setCheckPerson(e.target.value)} required style={{ flex: '1 1 7rem', width: 'auto' }} />
            <input aria-label="Check-in location" placeholder="Location / Landmark" value={checkLoc} onChange={(e) => setCheckLoc(e.target.value)} required style={{ flex: '1 1 9rem', width: 'auto' }} />
            <select aria-label="Welfare status" value={checkStatus} onChange={(e) => setCheckStatus(e.target.value as WelfareCheckin['status'])} style={{ flex: '0 1 9rem', width: 'auto' }}>
              <option value="safe">Safe</option>
              <option value="needs_callback">Needs callback</option>
              <option value="needs_urgent_help">Needs urgent help</option>
            </select>
            <button type="submit" className="btn small primary">Log Check-In</button>
          </form>
          {state.welfareCheckins.length === 0 ? (
            <p className="hint">No welfare check-ins logged yet.</p>
          ) : (
            <ul className="lines">
              {state.welfareCheckins.slice(0, 5).map((w) => (
                <li key={w.id}>
                  <div>
                    <strong>{w.personName}</strong> <span className={`tag ${w.status === 'safe' ? 'st-resolved' : 'late'}`}>{w.status.replaceAll('_', ' ')}</span>
                    <p>{w.location}</p>
                  </div>
                  <small>{new Date(w.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST</small>
                </li>
              ))}
            </ul>
          )}

          {state.submittedReports.length > 0 && (
            <>
              <h3>Agent-Confirmed Hazard Logs (SHA-256 Record Integrity)</h3>
              <ul className="lines">
                {state.submittedReports.slice(0, 3).map((r) => (
                  <li key={r.code}>
                    <div>
                      <strong>{r.code}</strong> <span className="tag">{r.category}</span>
                      <p>{r.place}: {r.description}</p>
                      <small>SHA-256 (record integrity only): {r.sha256.slice(0, 20)}...</small>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="card">
        <h2>5. Open Agentic Web Discovery &amp; Interoperability Manifest</h2>
        <p className="hint">All public specification files are CORS-enabled (`Access-Control-Allow-Origin: *`) and validated by the official `cognizant-ai-labs/agentic-web` conformance checker (`build_network.mjs --check`).</p>
        <div className="row">
          <a className="btn small" href="/agent-manifest.json" target="_blank" rel="noreferrer">agent-manifest.json</a>
          <a className="btn small" href="/make_india_safe.network.json" target="_blank" rel="noreferrer">make_india_safe.network.json</a>
          <a className="btn small" href="/make_india_safe.hocon" target="_blank" rel="noreferrer">make_india_safe.hocon</a>
          <a className="btn small" href="/.well-known/nsdeploy.json" target="_blank" rel="noreferrer">.well-known/nsdeploy.json</a>
          <a className="btn small" href="/agent-mcp.json" target="_blank" rel="noreferrer">agent-mcp.json</a>
          <a className="btn small" href="/bridge/action-bridge.html" target="_blank" rel="noreferrer">bridge/action-bridge.html</a>
          <a className="btn small" href="/site-actions.js" target="_blank" rel="noreferrer">site-actions.js</a>
        </div>
      </section>
    </Page>
  );
}
