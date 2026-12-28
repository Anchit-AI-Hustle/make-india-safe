import { useState } from 'react';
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
  { key: 'world', label: 'World Grid', lat: 20.0, lon: 42.0, zoom: 2 },
  { key: 'india', label: 'India Primary', lat: 22.5937, lon: 78.9629, zoom: 5 },
  { key: 'delhi', label: 'Delhi-NCR (GK2)', lat: 28.5417, lon: 77.2387, zoom: 18 },
  { key: 'mumbai', label: 'Mumbai BKC', lat: 19.0653, lon: 72.8687, zoom: 18 },
  { key: 'bengaluru', label: 'Bengaluru ORR', lat: 12.9177, lon: 77.6238, zoom: 18 },
  { key: 'london', label: 'London', lat: 51.5007, lon: -0.1246, zoom: 18 },
  { key: 'nyc', label: 'New York', lat: 40.7580, lon: -73.9855, zoom: 18 },
  { key: 'tokyo', label: 'Tokyo', lat: 35.6595, lon: 139.7004, zoom: 18 },
  { key: 'dubai', label: 'Dubai', lat: 25.1972, lon: 55.2744, zoom: 18 },
  { key: 'singapore', label: 'Singapore', lat: 1.2834, lon: 103.8607, zoom: 18 },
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

export async function geocodeUniversal(raw: string): Promise<{ lat: number; lon: number; name: string; scope: string } | null> {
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
}: {
  cameras: Camera[];
  target: TargetLock;
  onTargetChange: (t: TargetLock) => void;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('LOCKED (INDIA PRIMARY GRID)');
  const [handoffIdx, setHandoffIdx] = useState(0);

  const allNodes: CorridorNode[] = [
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
  ];

  const nearest = allNodes
    .map((n) => ({ ...n, distKm: haversineKm(target.lat, target.lon, n.lat, n.lon) }))
    .sort((a, b) => a.distKm - b.distKm)
    .slice(0, 3);

  const acquire = async () => {
    const raw = query.trim();
    if (!raw) return;
    const byId = allNodes.find((n) => n.id.toLowerCase() === raw.toLowerCase() || n.name.toLowerCase().includes(raw.toLowerCase()));
    if (byId) {
      setHandoffIdx(0);
      setStatus(`LOCKED: ${byId.id} (${byId.city}, ${byId.country})`);
      onTargetChange({ lat: byId.lat, lon: byId.lon, zoom: 19, label: `${byId.id} - ${byId.name}`, heading: byId.bearing });
      return;
    }
    const plateKey = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const demoPlate = DEMO_PLATES[plateKey];
    if (demoPlate) {
      const n = CORRIDOR_NODES.find((x) => x.id === demoPlate.nodeId) ?? CORRIDOR_NODES[0]!;
      setHandoffIdx(0);
      setStatus(`CORRIDOR TRACE: ${demoPlate.plate}`);
      onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${demoPlate.plate} (${demoPlate.desc})`, heading: n.bearing });
      return;
    }
    setStatus('SCANNING INDIA & GLOBAL COORDINATES...');
    const hit = await geocodeUniversal(raw);
    if (!hit) {
      setStatus('Location not found. Try adding a city or country.');
      return;
    }
    setHandoffIdx(0);
    const shortName = hit.name.split(',').slice(0, 2).join(', ');
    setStatus(`LOCKED (${hit.scope}): ${shortName}`);
    onTargetChange({ lat: hit.lat, lon: hit.lon, zoom: 19, label: shortName, heading: 0 });
  };

  const handoffNext = () => {
    if (!nearest.length) return;
    const next = (handoffIdx + 1) % nearest.length;
    setHandoffIdx(next);
    const n = nearest[next]!;
    setStatus(`HANDOFF -> ${n.id} (${n.city}, ${n.country})`);
    onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing });
  };

  return (
    <section className="card" style={{ marginBottom: '1rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <div>
          <strong>God's Eye India-First &amp; Global Triangulation Console</strong>
          <p className="hint" style={{ margin: '0.2rem 0 0' }}>
            12 India primary corridors + 7 world hubs + {cameras.filter((c) => c.active).length} registered cameras. Lawful command mode: authorized corridors &amp; public Street View 360 only; private devices are never accessed.
          </p>
        </div>
        <span className="tag st-verified">{status}</span>
      </div>

      <form
        className="row"
        style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}
        onSubmit={(e) => { e.preventDefault(); void acquire(); }}
      >
        <input
          style={{ flex: 1, minWidth: '240px' }}
          aria-label="Acquire any street, landmark, city worldwide, camera ID, or demo plate"
          placeholder="Search any street, city worldwide, Camera ID (IND-DEL-01), or Demo Plate (DL-3C-AX-4821)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="btn primary">Acquire &amp; Triangulate</button>
        <button type="button" className="btn" onClick={handoffNext}>Handoff Next Cam -&gt;</button>
      </form>

      <div className="row" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.75rem' }}>
        {QUICK_HUBS.map((h) => (
          <button
            key={h.key}
            type="button"
            className="btn small"
            onClick={() => {
              setHandoffIdx(0);
              setStatus(`JUMPED -> ${h.label.toUpperCase()}`);
              onTargetChange({ lat: h.lat, lon: h.lon, zoom: h.zoom, label: h.label, heading: 0 });
            }}
          >
            {h.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
        {nearest.map((n, idx) => {
          const active = idx === handoffIdx % Math.max(1, nearest.length);
          return (
            <div key={n.id} style={{ border: active ? '2px solid currentColor' : '1px solid rgba(128,128,128,0.35)', borderRadius: '8px', padding: '0.6rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <strong>{n.id}</strong>
                <small>{n.distKm.toFixed(1)} km</small>
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>{n.name}</div>
              <p className="hint" style={{ margin: '0.2rem 0 0.5rem' }}>{n.city}, {n.country} | {n.auth}</p>
              <div className="row" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn small primary"
                  onClick={() => {
                    setHandoffIdx(idx);
                    setStatus(`LOCKED: ${n.id}`);
                    onTargetChange({ lat: n.lat, lon: n.lon, zoom: 19, label: `${n.id} - ${n.name}`, heading: n.bearing });
                  }}
                >
                  Lock &amp; Zoom
                </button>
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
          );
        })}
      </div>
    </section>
  );
}

export function StreetView360Card({
  target,
  onRotate,
}: {
  target: TargetLock;
  onRotate: (heading: number) => void;
}) {
  const src = `https://maps.google.com/maps?q=&layer=c&cbll=${target.lat},${target.lon}&cbp=12,${target.heading},0,0,0&output=svembed`;
  const ext = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target.lat},${target.lon}&heading=${target.heading}`;
  return (
    <section className="card" style={{ marginTop: '1rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
        <div>
          <strong>Real Street View 360: {target.label}</strong>
          <p className="hint" style={{ margin: '0.2rem 0 0' }}>
            {target.lat.toFixed(5)}, {target.lon.toFixed(5)} | Heading {target.heading} deg | Click any road on the map or search any address to inspect houses, shops, and streets.
          </p>
        </div>
        <div className="row" style={{ gap: '0.3rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn small" onClick={() => onRotate(0)}>North</button>
          <button type="button" className="btn small" onClick={() => onRotate(90)}>East</button>
          <button type="button" className="btn small" onClick={() => onRotate(180)}>South</button>
          <button type="button" className="btn small" onClick={() => onRotate(270)}>West</button>
          <a className="btn small primary" href={ext} target="_blank" rel="noreferrer">Open Fullscreen 360</a>
        </div>
      </div>
      <iframe
        src={src}
        title="Real Street View 360"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
        style={{ width: '100%', height: '380px', border: 0, borderRadius: '8px', display: 'block', background: '#0b1220' }}
      />
    </section>
  );
}
