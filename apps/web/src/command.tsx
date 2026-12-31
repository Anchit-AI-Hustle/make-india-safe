import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, type Advisory, type Incident, type Me } from './api.ts';
import { CORRIDOR_NODES, proxiedFrameUrl, satelliteTileUrl, useLiveCctvNetwork } from './godsEye.tsx';
import { Empty, Page } from './ui.tsx';

type EnforcementAction = {
  id: string;
  incidentId: string;
  actionType: 'challan' | 'efir' | 'dispatch' | 'citizen_notice';
  legalSection: string;
  fineInr: number;
  referenceCode: string;
  sha256Certificate: string;
  unitAssigned: string | null;
  actorId: string;
  createdAt: number;
};
type OpsCase = Incident & { enforcementActions: EnforcementAction[] };
type ResponseUnit = { id: string; code: string; kind: string; zone: string; status: 'standby' | 'dispatched' | 'on_scene'; incidentId: string | null; incidentRef: string | null };
type PublicOps = { metrics: { openIncidents: number; responseUnits: number; availableUnits: number }; notices: Advisory[] };

function messageOf(error: unknown) {
  if (error instanceof ApiError && error.fields.length) {
    const field = error.fields[0]!;
    return `${error.message} Check ${field.field}: ${field.message}`;
  }
  return error instanceof Error ? error.message : 'The service could not complete this request.';
}

function downloadCertificate(action: EnforcementAction) {
  const blob = new Blob([JSON.stringify({
    certificateType: 'BSA Section 63 digital evidence certificate',
    incidentId: action.incidentId,
    referenceCode: action.referenceCode,
    actionType: action.actionType,
    legalSection: action.legalSection,
    fineInr: action.fineInr,
    unitAssigned: action.unitAssigned,
    actorId: action.actorId,
    createdAt: new Date(action.createdAt).toISOString(),
    sha256Certificate: action.sha256Certificate,
  }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${action.referenceCode}-certificate.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function CrimeOpsPage() {
  const [mode, setMode] = useState<'loading' | 'public' | 'staff' | 'denied'>('loading');
  const [publicOps, setPublicOps] = useState<PublicOps | null>(null);
  const [cases, setCases] = useState<OpsCase[]>([]);
  const [units, setUnits] = useState<ResponseUnit[]>([]);
  const [role, setRole] = useState<Me['user']['role'] | null>(null);
  const [sections, setSections] = useState<Record<string, string>>({});
  const [fines, setFines] = useState<Record<string, string>>({});
  const [unitChoices, setUnitChoices] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const session = await api.get<{ signedIn: boolean }>('/session');
      if (!session.signedIn) {
        setPublicOps(await api.get<PublicOps>('/public/ops'));
        setMode('public');
        return;
      }
      try {
        const [me, result, responseUnits] = await Promise.all([
          api.get<Me>('/me'),
          api.get<{ items: OpsCase[] }>('/ops/cases'),
          api.get<ResponseUnit[]>('/dispatch/units'),
        ]);
        setRole(me.user.role);
        setCases(result.items);
        setUnits(responseUnits);
        setMode('staff');
      } catch (e) {
        if ('status' in (e as object) && (e as { status: number }).status === 403) {
          setMode('denied');
          return;
        }
        throw e;
      }
    } catch (e) {
      setError(messageOf(e));
      setMode('public');
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const recordAction = async (item: OpsCase, actionType: EnforcementAction['actionType']) => {
    const legalSection = actionType === 'efir' ? 'BSA Section 63' : sections[item.id]?.trim();
    const fineInr = actionType === 'challan' ? Number(fines[item.id] ?? 0) : 0;
    const unit = actionType === 'dispatch' ? units.find((candidate) => candidate.id === unitChoices[item.id]) : undefined;
    if (!legalSection) { setError('Enter the legal section before recording this action.'); return; }
    if (actionType === 'challan' && (!Number.isInteger(fineInr) || fineInr < 0)) { setError('Enter a valid whole-number fine amount in rupees.'); return; }
    if (actionType === 'dispatch' && !unit) { setError('Select a response unit before dispatching.'); return; }
    setBusy(true);
    setError('');
    try {
      if (actionType === 'dispatch' && unit) {
        await api.post(`/dispatch/units/${unit.id}/status`, { status: 'dispatched', incidentId: item.id });
      }
      const payload: { actionType: EnforcementAction['actionType']; legalSection: string; fineInr: number; unitAssigned?: string } = {
        actionType,
        legalSection,
        fineInr,
      };
      if (unit) payload.unitAssigned = unit.code;
      await api.post(`/incidents/${item.id}/enforcement`, payload);
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (item: OpsCase) => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/incidents/${item.id}/verify`, {});
      await refresh();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const writable = role === 'admin' || role === 'supervisor' || role === 'operator';

  return (
    <Page title="Crime Ops & Enforcement" lead="Review incidents and record authorized actions. Every staff action is checked and recorded by the service.">
      {error && <p className="error" role="alert">{error}</p>}
      {mode === 'loading' && <p role="status">Loading operations status...</p>}
      {(mode === 'public' || mode === 'denied') && (
        <section className="card">
          <h2>Public operations status</h2>
          {publicOps ? (
            <div className="row" aria-label="Public operations metrics">
              <span>Active incidents: <strong>{publicOps.metrics.openIncidents}</strong></span>
              <span>Response units: <strong>{publicOps.metrics.responseUnits}</strong></span>
              <span>Available units: <strong>{publicOps.metrics.availableUnits}</strong></span>
            </div>
          ) : <p>Public operations status is not available right now.</p>}
          {publicOps?.notices.map((notice) => (
            <article key={notice.id} className="card">
              <strong>{notice.title}</strong><p>{notice.message}</p><small>{notice.area}</small>
            </article>
          ))}
          {mode === 'denied' ? <p>Your signed-in role cannot access enforcement controls.</p> : (
            <p><strong>Staff Sign-In Required for Enforcement &amp; Dispatch.</strong></p>
          )}
          <div className="row">
            <a className="btn primary" href="/control">Staff sign in</a>
            <a className="btn" href="tel:112">Call 112</a>
          </div>
        </section>
      )}
      {mode === 'staff' && (
        <>
          {!writable && <p className="hint">Audit-only access. Enforcement controls are restricted to authorized desk staff.</p>}
          <p className="hint">Records created here are internal operations records. They do not submit a challan to a government system, file an FIR, contact a citizen, or dispatch emergency services.</p>
          {cases.length === 0 ? <Empty title="No incidents are available in your organization." /> : cases.map((item) => {
            const verified = ['verified', 'assigned', 'acknowledged', 'on_scene'].includes(item.state);
            return (
              <article className="card" key={item.id}>
                <div className="row">
                  <h2>{item.ref} · {item.label}</h2>
                  <span className="pill">{item.state}</span>
                </div>
                <p>{item.summary || item.place || 'No incident description provided.'}</p>
                {!verified && writable && <button className="btn primary" disabled={busy} onClick={() => void verify(item)}>Verify incident</button>}
                {verified && writable && (
                  <div className="row">
                    <label>Legal section for recorded action
                      <input value={sections[item.id] ?? ''} onChange={(event) => setSections((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Enter applicable legal section" />
                    </label>
                    <label>Challan amount (INR)
                      <input type="number" min="0" step="1" value={fines[item.id] ?? ''} onChange={(event) => setFines((current) => ({ ...current, [item.id]: event.target.value }))} />
                    </label>
                    <button className="btn" disabled={busy} onClick={() => void recordAction(item, 'challan')}>Record e-Challan action</button>
                    <button className="btn" disabled={busy} onClick={() => void recordAction(item, 'efir')}>Record e-FIR evidence action</button>
                    <button className="btn" disabled={busy} onClick={() => void recordAction(item, 'citizen_notice')}>Record citizen notice</button>
                    <label>Response unit
                      <select value={unitChoices[item.id] ?? ''} onChange={(event) => setUnitChoices((current) => ({ ...current, [item.id]: event.target.value }))}>
                        <option value="">Select unit</option>
                        {units.filter((unit) => unit.status === 'standby').map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.kind} · {unit.zone}</option>)}
                      </select>
                    </label>
                    <button className="btn" disabled={busy} onClick={() => void recordAction(item, 'dispatch')}>Record unit dispatch</button>
                  </div>
                )}
                {item.enforcementActions.map((action) => (
                  <div className="row" key={action.id}>
                    <span>{action.actionType} · {action.referenceCode} · {action.legalSection}</span>
                    <button type="button" className="btn small" onClick={() => downloadCertificate(action)}>Download BSA Sec 63 certificate</button>
                  </div>
                ))}
              </article>
            );
          })}
        </>
      )}
    </Page>
  );
}

export function CctvWallPage() {
  const go = useNavigate();
  const liveNet = useLiveCctvNetwork();
  const [filter, setFilter] = useState('all');
  const [tick, setTick] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const liveItems = useMemo(() => liveNet.feeds.map((feed) => ({
    id: feed.id,
    name: feed.name,
    city: feed.city,
    country: feed.country,
    lat: feed.lat,
    lon: feed.lon,
    bearing: 0,
    auth: feed.provider.toUpperCase(),
    provider: feed.provider,
    region: 'global',
    liveImageUrl: feed.imageUrl,
    liveVideoUrl: feed.videoUrl,
  })), [liveNet.feeds]);
  const corridorItems = useMemo(() => CORRIDOR_NODES.map((node) => ({
    ...node,
    provider: node.region,
    liveImageUrl: undefined as string | undefined,
    liveVideoUrl: null as string | null,
  })), []);
  const list = useMemo(() => {
    if (filter === 'india') return corridorItems.filter((node) => node.region === 'india');
    if (filter === 'global') return corridorItems.filter((node) => node.region === 'global');
    if (filter === 'live') return liveItems;
    if (['tfl-london', 'nyc-dot', 'caltrans-la', 'lta-singapore'].includes(filter)) return liveItems.filter((node) => node.provider === filter);
    return [...liveItems.slice(0, 24), ...corridorItems];
  }, [filter, liveItems, corridorItems]);

  return (
    <Page
      title="Live CCTV Network & Corridor Wall"
      lead={`${liveItems.length} real-time public government CCTV feeds. India ICCC map corridors are static satellite/360 map anchors, not live cameras.`}
      actions={
        <div className="row">
          <button type="button" className="btn small" onClick={() => { setTick((value) => value + 1); void liveNet.refresh(); }}>Refresh Live Feeds</button>
          <div className="seg" role="group" aria-label="Filter cameras by network">
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
            <button aria-pressed={filter === 'live'} onClick={() => setFilter('live')}>Live CCTV ({liveItems.length})</button>
            <button aria-pressed={filter === 'india'} onClick={() => setFilter('india')}>India ICCC Map Corridors (12)</button>
            <button aria-pressed={filter === 'global'} onClick={() => setFilter('global')}>Global Map Anchors (7)</button>
          </div>
        </div>
      }
    >
      <div className="row" style={{ marginBottom: '1rem' }}>
        {(['tfl-london', 'nyc-dot', 'caltrans-la', 'lta-singapore'] as const).map((provider) => (
          <button key={provider} type="button" className={`btn small ${filter === provider ? 'primary' : ''}`} onClick={() => setFilter(provider)}>
            {provider === 'tfl-london' ? `London TfL (${liveNet.counts['tfl-london'] ?? 0})` : provider === 'nyc-dot' ? `NYC DOT (${liveNet.counts['nyc-dot'] ?? 0})` : provider === 'caltrans-la' ? `Caltrans LA (${liveNet.counts['caltrans-la'] ?? 0})` : `Singapore LTA (${liveNet.counts['lta-singapore'] ?? 0})`}
          </button>
        ))}
      </div>
      <div className="ge-grid">
        {list.map((node) => {
          const isLive = Boolean(node.liveImageUrl);
          const isMp4 = Boolean(node.liveVideoUrl && node.liveVideoUrl.endsWith('.mp4'));
          const showVideo = isMp4 && videoId === node.id;
          return (
            <div key={node.id} className="ge-cam">
              <div className="ge-hud">
                {showVideo ? (
                  <video className="ge-sat-img" src={proxiedFrameUrl(node.liveVideoUrl!, tick)} autoPlay loop muted playsInline controls />
                ) : (
                  <img
                    className="ge-sat-img"
                    src={isLive ? proxiedFrameUrl(node.liveImageUrl!, tick) : satelliteTileUrl(node.lat, node.lon, 17)}
                    alt={`${isLive ? 'Live CCTV feed' : 'Satellite map tile'} of ${node.name}`}
                    loading="lazy"
                    crossOrigin="anonymous"
                  />
                )}
                <div className="ge-hud-top">
                  <span className={`ge-pill${isLive ? ' locked' : ''}`}>{isLive ? 'LIVE CCTV' : node.region === 'india' ? 'MAP CORRIDOR (SAT/360)' : 'GLOBAL MAP ANCHOR'}</span>
                  <span className="ge-pill">{node.id}</span>
                </div>
                <div className="ge-hud-bot">
                  <span className="ge-pill">{isLive ? `${node.auth} | REAL-TIME FEED` : `SATELLITE MAP | BRG ${node.bearing} DEG`}</span>
                </div>
              </div>
              <div className="ge-cam-body">
                <span className="ge-cam-title">{node.name}</span>
                <p className="hint">{node.city}, {node.country} | {node.auth}</p>
                <div className="row">
                  <button type="button" className="btn small primary" onClick={() => go(`/gods-eye?lat=${node.lat}&lon=${node.lon}&label=${encodeURIComponent(`${node.id} - ${node.name}`)}`)}>Open map anchor in God's Eye</button>
                  {isMp4 && <button type="button" className="btn small" onClick={() => setVideoId(showVideo ? null : node.id)}>{showVideo ? 'Photo' : 'Live Video'}</button>}
                  <a className="btn small" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${node.lat},${node.lon}&heading=${node.bearing}`} target="_blank" rel="noreferrer">360 View</a>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Page>
  );
}
