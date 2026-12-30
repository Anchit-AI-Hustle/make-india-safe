import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { geocodeUniversal } from './godsEye.tsx';

export interface Pin { id: string; lat: number; lon: number; tone: 'critical' | 'high' | 'medium' | 'low' | 'info' | 'camera' | 'off'; title: string; text?: string; size?: number; bearing?: number }
export interface MapFocus { lat: number; lon: number; zoom?: number; label?: string; peers?: { lat: number; lon: number }[] }
const INDIA: L.LatLngBoundsLiteral = [[7.5, 68.2], [35.6, 97.3]];

function fovCone(lat: number, lon: number, bearing: number, distKm = 0.32, halfAngle = 28): L.LatLngTuple[] {
  const rad = Math.PI / 180;
  const pt = (deg: number): L.LatLngTuple => {
    const a = deg * rad;
    const dLat = (distKm / 111.32) * Math.cos(a);
    const dLon = (distKm / (111.32 * Math.max(0.2, Math.cos(lat * rad)))) * Math.sin(a);
    return [lat + dLat, lon + dLon];
  };
  return [[lat, lon], pt(bearing - halfAngle), pt(bearing), pt(bearing + halfAngle)];
}

/** Every pin is also listed as text by the page that shows the map, so nothing depends on seeing it. */
export function PinMap({
  pins,
  onOpen,
  picked,
  onPick,
  focus,
  label,
  tall,
  keepIndiaView,
}: {
  pins: Pin[];
  onOpen?: (id: string) => void;
  picked?: { lat: number; lon: number } | null;
  onPick?: (p: { lat: number; lon: number }) => void;
  focus?: MapFocus | null;
  label: string;
  tall?: boolean;
  keepIndiaView?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null), lockLayer = useRef<L.LayerGroup | null>(null), fitted = useRef(''), pick = useRef(onPick), open = useRef(onOpen);
  pick.current = onPick;
  open.current = onOpen;
  const [tilesDown, setTilesDown] = useState(false);
  const [noInvert, setNoInvert] = useState(false);

  useEffect(() => {
    const m = L.map(box.current!, { minZoom: 2, maxZoom: 22, zoomSnap: 0.5, scrollWheelZoom: true, worldCopyJump: true }).fitBounds(INDIA);
    m.attributionControl.setPrefix(false);
    L.control.scale({ imperial: false }).addTo(m);
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 22, crossOrigin: 'anonymous', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 22, crossOrigin: 'anonymous', attribution: 'Tiles &copy; Esri' });
    const voyager = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxNativeZoom: 20, maxZoom: 22, subdomains: 'abcd', crossOrigin: 'anonymous', attribution: '&copy; OpenStreetMap &copy; CARTO' });
    const dark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxNativeZoom: 20, maxZoom: 22, subdomains: 'abcd', crossOrigin: 'anonymous', attribution: '&copy; OpenStreetMap &copy; CARTO' });
    L.control.layers({ 'Streets, Houses & Shops (OSM 2-22)': osm, 'Satellite HD (Esri 2-22)': sat, 'HD Landmarks (CARTO 2-22)': voyager, 'Tactical Dark (CARTO 2-22)': dark }, undefined, { position: 'topright' }).addTo(m);
    m.on('baselayerchange', (e) => setNoInvert(e.name.includes('Dark') || e.name.includes('Satellite')));
    osm.on('tileerror', () => setTilesDown(true));
    osm.on('tileload', () => setTilesDown(false));
    m.on('click', (e) => pick.current?.({ lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.wrap().lng.toFixed(6) }));
    layer.current = L.layerGroup().addTo(m);
    lockLayer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const g = layer.current, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    for (const p of pins) {
      if (typeof p.bearing === 'number') {
        const col = p.tone === 'camera' ? '#10b981' : '#38bdf8';
        L.polygon(fovCone(p.lat, p.lon, p.bearing), { color: col, weight: 1, fillColor: col, fillOpacity: 0.16, interactive: false }).addTo(g);
      }
      const el = document.createElement('div'), b = document.createElement('strong');
      b.textContent = p.title;
      el.append(b);
      if (p.text) { const s = document.createElement('p'); s.textContent = p.text; el.append(s); }
      if (open.current) { const o = document.createElement('button'); o.className = 'btn small'; o.textContent = 'Open'; o.onclick = () => open.current?.(p.id); el.append(o); }
      L.circleMarker([p.lat, p.lon], { radius: p.size ?? 9, className: `pin pin-${p.tone}`, weight: 2 }).bindPopup(el).addTo(g);
    }
    if (picked) L.circleMarker([picked.lat, picked.lon], { radius: 11, className: 'pin pin-picked', weight: 4 }).addTo(g);
    const key = pins.map((p) => p.id).join() + (picked ? 'p' : '');
    const all: L.LatLngTuple[] = [...pins.map((p) => [p.lat, p.lon] as L.LatLngTuple), ...(picked ? [[picked.lat, picked.lon] as L.LatLngTuple] : [])];
    if (all.length && key !== fitted.current && !focus && !keepIndiaView) {
      fitted.current = key;
      if (!(picked && onPick && m.getZoom() > 12)) m.fitBounds(L.latLngBounds(all).pad(0.3), { maxZoom: 15 });
    }
  }, [pins, picked?.lat, picked?.lon, keepIndiaView]);

  const peerKey = (focus?.peers ?? []).map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join('|');
  useEffect(() => {
    const m = map.current, lg = lockLayer.current;
    if (!m || !lg) return;
    lg.clearLayers();
    if (!focus) return;
    m.flyTo([focus.lat, focus.lon], focus.zoom ?? 18, { duration: 0.9 });
    L.circle([focus.lat, focus.lon], { radius: 280, color: '#10b981', weight: 2, dashArray: '6 4', fillColor: '#10b981', fillOpacity: 0.08 }).addTo(lg);
    L.circle([focus.lat, focus.lon], { radius: 75, color: '#38bdf8', weight: 2, fillColor: '#38bdf8', fillOpacity: 0.16 }).addTo(lg);
    (focus.peers ?? []).forEach((peer, idx) => {
      L.polyline([[peer.lat, peer.lon], [focus.lat, focus.lon]], { color: idx === 0 ? '#10b981' : '#38bdf8', weight: idx === 0 ? 2.5 : 1.8, dashArray: '5 5', opacity: 0.9 }).addTo(lg);
    });
  }, [focus?.lat, focus?.lon, focus?.zoom, peerKey]);

  return <div className="map-wrap"><div ref={box} className={`map ${tall ? 'tall' : ''} ${noInvert ? 'no-invert' : ''}`} role="region" aria-label={label} />{tilesDown && <p className="note warn">The background map could not be loaded. Positions are still correct.</p>}</div>;
}

export function PlacePicker({ value, onChange }: { value: { lat: number; lon: number } | null; onChange: (p: { lat: number; lon: number } | null) => void }) {
  const [q, setQ] = useState(''), [say, setSay] = useState('');
  const find = async () => {
    if (q.trim().length < 2) return setSay('Type at least two letters.');
    setSay('Searching India & Global...');
    const hit = await geocodeUniversal(q);
    if (!hit) return setSay('Location not found. Try adding a city or country, or tap the map.');
    onChange({ lat: hit.lat, lon: hit.lon });
    setSay(`${hit.name} (${hit.scope})`);
  };
  const here = () => {
    setSay('Finding your position');
    navigator.geolocation?.getCurrentPosition(
      (p) => { onChange({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) }); setSay(`Set to within about ${Math.round(p.coords.accuracy)} metres.`); },
      () => setSay('Your position is not available. Tap the map instead.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  return <fieldset className="place"><legend>Position on the map</legend>
    <div className="row"><input aria-label="Search for any place" placeholder="Search any place, street or city (India & Global)" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} /><button type="button" className="btn" onClick={() => void find()}>Search</button><button type="button" className="btn" onClick={here}>Use my position</button></div>
    <PinMap pins={[]} picked={value} onPick={onChange} label="Tap to set the position" /><p className="hint" role="status">{say || (value ? `${value.lat}, ${value.lon}` : 'Tap the map to set the exact place.')}</p></fieldset>;
}
