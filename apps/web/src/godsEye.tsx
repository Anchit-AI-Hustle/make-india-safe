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
  DL3CAX4821: { plate: 'DL-3C-AX-4821', desc: 'Authorized Corridor ANPR Demo Trace (Outer Ring Rd -> DND Flyway)', nodeId: 'IND-DEL-01' },
  UP16BZ9042: { plate: 'UP-16-BZ-9042', desc: 'Authorized Corridor ANPR Demo Trace (Noida Sector 18 Arterial)', nodeId: 'IND-NOI-02' },
  MH02DN7711: { plate: 'MH-02-DN-7711', desc: 'Authorized Corridor ANPR Demo Trace (Bandra-Worli / BKC)', nodeId: 'IND-MUM-01' },
};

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

function TacticalMosaicCanvas({ idx, locked }: { idx: number; locked: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let raf = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      const t = reduced ? 0 : (now - t0) / 1000;
      const w = cv.width, h = cv.height;
      const clock = `${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST`;

      ctx.fillStyle = '#040a17';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#0d1b33';
      ctx.beginPath();
      ctx.moveTo(w * 0.34, 22);
      ctx.lineTo(w * 0.66, 22);
      ctx.lineTo(w * 0.96, h);
      ctx.lineTo(w * 0.04, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = locked ? 'rgba(56,189,248,0.58)' : 'rgba(148,163,184,0.32)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -(t * 30) % 14;
      for (const rx of [0.46, 0.54]) {
        ctx.beginPath();
        ctx.moveTo(w * rx, 22);
        ctx.lineTo(w * (rx + (rx - 0.5) * 2.6), h);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      for (let v = 0; v < 2; v++) {
        const ph = (t * (0.22 + v * 0.08) + idx * 0.37 + v * 0.41) % 1;
        const y = 32 + ph * (h - 50);
        const x = w * 0.5 + (v === 0 ? -0.14 : 0.14) * w * (0.3 + ph * 0.7);
        const bw = 14 + ph * 22, bh = 9 + ph * 13;
        ctx.strokeStyle = locked && v === 0 ? '#10b981' : '#38bdf8';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
        ctx.fillStyle = locked && v === 0 ? 'rgba(16,185,129,0.2)' : 'rgba(56,189,248,0.2)';
        ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '9px monospace';
        ctx.fillText(locked && v === 0 ? 'CORRIDOR LOCK' : `TRK-${idx + 1}${v + 1}`, x - bw / 2, y - bh / 2 - 4);
      }

      ctx.strokeStyle = locked ? 'rgba(16,185,129,0.75)' : 'rgba(56,189,248,0.42)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 20 + Math.sin(t * 3 + idx) * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = locked ? '#34d399' : '#7dd3fc';
      ctx.font = '9.5px monospace';
      ctx.fillText(`SIM HUD | ${clock}`, 8, h - 8);

      if (!reduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [idx, locked]);

  return <canvas ref={ref} width={320} height={120} aria-hidden="true" />;
}

export function GodsEyeConsole({
  cameras,
  target,
  onTargetChange,
  onOpenStreetView,
  externalStatus,
}: {
  cameras: Camera[];
  target: TargetLock;
  onTargetChange: (t: TargetLock) => void;
  onOpenStreetView?: (t: TargetLock) => void;
  externalStatus?: string;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('LOCKED (INDIA PRIMARY GRID)');
  const [handoffIdx, setHandoffIdx] = useState(0);
  const [anchor, setAnchor] = useState<{ lat: number; lon: number }>({ lat: target.lat, lon: target.lon });
  const skipAnchorSync = useRef(false);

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

  const acquire = async () => {
    const raw = query.trim();
    if (!raw) return;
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
    setStatus('ORBITAL SWEEP -> TRIANGULATING...');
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

  const lockNode = (n: CorridorNode, idx: number, openSv = false) => {
    skipAnchorSync.current = true;
    setHandoffIdx(idx);
    const next: TargetLock = { lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing };
    setStatus(openSv ? `360 LOCK -> ${n.id}` : `LOCKED: ${n.id} (${n.city}, ${n.country})`);
    onTargetChange(next);
    if (openSv) onOpenStreetView?.(next);
  };

  const handoffNext = () => {
    if (!nearest.length) return;
    const nextIdx = (handoffIdx + 1) % nearest.length;
    const n = nearest[nextIdx]!;
    skipAnchorSync.current = true;
    setHandoffIdx(nextIdx);
    setStatus(`HANDOFF (${nextIdx + 1}/${nearest.length}) -> ${n.id} (${n.city}, ${n.country})`);
    onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing });
  };

  const liveCount = cameras.filter((c) => c.active).length;

  return (
    <section className="card">
      <div className="row between">
        <div>
          <h2>God's Eye India-First &amp; Global Triangulation Console</h2>
          <p className="hint">
            12 India primary corridors + 7 world hubs{liveCount > 0 ? ` + ${liveCount} registered cameras` : ''}. Authorized corridors &amp; public Street View 360 only.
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
        <button type="button" className="btn" onClick={handoffNext}>Handoff Next Cam -&gt;</button>
      </form>

      <div className="row">
        {QUICK_HUBS.map((h) => (
          <button
            key={h.key}
            type="button"
            className="btn small"
            onClick={() => {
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
                <TacticalMosaicCanvas idx={idx} locked={active} />
                <div className="ge-hud-top">
                  <span className={`ge-pill${active ? ' locked' : ''}`}>{active ? 'ACTIVE LOCK' : `STANDBY CAM ${idx + 1}`}</span>
                  <span className="ge-pill">{n.id}</span>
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
        <span>Lawful command boundary: private devices are never accessed.</span>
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
    <section ref={cardRef} className="card">
      <div className="row between">
        <div>
          <h2>Real Street View 360: {target.label}</h2>
          <p className="hint">
            {target.lat.toFixed(5)}, {target.lon.toFixed(5)} | Heading {target.heading} deg | Click any road on the map or search any address to inspect streets and landmarks.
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
