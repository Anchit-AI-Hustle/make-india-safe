import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { AgentDrawerButton } from './agent.tsx';
import { api, shrink, type IncidentDetail, type Person } from './api.ts';
import { DESK, LEAD, useMe } from './control.tsx';
import { PinMap } from './map.tsx';
import { ago, Dialog, Empty, Field, Form, Loaded, ORIGIN, Page, Sev, St, TestTag, useLoad, when } from './ui.tsx';

const KIND: Record<string, string> = { created: 'Created', verified: 'Verified', dismissed: 'Dismissed', assigned: 'Assigned', acknowledged: 'Accepted', on_scene: 'Arrived', resolved: 'Resolved', reopened: 'Reopened', released: 'Needs a new responder', note: 'Note', evidence_added: 'Picture added', evidence_deleted: 'Picture deleted', escalated: 'Time limit passed', hold_on: 'Legal hold on', hold_off: 'Legal hold off' };

function Picture({ id, caption }: { id: string; caption: string }) {
  const [src, setSrc] = useState<string | null>(null), [bad, setBad] = useState<string | null>(null);
  useEffect(() => { let u = '', gone = false; api.blob(`/evidence/${id}`).then((b) => { if (gone) return; u = URL.createObjectURL(b); setSrc(u); }).catch((e) => setBad((e as Error).message)); return () => { gone = true; if (u) URL.revokeObjectURL(u); }; }, [id]);
  return bad ? <p className="note bad">{bad}</p> : src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={caption || 'Evidence picture'} /></a> : <p className="loading">Loading</p>;
}

export function IncidentPage() {
  const { id = '' } = useParams(), { me } = useMe(), d = useLoad(() => api.get<IncidentDetail>(`/incidents/${id}`), [id], 15_000), [ask, setAsk] = useState<string | null>(null);
  const can = (r: string[]) => r.includes(me.user.role), done = async () => { setAsk(null); await d.reload(); };
  return <Loaded of={d}>{(i) => {
    const mine = i.assignedTo === me.user.id, act = can(LEAD) || (me.user.role === 'responder' && mine), live = !['resolved', 'dismissed'].includes(i.state), go = (m: string) => async (f: Record<string, string>) => { await api.post(`/incidents/${i.id}/${m}`, { note: f['note'] ?? '', ...(f['severity'] ? { severity: f['severity'] } : {}), ...(f['responderId'] ? { responderId: f['responderId'] } : {}) }); await done(); };
    return <Page
      title={i.label}
      lead={<span className="row"><Sev of={i.severity} /><St of={i.state} />{!!i.synthetic && <TestTag />}{!!i.legalHold && <span className="tag">Legal hold</span>}<span>{i.ref}</span></span>}
      actions={
        <div className="row">
          <AgentDrawerButton
            label="Ask Agent (Chat / Talk / Call)"
            incidentId={i.id}
            incidentRef={i.ref}
            contextType="incident"
            canAttachNote={can(DESK)}
            onNoteAttached={() => void d.reload()}
          />
          <Link className="btn" to="/control/incidents">All incidents</Link>
        </div>
      }
    >
      {i.escalation > 0 && live && <p className="note bad">This has passed its time limit. Supervisors have been alerted.</p>}
      <div className="two wide"><div>
        <section className="card"><p className="big">{i.summary}</p><dl className="facts"><dt>Place</dt><dd>{i.place || 'Not given'}</dd><dt>Happened</dt><dd>{when(i.occurredAt)}</dd><dt>Source</dt><dd>{ORIGIN[i.origin]}{i.seen > 1 && `, seen ${i.seen} times`}</dd>{i.confidence !== null && <><dt>Model score</dt><dd>{Math.round(i.confidence * 100)} of 100. This is not the chance that it is real.</dd></>}<dt>Organisation</dt><dd>{i.organisation}</dd>{i.verifiedBy && <><dt>Verified by</dt><dd>{i.verifiedBy}</dd></>}{i.assignee && <><dt>Assigned to</dt><dd>{i.assignee}</dd></>}{i.contact && <><dt>Reporter</dt><dd>{i.contact}</dd></>}{i.dueAt && live && <><dt>Next step due</dt><dd>{when(i.dueAt)}</dd></>}{i.outcome && <><dt>Outcome</dt><dd>{i.outcome}</dd></>}</dl></section>
        {me.user.role !== 'auditor' && <section className="card actions"><h2>What next?</h2>
          {i.state === 'new' && can(DESK) && <><p>Look at the evidence. Did this happen?</p><div className="row"><button className="btn primary" onClick={() => setAsk('verify')}>Yes, verify it</button><button className="btn" onClick={() => setAsk('dismiss')}>No, dismiss it</button></div></>}
          {['verified', 'assigned', 'acknowledged'].includes(i.state) && can(DESK) && <button className={`btn ${i.state === 'verified' ? 'primary' : ''}`} onClick={() => setAsk('assign')}>{i.assignee ? 'Assign to someone else' : 'Assign a responder'}</button>}
          {i.state === 'assigned' && act && <button className="btn primary" onClick={() => void go('acknowledge')({}).catch(() => d.reload())}>Accept this work</button>}
          {['assigned', 'acknowledged'].includes(i.state) && act && <button className={`btn ${i.state === 'acknowledged' ? 'primary' : ''}`} onClick={() => void go('arrive')({}).catch(() => d.reload())}>I have arrived</button>}
          {['verified', 'assigned', 'acknowledged', 'on_scene'].includes(i.state) && act && <button className="btn" onClick={() => setAsk('resolve')}>Close as resolved</button>}
          {!live && can(LEAD) && <button className="btn" onClick={() => setAsk('reopen')}>Reopen</button>}
          {live && i.state !== 'new' && can(DESK) && !i.synthetic && !i.advisory && <button className="btn" onClick={() => setAsk('advisory')}>Draft a public notice</button>}
          {i.advisory && <p className="hint">A public notice is {i.advisory.published ? 'published' : 'drafted'}. {can(['admin', 'supervisor', 'operator']) && <Link to="/control/publish">Open it</Link>}</p>}
          <button className="btn" onClick={() => setAsk('note')}>Add a note</button>{can(LEAD) && <button className="btn" onClick={() => setAsk('hold')}>{i.legalHold ? 'End legal hold' : 'Put on legal hold'}</button>}
          <p className="hint">Accepting an assignment here does not call the emergency services. Call 112 when they are needed.</p></section>}
        <section className="card"><h2>Pictures</h2>{i.evidence.length ? <ul className="evidence">{i.evidence.map((e) => <li key={e.id}><Picture id={e.id} caption={e.caption} /><p>{e.caption || 'No caption'}</p><small>Added {when(e.createdAt)}. Fingerprint {e.sha256.slice(0, 12)}</small>{can(LEAD) && !i.legalHold && <button className="btn small" onClick={() => setAsk(`delete:${e.id}`)}>Delete</button>}</li>)}</ul> : <Empty title="No pictures yet" />}
          {me.user.role !== 'auditor' && <Form submit="Add picture" onSend={async (f, form) => { const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0]; if (!file) throw new Error('Choose a picture first.'); await api.picture(i.id, await shrink(file), f['caption'] ?? ''); form.reset(); await d.reload(); }}><Field label="Add a picture" hint="It is made smaller, and hidden details such as location are removed.">{(a) => <input {...a} name="file" type="file" accept="image/*" required />}</Field><Field label="Caption">{(a) => <input {...a} name="caption" maxLength={200} />}</Field></Form>}</section>
      </div><div>
        {i.lat !== null && i.lon !== null && <section className="card"><h2>Where</h2><PinMap pins={[{ id: i.id, lat: i.lat, lon: i.lon, tone: i.severity, title: i.label, text: i.place }]} label="Map of this incident" /><a href={`https://www.google.com/maps/dir/?api=1&destination=${i.lat},${i.lon}`} target="_blank" rel="noreferrer">Get directions</a></section>}
        <section className="card"><h2>History</h2><ol className="timeline">{i.timeline.map((t, n) => <li key={n}><strong>{KIND[t.kind] ?? t.kind}</strong>{t.note && <p>{t.note}</p>}<small>{t.actor ?? 'System'}, {when(t.at)}</small></li>)}</ol>{i.detection && <p className="hint">Engine {i.detection.engine}. {i.detection.models.join(', ')}. From {i.detection.startS.toFixed(1)} s to {i.detection.endS.toFixed(1)} s{i.detection.source ? ` of the video with fingerprint ${i.detection.source.slice(0, 12)}` : ''}.</p>}</section>
      </div></div>
      {ask === 'verify' && <Dialog title="Verify this incident" onClose={() => setAsk(null)}><Form submit="Verify" onSend={go('verify')}><Field label="Severity">{(a) => <select {...a} name="severity" defaultValue={i.severity}><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>}</Field><Field label="Note (optional)">{(a) => <textarea {...a} name="note" rows={2} maxLength={1000} />}</Field></Form></Dialog>}
      {ask && ['dismiss', 'resolve', 'reopen'].includes(ask) && <Dialog title={{ dismiss: 'Dismiss this incident', resolve: 'Close as resolved', reopen: 'Reopen this incident' }[ask]!} onClose={() => setAsk(null)}><Form submit={{ dismiss: 'Dismiss', resolve: 'Resolve', reopen: 'Reopen' }[ask]!} onSend={go(ask)}><Field label={ask === 'resolve' ? 'What was the outcome?' : 'Why?'}>{(a) => <textarea {...a} name="note" rows={3} minLength={3} maxLength={1000} required />}</Field></Form></Dialog>}
      {ask === 'assign' && <Assign orgId={i.orgId} onClose={() => setAsk(null)} onSend={go('assign')} />}
      {ask === 'note' && <Dialog title="Add a note" onClose={() => setAsk(null)}><Form submit="Save note" onSend={async (f) => { await api.post(`/incidents/${i.id}/notes`, { note: f['note'] }); await done(); }}><Field label="Note">{(a) => <textarea {...a} name="note" rows={3} maxLength={1000} required />}</Field></Form></Dialog>}
      {ask === 'hold' && <Dialog title={i.legalHold ? 'End legal hold' : 'Put on legal hold'} onClose={() => setAsk(null)}><p>{i.legalHold ? 'Normal deletion times will apply again.' : 'Nothing in this incident will be deleted while the hold is on.'}</p><Form submit={i.legalHold ? 'End hold' : 'Start hold'} onSend={async (f) => { await api.post(`/incidents/${i.id}/hold`, { on: !i.legalHold, note: f['note'] }); await done(); }}><Field label="Reason">{(a) => <input {...a} name="note" minLength={3} maxLength={300} required />}</Field></Form></Dialog>}
      {ask?.startsWith('delete:') && <Dialog title="Delete this picture" onClose={() => setAsk(null)}><p>It cannot be brought back. The deletion is recorded.</p><Form danger submit="Delete picture" onSend={async (f) => { await api.del(`/evidence/${ask.slice(7)}`, { reason: f['reason'] }); await done(); }}><Field label="Reason">{(a) => <input {...a} name="reason" minLength={3} maxLength={300} required />}</Field></Form></Dialog>}
      {ask === 'advisory' && <Dialog title="Draft a public notice" onClose={() => setAsk(null)}><p>An administrator must publish it before anyone outside can see it.</p><Form submit="Save draft" onSend={async (f) => { await api.post('/advisories', { incidentId: i.id, title: f['title'], message: f['message'], level: f['level'], area: f['area'], lat: i.lat, lon: i.lon, hours: Number(f['hours']) }); await done(); }}><AdvisoryFields area="" /></Form></Dialog>}
    </Page>;
  }}</Loaded>;
}
export const AdvisoryFields = ({ area }: { area: string }) => <><Field label="Title">{(a) => <input {...a} name="title" minLength={4} maxLength={120} required />}</Field><Field label="What should people do?" hint="Leave out names, vehicle numbers and anything that points to one person.">{(a) => <textarea {...a} name="message" rows={3} minLength={10} maxLength={1000} required />}</Field><Field label="Level">{(a) => <select {...a} name="level" defaultValue="caution"><option value="danger">Danger</option><option value="caution">Take care</option><option value="info">For information</option></select>}</Field><Field label="Area">{(a) => <input {...a} name="area" maxLength={160} defaultValue={area} required />}</Field><Field label="Show it for">{(a) => <select {...a} name="hours" defaultValue="24"><option value="6">6 hours</option><option value="24">1 day</option><option value="72">3 days</option><option value="168">1 week</option></select>}</Field></>;
function Assign({ orgId, onClose, onSend }: { orgId: string; onClose: () => void; onSend: (f: Record<string, string>) => Promise<unknown> }) {
  const p = useLoad(async () => (await api.get<Person[]>('/people')).filter((x) => x.role === 'responder' && x.orgId === orgId && x.active && !x.invited).sort((a, b) => b.onDuty - a.onDuty || a.openWork - b.openWork), [orgId]);
  return <Dialog title="Assign a responder" onClose={onClose}><Loaded of={p} empty={<Empty title="This organisation has no responders yet"><Link to="/control/people">Invite one</Link></Empty>}>{(r) => <Form submit="Assign" onSend={onSend}><Field label="Responder">{(a) => <select {...a} name="responderId">{r.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.onDuty ? 'on duty' : 'off duty'}, {x.openWork} open</option>)}</select>}</Field><Field label="Instructions (optional)">{(a) => <textarea {...a} name="note" rows={2} maxLength={1000} />}</Field></Form>}</Loaded></Dialog>;
}
export const lastSeen = (t: number | null) => (t ? ago(t) : 'never');
