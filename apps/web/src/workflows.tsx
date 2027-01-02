import { useEffect, useRef, useState } from 'react';
import { AGENTS, CAPABILITIES, WORKFLOWS, type Step, type WorkflowRun } from '@mis/engine/safety';
import { actions, useActions, type Kept } from './actions.ts';
import { clock } from './statusBar.tsx';
import { Dialog, Field, Form, Page } from './ui.tsx';

const words = (t: string) => t.replaceAll('_', ' '), first = (t: string) => t.charAt(0).toUpperCase() + t.slice(1), named = (id: string) => AGENTS.find((a) => a.id === id)?.name ?? id;
const LABELS: Record<string, string> = { lat: 'Latitude', lon: 'Longitude', weaveM: 'Side-to-side weaving, in metres', stoppedObjectS: 'Stopped in the lane, in seconds', airTemperatureC: 'Air temperature, in °C', densityPerM2: 'People per square metre', divergence: 'Uneven flow, 0 to 1', smokeScore: 'Smoke score, 0 to 1', mayShare: 'Agrees to share the case', mayShareLocation: 'Agrees to share the place', need: 'What the person wrote', who: 'Who it is for' };
const label = (k: string) => LABELS[k] ?? first(k.replace(/([A-Z0-9]+)/g, ' $1').toLowerCase());
type Input = Record<string, string | number | boolean>;
const PACE = 700, FLAGSHIP = WORKFLOWS.findIndex((w) => w.id === 'sadak');

function ActionCard({ a }: { a: Kept }) {
  const [ask, setAsk] = useState<'submit' | 'acknowledge' | null>(null), [error, setError] = useState('');
  const go = async (s: Step) => { const r = await actions.step(a.id, s); setError(r.ok ? '' : r.reason); setAsk(null); }, v = a.version;
  return <article className="act" data-action={a.capability} data-state={a.state} aria-label={first(words(a.capability))}>
    <div className="row between"><h3>{first(words(a.capability))}</h3><div className="row"><span className="tag">{first(a.cls.toLowerCase())}</span>{a.on === 'device' && <span className="tag test">Practice</span>}</div></div>
    <p role="status"><strong>{first(words(a.state))}.</strong> {a.state === 'awaiting_consent' ? 'The person concerned has to agree first.' : a.state === 'awaiting_human_review' ? 'Nothing happens until a person decides.' : a.state === 'approved' ? 'Approved, but not carried out yet.' : a.result ? String(a.result['note'] ?? 'Done.') : ''}</p>
    <dl className="facts">{Object.entries(a.args).map(([k, x]) => <div key={k}><dt>{label(k)}</dt><dd>{typeof x === 'boolean' ? (x ? 'Yes' : 'No') : String(x)}</dd></div>)}<div><dt>Outside authority</dt><dd>{a.receipt ? `${a.receipt.from}, reference ${a.receipt.reference}, entered by hand` : 'Has not confirmed anything'}</dd></div></dl>
    {error && <p className="note bad" role="alert">{error}</p>}
    <div className="row">
      {a.state === 'awaiting_consent' && <><button className="btn primary" onClick={() => void go({ type: 'consent', version: v, given: true })}>I agree to share this</button><button className="btn" onClick={() => void go({ type: 'consent', version: v, given: false })}>I do not agree</button></>}
      {a.state === 'awaiting_human_review' && <><button className="btn primary" onClick={() => void go({ type: 'decide', version: v, outcome: 'approved' })}>Approve</button><button className="btn" onClick={() => void go({ type: 'decide', version: v, outcome: 'rejected' })}>Reject</button></>}
      {a.state === 'approved' && <button className="btn primary" onClick={() => setAsk('submit')}>Carry it out</button>}{a.state === 'submitted' && a.cls === 'IRREVERSIBLE' && <button className="btn" onClick={() => setAsk('acknowledge')}>Record an outside receipt</button>}
    </div>
    <details><summary>Record of {a.history.length} steps</summary><ol className="updates">{a.history.map((h, i) => <li key={i}><time>{clock(h.at)}</time> {first(words(h.state))}, by {AGENTS.some((g) => g.id === h.by) ? named(h.by) : h.by === a.owner && a.on === 'server' ? 'the person who asked' : h.by}</li>)}</ol><p className="hint">{a.id}, version {a.version}</p></details>
    {ask === 'submit' && <Dialog title="Carry this out?" onClose={() => setAsk(null)}><p>This cannot be undone. {a.on === 'device' ? 'This is practice. It is recorded on this device only, and nobody else will see it.' : 'It is recorded with your name and the time.'} No one is called or sent.</p><button className="btn primary" onClick={() => void go({ type: 'submit', version: v, confirmed: true })}>Yes, carry it out</button></Dialog>}
    {ask === 'acknowledge' && <Dialog title="Record an outside receipt" onClose={() => setAsk(null)}><p>Only do this if an outside authority has confirmed it to you.</p><Form submit="Save the receipt" onSend={(f) => go({ type: 'acknowledge', version: v, from: f['from'] ?? '', reference: f['reference'] ?? '' })}><Field label="Who confirmed it">{(p) => <input {...p} name="from" required maxLength={120} />}</Field><Field label="Their reference number">{(p) => <input {...p} name="reference" required maxLength={120} />}</Field></Form></Dialog>}
  </article>;
}

export function WorkflowsPage() {
  const [at, setAt] = useState(FLAGSHIP), w = WORKFLOWS[at]!, [inputs, setInputs] = useState<Record<string, Input>>({}), input = inputs[w.id] ?? (w.sample as Input);
  const [run, setRun] = useState<{ id: string; result: WorkflowRun; shown: number; took: number | null; from: number } | null>(null), [all, setAll] = useState<{ name: string; steps: number; state: string }[] | null>(null), [error, setError] = useState(''), timer = useRef<ReturnType<typeof setInterval>>(undefined), list = useActions();
  useEffect(() => () => clearInterval(timer.current), []);
  const request = async (result: WorkflowRun) => { if (!result.action) return null; const r = await actions.ask({ ...result.action, key: `wf-${crypto.randomUUID()}` }, true); if (!r.ok) setError(r.reason); return r; };
  const start = () => {
    clearInterval(timer.current); setError(''); setAll(null); const result = w.run(input, Date.now()), from = Date.now(); let n = 0;
    setRun({ id: w.id, result, shown: 0, took: null, from });
    timer.current = setInterval(() => { n++; const done = n >= result.steps.length; setRun({ id: w.id, result, shown: n, took: done ? Date.now() - from : null, from }); if (done) { clearInterval(timer.current); void request(result); } }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : PACE);
  };
  const runAll = async () => { clearInterval(timer.current); setRun(null); setError(''); const rows = []; for (const x of WORKFLOWS) { const r = x.run(x.sample, Date.now()), a = await request(r); rows.push({ name: x.name, steps: r.steps.length, state: a?.ok ? a.action.state : a ? 'failed' : 'no action needed' }); setAll([...rows]); } };
  const pick = (i: number) => { clearInterval(timer.current); setRun(null); setAt(i); };
  return <Page title="Six workflows" lead="Pick one, change what was seen if you like, and run it. Every run is worked out from its inputs, and stops where a person has to decide." actions={<button className="btn" onClick={() => void runAll()}>Run all six samples</button>}>
    <p className="note warn">Everything here is made up, and stays on this device. Nobody is called, sent, fined or identified.</p>
    {all && <section className="card" aria-labelledby="six"><h2 id="six">All six samples</h2><ul className="lines" data-all={all.length}>{all.map((r) => <li key={r.name}><div><strong>{r.name}</strong><p>{r.steps} steps. {first(words(r.state))}.</p></div></li>)}</ul></section>}
    <div className="two">
      <section className="card" aria-labelledby="pick"><h2 id="pick">Workflow</h2>
        <div className="row" role="group" aria-label="Choose a workflow">{WORKFLOWS.map((x, i) => <button key={x.id} className="btn small" aria-pressed={i === at} onClick={() => pick(i)}>{x.name.split(':')[0]}</button>)}</div>
        <h3>{w.name}</h3><p>{w.about} <strong>{w.promise}</strong></p>
        <div className="inputs">{Object.entries(input).map(([k, v]) => { const set = (x: string | number | boolean) => setInputs({ ...inputs, [w.id]: { ...input, [k]: x } }); return typeof v === 'boolean' ? <label key={k} className="switch"><input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} /><span>{label(k)}</span></label> : <Field key={k} label={label(k)}>{(p) => k === 'who' ? <select {...p} value={String(v)} onChange={(e) => set(e.target.value)}><option>child</option><option>older person</option></select> : typeof v === 'number' ? <input {...p} type="number" step="any" value={v} onChange={(e) => set(Number(e.target.value))} /> : <input {...p} value={v} maxLength={160} onChange={(e) => set(e.target.value)} />}</Field>; })}</div>
        <div className="row"><button className="btn primary" onClick={start}>Run {w.name.split(':')[0]}</button>{inputs[w.id] && <button className="btn" onClick={() => setInputs(({ [w.id]: _, ...rest }) => rest)}>Back to the sample</button>}</div></section>
      <section className="card" aria-labelledby="steps"><h2 id="steps">What the agents did</h2>
        {run ? <><ol className="stages" data-run={run.id} data-done={run.took !== null}>{run.result.steps.slice(0, run.shown).map((s, i) => <li key={i} data-basis={s.basis}><div className="row between"><strong>{named(s.agent)}</strong><span className="tag">{first(s.basis)}</span></div><p>{s.text}</p></li>)}</ol>
          <p role="status">{run.took === null ? `Step ${run.shown} of ${run.result.steps.length}` : `Finished in ${(run.took / 1000).toFixed(1)} seconds. ${run.result.action ? 'The action it asked for is below, waiting for a person.' : 'No action is needed.'}`}</p>{run.took !== null && <p className="row">{run.result.helplines.map((n) => <a key={n} className="btn small call" href={`tel:${n}`}>Call {n}</a>)}</p>}</> : <p className="hint">Run the workflow to see each step, who did it and what it is based on.</p>}
        {error && <p className="note bad" role="alert">{error}</p>}</section>
    </div>
    <section className="card" aria-labelledby="acts"><h2 id="acts">Actions asked for</h2><p>An agent can only ask. A person decides, and nothing counts as confirmed by an authority without their receipt.</p>{list.length ? list.slice(0, 8).map((a) => <ActionCard key={a.id} a={a} />) : <p className="hint">Nothing has been asked for yet.</p>}</section>
    <section className="card" aria-labelledby="ten"><h2 id="ten">The ten agents</h2><p>The same contracts are public as <a href="/agents.json">agents.json</a>, the <a href="/agent-manifest.json">manifest</a>, the <a href="/make_india_safe.network.json">network file</a> and its <a href="/make_india_safe.hocon">HOCON source</a>.</p>
      {AGENTS.map((g) => <details key={g.id} data-agent={g.id}><summary>{g.name}</summary><p>{g.purpose}</p><dl className="facts"><div><dt>May do</dt><dd>{g.capabilities.map((c) => `${first(words(c))} (${CAPABILITIES[c]!.cls.toLowerCase()})`).join(', ')}</dd></div><div><dt>Passes work to</dt><dd>{g.delegatesTo.map(named).join(', ') || 'Nobody'}</dd></div><div><dt>If it fails</dt><dd>{g.onFailure}</dd></div><div><dt>Sources</dt><dd>{g.provenance}</dd></div><div><dt>Uncertainty</dt><dd>{g.uncertainty}</dd></div><div><dt>Record</dt><dd>{g.audit}</dd></div></dl></details>)}</section>
  </Page>;
}
