import { useEffect, useMemo, useRef, useState } from 'react';
import type { Camera } from './api.ts';

export interface CorridorNode {
  id: string;
  region: 'india' | 'global' | 'live';
  city: string;
  country: string;
  name: string;
  lat: number;
  lon: number;
  bearing: number;
  auth: string;
}

export const CORRIDOR_NODES: CorridorNode[] = [
  { id: 'IND-DEL-01', region: 'india', city: 'New Delhi', country: 'India', name: 'Outer Ring Rd / Greater Kailash-2 Flyover', lat: 28.5417, lon: 77.2387, bearing: 95, auth: 'DELHI-ICCC-2026-101' },
  { id: 'IND-DEL-02', region: 'india', city: 'New Delhi', country: 'India', name: 'Connaught Place Inner Circle Radial 4', lat: 28.6315, lon: 77.2167, bearing: 180, auth: 'DELHI-ICCC-2026-104' },
  { id: 'IND-DEL-03', region: 'india', city: 'New Delhi', country: 'India', name: 'India Gate C-Hexagon Arterial', lat: 28.6129, lon: 77.2295, bearing: 45, auth: 'DELHI-ICCC-2026-108' },
  { id: 'IND-NOI-01', region: 'india', city: 'Noida', country: 'India', name: 'DND Flyway Toll Plaza Gantry 04', lat: 28.5701, lon: 77.3112, bearing: 110, auth: 'UP-ICCC-2026-041' },
  { id: 'IND-NOI-02', region: 'india', city: 'Noida', country: 'India', name: 'Noida Sector 18 Metro Arterial', lat: 28.5708, lon: 77.3261, bearing: 260, auth: 'UP-ICCC-2026-042' },
  { id: 'IND-GGN-01', region: 'india', city: 'Gurugram', country: 'India', name: 'DLF Cyber City NH-48 Interchange', lat: 28.4949, lon: 77.0895, bearing: 215, auth: 'HR-GMDA-2026-019' },
  { id: 'IND-MUM-01', region: 'india', city: 'Mumbai', country: 'India', name: 'Bandra-Worli Sea Link / BKC Approach', lat: 19.0653, lon: 72.8687, bearing: 165, auth: 'MUM-CCTV-2026-312' },
  { id: 'IND-BLR-01', region: 'india', city: 'Bengaluru', country: 'India', name: 'Silk Board Flyover / ORR Junction', lat: 12.9177, lon: 77.6238, bearing: 85, auth: 'BTP-BLR-2026-205' },
  { id: 'IND-CHE-01', region: 'india', city: 'Chennai', country: 'India', name: 'Marina Beach Kamarajar Salai Cam 01', lat: 13.0500, lon: 80.2824, bearing: 10, auth: 'CHN-ICCC-2026-077' },
  { id: 'IND-HYD-01', region: 'india', city: 'Hyderabad', country: 'India', name: 'HITEC City Cyber Towers Arterial', lat: 17.4504, lon: 78.3810, bearing: 140, auth: 'HYD-TGCCC-2026-088' },
  { id: 'IND-KOL-01', region: 'india', city: 'Kolkata', country: 'India', name: 'Howrah Bridge East Approach', lat: 22.5851, lon: 88.3468, bearing: 270, auth: 'KOL-KP-2026-054' },
  { id: 'IND-ATT-01', region: 'india', city: 'Attari', country: 'India', name: 'Attari ICP Border Freight Gate North', lat: 31.6048, lon: 74.5732, bearing: 300, auth: 'LPAI-PB-2026-008' },
  { id: 'GLB-LON-01', region: 'global', city: 'London', country: 'UK', name: 'Westminster / Parliament Sq Corridor', lat: 51.5007, lon: -0.1246, bearing: 90, auth: 'TFL-DEMO-CORRIDOR' },
  { id: 'GLB-NYC-01', region: 'global', city: 'New York', country: 'USA', name: 'Midtown Broadway / Times Sq Arterial', lat: 40.7580, lon: -73.9855, bearing: 200, auth: 'NYCDOT-DEMO-CORRIDOR' },
  { id: 'GLB-TYO-01', region: 'global', city: 'Tokyo', country: 'Japan', name: 'Shibuya Scramble Crossing Hub', lat: 35.6595, lon: 139.7004, bearing: 40, auth: 'TMPD-DEMO-CORRIDOR' },
  { id: 'GLB-SIN-01', region: 'global', city: 'Singapore', country: 'Singapore', name: 'Marina Bay / Esplanade Expressway', lat: 1.2834, lon: 103.8607, bearing: 120, auth: 'LTA-DEMO-CORRIDOR' },
  { id: 'GLB-DXB-01', region: 'global', city: 'Dubai', country: 'UAE', name: 'Sheikh Zayed Rd / Downtown Interchange', lat: 25.1972, lon: 55.2744, bearing: 230, auth: 'RTA-DEMO-CORRIDOR' },
  { id: 'GLB-SYD-01', region: 'global', city: 'Sydney', country: 'Australia', name: 'Sydney Harbour Bridge South Pylon', lat: -33.8523, lon: 151.2108, bearing: 15, auth: 'TFNSW-DEMO-CORRIDOR' },
  { id: 'GLB-FRA-01', region: 'global', city: 'Frankfurt', country: 'Germany', name: 'Mainhattan / A5 Autobahn Corridor', lat: 50.1109, lon: 8.6821, bearing: 350, auth: 'HES-DEMO-CORRIDOR' },
];

const QUICK_HUBS = [
  { key: 'world', label: 'World Grid', lat: 20.0, lon: 42.0, zoom: 2, bearing: 0 },
  { key: 'india', label: 'India Primary', lat: 22.5937, lon: 78.9629, zoom: 5, bearing: 0 },
  { key: 'delhi', label: 'Delhi-NCR (GK2)', lat: 28.5417, lon: 77.2387, zoom: 18, bearing: 95 },
  { key: 'mumbai', label: 'Mumbai BKC', lat: 19.0653, lon: 72.8687, zoom: 18, bearing: 165 },
  { key: 'bengaluru', label: 'Bengaluru ORR', lat: 12.9177, lon: 77.6238, zoom: 18, bearing: 85 },
  { key: 'london', label: 'London', lat: 51.5007, lon: -0.1246, zoom: 18, bearing: 90 },
  { key: 'nyc', label: 'New York', lat: 40.7580, lon: -73.9855, zoom: 18, bearing: 200 },
  { key: 'tokyo', label: 'Tokyo', lat: 35.6595, lon: 139.7004, zoom: 18, bearing: 40 },
  { key: 'dubai', label: 'Dubai', lat: 25.1972, lon: 55.2744, zoom: 18, bearing: 230 },
  { key: 'singapore', label: 'Singapore', lat: 1.2834, lon: 103.8607, zoom: 18, bearing: 120 },
];

const SHORTHAND: [RegExp, string][] = [
  [/\bgk\s*-?\s*2\b|\bgk\s*ii\b/gi, 'Greater Kailash Part 2, New Delhi'],
  [/\bgk\s*-?\s*1\b|\bgk\s*i\b/gi, 'Greater Kailash Part 1, New Delhi'],
  [/\bcr\s*park\b/gi, 'Chittaranjan Park, New Delhi'],
  [/\bcp\b/gi, 'Connaught Place, New Delhi'],
  [/\bbkc\b/gi, 'Bandra Kurla Complex, Mumbai'],
  [/\bhsr\b/gi, 'HSR Layout, Bengaluru'],
  [/\bdlf\s*cyber\s*city\b/gi, 'DLF Cyber City, Gurugram'],
  [/\bsec(?:tor)?\.?\s*(\d+[a-z]?)\b/gi, 'Sector $1'],
];

const DEMO_PLATES: Record<string, { plate: string; desc: string; nodeId: string }> = {
  DL3CAX4821: { plate: 'DL-3C-AX-4821', desc: 'Authorized Corridor ANPR Trace (Outer Ring Rd -> DND Flyway)', nodeId: 'IND-DEL-01' },
  UP16BZ9042: { plate: 'UP-16-BZ-9042', desc: 'Authorized Corridor ANPR Trace (Noida Sector 18 Arterial)', nodeId: 'IND-NOI-02' },
  MH02DN7711: { plate: 'MH-02-DN-7711', desc: 'Authorized Corridor ANPR Trace (Bandra-Worli / BKC)', nodeId: 'IND-MUM-01' },
};

export function satelliteTileUrl(lat: number, lon: number, z = 17): string {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

export function expandIndiaQuery(raw: string): string {
  let q = raw.trim().replace(/\s+/g, ' ');
  for (const [re, rep] of SHORTHAND) q = q.replace(re, rep);
  return q.replace(/(New Delhi)(?:,\s*New Delhi)+/gi, 'New Delhi').trim();
}

function parseCoords(raw: string): { lat: number; lon: number } | null {
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
}

export async function geocodeUniversal(raw: string): Promise<{ lat: number; lon: number; name: string; scope: string } | null> {
  const coords = parseCoords(raw);
  if (coords) return { lat: coords.lat, lon: coords.lon, name: `${coords.lat}, ${coords.lon}`, scope: 'Coordinates' };
  const expanded = expandIndiaQuery(raw);
  try {
    const rIn = (await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(expanded)}`)).json()) as { lat: string; lon: string; display_name: string }[];
    if (rIn[0]) return { lat: +(+rIn[0].lat).toFixed(6), lon: +(+rIn[0].lon).toFixed(6), name: rIn[0].display_name, scope: 'India' };
  } catch { /* fall through */ }
  try {
    const rGlb = (await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(raw)}`)).json()) as { lat: string; lon: string; display_name: string }[];
    if (rGlb[0]) return { lat: +(+rGlb[0].lat).toFixed(6), lon: +(+rGlb[0].lon).toFixed(6), name: rGlb[0].display_name, scope: 'Global' };
  } catch { /* offline */ }
  return null;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface TargetLock {
  lat: number;
  lon: number;
  zoom: number;
  label: string;
  heading: number;
}

export function GodsEyeConsole({
  cameras,
  target,
  onTargetChange,
  onOpenStreetView,
  externalStatus,
  initialQuery,
}: {
  cameras: Camera[];
  target: TargetLock;
  onTargetChange: (t: TargetLock) => void;
  onOpenStreetView?: (t: TargetLock) => void;
  externalStatus?: string;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [status, setStatus] = useState('LOCKED (INDIA PRIMARY GRID)');
  const [handoffIdx, setHandoffIdx] = useState(0);
  const [autoHandoff, setAutoHandoff] = useState(false);
  const [anchor, setAnchor] = useState<{ lat: number; lon: number }>({ lat: target.lat, lon: target.lon });
  const skipAnchorSync = useRef(false);
  const initRan = useRef(false);

  useEffect(() => {
    if (skipAnchorSync.current) {
      skipAnchorSync.current = false;
      return;
    }
    setAnchor({ lat: target.lat, lon: target.lon });
    setHandoffIdx(0);
  }, [target.lat, target.lon]);

  useEffect(() => {
    if (externalStatus) setStatus(externalStatus);
  }, [externalStatus]);

  const allNodes = useMemo<CorridorNode[]>(() => [
    ...cameras.filter((c) => c.active).map((c): CorridorNode => ({
      id: `LIVE-${c.id.slice(0, 6).toUpperCase()}`,
      region: 'live',
      city: c.owner || 'Registered',
      country: 'India',
      name: c.name,
      lat: c.lat,
      lon: c.lon,
      bearing: 0,
      auth: c.online ? 'LIVE CONNECTED' : 'REGISTERED',
    })),
    ...CORRIDOR_NODES,
  ], [cameras]);

  const nearest = useMemo(() => allNodes
    .map((n) => ({ ...n, distKm: haversineKm(anchor.lat, anchor.lon, n.lat, n.lon) }))
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 3), [allNodes, anchor.lat, anchor.lon]);

  const handoffRef = useRef<() => void>(() => {});
  handoffRef.current = () => {
    if (!nearest.length) return;
    const nextIdx = (handoffIdx + 1) % nearest.length;
    const n = nearest[nextIdx]!;
    skipAnchorSync.current = true;
    setHandoffIdx(nextIdx);
    setStatus(`HANDOFF (${nextIdx + 1}/${nearest.length}) -> ${n.id} (${n.city}, ${n.country})`);
    onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing });
  };

  useEffect(() => {
    if (!autoHandoff) return;
    const id = setInterval(() => handoffRef.current(), 4000);
    return () => clearInterval(id);
  }, [autoHandoff]);

  const acquire = async (override?: string) => {
    const raw = (override ?? query).trim();
    if (!raw) return;
    setAutoHandoff(false);
    const byId = allNodes.find((n) => n.id.toLowerCase() === raw.toLowerCase() || n.name.toLowerCase().includes(raw.toLowerCase()));
    if (byId) {
      setHandoffIdx(0);
      setAnchor({ lat: byId.lat, lon: byId.lon });
      setStatus(`LOCKED: ${byId.id} (${byId.city}, ${byId.country})`);
      onTargetChange({ lat: byId.lat, lon: byId.lon, zoom: 19, label: `${byId.id} - ${byId.name}`, heading: byId.bearing });
      return;
    }
    const plateKey = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const demoPlate = DEMO_PLATES[plateKey];
    if (demoPlate) {
      const n = CORRIDOR_NODES.find((x) => x.id === demoPlate.nodeId) ?? CORRIDOR_NODES[0]!;
      setHandoffIdx(0);
      setAnchor({ lat: n.lat, lon: n.lon });
      setStatus(`CORRIDOR TRACE: ${demoPlate.plate}`);
      onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${demoPlate.plate} (${demoPlate.desc})`, heading: n.bearing });
      return;
    }
    setStatus('TRIANGULATING COORDINATES...');
    const hit = await geocodeUniversal(raw);
    if (!hit) {
      setStatus('Location not found. Try adding a city or country.');
      return;
    }
    setHandoffIdx(0);
    setAnchor({ lat: hit.lat, lon: hit.lon });
    const shortName = hit.name.split(',').slice(0, 2).join(', ');
    setStatus(`LOCKED (${hit.scope}): ${shortName}`);
    onTargetChange({ lat: hit.lat, lon: hit.lon, zoom: 19, label: shortName, heading: 0 });
  };

  useEffect(() => {
    if (initialQuery && !initRan.current) {
      initRan.current = true;
      void acquire(initialQuery);
    }
  }, [initialQuery]);

  const lockNode = (n: CorridorNode, idx: number, openSv = false) => {
    setAutoHandoff(false);
    skipAnchorSync.current = true;
    setHandoffIdx(idx);
    const next: TargetLock = { lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing };
    setStatus(openSv ? `360 LOCK -> ${n.id}` : `LOCKED: ${n.id} (${n.city}, ${n.country})`);
    onTargetChange(next);
    if (openSv) onOpenStreetView?.(next);
  };

  const liveCount = cameras.filter((c) => c.active).length;

  return (
    <section className="card">
      <div className="row between">
        <div>
          <h2>God's Eye India-First &amp; Global Triangulation Console</h2>
          <p className="hint">
            Real satellite aerials, FoV cones, 12 India corridors + 7 world hubs{liveCount > 0 ? ` + ${liveCount} registered cameras` : ''}, and embedded Real Street View 360.
          </p>
        </div>
        <span className="tag st-resolved" role="status">{status}</span>
      </div>

      <form
        className="row"
        onSubmit={(e) => { e.preventDefault(); void acquire(); }}
      >
        <input
          style={{ flex: '1 1 15rem', width: 'auto' }}
          aria-label="Acquire any street, landmark, city worldwide, camera ID, coordinates, or demo plate"
          placeholder="Search any street, city, lat,lon, Camera ID (IND-DEL-01), or Demo Plate (DL-3C-AX-4821)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="btn primary">Acquire &amp; Triangulate</button>
        <button type="button" className="btn" onClick={() => handoffRef.current()}>Handoff Next Cam -&gt;</button>
        <button
          type="button"
          className={`btn ${autoHandoff ? 'danger' : ''}`}
          onClick={() => setAutoHandoff((v) => !v)}
        >
          {autoHandoff ? 'Stop Auto-Handoff' : 'Auto-Handoff'}
        </button>
      </form>

      <div className="row">
        {QUICK_HUBS.map((h) => (
          <button
            key={h.key}
            type="button"
            className="btn small"
            onClick={() => {
              setAutoHandoff(false);
              setHandoffIdx(0);
              setAnchor({ lat: h.lat, lon: h.lon });
              setStatus(`JUMPED -> ${h.label.toUpperCase()}`);
              onTargetChange({ lat: h.lat, lon: h.lon, zoom: h.zoom, label: h.label, heading: h.bearing });
            }}
          >
            {h.label}
          </button>
        ))}
      </div>

      <div className="ge-grid">
        {nearest.map((n, idx) => {
          const active = idx === handoffIdx % Math.max(1, nearest.length);
          return (
            <div key={n.id} className={`ge-cam${active ? ' active' : ''}`}>
              <div className="ge-hud">
                <img
                  className="ge-sat-img"
                  src={satelliteTileUrl(n.lat, n.lon, 17)}
                  alt={`Satellite aerial of ${n.name}`}
                  loading="lazy"
                  crossOrigin="anonymous"
                />
                <div className="ge-reticle" aria-hidden="true" />
                <div className="ge-hud-top">
                  <span className={`ge-pill${active ? ' locked' : ''}`}>{active ? 'ACTIVE LOCK' : `CORRIDOR CAM ${idx + 1}`}</span>
                  <span className="ge-pill">{n.id}</span>
                </div>
                <div className="ge-hud-bot">
                  <span className="ge-pill">SAT HD | {n.lat.toFixed(4)}, {n.lon.toFixed(4)} | BRG {n.bearing}</span>
                </div>
              </div>
              <div className="ge-cam-body">
                <div className="row between">
                  <span className="ge-cam-title">{n.name}</span>
                  <small>{n.distKm.toFixed(1)} km</small>
                </div>
                <p className="hint">{n.city}, {n.country} | {n.auth}</p>
                <div className="row">
                  <button type="button" className="btn small primary" onClick={() => lockNode(n, idx, false)}>Lock &amp; Zoom</button>
                  <button type="button" className="btn small" onClick={() => lockNode(n, idx, true)}>360 View</button>
                  <a
                    className="btn small"
                    href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${n.lat},${n.lon}&heading=${n.bearing}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Full 360
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="ge-foot">
        <span><strong>Active Target:</strong> {target.label} ({target.lat.toFixed(5)}, {target.lon.toFixed(5)})</span>
        <span>Real Esri Satellite imagery + Google Street View 360. Private devices are never accessed.</span>
      </div>
    </section>
  );
}

export function StreetView360Card({
  target,
  onRotate,
  cardRef,
}: {
  target: TargetLock;
  onRotate: (heading: number) => void;
  cardRef?: React.RefObject<HTMLElement | null>;
}) {
  const src = `https://maps.google.com/maps?q=&layer=c&cbll=${target.lat},${target.lon}&cbp=12,${target.heading},0,0,0&output=svembed`;
  const ext = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target.lat},${target.lon}&heading=${target.heading}`;
  return (
    <section ref={cardRef} className="card ge-sv-card">
      <div className="row between">
        <div>
          <h2>Real Street View 360: {target.label}</h2>
          <p className="hint">
            {target.lat.toFixed(5)}, {target.lon.toFixed(5)} | Heading {target.heading} deg | Click any road on the map to inspect real streets, shops, and buildings.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn small" onClick={() => onRotate(0)}>North</button>
          <button type="button" className="btn small" onClick={() => onRotate(90)}>East</button>
          <button type="button" className="btn small" onClick={() => onRotate(180)}>South</button>
          <button type="button" className="btn small" onClick={() => onRotate(270)}>West</button>
          <a className="btn small primary" href={ext} target="_blank" rel="noreferrer">Open Fullscreen 360</a>
        </div>
      </div>
      <iframe
        className="ge-sv"
        src={src}
        title="Real Street View 360"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
    </section>
  );
}
