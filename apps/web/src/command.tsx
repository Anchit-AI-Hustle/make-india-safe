import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { CORRIDOR_NODES, GodsEyeConsole, haversineKm, proxiedFrameUrl, satelliteTileUrl, StreetView360Card, useLiveCctvNetwork, type TargetLock } from './godsEye.tsx';
import { PinMap, type Pin } from './map.tsx';
import { Dialog, Mark, Page, Sev } from './ui.tsx';

export const CMD_MENU = [
  { to: '/command', label: 'Overview', code: 'CMD' },
  { to: '/command/gods-eye', label: "God's Eye", code: 'EYE' },
  { to: '/command/crime-ops', label: 'Crime Ops', code: 'OPS' },
  { to: '/command/cameras', label: 'CCTV Wall', code: 'CAM' },
  { to: '/command/crash-studio', label: 'Crash Studio', code: 'VID' },
  { to: '/command/sensors', label: 'X-Ray & Sensors', code: 'XRY' },
  { to: '/command/road-safety', label: 'Road Safety', code: 'SAF' },
  { to: '/command/dispatch', label: 'Dispatch & Defense', code: '112' },
] as const;

export interface CrimeCase {
  id: string;
  title: string;
  corridor: string;
  section: string;
  fineInr: number;
  severity: 'critical' | 'high' | 'medium' | 'low';
  plate: string;
  verified: boolean;
  challanId: string | null;
  efirHash: string | null;
  dispatchedUnit: string | null;
  citizenNotified: boolean;
  lat: number;
  lon: number;
}

const DEFAULT_CASES: CrimeCase[] = [
  {
    id: 'OPS-DEL-401',
    title: 'Wrong-way SUV speeding on flyover ramp',
    corridor: 'Outer Ring Rd / Greater Kailash-2, New Delhi',
    section: 'MV Act Sec 184 (Dangerous Driving)',
    fineInr: 5000,
    severity: 'critical',
    plate: 'DL-3C-AX-4821',
    verified: false,
    challanId: null,
    efirHash: null,
    dispatchedUnit: null,
    citizenNotified: false,
    lat: 28.5417,
    lon: 77.2387,
  },
  {
    id: 'OPS-NOI-402',
    title: 'Stalled goods carrier in fast lane without hazard triangle',
    corridor: 'DND Flyway Toll Plaza Gantry 04, Noida',
    section: 'MV Act Sec 122 / 177 (Obstruction)',
    fineInr: 1500,
    severity: 'high',
    plate: 'UP-16-BZ-9042',
    verified: true,
    challanId: 'ECH-2026-88412',
    efirHash: null,
    dispatchedUnit: 'PCR-NOIDA-04',
    citizenNotified: true,
    lat: 28.5701,
    lon: 77.3112,
  },
  {
    id: 'OPS-MUM-403',
    title: 'Two-wheeler triple riding without helmets at BKC merge',
    corridor: 'Bandra-Worli Sea Link / BKC Approach, Mumbai',
    section: 'MV Act Sec 128 / 129 / 194D',
    fineInr: 2000,
    severity: 'medium',
    plate: 'MH-02-DN-7711',
    verified: false,
    challanId: null,
    efirHash: null,
    dispatchedUnit: null,
    citizenNotified: false,
    lat: 19.0653,
    lon: 72.8687,
  },
  {
    id: 'OPS-BLR-404',
    title: 'Chain-snatching suspect vehicle flagged on ORR corridor',
    corridor: 'Silk Board Flyover / ORR Junction, Bengaluru',
    section: 'BNS Sec 304 / BSA Sec 63 Digital Evidence',
    fineInr: 0,
    severity: 'critical',
    plate: 'KA-01-MJ-3319',
    verified: false,
    challanId: null,
    efirHash: null,
    dispatchedUnit: null,
    citizenNotified: false,
    lat: 12.9177,
    lon: 77.6238,
  },
];

const CASES_KEY = 'mis_cmd_crime_cases_v1';

export function loadCases(): CrimeCase[] {
  try {
    const raw = localStorage.getItem(CASES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CrimeCase[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch { /* ignore storage errors */ }
  return DEFAULT_CASES;
}

export function saveCases(cases: CrimeCase[]) {
  try { localStorage.setItem(CASES_KEY, JSON.stringify(cases)); } catch { /* ignore */ }
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function CommandLayout() {
  const [more, setMore] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }));
  const at = useLocation();

  useEffect(() => { setMore(false); }, [at.pathname]);
  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })), 1000);
    return () => clearInterval(t);
  }, []);

  const link = (m: (typeof CMD_MENU)[number]) => (
    <NavLink key={m.to} to={m.to} end={m.to === '/command'}>
      <span className="cmd-code">{m.code}</span> {m.label}
    </NavLink>
  );

  return (
    <div className="desk">
      <a className="skip" href="#main">Skip to the main content</a>
      <header className="top">
        <Link to="/command" className="brand">
          <Mark />
          <span>Make India Safe<small>National Command Centre</small></span>
        </Link>
        <div className="row">
          <span className="tag st-resolved">{clock} IST</span>
          <Link className="btn small" to="/">Citizen Site</Link>
          <a className="btn small call" href="tel:112">Call 112</a>
        </div>
      </header>
      <div className="shell">
        <nav className="rail" aria-label="National Command Centre">
          {CMD_MENU.map(link)}
          <Link to="/control">Staff Control Room</Link>
        </nav>
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      <nav className="tabs" aria-label="Command Centre short menu">
        {CMD_MENU.slice(0, 4).map((m) => (
          <NavLink key={m.to} to={m.to} end={m.to === '/command'}>{m.label.split(' ')[0]}</NavLink>
        ))}
        <button aria-expanded={more} onClick={() => setMore(true)}>More</button>
      </nav>
      {more && (
        <Dialog title="Command Centre Modules" onClose={() => setMore(false)}>
          <nav className="menu" aria-label="All command modules">
            {CMD_MENU.map(link)}
            <Link to="/">Citizen Site</Link>
            <Link to="/control">Staff Control Room</Link>
          </nav>
        </Dialog>
      )}
    </div>
  );
}

export function CommandOverviewPage() {
  const cases = useMemo(() => loadCases(), []);
  const verifiedCount = cases.filter((c) => c.verified).length;
  const challanCount = cases.filter((c) => c.challanId).length;
  const indiaCount = CORRIDOR_NODES.filter((n) => n.region === 'india').length;
  const globalCount = CORRIDOR_NODES.filter((n) => n.region === 'global').length;

  return (
    <Page
      title="National Command Overview"
      lead="India-first situational awareness, God's Eye triangulation, Crime Ops pipeline, 19-camera CCTV wall, Crash Studio, X-Ray screening, and 112 dispatch."
    >
      <p className="note warn">
        <strong>Hardware adapter boundary:</strong> NHAI/Smart City RTSP, DICOS X-Ray, LWIR Thermal, and ETD adapters are in interactive simulation mode until authorized credentials are connected. Enforcement is always human-gated. In an emergency, dial <a href="tel:112">112</a>.
      </p>

      <dl className="figures">
        <div><dt>India primary corridors</dt><dd><Link to="/command/gods-eye">{indiaCount}</Link></dd></div>
        <div><dt>Global partner hubs</dt><dd><Link to="/command/cameras">{globalCount}</Link></dd></div>
        <div className={cases.length - verifiedCount > 0 ? 'hot' : ''}><dt>Pending human verification</dt><dd><Link to="/command/crime-ops">{cases.length - verifiedCount}</Link></dd></div>
        <div><dt>e-Challans issued</dt><dd><Link to="/command/crime-ops">{challanCount}</Link></dd></div>
      </dl>

      <div className="cards">
        <section className="card">
          <h2>God's Eye Map &amp; Street View 360</h2>
          <p className="hint">Search any street worldwide, India shorthand (GK-2, BKC, CP), coordinates, Camera ID, or demo plate with 3-cam HUD handoff and embedded 360 Street View.</p>
          <Link className="btn primary" to="/command/gods-eye">Open God's Eye</Link>
        </section>
        <section className="card">
          <h2>Crime Watch &amp; Action Pipeline</h2>
          <p className="hint">Human-gated verification, MV Act e-Challan issuance, BSA Sec 63 SHA-256 e-FIR case packets, PCR dispatch, and citizen delivery notices.</p>
          <Link className="btn primary" to="/command/crime-ops">Open Crime Ops</Link>
        </section>
        <section className="card">
          <h2>19-Camera Live CCTV Wall</h2>
          <p className="hint">Monitor 12 Indian ICCC corridors and 7 international hubs with live tactical HUD telemetry and instant Street View 360 lock.</p>
          <Link className="btn primary" to="/command/cameras">Open CCTV Wall</Link>
        </section>
        <section className="card">
          <h2>Crash Studio &amp; Video Analysis</h2>
          <p className="hint">Run real on-device AI detection (D-FINE + DINOv2) on local video/image clips or simulate highway stopping distance and impact severity.</p>
          <Link className="btn primary" to="/command/crash-studio">Open Crash Studio</Link>
        </section>
        <section className="card">
          <h2>X-Ray, Thermal &amp; Sensors</h2>
          <p className="hint">Inspect DICOS cargo X-Ray material overlays, LWIR thermal bays (Kherki Daula, Ghazipur, Samruddhi, Attari), and Article 21 privacy limits.</p>
          <Link className="btn primary" to="/command/sensors">Open X-Ray Console</Link>
        </section>
        <section className="card">
          <h2>Road Safety &amp; Greyspots</h2>
          <p className="hint">Review Samruddhi Mahamarg ITMS, Project iRASTE Nagpur, NHAI dashcam defect analytics, and inspect highway blackspots in 360.</p>
          <Link className="btn primary" to="/command/road-safety">Open Road Safety</Link>
        </section>
      </div>
    </Page>
  );
}

export function CommandGodsEyePage() {
  const loc = useLocation();
  const q = new URLSearchParams(loc.search);
  const initLat = Number(q.get('lat')) || 28.5417;
  const initLon = Number(q.get('lon')) || 77.2387;
  const initLabel = q.get('label') || 'Outer Ring Rd / Greater Kailash-2, New Delhi';
  const initLocked = Boolean(q.get('lat') && q.get('lon'));

  const [target, setTarget] = useState<TargetLock>({ lat: initLat, lon: initLon, zoom: initLocked ? 18 : 5, label: initLabel, heading: 95 });
  const [hasLocked, setHasLocked] = useState(initLocked);
  const [mapStatus, setMapStatus] = useState<string | undefined>(initLocked ? `LOCKED: ${initLabel}` : undefined);
  const svRef = useRef<HTMLElement>(null);

  const pins = useMemo<Pin[]>(() => CORRIDOR_NODES.map((n): Pin => ({
    id: n.id, lat: n.lat, lon: n.lon, tone: n.region === 'india' ? 'camera' : 'info',
    title: `${n.id}: ${n.name}`, text: `${n.city}, ${n.country} (${n.auth})`, size: 6, bearing: n.bearing,
  })), []);

  const nearbyPeers = useMemo(() => CORRIDOR_NODES
    .map((n) => ({ lat: n.lat, lon: n.lon, dist: haversineKm(target.lat, target.lon, n.lat, n.lon) }))
    .filter((p) => p.dist <= 50 && p.dist > 0.02)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3)
    .map(({ lat, lon }) => ({ lat, lon })), [target.lat, target.lon]);

  return (
    <Page title="God's Eye Map" lead="India-first & Global corridor triangulation, real Satellite HD aerials, FoV cones, zoom 2-22 maps, and side-by-side Real Street View 360.">
      <GodsEyeConsole
        cameras={[]}
        target={target}
        externalStatus={mapStatus}
        onTargetChange={(t) => { setTarget(t); setHasLocked(true); }}
        onOpenStreetView={() => svRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
      />
      <div className="ge-split">
        <PinMap
          pins={pins}
          tall
          keepIndiaView
          focus={hasLocked ? { lat: target.lat, lon: target.lon, zoom: target.zoom, label: target.label, peers: nearbyPeers } : null}
          onPick={(p) => {
            setTarget((prev) => ({ ...prev, lat: p.lat, lon: p.lon, zoom: 19, label: `Clicked Street (${p.lat.toFixed(4)}, ${p.lon.toFixed(4)})` }));
            setMapStatus(`LOCKED (MAP CLICK): ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`);
            setHasLocked(true);
          }}
          onOpen={(id) => {
            const n = CORRIDOR_NODES.find((z) => z.id === id);
            if (n) {
              setTarget({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing });
              setMapStatus(`LOCKED: ${n.id} (${n.city}, ${n.country})`);
              setHasLocked(true);
            }
          }}
          label="National Command Gods Eye corridor map"
        />
        <StreetView360Card cardRef={svRef} target={target} onRotate={(h) => setTarget((prev) => ({ ...prev, heading: h }))} />
      </div>
      <ul className="legend"><li><i className="dot camera" />India Corridor + FoV Cone</li><li><i className="dot info" />Global Hub + FoV Cone</li></ul>
    </Page>
  );
}

export function CrimeOpsPage() {
  const [cases, setCases] = useState<CrimeCase[]>(() => loadCases());
  const [notice, setNotice] = useState('');
  const go = useNavigate();

  const updateCase = (id: string, fn: (c: CrimeCase) => CrimeCase) => {
    setCases((prev) => {
      const next = prev.map((c) => (c.id === id ? fn(c) : c));
      saveCases(next);
      return next;
    });
  };

  const issueChallan = (c: CrimeCase) => {
    if (!c.verified) { setNotice(`Verify ${c.id} first. Automated enforcement without human verification is blocked (HTTP 409 policy).`); return; }
    const cid = `ECH-2026-${Math.floor(10000 + Math.random() * 89999)}`;
    updateCase(c.id, (x) => ({ ...x, challanId: cid }));
    setNotice(`Issued MV Act e-Challan ${cid} for ${c.plate} (Rs ${c.fineInr || 1000}).`);
  };

  const fileEfir = async (c: CrimeCase) => {
    if (!c.verified) { setNotice(`Verify ${c.id} before generating a BSA Sec 63 digital evidence certificate.`); return; }
    const hash = await sha256Hex(`${c.id}|${c.plate}|${c.section}|${new Date().toISOString()}`);
    updateCase(c.id, (x) => ({ ...x, efirHash: hash }));
    setNotice(`Generated BSA Sec 63 e-FIR evidence digest for ${c.id}: ${hash.slice(0, 16)}...`);
  };

  const dispatchHelp = (c: CrimeCase) => {
    if (!c.verified) { setNotice(`Human verification is required before dispatching emergency units for ${c.id}.`); return; }
    const unit = c.severity === 'critical' ? 'PCR-112-ALPHA + AMB-108' : 'TRAFFIC-PATROL-07';
    updateCase(c.id, (x) => ({ ...x, dispatchedUnit: unit }));
    setNotice(`Dispatched ${unit} to ${c.corridor}.`);
  };

  const resetDemo = () => {
    saveCases(DEFAULT_CASES);
    setCases(DEFAULT_CASES);
    setNotice('Reset Crime Ops queue to default corridor cases.');
  };

  return (
    <Page
      title="Crime Watch & Action Pipeline"
      lead="Human-gated verification, MV Act e-Challans, BSA Sec 63 SHA-256 e-FIR evidence packets, PCR dispatch, and citizen delivery."
      actions={<button type="button" className="btn small" onClick={resetDemo}>Reset queue</button>}
    >
      {notice && <p className="note good" role="status">{notice}</p>}

      <div className="cards">
        {cases.map((c) => (
          <section key={c.id} className="card">
            <div className="row between">
              <div className="row">
                <Sev of={c.severity} />
                <strong>{c.id}</strong>
              </div>
              <span className={`tag ${c.verified ? 'st-resolved' : 'st-new'}`}>
                {c.verified ? 'Human Verified' : 'Awaiting Verification'}
              </span>
            </div>
            <h2>{c.title}</h2>
            <p className="hint">{c.corridor}</p>
            <dl className="facts">
              <dt>Vehicle / ANPR</dt><dd><code>{c.plate}</code></dd>
              <dt>Legal section</dt><dd>{c.section}</dd>
              <dt>e-Challan</dt><dd>{c.challanId ? `${c.challanId} (Rs ${c.fineInr || 1000})` : 'Not issued'}</dd>
              <dt>BSA Sec 63 e-FIR</dt><dd>{c.efirHash ? <code>{c.efirHash.slice(0, 20)}...</code> : 'Not filed'}</dd>
              <dt>Dispatched unit</dt><dd>{c.dispatchedUnit ?? 'None'}</dd>
              <dt>Citizen delivery</dt><dd>{c.citizenNotified ? 'Delivered' : 'Pending'}</dd>
            </dl>
            <div className="row">
              {!c.verified && (
                <button type="button" className="btn small primary" onClick={() => { updateCase(c.id, (x) => ({ ...x, verified: true })); setNotice(`Human verified ${c.id}. Enforcement actions unlocked.`); }}>
                  Verify Incident
                </button>
              )}
              <button type="button" className="btn small" onClick={() => issueChallan(c)}>Issue e-Challan</button>
              <button type="button" className="btn small" onClick={() => void fileEfir(c)}>File BSA Sec 63 e-FIR</button>
              <button type="button" className="btn small" onClick={() => dispatchHelp(c)}>Dispatch 112 Help</button>
              <button type="button" className="btn small" onClick={() => { updateCase(c.id, (x) => ({ ...x, citizenNotified: true })); setNotice(`Sent citizen safety delivery notice for ${c.id}.`); }}>
                Notify Citizen
              </button>
              <button type="button" className="btn small" onClick={() => go(`/gods-eye?lat=${c.lat}&lon=${c.lon}&label=${encodeURIComponent(c.corridor)}`)}>
                Inspect in God's Eye
              </button>
            </div>
          </section>
        ))}
      </div>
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
      lead={`${liveItems.length} real-time public government CCTV feeds (TfL London, NYC DOT, Caltrans LA, Singapore LTA) + 12 Indian ICCC corridors + 7 global hubs.`}
      actions={
        <div className="row">
          <button type="button" className="btn small" onClick={() => { setTick((t) => t + 1); void liveNet.refresh(); }}>Refresh Live Feeds</button>
          <div className="seg" role="group" aria-label="Filter cameras by network">
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
            <button aria-pressed={filter === 'live'} onClick={() => setFilter('live')}>Live CCTV ({liveItems.length})</button>
            <button aria-pressed={filter === 'india'} onClick={() => setFilter('india')}>India (12)</button>
            <button aria-pressed={filter === 'global'} onClick={() => setFilter('global')}>Global (7)</button>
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
                    alt={`${isLive ? 'Live CCTV feed' : 'Satellite aerial'} of ${n.name}`}
                    loading="lazy"
                    crossOrigin="anonymous"
                  />
                )}
                <div className="ge-hud-top">
                  <span className={`ge-pill${isLive || n.region === 'india' ? ' locked' : ''}`}>
                    {isLive ? 'LIVE CCTV' : n.region === 'india' ? 'INDIA ICCC' : 'GLOBAL HUB'}
                  </span>
                  <span className="ge-pill">{n.id}</span>
                </div>
                <div className="ge-hud-bot">
                  <span className="ge-pill">{isLive ? `${n.auth} | REAL-TIME` : `SAT HD | BRG ${n.bearing} DEG`}</span>
                </div>
              </div>
              <div className="ge-cam-body">
                <span className="ge-cam-title">{n.name}</span>
                <p className="hint">{n.city}, {n.country} | {n.auth}</p>
                <div className="row">
                  <button
                    type="button"
                    className="btn small primary"
                    onClick={() => go(`/gods-eye?lat=${n.lat}&lon=${n.lon}&label=${encodeURIComponent(`${n.id} - ${n.name}`)}`)}
                  >
                    Lock in God's Eye
                  </button>
                  {isMp4 && (
                    <button type="button" className="btn small" onClick={() => setVideoId(showVid ? null : n.id)}>
                      {showVid ? 'Photo' : 'Live Video'}
                    </button>
                  )}
                  <a
                    className="btn small"
                    href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${n.lat},${n.lon}&heading=${n.bearing}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    360 View
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Page>
  );
}
