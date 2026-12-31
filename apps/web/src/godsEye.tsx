import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyse } from '@mis/engine';
import { loadModels, openFile } from '@mis/engine/browser';
import { EVENT_TYPES, type EngineEvent } from '@mis/engine/contract';
import { AgentDrawerButton } from './agent.tsx';
import { api, ApiError, shrink, type Camera } from './api.ts';
import { Sev } from './ui.tsx';

export interface LiveCctvFeed {
  id: string;
  provider: 'tfl-london' | 'nyc-dot' | 'caltrans-la' | 'lta-singapore' | 'custom';
  city: string;
  country: string;
  name: string;
  lat: number;
  lon: number;
  imageUrl: string;
  videoUrl: string | null;
  updatedAt: string;
}

export interface CorridorNode {
  id: string;
  region: 'india' | 'global' | 'live' | 'cctv-live';
  city: string;
  country: string;
  name: string;
  lat: number;
  lon: number;
  bearing: number;
  auth: string;
  liveImageUrl?: string;
  liveVideoUrl?: string | null;
  provider?: string;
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
  { id: 'GLB-LON-01', region: 'global', city: 'London', country: 'UK', name: 'Westminster / Parliament Sq Corridor', lat: 51.5007, lon: -0.1246, bearing: 90, auth: 'TFL-LIVE-NETWORK' },
  { id: 'GLB-NYC-01', region: 'global', city: 'New York', country: 'USA', name: 'Midtown Broadway / Times Sq Arterial', lat: 40.7580, lon: -73.9855, bearing: 200, auth: 'NYCDOT-LIVE-NETWORK' },
  { id: 'GLB-LA-01', region: 'global', city: 'Los Angeles', country: 'USA', name: 'I-110 Downtown LA Corridor', lat: 34.0522, lon: -118.2437, bearing: 135, auth: 'CALTRANS-LIVE-NETWORK' },
  { id: 'GLB-SIN-01', region: 'global', city: 'Singapore', country: 'Singapore', name: 'Marina Bay / Esplanade Expressway', lat: 1.2834, lon: 103.8607, bearing: 120, auth: 'LTA-LIVE-NETWORK' },
  { id: 'GLB-TYO-01', region: 'global', city: 'Tokyo', country: 'Japan', name: 'Shibuya Scramble Crossing Hub', lat: 35.6595, lon: 139.7004, bearing: 40, auth: 'TMPD-CORRIDOR' },
  { id: 'GLB-DXB-01', region: 'global', city: 'Dubai', country: 'UAE', name: 'Sheikh Zayed Rd / Downtown Interchange', lat: 25.1972, lon: 55.2744, bearing: 230, auth: 'RTA-CORRIDOR' },
  { id: 'GLB-SYD-01', region: 'global', city: 'Sydney', country: 'Australia', name: 'Sydney Harbour Bridge South Pylon', lat: -33.8523, lon: 151.2108, bearing: 15, auth: 'TFNSW-CORRIDOR' },
];

const QUICK_HUBS = [
  { key: 'world', label: 'World Grid', lat: 20.0, lon: 42.0, zoom: 2, bearing: 0 },
  { key: 'india', label: 'India Primary', lat: 22.5937, lon: 78.9629, zoom: 5, bearing: 0 },
  { key: 'delhi', label: 'Delhi-NCR (GK2)', lat: 28.5417, lon: 77.2387, zoom: 18, bearing: 95 },
  { key: 'mumbai', label: 'Mumbai BKC', lat: 19.0653, lon: 72.8687, zoom: 18, bearing: 165 },
  { key: 'bengaluru', label: 'Bengaluru ORR', lat: 12.9177, lon: 77.6238, zoom: 18, bearing: 85 },
  { key: 'london', label: 'London (Live TfL)', lat: 51.5074, lon: -0.1278, zoom: 14, bearing: 90 },
  { key: 'nyc', label: 'New York (Live DOT)', lat: 40.7580, lon: -73.9855, zoom: 14, bearing: 200 },
  { key: 'la', label: 'Los Angeles (Live Caltrans)', lat: 34.0522, lon: -118.2437, zoom: 13, bearing: 135 },
  { key: 'singapore', label: 'Singapore (Live LTA)', lat: 1.3521, lon: 103.8198, zoom: 12, bearing: 120 },
  { key: 'dubai', label: 'Dubai', lat: 25.1972, lon: 55.2744, zoom: 18, bearing: 230 },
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

const CUSTOM_CAMS_KEY = 'mis_custom_live_cams_v1';
const REVERSE_CACHE = new Map<string, string>();

export function proxiedFrameUrl(rawUrl: string, tick = 0): string {
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('/')) return rawUrl;
  return `/api/v1/cctv/frame?url=${encodeURIComponent(rawUrl)}&t=${tick}`;
}

export function proxiedCustomFrameUrl(rawUrl: string, tick = 0): string {
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('/')) return rawUrl;
  return `/api/v1/cctv/custom-frame?url=${encodeURIComponent(rawUrl)}&t=${tick}`;
}

export function satelliteTileUrl(lat: number, lon: number, z = 18): string {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return `https://mt1.google.com/vt/lyrs=y&x=${x}&y=${y}&z=${z}`;
}

let cachedLive: { feeds: LiveCctvFeed[]; counts: Record<string, number>; fetchedAt: string } | null = null;

export function useLiveCctvNetwork() {
  const [data, setData] = useState(cachedLive ?? { feeds: [] as LiveCctvFeed[], counts: {} as Record<string, number>, fetchedAt: '' });
  const [loading, setLoading] = useState(!cachedLive);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/v1/cctv/live', { cache: 'no-store' });
      if (r.ok) {
        const json = (await r.json()) as { feeds: LiveCctvFeed[]; counts: Record<string, number>; fetchedAt: string };
        cachedLive = json;
        setData(json);
      }
    } catch { /* offline fallback */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!cachedLive) void refresh();
  }, [refresh]);

  return { ...data, loading, refresh };
}

function loadCustomFeeds(): LiveCctvFeed[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMS_KEY);
    if (raw) return JSON.parse(raw) as LiveCctvFeed[];
  } catch { /* ignore */ }
  return [];
}

function saveCustomFeeds(list: LiveCctvFeed[]) {
  try { localStorage.setItem(CUSTOM_CAMS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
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

async function sha256Blob(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildAnnotatedDataUrl(source: CanvasImageSource, w: number, h: number, caption: string, color: string): string {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h + 32;
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(source, 0, 0, w, h);
  ctx.fillStyle = '#030712';
  ctx.fillRect(0, h, w, 32);
  ctx.fillStyle = color;
  ctx.font = 'bold 12px monospace';
  ctx.fillText(caption, 10, h + 20);
  return cv.toDataURL('image/png');
}

export interface CapturedFrame {
  id: string;
  camId: string;
  camName: string;
  sourceKind: 'live-cctv' | 'satellite-tile' | 'local-webcam';
  lat: number;
  lon: number;
  capturedAt: string;
  sha256: string;
  rawDataUrl: string;
  annotatedDataUrl: string;
  rawBlob: Blob;
  aiEvents?: EngineEvent[];
  aiScanning?: boolean;
  aiError?: string;
  escalateMsg?: string;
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
  onLiveFeedsLoaded,
}: {
  cameras: Camera[];
  target: TargetLock;
  onTargetChange: (t: TargetLock) => void;
  onOpenStreetView?: (t: TargetLock) => void;
  externalStatus?: string;
  initialQuery?: string;
  onLiveFeedsLoaded?: (nodes: CorridorNode[]) => void;
}) {
  const liveNet = useLiveCctvNetwork();
  const [customFeeds, setCustomFeeds] = useState<LiveCctvFeed[]>(() => loadCustomFeeds());
  const [query, setQuery] = useState(initialQuery ?? '');
  const [status, setStatus] = useState('LOCKED (LIVE CCTV + INDIA GRID)');
  const [handoffIdx, setHandoffIdx] = useState(0);
  const [autoHandoff, setAutoHandoff] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [tick, setTick] = useState(0);
  const [videoModeId, setVideoModeId] = useState<string | null>(null);
  const [captures, setCaptures] = useState<CapturedFrame[]>([]);
  const [captureMsg, setCaptureMsg] = useState('');
  const [showAddCam, setShowAddCam] = useState(false);
  const [newCamName, setNewCamName] = useState('');
  const [newCamUrl, setNewCamUrl] = useState('');
  const [newCamLat, setNewCamLat] = useState(String(target.lat));
  const [newCamLon, setNewCamLon] = useState(String(target.lon));
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  const [anchor, setAnchor] = useState<{ lat: number; lon: number }>({ lat: target.lat, lon: target.lon });
  const skipAnchorSync = useRef(false);
  const initRan = useRef(false);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => setTick((x) => x + 1), 10_000);
    return () => clearInterval(id);
  }, [autoRefresh]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
    return () => {
      localStream?.getTracks().forEach((t) => t.stop());
    };
  }, [localStream]);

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

  const liveNodes = useMemo<CorridorNode[]>(() => [
    ...customFeeds.map((f): CorridorNode => ({
      id: f.id,
      region: 'cctv-live',
      city: f.city,
      country: f.country,
      name: f.name,
      lat: f.lat,
      lon: f.lon,
      bearing: 0,
      auth: 'AUTHORIZED CUSTOM FEED',
      liveImageUrl: f.imageUrl,
      liveVideoUrl: f.videoUrl,
      provider: 'custom',
    })),
    ...liveNet.feeds.map((f): CorridorNode => ({
      id: f.id,
      region: 'cctv-live',
      city: f.city,
      country: f.country,
      name: f.name,
      lat: f.lat,
      lon: f.lon,
      bearing: 0,
      auth: f.provider.toUpperCase(),
      liveImageUrl: f.imageUrl,
      liveVideoUrl: f.videoUrl,
      provider: f.provider,
    })),
  ], [customFeeds, liveNet.feeds]);

  useEffect(() => {
    onLiveFeedsLoaded?.(liveNodes);
  }, [liveNodes, onLiveFeedsLoaded]);

  const allNodes = useMemo<CorridorNode[]>(() => [
    ...liveNodes,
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
  ], [liveNodes, cameras]);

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
    onTargetChange({ lat: n.lat, lon: n.lon, zoom: 17, label: `${n.id} - ${n.name}`, heading: n.bearing });
  };

  useEffect(() => {
    if (!autoHandoff) return;
    const id = setInterval(() => handoffRef.current(), 4500);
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
      onTargetChange({ lat: byId.lat, lon: byId.lon, zoom: 18, label: `${byId.id} - ${byId.name}`, heading: byId.bearing });
      return;
    }
    const plateKey = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const demoPlate = DEMO_PLATES[plateKey];
    if (demoPlate) {
      const n = CORRIDOR_NODES.find((x) => x.id === demoPlate.nodeId) ?? CORRIDOR_NODES[0]!;
      setHandoffIdx(0);
      setAnchor({ lat: n.lat, lon: n.lon });
      setStatus(`CORRIDOR TRACE: ${demoPlate.plate}`);
      onTargetChange({ lat: n.lat, lon: n.lon, zoom: 18, label: `${demoPlate.plate} (${demoPlate.desc})`, heading: n.bearing });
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
    onTargetChange({ lat: hit.lat, lon: hit.lon, zoom: 18, label: shortName, heading: 0 });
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
    const next: TargetLock = { lat: n.lat, lon: n.lon, zoom: 18, label: `${n.id} - ${n.name}`, heading: n.bearing };
    setStatus(openSv ? `360 LOCK -> ${n.id}` : `LOCKED: ${n.id} (${n.city}, ${n.country})`);
    onTargetChange(next);
    if (openSv) onOpenStreetView?.(next);
  };

  const captureFromImage = async (n: CorridorNode) => {
    const isLive = Boolean(n.liveImageUrl);
    setCaptureMsg(`Capturing ${isLive ? 'live CCTV frame' : 'satellite tile'} from ${n.id}...`);
    try {
      const srcUrl = n.liveImageUrl
        ? (n.provider === 'custom' ? proxiedCustomFrameUrl(n.liveImageUrl, Date.now()) : proxiedFrameUrl(n.liveImageUrl, Date.now()))
        : satelliteTileUrl(n.lat, n.lon, 17);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((ok, no) => {
        img.onload = () => ok();
        img.onerror = () => no(new Error('Could not load frame for capture. Custom feeds require staff sign-in.'));
        img.src = srcUrl;
      });
      const w = Math.max(480, img.naturalWidth || 640);
      const h = Math.max(300, img.naturalHeight || 360);
      const rawCv = document.createElement('canvas');
      rawCv.width = w;
      rawCv.height = h;
      rawCv.getContext('2d')!.drawImage(img, 0, 0, w, h);
      const rawBlob = await new Promise<Blob>((ok, no) => rawCv.toBlob((b) => (b ? ok(b) : no(new Error('Blob failed'))), 'image/png'));
      const sha256 = await sha256Blob(rawBlob);
      const rawDataUrl = rawCv.toDataURL('image/png');
      const stamp = `${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST`;
      const annotatedDataUrl = buildAnnotatedDataUrl(
        rawCv,
        w,
        h,
        `MAKE INDIA SAFE | ${n.id} | ${n.lat.toFixed(5)}, ${n.lon.toFixed(5)} | ${stamp}`,
        '#38bdf8',
      );
      setCaptures((prev) => [{
        id: `${n.id}-${Date.now()}`,
        camId: n.id,
        camName: n.name,
        sourceKind: isLive ? 'live-cctv' : 'satellite-tile',
        lat: n.lat,
        lon: n.lon,
        capturedAt: stamp,
        sha256,
        rawDataUrl,
        annotatedDataUrl,
        rawBlob,
      }, ...prev.slice(0, 5)]);
      setCaptureMsg(`Captured raw unwatermarked ${isLive ? 'CCTV frame' : 'satellite tile'} from ${n.id} (SHA-256: ${sha256.slice(0, 16)}...)`);
    } catch (e) {
      setCaptureMsg(e instanceof Error ? e.message : 'Frame capture failed.');
    }
  };

  const captureLocalWebcam = async () => {
    const v = localVideoRef.current;
    if (!v || !v.videoWidth) return;
    const rawCv = document.createElement('canvas');
    rawCv.width = v.videoWidth;
    rawCv.height = v.videoHeight;
    rawCv.getContext('2d')!.drawImage(v, 0, 0, v.videoWidth, v.videoHeight);
    const rawBlob = await new Promise<Blob>((ok, no) => rawCv.toBlob((b) => (b ? ok(b) : no(new Error('Capture failed'))), 'image/png'));
    const sha256 = await sha256Blob(rawBlob);
    const stamp = `${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST`;
    const annotatedDataUrl = buildAnnotatedDataUrl(
      rawCv,
      v.videoWidth,
      v.videoHeight,
      `MAKE INDIA SAFE | LOCAL-CAM | ${target.lat.toFixed(5)}, ${target.lon.toFixed(5)} | ${stamp}`,
      '#34d399',
    );
    setCaptures((prev) => [{
      id: `LOCAL-${Date.now()}`,
      camId: 'LOCAL-WEBCAM',
      camName: `Local Operator Camera (${target.label})`,
      sourceKind: 'local-webcam',
      lat: target.lat,
      lon: target.lon,
      capturedAt: stamp,
      sha256,
      rawDataUrl: rawCv.toDataURL('image/png'),
      annotatedDataUrl,
      rawBlob,
    }, ...prev.slice(0, 5)]);
    setCaptureMsg(`Captured raw unwatermarked local camera frame (SHA-256: ${sha256.slice(0, 16)}...)`);
  };

  const runAiOnCapture = async (cap: CapturedFrame) => {
    setCaptures((prev) => prev.map((c) => (c.id === cap.id ? { ...c, aiScanning: true, aiError: undefined } : c)));
    try {
      const models = await loadModels(`${location.origin}/engine/v1/`, { audio: false });
      const file = new File([cap.rawBlob], `${cap.camId}.png`, { type: 'image/png' });
      const src = await openFile(file);
      try {
        const res = await analyse(src, models, { scene: { zones: [] }, audio: false, sampleFps: 2 });
        setCaptures((prev) => prev.map((c) => (c.id === cap.id ? { ...c, aiScanning: false, aiEvents: res.events } : c)));
      } finally {
        src.close();
      }
    } catch (e) {
      setCaptures((prev) => prev.map((c) => (c.id === cap.id ? { ...c, aiScanning: false, aiError: e instanceof Error ? e.message : 'AI scan failed.' } : c)));
    }
  };

  const escalateCapture = async (cap: CapturedFrame) => {
    const eventsToSend = cap.aiEvents && cap.aiEvents.length > 0
      ? cap.aiEvents.slice(0, 5).map((e) => ({
          type: e.type,
          confidence: e.confidence,
          startS: e.startS,
          endS: e.endS,
          bbox: e.bbox,
          explanation: e.explanation,
          evidenceTimeS: e.evidenceTimeS,
        }))
      : [{
          type: 'fire_smoke',
          confidence: 0.5,
          startS: 0,
          endS: 0,
          bbox: null,
          explanation: `Operator escalated ${cap.sourceKind} capture from ${cap.camId} (${cap.camName}) for human review.`,
          evidenceTimeS: 0,
        }];
    try {
      const r = await api.post<{ incidents: { id: string; ref: string }[] }>('/incidents/analysis', {
        place: `${cap.camId} - ${cap.camName}`,
        lat: cap.lat,
        lon: cap.lon,
        basis: `Authorized God's Eye operator escalation (${cap.sourceKind}, raw SHA-256 ${cap.sha256.slice(0, 16)})`,
        engine: {
          contract: 'mis.engine/v1',
          version: 'gods-eye-capture',
          models: ['dfine_s', 'dinov2_vits14'],
          sourceSha256: cap.sha256,
          sampleFps: 1,
        },
        events: eventsToSend,
      });
      const firstInc = r.incidents[0];
      if (firstInc) {
        const file = new File([cap.rawBlob], `${cap.camId}.png`, { type: 'image/png' });
        await api.picture(firstInc.id, await shrink(file, 960), `${cap.camId} raw frame (${cap.capturedAt})`).catch(() => {});
      }
      setCaptures((prev) => prev.map((c) => (c.id === cap.id ? { ...c, escalateMsg: `Escalated to Control Room: ${r.incidents.map((x) => x.ref).join(', ')}.` } : c)));
    } catch (e) {
      const msg = e instanceof ApiError && (e.status === 401 || e.status === 403)
        ? 'Sign in to Staff Control Room (/control) with operator privileges to escalate captures.'
        : (e instanceof Error ? e.message : 'Escalation failed.');
      setCaptures((prev) => prev.map((c) => (c.id === cap.id ? { ...c, escalateMsg: msg } : c)));
    }
  };

  const addCustomCam = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(newCamLat), lon = Number(newCamLon);
    if (!newCamName.trim() || !newCamUrl.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const item: LiveCctvFeed = {
      id: `IND-CUSTOM-${Math.floor(100 + Math.random() * 899)}`,
      provider: 'custom',
      city: 'Authorized Feed',
      country: 'India',
      name: newCamName.trim(),
      lat,
      lon,
      imageUrl: newCamUrl.trim(),
      videoUrl: null,
      updatedAt: new Date().toISOString(),
    };
    const next = [item, ...customFeeds];
    saveCustomFeeds(next);
    setCustomFeeds(next);
    setNewCamName(''); setNewCamUrl(''); setShowAddCam(false);
    setAnchor({ lat, lon });
    setStatus(`CONNECTED CUSTOM FEED: ${item.id}`);
    onTargetChange({ lat, lon, zoom: 18, label: `${item.id} - ${item.name}`, heading: 0 });
  };

  const startLocalWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      setLocalStream(stream);
      setCaptureMsg('Local operator camera is live. Click "Capture Local Frame" to snapshot & run AI scan.');
    } catch {
      setCaptureMsg('Could not access local camera. Check browser camera permission.');
    }
  };

  return (
    <section className="card">
      <div className="row between">
        <div>
          <h2>God's Eye Real-Time CCTV Network &amp; Global Triangulation</h2>
          <p className="hint">
            {liveNet.feeds.length} live public CCTV feeds (TfL London, NYC DOT, Caltrans LA, Singapore LTA) + 12 India map corridors{customFeeds.length ? ` + ${customFeeds.length} custom feeds` : ''}.
          </p>
        </div>
        <span className="tag st-resolved" role="status">{status}</span>
      </div>

      <div className="row between">
        <div className="row">
          <span className="tag st-resolved">{liveNet.loading ? 'Syncing live CCTV...' : `${liveNet.feeds.length} Live CCTV Feeds Online`}</span>
          <label className="check" style={{ fontSize: '.85rem' }}>
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            <span>Auto-refresh (10s)</span>
          </label>
        </div>
        <div className="row">
          <button type="button" className="btn small" onClick={() => { setTick((x) => x + 1); void liveNet.refresh(); }}>Refresh Live Feeds</button>
          <button type="button" className="btn small" onClick={() => setShowAddCam((v) => !v)}>
            {showAddCam ? 'Close Camera Connect' : '+ Connect Live Camera'}
          </button>
          {localStream
            ? <button type="button" className="btn small danger" onClick={() => { localStream.getTracks().forEach((t) => t.stop()); setLocalStream(null); }}>Stop Local Cam</button>
            : <button type="button" className="btn small" onClick={() => void startLocalWebcam()}>Use Device Camera</button>}
        </div>
      </div>

      {showAddCam && (
        <form className="card" onSubmit={addCustomCam}>
          <h3>Connect Authorized Indian ICCC / IP Camera Snapshot URL</h3>
          <p className="hint">Custom camera URLs are proxied server-side via /api/v1/cctv/custom-frame (requires Control Room staff sign-in; private IP ranges blocked).</p>
          <div className="row">
            <input style={{ flex: '1 1 12rem', width: 'auto' }} placeholder="Camera Name (e.g. Delhi Ring Rd Cam 04)" value={newCamName} onChange={(e) => setNewCamName(e.target.value)} required />
            <input style={{ flex: '2 1 16rem', width: 'auto' }} placeholder="HTTPS Live Snapshot JPEG / Image URL" value={newCamUrl} onChange={(e) => setNewCamUrl(e.target.value)} required />
            <input style={{ flex: '0 1 7rem', width: 'auto' }} placeholder="Lat" value={newCamLat} onChange={(e) => setNewCamLat(e.target.value)} required />
            <input style={{ flex: '0 1 7rem', width: 'auto' }} placeholder="Lon" value={newCamLon} onChange={(e) => setNewCamLon(e.target.value)} required />
            <button type="submit" className="btn primary">Add to God's Eye</button>
          </div>
        </form>
      )}

      {localStream && (
        <div className="card">
          <div className="row between">
            <strong>Local Operator Live Camera Feed (Real-Time)</strong>
            <button type="button" className="btn small primary" onClick={() => void captureLocalWebcam()}>Capture Local Frame</button>
          </div>
          <video ref={localVideoRef} autoPlay playsInline muted className="live" />
        </div>
      )}

      <form
        className="row"
        onSubmit={(e) => { e.preventDefault(); void acquire(); }}
      >
        <input
          style={{ flex: '1 1 15rem', width: 'auto' }}
          aria-label="Acquire any street, landmark, city worldwide, camera ID, coordinates, or demo plate"
          placeholder="Search any street, city (London, NYC, LA, Singapore, GK-2), Camera ID, or Demo Plate (DL-3C-AX-4821)"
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
          const isRealCctv = Boolean(n.liveImageUrl);
          const isMp4 = Boolean(n.liveVideoUrl && n.liveVideoUrl.endsWith('.mp4'));
          const showVideo = isMp4 && videoModeId === n.id;
          const imgSrc = n.liveImageUrl
            ? (n.provider === 'custom' ? proxiedCustomFrameUrl(n.liveImageUrl, tick) : proxiedFrameUrl(n.liveImageUrl, tick))
            : satelliteTileUrl(n.lat, n.lon, 17);
          return (
            <div key={n.id} className={`ge-cam${active ? ' active' : ''}`}>
              <div className="ge-hud">
                {showVideo ? (
                  <video
                    className="ge-sat-img"
                    src={proxiedFrameUrl(n.liveVideoUrl!, tick)}
                    autoPlay
                    loop
                    muted
                    playsInline
                    controls
                  />
                ) : (
                  <img
                    className="ge-sat-img"
                    src={imgSrc}
                    alt={`${isRealCctv ? 'Live CCTV feed' : 'Satellite aerial'} of ${n.name}`}
                    loading="lazy"
                    crossOrigin="anonymous"
                  />
                )}
                <div className="ge-hud-top">
                  <span className={`ge-pill${isRealCctv ? ' locked' : ''}`}>
                    {isRealCctv ? 'LIVE CCTV' : 'MAP CORRIDOR (SAT/360)'}
                  </span>
                  <span className="ge-pill">{n.id}</span>
                </div>
                <div className="ge-hud-bot">
                  <span className="ge-pill">{isRealCctv ? `${n.auth} | REAL-TIME` : `SAT HD | BRG ${n.bearing}`}</span>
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
                  <button type="button" className="btn small" onClick={() => void captureFromImage(n)}>
                    {isRealCctv ? 'Capture Frame' : 'Capture Satellite'}
                  </button>
                  {isMp4 && (
                    <button type="button" className="btn small" onClick={() => setVideoModeId(showVideo ? null : n.id)}>
                      {showVideo ? 'Live Photo' : 'Live Video'}
                    </button>
                  )}
                  <button type="button" className="btn small" onClick={() => lockNode(n, idx, true)}>360 View</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {captureMsg && <p className="note good" role="status">{captureMsg}</p>}

      {captures.length > 0 && (
        <section className="card">
          <div className="row between">
            <h3>Captured Imaging ({captures.length})</h3>
            <button type="button" className="btn small" onClick={() => setCaptures([])}>Clear Captures</button>
          </div>
          <div className="ge-grid">
            {captures.map((cap) => (
              <div key={cap.id} className="ge-cam">
                <img src={cap.rawDataUrl} alt={`Raw captured frame from ${cap.camName}`} style={{ width: '100%', display: 'block' }} />
                <div className="ge-cam-body">
                  <div className="row between">
                    <strong>{cap.camId}: {cap.camName}</strong>
                    <span className="tag">{cap.sourceKind === 'live-cctv' ? 'LIVE CCTV' : cap.sourceKind === 'local-webcam' ? 'LOCAL CAM' : 'SATELLITE TILE'}</span>
                  </div>
                  <small>{cap.capturedAt}</small>
                  <small>Raw SHA-256: <code>{cap.sha256.slice(0, 18)}...</code></small>
                  <div className="row">
                    <a className="btn small primary" href={cap.rawDataUrl} download={`${cap.camId}-raw-${Date.now()}.png`}>Download Raw PNG</a>
                    <a className="btn small" href={cap.annotatedDataUrl} download={`${cap.camId}-annotated-${Date.now()}.png`}>Download Annotated</a>
                    <button type="button" className="btn small" disabled={cap.aiScanning} onClick={() => void runAiOnCapture(cap)}>
                      {cap.aiScanning ? 'Scanning...' : 'Run AI Detection'}
                    </button>
                    <button type="button" className="btn small" onClick={() => void escalateCapture(cap)}>
                      Escalate to Control Room
                    </button>
                    <AgentDrawerButton
                      label="Ask Agent"
                      contextType="gods_eye"
                      snapshot={{
                        sourceName: `${cap.camId} (${cap.camName})`,
                        sha256: cap.sha256,
                        events: (cap.aiEvents ?? []).map((ev) => ({
                          type: ev.type,
                          label: ev.label,
                          confidence: ev.confidence,
                          startS: ev.startS,
                          endS: ev.endS,
                          explanation: ev.explanation,
                        })),
                      }}
                    />
                  </div>
                  {cap.aiError && <p className="note bad">{cap.aiError}</p>}
                  {cap.escalateMsg && <p className="note good" role="status">{cap.escalateMsg}</p>}
                  {cap.aiEvents && (
                    cap.aiEvents.length === 0
                      ? <small>AI scan (raw unwatermarked frame): no hazards above threshold.</small>
                      : <ul className="lines">
                          {cap.aiEvents.map((ev, i) => (
                            <li key={`${ev.type}-${i}`}>
                              <span className="row"><Sev of={EVENT_TYPES[ev.type].severity} /><strong>{ev.label}</strong></span>
                              <small>{Math.round(ev.confidence * 100)}%</small>
                            </li>
                          ))}
                        </ul>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="ge-foot">
        <span><strong>Active Target:</strong> {target.label} ({target.lat.toFixed(5)}, {target.lon.toFixed(5)})</span>
        <span>Live public DOT/ICCC CCTV networks + Esri/Google Satellite HD + Google Street View 360.</span>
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
  const [viewMode, setViewMode] = useState<'sv360' | 'sat21'>('sv360');
  const [address, setAddress] = useState('');

  useEffect(() => {
    const key = `${target.lat.toFixed(4)},${target.lon.toFixed(4)}`;
    const hit = REVERSE_CACHE.get(key);
    if (hit) {
      setAddress(hit);
      return;
    }
    let alive = true;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${target.lat}&lon=${target.lon}&zoom=18`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { display_name?: string } | null) => {
          if (alive && d?.display_name) {
            REVERSE_CACHE.set(key, d.display_name);
            setAddress(d.display_name);
          }
        })
        .catch(() => {});
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(timer);
      ac.abort();
    };
  }, [target.lat, target.lon]);

  const svSrc = `https://www.google.com/maps/embed?origin=mfe&pb=!6m7!1m6!2m2!1d${target.lat}!2d${target.lon}!3f${target.heading}!4f0!5f1`;
  const satSrc = `https://www.google.com/maps/embed?origin=mfe&pb=!1m4!2m1!1s${target.lat},${target.lon}!5e1!6i21`;
  const ext = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target.lat},${target.lon}&heading=${target.heading}`;

  return (
    <section ref={cardRef} className="card ge-sv-card">
      <div className="row between">
        <div>
          <h2>{viewMode === 'sv360' ? `Real Street View 360: ${target.label}` : `Ultra-HD Rooftop Satellite (z21): ${target.label}`}</h2>
          <p className="hint">
            {target.lat.toFixed(5)}, {target.lon.toFixed(5)} | Heading {target.heading} deg{address ? ` | ${address}` : ''}
          </p>
        </div>
        <div className="row">
          <div className="seg" role="group" aria-label="Optical detail mode">
            <button aria-pressed={viewMode === 'sv360'} onClick={() => setViewMode('sv360')}>Street View 360</button>
            <button aria-pressed={viewMode === 'sat21'} onClick={() => setViewMode('sat21')}>Rooftop z21</button>
          </div>
          {viewMode === 'sv360' && (
            <>
              <button type="button" className="btn small" onClick={() => onRotate((target.heading + 315) % 360)}>-45</button>
              <button type="button" className="btn small" onClick={() => onRotate(0)}>N</button>
              <button type="button" className="btn small" onClick={() => onRotate(90)}>East</button>
              <button type="button" className="btn small" onClick={() => onRotate(180)}>S</button>
              <button type="button" className="btn small" onClick={() => onRotate(270)}>W</button>
              <button type="button" className="btn small" onClick={() => onRotate((target.heading + 45) % 360)}>+45</button>
            </>
          )}
          <a className="btn small primary" href={ext} target="_blank" rel="noreferrer">Fullscreen 360</a>
        </div>
      </div>
      <iframe
        className="ge-sv"
        src={viewMode === 'sv360' ? svSrc : satSrc}
        title="Real Street View 360"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
    </section>
  );
}
