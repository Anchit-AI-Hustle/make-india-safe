import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { inIndia } from '@mis/engine/safety';
import { findPlace } from './places.ts';

export interface Pin { id: string; lat: number; lon: number; tone: 'critical' | 'high' | 'medium' | 'low' | 'info' | 'camera' | 'off' | 'place'; title: string; text?: string; size?: number }
export interface MapFocus { lat: number; lon: number; zoom?: number; n?: number }
const INDIA: L.LatLngBoundsLiteral = [[7.5, 68.2], [35.6, 97.3]];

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
  satelliteDefault,
}: {
  pins: Pin[];
  onOpen?: (id: string) => void;
  picked?: { lat: number; lon: number } | null;
  onPick?: (p: { lat: number; lon: number }) => void;
  focus?: MapFocus | null;
  label: string;
  tall?: boolean;
  keepIndiaView?: boolean;
  satelliteDefault?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), layer = useRef<L.LayerGroup | null>(null), lockLayer = useRef<L.LayerGroup | null>(null), fitted = useRef(''), pick = useRef(onPick), open = useRef(onOpen);
  pick.current = onPick;
  open.current = onOpen;
  const [tilesDown, setTilesDown] = useState(false), [namesDown, setNamesDown] = useState(false);
  const [noInvert, setNoInvert] = useState(Boolean(satelliteDefault));
  const [far, setFar] = useState(false);

  useEffect(() => {
    const m = L.map(box.current!, { minZoom: 3.5, maxZoom: 19, zoomSnap: 0.5, maxBounds: L.latLngBounds(INDIA).pad(0.35) }).fitBounds(INDIA);
    m.attributionControl.setPrefix(false);
    L.control.scale({ imperial: false }).addTo(m);
    const opt = { maxZoom: 19, crossOrigin: 'anonymous' as const }, esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
    const satellite = L.tileLayer(`${esri}World_Imagery/MapServer/tile/{z}/{y}/{x}`, { ...opt, maxNativeZoom: 18, attribution: 'Pictures &copy; Esri, Maxar, Earthstar Geographics' });
    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { ...opt, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' });
    const dark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { ...opt, subdomains: 'abcd', attribution: '&copy; OpenStreetMap &copy; CARTO' });
    const names = L.layerGroup(['World_Boundaries_and_Places', 'World_Transportation'].map((n) => L.tileLayer(`${esri}Reference/${n}/MapServer/tile/{z}/{y}/{x}`, { ...opt, maxNativeZoom: 18 })));
    (satelliteDefault ? satellite : streets).addTo(m); if (satelliteDefault) names.addTo(m);
    const layers = { Satellite: satellite, Streets: streets, Dark: dark };
    L.control.layers(layers, { 'Names on the satellite picture': names }, { position: 'topright' }).addTo(m);
    // One tile that loads does not mean that the others did, so a warning stays until a whole view has loaded.
    const watch = (l: L.Layer, say: (down: boolean) => void) => { let lost = 0; l.on('loading', () => { lost = 0; }); l.on('tileerror', () => { lost++; say(true); }); l.on('load', () => say(lost > 0)); };
    for (const l of Object.values(layers)) watch(l, setTilesDown);
    names.eachLayer((l) => watch(l, setNamesDown));

    m.on('baselayerchange', (e) => setNoInvert(e.name !== 'Streets'));
    m.on('click', (e) => { const p = { lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.lng.toFixed(6) }; setFar(!inIndia(p)); if (inIndia(p)) pick.current?.(p); });
    layer.current = L.layerGroup().addTo(m);
    lockLayer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, [satelliteDefault]);

  useEffect(() => {
    const g = layer.current, m = map.current;
    if (!g || !m) return;
    g.clearLayers();
    for (const p of pins) {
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

  useEffect(() => {
    const m = map.current, lg = lockLayer.current;
    if (!m || !lg) return;
    lg.clearLayers();
    if (!focus) return;
    m.flyTo([focus.lat, focus.lon], focus.zoom ?? 17, { duration: 0.9, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches });
    L.circleMarker([focus.lat, focus.lon], { radius: 16, color: '#fcd34d', weight: 3, fill: false, interactive: false }).addTo(lg);
  }, [focus?.lat, focus?.lon, focus?.zoom, focus?.n]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const [isFull, setIsFull] = useState(false);

  useEffect(() => {
    const onFs = () => {
      setIsFull(document.fullscreenElement === wrapRef.current);
      setTimeout(() => map.current?.invalidateSize(), 120);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFull = () => {
    if (!wrapRef.current) return;
    if (document.fullscreenElement === wrapRef.current) return void document.exitFullscreen();
    // An iPhone cannot make part of a page full screen, so there the map covers the page instead.
    const cover = () => { setIsFull((v) => !v); setTimeout(() => map.current?.invalidateSize(), 120); };
    if (isFull || !wrapRef.current.requestFullscreen) cover(); else wrapRef.current.requestFullscreen().catch(cover);
  };

  const setZoom = (z: number) => {
    const m = map.current;
    if (!m) return;
    if (z < 6) m.fitBounds(INDIA);
    else if (focus) m.flyTo([focus.lat, focus.lon], z, { duration: 0.6 });
    else m.setZoom(z);
  };

  return (
    <div ref={wrapRef} className={`map-wrap${isFull ? ' map-fs' : ''}`}>
      {satelliteDefault && (
        <div className="row" role="group" aria-label="How close to look">
          {([['All India', 5], ['City', 12], ['Street', 16], ['Closest', 18]] as const).map(([name, z]) => <button key={name} type="button" className="btn small" onClick={() => setZoom(z)}>{name}</button>)}
          <button type="button" className="btn small" aria-pressed={isFull} onClick={toggleFull}>{isFull ? 'Leave full screen' : 'Full screen map'}</button>
        </div>
      )}
      <div ref={box} className={`map ${tall ? 'tall' : ''} ${noInvert ? 'no-invert' : ''}`} role="region" aria-label={label} />
      {far && <p className="note warn" role="status">Only places in India can be chosen.</p>}
      {namesDown && !tilesDown && <p className="note warn" role="status">Some road and place names could not be loaded.</p>}
      {tilesDown && <p className="note warn" role="status">Part of the background map could not be loaded. Positions are still correct.</p>}
    </div>
  );
}

export function PlacePicker({ value, onChange }: { value: { lat: number; lon: number } | null; onChange: (p: { lat: number; lon: number } | null) => void }) {
  const [q, setQ] = useState(''), [say, setSay] = useState(''), asked = useRef(0);
  // Only the latest choice counts. A slow answer must never move a point the person has set since.
  const find = async () => {
    const mine = ++asked.current; setSay('Searching');
    const hit = await findPlace(q); if (mine !== asked.current) return;
    if ('error' in hit) return setSay(hit.error);
    onChange({ lat: hit.lat, lon: hit.lon });
    setSay(hit.name);
  };
  const here = () => {
    const mine = ++asked.current; if (!navigator.geolocation) return setSay('This browser cannot give your position. Tap the map instead.');
    setSay('Finding your position');
    navigator.geolocation.getCurrentPosition(
      (p) => { if (mine !== asked.current) return; const at = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6) }; if (!inIndia(at)) return setSay('You are not in India. Only places in India can be chosen.'); onChange(at); setSay(`Set to within about ${Math.round(p.coords.accuracy)} metres.`); },
      () => mine === asked.current && setSay('Your position is not available. Tap the map instead.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };
  return <fieldset className="place"><legend>Position on the map</legend>
    <div className="row"><input aria-label="Search for any place" placeholder="Search any place, street or city in India" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} /><button type="button" className="btn" onClick={() => void find()}>Search</button><button type="button" className="btn" onClick={here}>Use my position</button></div>
    <PinMap pins={[]} picked={value} onPick={(p) => { asked.current++; setSay(''); onChange(p); }} label="Tap to set the position" /><p className="hint" role="status">{say || (value ? `${value.lat}, ${value.lon}` : 'Tap the map to set the exact place.')}</p></fieldset>;
}
