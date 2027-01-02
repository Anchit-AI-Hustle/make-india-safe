import { useEffect, useRef, useState } from 'react';
import { inIndia, kmBetween } from '@mis/engine/safety';
import type { Camera } from './api.ts';
import { CameraTile } from './cameras.tsx';
import { PinMap, type Pin } from './map.tsx';
import { findPlace, nearestPlaces, PLACES, QUICK, toTarget, type Place, type Target } from './places.ts';

/** A satellite picture with the place exactly in the middle. It is old imagery, never a camera. */
export function SatellitePicture({ place, zoom = 17 }: { place: Place; zoom?: number }) {
  const n = 2 ** zoom, lat = (place.lat * Math.PI) / 180, x = ((place.lon + 180) / 360) * n, y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n, tiles: [number, number][] = [], [lost, setLost] = useState(false);
  for (let tx = Math.floor(x - 1); tx <= Math.floor(x + 1); tx++) for (let ty = Math.floor(y - 0.35); ty <= Math.floor(y + 0.35); ty++) tiles.push([tx, ty]);
  return <div className="ge-sat" role="img" aria-label={lost ? `The satellite picture of ${place.name} could not be loaded` : `Satellite picture of ${place.name}, not live`}>
    {tiles.map(([tx, ty]) => <img key={`${tx}/${ty}`} alt="" loading="lazy" onError={() => setLost(true)} src={`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`} style={{ left: `calc(50% + ${Math.round((tx - x) * 256)}px)`, top: `calc(50% + ${Math.round((ty - y) * 256)}px)` }} />)}
    <span className="ge-reticle" /><span className="ge-pill">{lost ? 'The satellite picture could not be loaded' : 'Satellite picture, not live. Esri'}</span></div>;
}

export function PlaceCard({ place, km, children }: { place: Place; km?: number; children: React.ReactNode }) {
  return <article className="ge-cam" data-place={place.id}><SatellitePicture place={place} /><div className="ge-cam-body"><h3 className="ge-cam-title">{place.name}</h3><p className="hint">{place.city}{km !== undefined && km >= 0.1 ? `, ${km < 10 ? km.toFixed(1) : Math.round(km)} km away` : ''}. No camera here.</p><div className="row">{children}</div></div></article>;
}

const SEEN = new Map<string, { address: string; outside: boolean }>();
const turn = (h: number, by: number) => (((h + by) % 360) + 360) % 360;

function View360({ target, onTurn, onGo, cardRef }: { target: Target; onTurn: (h: number) => void; onGo: (p: Place) => void; cardRef: React.RefObject<HTMLElement | null> }) {
  const key = `${target.lat.toFixed(4)},${target.lon.toFixed(4)}`, [mode, setMode] = useState<'360' | 'above'>('360'), [info, setInfo] = useState(SEEN.get(key)), [unsure, setUnsure] = useState(false), checked = Boolean(target.placeId), near = nearestPlaces(target)[0]!;
  useEffect(() => {
    setInfo(SEEN.get(key)); setUnsure(false); if (SEEN.has(key)) return;
    const stop = new AbortController(), t = setTimeout(() => { fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${target.lat}&lon=${target.lon}&zoom=18`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : null)).then((d: { display_name?: string; address?: { country_code?: string } } | null) => { if (!d?.display_name) return setUnsure(true); const v = { address: d.display_name, outside: !!d.address?.country_code && d.address.country_code !== 'in' }; SEEN.set(key, v); setInfo(v); }).catch(() => { if (!stop.signal.aborted) setUnsure(true); }); }, 800);
    return () => { clearTimeout(t); stop.abort(); };
  }, [key]);
  const src = mode === '360' ? `https://www.google.com/maps/embed?origin=mfe&pb=!6m7!1m6!2m2!1d${target.lat}!2d${target.lon}!3f${target.heading}!4f0!5f1` : `https://www.google.com/maps/embed?origin=mfe&pb=!1m4!2m1!1s${target.lat},${target.lon}!5e1!6i20`;
  return <section ref={cardRef} className="card ge-sv-card"><div>
    <h2>360 view</h2><p data-testid="now-showing" role="status"><strong>{target.label}</strong></p>{info && !info.outside && <p className="hint">{info.address}</p>}{unsure && !checked && <p className="hint" role="status">The address could not be looked up. Close to the border, this point may be just outside India.</p>}
    {info?.outside ? <p className="note warn"><strong>This point is outside India.</strong> Only places in India are shown.</p> : <>
      <p className="hint">{mode === '360' ? 'A 360 picture that Google or a visitor took on an earlier day. It is not live, and it shows one spot only. Drag it to look around.' : 'A close picture from above, taken on an earlier day. It is not live.'}</p>
      <div className="row"><div className="seg" role="group" aria-label="Kind of picture"><button type="button" aria-pressed={mode === '360'} onClick={() => setMode('360')}>At street level</button><button type="button" aria-pressed={mode === 'above'} onClick={() => setMode('above')}>From above</button></div></div>
      {mode === '360' && <div className="row" role="group" aria-label="Direction"><button type="button" className="btn small" onClick={() => onTurn(turn(target.heading, -45))}>Turn left</button>{([['north', 0], ['east', 90], ['south', 180], ['west', 270]] as const).map(([d, h]) => <button key={d} type="button" className="btn small" aria-pressed={target.heading === h} onClick={() => onTurn(h)}>Face {d}</button>)}<button type="button" className="btn small" onClick={() => onTurn(turn(target.heading, 45))}>Turn right</button></div>}
      {mode === '360' && !checked && <p className="note warn">Google may have no picture here, or may show one from inside a nearby shop. <button type="button" className="btn small" onClick={() => onGo(near)}>Go to the nearest checked place: {near.name}</button></p>}
    </>}</div>
    {!info?.outside && <><iframe className="ge-sv" src={src} title={`${mode === '360' ? '360 picture' : 'Picture from above'} of ${target.label}`} allow="accelerometer; gyroscope; fullscreen" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      <a href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${target.lat},${target.lon}&heading=${target.heading}`} target="_blank" rel="noreferrer">Open in Google Maps (new tab)</a></>}
  </section>;
}

const START: Target = { ...toTarget(PLACES[0]!), zoom: 5 };
/** Where a link points. Anything that is not a place in India is ignored. */
export function targetFromUrl(search: string): Target {
  const q = new URLSearchParams(search), p = PLACES.find((x) => x.id === q.get('place')); if (p) return toTarget(p);
  const at = { lat: Number(q.get('lat')), lon: Number(q.get('lon')) }; return q.get('lat') && q.get('lon') && inIndia(at) ? { ...at, zoom: 17, label: `Chosen point ${at.lat.toFixed(4)}, ${at.lon.toFixed(4)}`, heading: 0 } : START;
}

/** Says so when a link asks for a place that cannot be shown, because the page then opens somewhere else. */
export function linkProblem(search: string): string {
  const q = new URLSearchParams(search), known = PLACES.some((x) => x.id === q.get('place')); if (known) return '';
  return q.get('place') || ((q.get('lat') || q.get('lon')) && !inIndia({ lat: Number(q.get('lat')), lon: Number(q.get('lon')) })) ? 'That link does not point to a place in India that can be shown. This is New Delhi instead.' : '';
}

/** Search, map, 360 view and what is nearby, in that order, for the public page and the control room. */
export function GodsEye({ cameras, pins = [], onOpenPin, showPlaces = true, start = START, query, problem = '', label, children }: {
  cameras: Camera[]; pins?: Pin[]; onOpenPin?: (id: string) => void; showPlaces?: boolean; start?: Target; query?: string; problem?: string; label: string; children?: React.ReactNode;
}) {
  const [target, setTarget] = useState(start), [q, setQ] = useState(query ?? ''), [say, setSay] = useState(problem), [layout, setLayout] = useState<'split' | 'full-map' | 'full-360'>('split'), view = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), asked = useRef(0), first = useRef(false);
  const go = (t: Target, show?: 'map' | '360') => {
    setTarget({ ...t, n: ++asked.current }); setSay(''); if (!show) return;
    if (layout === (show === '360' ? 'full-map' : 'full-360')) setLayout('split');
    setTimeout(() => (show === '360' ? view : stage).current?.scrollIntoView({ block: 'start' }), 60);
  };
  const search = async (raw: string) => {
    const want = raw.trim().toLowerCase(), known = PLACES.find((p) => [p.id, p.name, `${p.name}, ${p.city}`].some((x) => x.toLowerCase() === want)); if (known) return go(toTarget(known));
    const mine = ++asked.current; setSay('Searching'); const hit = await findPlace(raw); if (mine !== asked.current) return;
    if ('error' in hit) setSay(hit.error); else go({ lat: hit.lat, lon: hit.lon, zoom: 17, label: hit.name, heading: 0 });
  };
  useEffect(() => { if (query && !first.current) { first.current = true; void search(query); } }, []);
  const all: Pin[] = [...(showPlaces ? PLACES.map((p): Pin => ({ id: `place/${p.id}`, lat: p.lat, lon: p.lon, tone: 'place', title: p.name, text: `${p.city}. A place to look at, no camera.`, size: 6 })) : []),
    ...(showPlaces ? cameras.map((c): Pin => ({ id: `camera/${c.id}`, lat: c.lat, lon: c.lon, tone: c.online ? 'camera' : 'off', title: c.name, text: c.online ? 'Camera, connected' : 'Camera, not connected', size: 8 })) : []), ...pins];
  const camTarget = (c: Camera): Target => ({ lat: c.lat, lon: c.lon, zoom: 17, label: c.name, heading: 0 }), pinKey = JSON.stringify(all), held = useRef<[string, Pin[]]>(['', []]); if (held.current[0] !== pinKey) held.current = [pinKey, all];
  const open = (id: string) => { const [kind, k] = id.split('/'), p = PLACES.find((x) => x.id === k), c = cameras.find((x) => x.id === k); if (kind === 'place' && p) go(toTarget(p)); else if (kind === 'camera' && c) go(camTarget(c)); else onOpenPin?.(id); };
  const near = nearestPlaces(target).slice(0, 3), nearCams = [...cameras].sort((a, b) => kmBetween(target, a) - kmBetween(target, b)).slice(0, 6);
  return <>
    <section className="card"><form className="row" role="search" onSubmit={(e) => { e.preventDefault(); void search(q); }}><input style={{ flex: '1 1 14rem', width: 'auto' }} aria-label="Search for a place in India" placeholder="Street, landmark or city in India" value={q} onChange={(e) => setQ(e.target.value)} /><button type="submit" className="btn primary">Search</button></form>
      <div className="row" role="group" aria-label="Quick choices">{QUICK.map((p) => <button key={p.id} type="button" className="btn small" onClick={() => go(toTarget(p))}>{p.city}</button>)}</div>
      <p className="hint" role="status" data-testid="search-says">{say || 'You can also tap the map.'}</p></section>
    <div className="row"><div className="seg" role="group" aria-label="What to show"><button type="button" aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>Both</button><button type="button" aria-pressed={layout === 'full-map'} onClick={() => setLayout('full-map')}>Map only</button><button type="button" aria-pressed={layout === 'full-360'} onClick={() => setLayout('full-360')}>360 only</button></div></div>
    <div ref={stage} className={`ge-split ge-mode-${layout}`}>
      {layout !== 'full-360' && <PinMap pins={held.current[1]} tall keepIndiaView satelliteDefault focus={target} onPick={(p) => go({ ...p, zoom: 17, label: `Chosen point ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, heading: 0 })} onOpen={open} label={label} />}
      {layout !== 'full-map' && <View360 cardRef={view} target={target} onTurn={(heading) => setTarget((t) => ({ ...t, heading }))} onGo={(p) => go(toTarget(p))} />}
    </div>
    {children}
    {nearCams.length > 0 && <section className="card"><h2>Cameras, nearest first</h2><div className="ge-grid">{nearCams.map((c) => <CameraTile key={c.id} cam={c} onShow={() => go(camTarget(c), 'map')} />)}</div>{cameras.length > nearCams.length && <p className="hint">The six nearest of {cameras.length}. Choose another place to see the cameras near it.</p>}</section>}
    {showPlaces && <section className="card"><h2>Nearest places to look at</h2><div className="ge-grid">{near.map((p) => <PlaceCard key={p.id} place={p} km={p.km}><button type="button" className="btn small primary" onClick={() => go(toTarget(p), '360')}>Look around in 360</button></PlaceCard>)}</div>
      <details><summary>All {PLACES.length} checked places</summary><div className="row">{PLACES.map((p) => <button key={p.id} type="button" className="btn small" onClick={() => go(toTarget(p), '360')}>{p.name}, {p.city}</button>)}</div></details></section>}
  </>;
}
