import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AgentDrawerButton } from './agent.tsx';
import { api, ApiError, type Incident } from './api.ts';
import { CameraNote, CameraTile, DeviceCamera, useCameras } from './cameras.tsx';
import { PlaceCard } from './godsEye.tsx';
import { PLACES } from './places.ts';
import { Empty, Page, Sev, St, when } from './ui.tsx';

export interface EnforcementAction {
  id: string;
  incidentId: string;
  actionType: 'challan' | 'efir' | 'dispatch' | 'citizen_notice';
  legalSection: string;
  fineInr: number;
  plate: string;
  referenceCode: string;
  sha256Certificate: string;
  unitAssigned: string;
  notes: string;
  createdAt: number;
  actor: string | null;
}

export interface OpsCase extends Incident {
  actions: EnforcementAction[];
}

export interface PublicOpsSummary {
  connected?: boolean;
  openVerified: number;
  pendingReview: number;
  challans: number;
  efirs: number;
}

export function CrimeOpsPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [cases, setCases] = useState<OpsCase[]>([]);
  const [pubStats, setPubStats] = useState<PublicOpsSummary | null>(null);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const go = useNavigate();

  const load = async () => {
    setErr('');
    try {
      const s = await api.get<{ signedIn: boolean }>('/session');
      setSignedIn(s.signedIn);
      if (s.signedIn) {
        const res = await api.get<{ items: OpsCase[] }>('/ops/cases');
        setCases(res.items);
      } else {
        setPubStats(await api.get<PublicOpsSummary>('/public/ops'));
      }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setSignedIn(false);
        try { setPubStats(await api.get<PublicOpsSummary>('/public/ops')); } catch { /* ignore */ }
      } else {
        setErr(e instanceof Error ? e.message : 'Could not load Crime Ops data.');
      }
    }
  };

  useEffect(() => { void load(); }, []);

  const verifyIncident = async (c: OpsCase) => {
    setBusyId(c.id); setErr(''); setNotice('');
    try {
      await api.post(`/incidents/${c.id}/verify`, { note: 'Human verified in Crime Ops pipeline.' });
      setNotice(`Human verified ${c.ref}. Enforcement actions unlocked.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  const runEnforcement = async (
    c: OpsCase,
    actionType: EnforcementAction['actionType'],
    payload: { legalSection: string; fineInr: number; unitAssigned?: string; notes?: string },
  ) => {
    setBusyId(c.id); setErr(''); setNotice('');
    try {
      const res = await api.post<{ id: string; referenceCode: string; sha256Certificate: string }>(`/incidents/${c.id}/enforcement`, {
        actionType,
        legalSection: payload.legalSection,
        fineInr: payload.fineInr,
        unitAssigned: payload.unitAssigned ?? '',
        notes: payload.notes ?? '',
      });
      setNotice(`${res.referenceCode} recorded for ${c.ref} (BSA Sec 63 SHA-256: ${res.sha256Certificate.slice(0, 16)}...)`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Enforcement action blocked.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Page
      title="Crime Watch & Action Pipeline"
      lead="Check incidents and prepare draft challans and FIR notes. Drafts are kept here only. Nothing is sent to the police, the courts or any government system."
      actions={
        <div className="row">
          <button type="button" className="btn small" onClick={() => void load()}>Refresh</button>
          <Link className="btn small" to="/control/incidents">Control Room Queue</Link>
        </div>
      }
    >
      {notice && <p className="note good" role="status">{notice}</p>}
      {err && <p className="note bad" role="alert">{err}</p>}

      {signedIn === null ? (
        <p className="loading" role="status">Loading Crime Ops...</p>
      ) : !signedIn ? (
        <section className="card">
          <h2>Staff Sign-In Required for Enforcement &amp; Verification</h2>
          <p className="hint">
            To protect privacy and prevent unauthorized actions, Crime Ops verification, draft challans, FIR drafts and unit dispatches require an authenticated control-room account.
          </p>
          {pubStats?.connected === false && <p className="note" role="status">The control room server is not running on this site yet, so there are no counts to show.</p>}
          {pubStats && pubStats.connected !== false && (
            <dl className="figures">
              <div><dt>Verified active incidents</dt><dd>{pubStats.openVerified}</dd></div>
              <div><dt>Awaiting human review</dt><dd>{pubStats.pendingReview}</dd></div>
              <div><dt>Draft challans</dt><dd>{pubStats.challans}</dd></div>
              <div><dt>FIR drafts</dt><dd>{pubStats.efirs}</dd></div>
            </dl>
          )}
          <div className="row">
            <Link className="btn primary" to="/control">Staff Sign-In</Link>
            <Link className="btn" to="/report">Report a Danger</Link>
            <a className="btn call" href="tel:112">Call 112</a>
          </div>
        </section>
      ) : cases.length === 0 ? (
        <Empty title="No active Crime Ops cases yet">
          <p>Raise an incident from video analysis, an authorized camera, or a citizen report to process it here.</p>
          <Link className="btn primary" to="/control/analyse">Analyse Footage</Link>
        </Empty>
      ) : (
        <div className="cards">
          {cases.map((c) => {
            const verified = ['verified', 'assigned', 'acknowledged', 'on_scene', 'resolved'].includes(c.state);
            const challan = c.actions.find((a) => a.actionType === 'challan');
            const efir = c.actions.find((a) => a.actionType === 'efir');
            const dispatch = c.actions.find((a) => a.actionType === 'dispatch');
            const citizen = c.actions.find((a) => a.actionType === 'citizen_notice');
            const busy = busyId === c.id;
            return (
              <section key={c.id} className="card">
                <div className="row between">
                  <div className="row">
                    <Sev of={c.severity} />
                    <strong>{c.ref}</strong>
                  </div>
                  <St of={c.state} />
                </div>
                <h2><Link to={`/control/incidents/${c.id}`}>{c.label}</Link></h2>
                <p className="hint">{c.place || c.organisation} | {when(c.occurredAt)}</p>
                <p>{c.summary}</p>
                <dl className="facts">
                  <dt>Draft challan</dt><dd>{challan ? `${challan.referenceCode} (Rs ${challan.fineInr})` : 'None'}</dd>
                  <dt>FIR draft</dt><dd>{efir ? `${efir.referenceCode} (${efir.sha256Certificate.slice(0, 16)}...)` : 'None'}</dd>
                  <dt>Dispatched unit</dt><dd>{dispatch ? `${dispatch.unitAssigned} (${dispatch.referenceCode})` : 'None'}</dd>
                  <dt>Citizen notice</dt><dd>{citizen ? `Recorded (${citizen.referenceCode})` : 'Pending'}</dd>
                </dl>
                <div className="row">
                  {!verified && (
                    <button type="button" className="btn small primary" disabled={busy} onClick={() => void verifyIncident(c)}>
                      Verify Incident
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy}
                    onClick={() => void runEnforcement(c, 'challan', { legalSection: 'MV Act Sec 184 / 177', fineInr: c.severity === 'critical' ? 5000 : 1500 })}
                  >
                    Prepare draft challan
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy}
                    onClick={() => void runEnforcement(c, 'efir', { legalSection: 'BNS Sec 281 / BSA Sec 63 Digital Evidence', fineInr: 0 })}
                  >
                    Prepare FIR draft
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy}
                    onClick={() => void runEnforcement(c, 'dispatch', { legalSection: '112 ERSS Response', fineInr: 0, unitAssigned: c.severity === 'critical' ? 'PCR-112-ALPHA + AMB-108' : 'TRAFFIC-PATROL-07' })}
                  >
                    Log Dispatch
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy}
                    onClick={() => void runEnforcement(c, 'citizen_notice', { legalSection: 'Public Safety Advisory Delivery', fineInr: 0 })}
                  >
                    Log Citizen Notice
                  </button>
                  <AgentDrawerButton label="Ask Agent" incidentId={c.id} incidentRef={c.ref} contextType="incident" canAttachNote onNoteAttached={() => void load()} />
                  {c.lat !== null && c.lon !== null && (
                    <button type="button" className="btn small" onClick={() => go(`/gods-eye?lat=${c.lat}&lon=${c.lon}`)}>
                      God's Eye
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Page>
  );
}

export function CctvWallPage() {
  const cams = useCameras(), go = useNavigate(), online = cams.cameras.filter((c) => c.online).length;
  return <Page title="CCTV Wall" lead="Cameras that their owners have connected, the camera of the device you are using, and places to look at." actions={<button type="button" className="btn" onClick={() => void cams.check()}>Check again</button>}>
    <section className="card"><h2>Connected cameras</h2><CameraNote state={cams.state} count={cams.cameras.length} />
      {cams.cameras.length > 0 && <><p className="hint">{online} of {cams.cameras.length} connected now. Each shows a still picture about every ten seconds, not video.</p><div className="ge-grid">{cams.cameras.map((c) => <CameraTile key={c.id} cam={c} onShow={() => go(`/gods-eye?lat=${c.lat}&lon=${c.lon}`)} />)}</div></>}</section>
    <DeviceCamera me={cams.me} />
    <section className="card"><h2>Places to look at</h2><p className="hint">These are not cameras. Each opens a map and a 360 picture taken on an earlier day.</p><div className="ge-grid">{PLACES.map((p) => <PlaceCard key={p.id} place={p}><button type="button" className="btn small primary" onClick={() => go(`/gods-eye?place=${p.id}`)}>Open in God's Eye</button></PlaceCard>)}</div></section>
  </Page>;
}
