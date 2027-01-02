import { useState } from 'react';
import { PLACES, type LogKind, type SafetyAlert, type Stage } from '@mis/engine/safety';
import { reporting, useReporting, type PersonalNews } from './reporting.ts';
import { clock, SEV } from './statusBar.tsx';
import { Dialog, Field, Form, Page } from './ui.tsx';

const words = (t: string) => t.replaceAll('_', ' '), first = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const Level = ({ of }: { of: string }) => <span className={`tag ${of === 'CRITICAL' ? 'sev-critical' : of === 'ELEVATED' ? 'sev-high' : 'sev-low'}`}>{SEV[of]}</span>;
const STEPS = ['detected', 'corroborated', 'queued', 'awaiting_human_review', 'approved', 'published', 'resolved'] as const;

function Stages({ of }: { of: Stage[] }) {
  return <ol className="stages">{of.map((s) => <li key={s.n} data-stage={s.n} data-state={s.status}>
    <div className="row between"><h3>{s.n}. {s.name}</h3><span className="hint">{clock(s.at)} · {s.basis} · {s.status}</span></div><p>{s.output}</p>
    {s.detail && <details><summary>{s.detail.length} details</summary><ul>{s.detail.map((d, i) => <li key={i}>{d}</li>)}</ul></details>}
  </li>)}</ol>;
}

function Alert({ a, staff, busy }: { a: SafetyAlert; staff: string | null; busy: boolean }) {
  const [ask, setAsk] = useState<{ what: 'approved' | 'rejected' | 'published'; seen: number } | null>(null), [error, setError] = useState(''), past = new Set(a.history.map((h) => h.state)), ended = a.state === 'rejected' || a.state === 'expired';
  const go = async (note: string) => { const r = ask!.what === 'published' ? await reporting.publish(a, ask!.seen) : await reporting.decide(a, ask!.what, note, ask!.seen); setError(r.ok ? '' : r.reason); setAsk(null); };
  const open = (what: 'approved' | 'rejected' | 'published') => { setError(''); setAsk({ what, seen: a.version }); };
  return <article className="card alert-card" data-alert={a.id} data-state={a.state} aria-labelledby={a.id}>
    <div className="row between"><h3 id={a.id}>{a.title}</h3><div className="row"><Level of={a.severity} />{a.source === 'sample' && <span className="tag test">Made-up sample</span>}</div></div>
    <p className="hint">{a.id} · first seen {clock(a.createdAt)} · last change {clock(a.updatedAt)} · version {a.version}</p>
    <ol className="life" aria-label="Life of this alert">{(ended ? [...STEPS.slice(0, 4), a.state] : STEPS).map((s) => <li key={s} className={past.has(s) ? 'done' : ''} aria-current={a.state === s ? 'step' : undefined}>{first(words(s))}</li>)}</ol>
    <dl className="facts"><div><dt>Found</dt><dd>{first(a.found.map(words).join(', '))}</dd></div><div><dt>Agents</dt><dd>{a.agents.map((g) => `${g.name} ${g.score.toFixed(2)} (uncertainty ${g.uncertainty.toFixed(2)})`).join(', ')}</dd></div><div><dt>Cameras and place</dt><dd>{a.cameras.join(', ')}. {a.place}. Two cameras always leave blind spots.</dd></div><div><dt>How sure</dt><dd>Consensus {a.consensus.toFixed(2)}, conflict {a.conflict.toFixed(2)}</dd></div>
      <div><dt>What to do</dt><dd>{a.procedure.join(' ')} Numbers: {a.helplines.join(', ')}.</dd></div><div><dt>Decision</dt><dd>{a.decision ? `${first(a.decision.outcome)} by ${a.decision.by}${a.decision.verified ? '' : ' (practice, identity not checked)'}` : 'No person has decided yet'}</dd></div><div><dt>Published</dt><dd>{first(a.publication === 'none' ? 'no' : a.publication)}</dd></div><div><dt>Outside authority</dt><dd>{a.externalAcknowledgement ?? 'Has not been told, and has not confirmed anything'}</dd></div></dl>
    {error && <p className="note bad" role="alert">{error}</p>}
    {a.state === 'awaiting_human_review' && !busy && <div className="row"><button className="btn primary" onClick={() => open('approved')}>Approve</button><button className="btn" onClick={() => open('rejected')}>Reject as a false alarm</button><span className="hint">{a.source === 'sample' ? 'This alert is made up, so this is practice.' : staff ? `You decide as ${staff}.` : 'Only signed-in control room staff can decide on this.'}</span></div>}
    {a.state === 'approved' && !busy && <div className="row"><button className="btn primary" onClick={() => open('published')}>{a.source === 'sample' ? 'Practise publishing' : 'Publish'}</button></div>}
    <details open={a.state === 'awaiting_human_review'}><summary>{a.updates.length} updates</summary><ol className="updates">{[...a.updates].reverse().map((u, i) => <li key={a.updates.length - i} data-update={u.kind}><time>{clock(u.at)}</time> <span>{u.text}</span></li>)}</ol></details>
    {a.stages.length > 0 && <details><summary>The eleven stages behind the last change</summary><Stages of={a.stages} /></details>}
    {ask && <Dialog title={ask.what === 'published' ? 'Publish this alert?' : ask.what === 'approved' ? 'Approve this alert?' : 'Reject this alert?'} onClose={() => setAsk(null)}>
      <p>{ask.what === 'published' ? (a.source === 'sample' ? 'This is a made-up sample. It will be marked as published on this device only. Nobody else will see it.' : 'Everyone will be able to see this. It cannot be undone.') : 'This is recorded with the time. It does not call 112 or send anyone.'}</p>
      <Form submit={ask.what === 'published' ? 'Yes, publish' : ask.what === 'approved' ? 'Yes, approve' : 'Yes, reject'} onSend={(f) => go(f['note'] ?? '')}>{ask.what !== 'published' && <Field label="Why? (you can leave this empty)">{(p) => <input {...p} name="note" maxLength={300} />}</Field>}</Form></Dialog>}
  </article>;
}

const News = ({ of }: { of: PersonalNews[] }) => <ol className="news">{of.map(({ key, at, item: i }) => <li key={key} data-news={i.id} data-resolved={i.resolved}>
  <div className="row between"><h4>{first(i.kind)}: {i.where}</h4>{i.resolved ? <span className="tag st-resolved">Over</span> : <Level of={i.severity} />}</div><p><time>{clock(at)}</time> {i.km} km away. {i.text}{i.delayMin > 0 && ` About ${i.delayMin} minutes longer.`}</p>{!i.resolved && <p>{i.todo} {i.avoid} {i.alternate}</p>}</li>)}</ol>;

const KINDS: [LogKind | 'all', string][] = [['all', 'Everything'], ['failure', 'Failures'], ['alert', 'New alerts'], ['update', 'Updates'], ['decision', 'Decisions'], ['status', 'Status'], ['pulse', 'Pulses']];

export function AlertsPage() {
  const r = useReporting(), [kind, setKind] = useState<LogKind | 'all'>('all'), [erase, setErase] = useState(false), near = r.news.filter((n) => n.about === 'near'), road = r.news.filter((n) => n.about === 'route'), newest = r.alerts[0], change = newest?.updates.at(-1), log = r.log.filter((l) => kind === 'all' || l.kind === kind).slice(-60).reverse();
  const save = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(reporting.export(), null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = `make-india-safe-log-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return <Page title="Alerts" lead="This page watches by itself. Every 3 seconds the agents look again, and every step is written down. An alert is only ever acted on by a person.">
    {r.elsewhere && <p className="note warn" role="status">Another tab is reading the live cameras, so it runs the reporting. This tab shows what it writes. To pause or decide, use that tab.</p>}
    <div className="row controls">
      {r.elsewhere ? null : r.status.running ? <button className="btn" onClick={() => reporting.pause()}>Pause reporting</button> : <button className="btn primary" onClick={() => reporting.resume()}>Resume reporting</button>}
      {r.permission === 'default' && <button className="btn" onClick={() => void reporting.askNotify()}>Turn on notifications</button>}{!r.isLive && <button className="btn" aria-pressed={r.cameraOff} onClick={() => reporting.cameraOff(!r.cameraOff)}>{r.cameraOff ? 'Switch the sample front camera back on' : 'Try a failure: switch off the sample front camera'}</button>}
    </div>
    {r.permission === 'denied' && <p className="note warn">Notifications are blocked in this browser. Alerts still appear here.</p>}{r.permission === 'unsupported' && <p className="note warn">This browser has no notifications. Alerts still appear here.</p>}
    {!r.leading && <p className="note warn">Another tab is running the reporting. This one shows what it writes.</p>}
    <div role="status">{newest && change && <p className={`note ${newest.signal === 'present' && newest.state !== 'expired' ? 'bad' : 'good'}`} data-banner={change.kind}><strong>{newest.source === 'sample' ? 'Made-up sample alert. ' : 'Live alert. '}</strong>{change.text}</p>}</div>

    <section aria-labelledby="al"><h2 id="al">Alerts</h2>{r.alerts.length ? r.alerts.slice(0, 5).map((a) => <Alert key={a.id} a={a} staff={r.staff} busy={r.elsewhere} />) : <p className="empty">No alert yet. The sample feed shows its first one within 12 seconds.</p>}</section>

    <section className="card" aria-labelledby="st"><h2 id="st">The latest pulse, stage by stage</h2>{r.last ? <><p className="hint">Pulse {r.last.n} at {clock(r.last.at)}. {r.last.camerasActive.length} cameras, {r.last.framesAnalysed} frames, {r.last.micro.firing} of {r.last.micro.total} micro-agents, heartbeat {r.last.heartbeat}.</p><Stages of={r.last.stages} /></> : <p>Waiting for the first pulse.</p>}</section>

    <div className="two">
      <section className="card" aria-labelledby="nm"><h2 id="nm">Near you</h2><p className="note warn">These events are made up. No live accident source is connected.</p>
        <p>{{ sample: 'Using a sample place: Greater Kailash 2, New Delhi.', asking: 'Waiting for your answer.', on: 'Using your location. It stays on this device.', denied: 'Location was not allowed, so a sample place is used: Greater Kailash 2, New Delhi.', abroad: 'You seem to be outside India. This service is for India only, so a sample place is used.' }[r.where.state]}</p>
        <div className="row"><button className="btn" disabled={r.where.state === 'asking'} onClick={() => reporting.askPlace()}>Use my location</button><label className="inline-field">Within <select value={r.radius} onChange={(e) => reporting.setRadius(Number(e.target.value))}>{[2, 5, 10].map((k) => <option key={k} value={k}>{k} km</option>)}</select></label></div>
        {near.length ? <News of={near} /> : <p className="hint">{r.covered ? 'Nothing near you right now.' : 'The sample has no events in your area, so there is nothing to show.'}</p>}</section>
      <section className="card" aria-labelledby="rt"><h2 id="rt">Your daily route</h2><p className="note warn">This traffic is made up. No live traffic source is connected, so it checks a 2 km strip along a straight line.</p>
        <p data-plan={r.plan.delayMin}>{r.route.saved ? 'Your saved route' : 'Sample route'}: {PLACES.find((p) => p.id === r.route.from)?.name} to {PLACES.find((p) => p.id === r.route.to)?.name}, leaving at {r.route.depart}. {r.plan.delayMin ? <strong>About {r.plan.delayMin} minutes longer now. Leave by {r.plan.leaveBy}. {r.plan.alternate}</strong> : 'No delay right now.'}</p>
        {road.length ? <News of={road} /> : <p className="hint">No updates on this route yet.</p>}
        <Form key={`${r.route.from}${r.route.to}${r.route.depart}`} submit="Save my route" onSend={async (f) => { if (f['from'] === f['to']) throw new Error('Choose two different places.'); reporting.saveRoute({ from: f['from']!, to: f['to']!, depart: f['depart']! }); }}>
          <Field label="From">{(p) => <select {...p} name="from" defaultValue={r.route.from}>{PLACES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field><Field label="To">{(p) => <select {...p} name="to" defaultValue={r.route.to}>{PLACES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field><Field label="Leaving at">{(p) => <input {...p} type="time" name="depart" defaultValue={r.route.depart} required />}</Field></Form></section>
    </div>

    <section className="card" aria-labelledby="lg"><div className="row between"><h2 id="lg">Reporting log</h2><div className="row"><button className="btn small" onClick={save}>Download as JSON</button><button className="btn small" onClick={() => setErase(true)}>Delete from this device</button></div></div>
      <p>{r.storage === 'server' ? 'Saved on the server, and on this device.' : r.staff ? 'Saved on this device only for now. The server has not accepted the log yet.' : r.server === 'none' ? 'Saved on this device only. No server storage is connected to this site yet.' : 'Saved on this device only. Control room staff who sign in also save it on the server.'} {r.storage === 'none' && 'This browser refuses to store it, so it is lost when the page closes.'} The newest 600 records are kept{r.dropped > 0 && `, and ${r.dropped} older ones have gone`}.</p>
      <Field label="Show">{(p) => <select {...p} value={kind} onChange={(e) => setKind(e.target.value as LogKind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Field>
      <ol className="log" tabIndex={0} aria-label="Log records, newest first">{log.map((l) => <li key={l.seq} data-log={l.kind}><time>{clock(l.at)}</time><span className="tag">{first(l.kind)}</span><span>{l.text}</span></li>)}</ol>{!log.length && <p className="hint">Nothing of this kind yet.</p>}</section>
    {erase && <Dialog title="Delete the log on this device?" onClose={() => setErase(false)}><p>All alerts and records on this device will be deleted. This cannot be undone. Records already on the server stay there.</p><button className="btn danger" onClick={() => { reporting.erase(); setErase(false); }}>Yes, delete</button></Dialog>}
  </Page>;
}
