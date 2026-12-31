import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AgentDrawerButton } from './agent.tsx';
import { api, ApiError, type Incident } from './api.ts';
import { CORRIDOR_NODES, proxiedFrameUrl, satelliteTileUrl, useLiveCctvNetwork } from './godsEye.tsx';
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
      lead="Database-backed, human-gated verification, MV Act e-Challans, BSA Sec 63 SHA-256 e-FIR certificates, and audit-logged dispatch."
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
            To protect privacy and prevent unauthorized actions, Crime Ops verification, MV Act e-Challans, BSA Sec 63 e-FIR certificates, and unit dispatches require an authenticated control-room account.
          </p>
          {pubStats && (
            <dl className="figures">
              <div><dt>Verified active incidents</dt><dd>{pubStats.openVerified}</dd></div>
              <div><dt>Awaiting human review</dt><dd>{pubStats.pendingReview}</dd></div>
              <div><dt>e-Challans recorded</dt><dd>{pubStats.challans}</dd></div>
              <div><dt>BSA Sec 63 e-FIRs filed</dt><dd>{pubStats.efirs}</dd></div>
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
                  <dt>e-Challan</dt><dd>{challan ? `${challan.referenceCode} (Rs ${challan.fineInr})` : 'Not issued'}</dd>
                  <dt>BSA Sec 63 e-FIR</dt><dd>{efir ? `${efir.referenceCode} (${efir.sha256Certificate.slice(0, 16)}...)` : 'Not filed'}</dd>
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
                    Issue e-Challan
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    disabled={busy}
                    onClick={() => void runEnforcement(c, 'efir', { legalSection: 'BNS Sec 281 / BSA Sec 63 Digital Evidence', fineInr: 0 })}
                  >
                    File BSA Sec 63 e-FIR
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
                    <button type="button" className="btn small" onClick={() => go(`/gods-eye?lat=${c.lat}&lon=${c.lon}&label=${encodeURIComponent(c.place || c.ref)}`)}>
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
  const [filter, setFilter] = useState<'all' | 'live' | 'india' | 'global' | 'tfl-london' | 'nyc-dot' | 'caltrans-la' | 'lta-singapore'>('all');
  const [tick, setTick] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const liveNet = useLiveCctvNetwork();
  const go = useNavigate();

  const liveItems = useMemo(() => liveNet.feeds.map((f) => ({
    id: f.id,
    region: 'live' as const,
    provider: f.provider,
    city: f.city,
    country: f.country,
    name: f.name,
    lat: f.lat,
    lon: f.lon,
    bearing: 0,
    auth: f.provider.toUpperCase(),
    liveImageUrl: f.imageUrl,
    liveVideoUrl: f.videoUrl,
  })), [liveNet.feeds]);

  const corridorItems = useMemo(() => CORRIDOR_NODES.map((n) => ({
    ...n,
    provider: n.region,
    liveImageUrl: undefined as string | undefined,
    liveVideoUrl: null as string | null,
  })), []);

  const list = useMemo(() => {
    if (filter === 'india') return corridorItems.filter((n) => n.region === 'india');
    if (filter === 'global') return corridorItems.filter((n) => n.region === 'global');
    if (filter === 'live') return liveItems;
    if (['tfl-london', 'nyc-dot', 'caltrans-la', 'lta-singapore'].includes(filter)) {
      return liveItems.filter((n) => n.provider === filter);
    }
    return [...liveItems.slice(0, 24), ...corridorItems];
  }, [filter, liveItems, corridorItems]);

  return (
    <Page
      title="Live CCTV Network & Corridor Wall"
      lead={`${liveItems.length} live public government CCTV streams (TfL London, NYC DOT, Caltrans LA, Singapore LTA) plus 12 Indian ICCC map corridors and 7 global map hubs.`}
      actions={
        <div className="row">
          <button type="button" className="btn small" onClick={() => { setTick((t) => t + 1); void liveNet.refresh(); }}>Refresh Live Feeds</button>
          <div className="seg" role="group" aria-label="Filter cameras by network">
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
            <button aria-pressed={filter === 'live'} onClick={() => setFilter('live')}>Live CCTV ({liveItems.length})</button>
            <button aria-pressed={filter === 'india'} onClick={() => setFilter('india')}>India Corridors (12)</button>
            <button aria-pressed={filter === 'global'} onClick={() => setFilter('global')}>Global Hubs (7)</button>
          </div>
        </div>
      }
    >
      <div className="row" style={{ marginBottom: '1rem' }}>
        {(['tfl-london', 'nyc-dot', 'caltrans-la', 'lta-singapore'] as const).map((p) => (
          <button key={p} type="button" className={`btn small ${filter === p ? 'primary' : ''}`} onClick={() => setFilter(p)}>
            {p === 'tfl-london' ? `London TfL (${liveNet.counts['tfl-london'] ?? 0})` : p === 'nyc-dot' ? `NYC DOT (${liveNet.counts['nyc-dot'] ?? 0})` : p === 'caltrans-la' ? `Caltrans LA (${liveNet.counts['caltrans-la'] ?? 0})` : `Singapore LTA (${liveNet.counts['lta-singapore'] ?? 0})`}
          </button>
        ))}
      </div>

      <div className="ge-grid">
        {list.map((n) => {
          const isLive = Boolean(n.liveImageUrl);
          const isMp4 = Boolean(n.liveVideoUrl && n.liveVideoUrl.endsWith('.mp4'));
          const showVid = isMp4 && videoId === n.id;
          return (
            <div key={n.id} className="ge-cam">
              <div className="ge-hud">
                {showVid ? (
                  <video className="ge-sat-img" src={proxiedFrameUrl(n.liveVideoUrl!, tick)} autoPlay loop muted playsInline controls />
                ) : (
                  <img
                    className="ge-sat-img"
                    src={isLive ? proxiedFrameUrl(n.liveImageUrl!, tick) : satelliteTileUrl(n.lat, n.lon, 17)}
                    alt={`${isLive ? 'Live CCTV feed' : 'Satellite map anchor'} of ${n.name}`}
                    loading="lazy"
                    crossOrigin="anonymous"
                  />
                )}
                <div className="ge-hud-top">
                  <span className={`ge-pill${isLive ? ' locked' : ''}`}>{isLive ? 'LIVE CCTV' : 'MAP CORRIDOR (SAT/360)'}</span>
                  <span className="ge-pill">{n.id}</span>
                </div>
              </div>
              <div className="ge-cam-body">
                <span className="ge-cam-title">{n.name}</span>
                <p className="hint">{n.city}, {n.country} | {n.auth}</p>
                <div className="row">
                  <button type="button" className="btn small primary" onClick={() => go(`/gods-eye?lat=${n.lat}&lon=${n.lon}&label=${encodeURIComponent(`${n.id} - ${n.name}`)}`)}>
                    Open in God's Eye
                  </button>
                  {isMp4 && (
                    <button type="button" className="btn small" onClick={() => setVideoId(showVid ? null : n.id)}>
                      {showVid ? 'Live Photo' : 'Live Video'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Page>
  );
}
