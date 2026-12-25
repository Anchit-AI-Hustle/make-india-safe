import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';

export interface Pin { id: string; lat: number; lon: number; tone: 'critical' | 'high' | 'medium' | 'low' | 'info' | 'camera' | 'off'; title: string; text?: string; size?: number }
const INDIA: L.LatLngBoundsLiteral = [[7.5, 68.2], [35.6, 97.3]];

/** Every pin is also listed as text by the page that shows the map, so nothing depends on seeing it. */
export function PinMap({ pins, onOpen, picked, onPick, label, tall }: { pins: Pin[]; onOpen?: (id: string) => void; picked?: { lat: number; lon: number } | null; onPick?: (p: { lat: number; lon: number }) => void; label: string; tall?: boolean }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null), fitted = useRef(''), pick = useRef(onPick), open = useRef(onOpen); pick.current = onPick; open.current = onOpen;
  const [tilesDown, setTilesDown] = useState(false);
  useEffect(() => {
    const m = L.map(box.current!, { zoomSnap: 0.5, scrollWheelZoom: false }).fitBounds(INDIA); m.attributionControl.setPrefix(false);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, crossOrigin: 'anonymous', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(m);
    tiles.on('tileerror', () => setTilesDown(true)); tiles.on('tileload', () => setTilesDown(false));
    m.on('focus', () => m.scrollWheelZoom.enable()); m.on('blur', () => m.scrollWheelZoom.disable()); m.on('click', (e) => pick.current?.({ lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.wrap().lng.toFixed(6) }));
    layer.current = L.layerGroup().addTo(m); map.current = m; const ro = new ResizeObserver(() => m.invalidateSize()); ro.observe(box.current!); return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);
  useEffect(() => {
    const g = layer.current, m = map.current; if (!g || !m) return; g.clearLayers();
    for (const p of pins) {
      const el = document.createElement('div'), b = document.createElement('strong'); b.textContent = p.title; el.append(b); if (p.text) { const s = document.createElement('p'); s.textContent = p.text; el.append(s); }
      if (open.current) { const o = document.createElement('button'); o.className = 'btn small'; o.textContent = 'Open'; o.onclick = () => open.current?.(p.id); el.append(o); }
      L.circleMarker([p.lat, p.lon], { radius: p.size ?? 9, className: `pin pin-${p.tone}`, weight: 2 }).bindPopup(el).addTo(g);
    }
    if (picked) L.circleMarker([picked.lat, picked.lon], { radius: 11, className: 'pin pin-picked', weight: 4 }).addTo(g);
    const key = pins.map((p) => p.id).join() + (picked ? 'p' : ''); const all: L.LatLngTuple[] = [...pins.map((p) => [p.lat, p.lon] as L.LatLngTuple), ...(picked ? [[picked.lat, picked.lon] as L.LatLngTuple] : [])];
    if (all.length && key !== fitted.current) { fitted.current = key; if (!(picked && onPick && m.getZoom() > 12)) m.fitBounds(L.latLngBounds(all).pad(0.3), { maxZoom: 15 }); }
  }, [pins, picked?.lat, picked?.lon]);
  return <div className="map-wrap"><div ref={box} className={`map ${tall ? 'tall' : ''}`} role="region" aria-label={label} />{tilesDown && <p className="note warn">The background map could not be loaded. Positions are still correct.</p>}</div>;
}

export function PlacePicker({ value, onChange }: { value: { lat: number; lon: number } | null; onChange: (p: { lat: number; lon: number } | null) => void }) {
  const [q, setQ] = useState(''), [say, setSay] = useState('');
  const find = async () => {
    if (q.trim().length < 3) return setSay('Type at least three letters.'); setSay('Searching');
    try { const r = (await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`)).json()) as { lat: string; lon: string; display_name: string }[]; if (!r[0]) return setSay('No match in India. Try a nearby landmark, or tap the map.'); onChange({ lat: +(+r[0].lat).toFixed(6), lon: +(+r[0].lon).toFixed(6) }); setSay(r[0].display_name); }
    catch { setSay('Place search is not available. Tap the map instead.'); }
  };
  const here = () => { setSay('Finding your position'); navigator.geolocation?.getCurrentPosition((p) => { onChange({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) }); setSay(`Set to within about ${Math.round(p.coords.accuracy)} metres.`); }, () => setSay('Your position is not available. Tap the map instead.'), { enableHighAccuracy: true, timeout: 15000 }); };
  return <fieldset className="place"><legend>Position on the map</legend>
    <div className="row"><input aria-label="Search for a place" placeholder="Search for a place" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} /><button type="button" className="btn" onClick={() => void find()}>Search</button><button type="button" className="btn" onClick={here}>Use my position</button></div>
    <PinMap pins={[]} picked={value} onPick={onChange} label="Tap to set the position" /><p className="hint" role="status">{say || (value ? `${value.lat}, ${value.lon}` : 'Tap the map to set the exact place.')}</p></fieldset>;
}
