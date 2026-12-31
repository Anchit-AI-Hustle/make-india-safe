import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { BrowserSource } from '@mis/engine/browser';
import { EVENT_TYPES, type Detection, type EngineEvent, type EngineResult, type SceneConfig } from '@mis/engine/contract';
import { AgentDrawerButton } from './agent.tsx';
import { api, shrink, type Camera } from './api.ts';
import { OrgField, useMe } from './control.tsx';
import { PlacePicker } from './map.tsx';
import { SceneEditor } from './scene.tsx';
import { Field, Form, Page, Sev, Switch, useLoad } from './ui.tsx';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function drawBox(c: HTMLCanvasElement, e: EngineEvent) { if (!e.bbox) return c; const g = c.getContext('2d')!, b = e.bbox; g.lineWidth = Math.max(3, c.width / 260); g.strokeStyle = '#facc15'; g.strokeRect(b[0] * c.width, b[1] * c.height, (b[2] - b[0]) * c.width, (b[3] - b[1]) * c.height); return c; }

export default function AnalysePage() {
  const { me } = useMe(), cams = useLoad(() => api.get<Camera[]>('/cameras'), []);
  const [source, setSource] = useState<BrowserSource | null>(null), [first, setFirst] = useState<HTMLCanvasElement | null>(null), [camId, setCamId] = useState(''), [scene, setScene] = useState<SceneConfig>({ zones: [] }), [audio, setAudio] = useState(false), [test, setTest] = useState(false), [crash, setCrash] = useState(false), [recorded, setRecorded] = useState('');
  const [work, setWork] = useState<{ say: string; share: number } | null>(null), [error, setError] = useState<string | null>(null), [result, setResult] = useState<EngineResult | null>(null), [stills, setStills] = useState<string[]>([]), [chosen, setChosen] = useState<Set<number>>(new Set()), [sent, setSent] = useState<{ id: string; ref: string; duplicate: boolean }[] | null>(null), [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const live = useRef<HTMLCanvasElement>(null), stop = useRef<AbortController | null>(null), cam = cams.data?.find((c) => c.id === camId);
  useEffect(() => () => { stop.current?.abort(); source?.close(); }, [source]);
  useEffect(() => () => { stills.forEach(URL.revokeObjectURL); }, [stills]);

  const open = async (f: File) => {
    setError(null); setResult(null); setSent(null); setFirst(null); setWork({ say: 'Opening the file', share: 0 });
    try { const { openFile } = await import('@mis/engine/browser'), s = await openFile(f); setSource(s); setFirst(await s.frameAt(0)); } catch (e) { setError((e as Error).message); setSource(null); } finally { setWork(null); }
  };
  const paint = (frame: HTMLCanvasElement | null, d: Detection[]) => { const c = live.current; if (!c || !frame) return; c.width = 640; c.height = Math.round((640 * frame.height) / frame.width); const g = c.getContext('2d')!; g.drawImage(frame, 0, 0, c.width, c.height); g.strokeStyle = '#7dd3fc'; g.lineWidth = 2; g.font = '600 12px sans-serif'; for (const x of d) { if (x.score < 0.4) continue; g.strokeRect(x.box[0] * c.width, x.box[1] * c.height, (x.box[2] - x.box[0]) * c.width, (x.box[3] - x.box[1]) * c.height); g.fillStyle = '#082f49'; g.fillRect(x.box[0] * c.width, x.box[1] * c.height, g.measureText(x.cls).width + 6, 15); g.fillStyle = '#fff'; g.fillText(x.cls, x.box[0] * c.width + 3, x.box[1] * c.height + 12); } };
  const run = async () => {
    if (!source) return; const ac = (stop.current = new AbortController()); setError(null); setResult(null); setSent(null); setWork({ say: 'Downloading the models. This happens once', share: 0 });
    try {
      const [{ loadModels }, { analyse }] = await Promise.all([import('@mis/engine/browser'), import('@mis/engine')]), models = await loadModels(`${location.origin}/engine/v1/`, { audio }, (s) => setWork({ say: 'Downloading the models. This happens once', share: s })); ac.signal.throwIfAborted();
      let shown = 0; const r = await analyse(source, models, { scene, audio, rules: { disabled: crash ? [] : ['collision_suspected'] }, sampleFps: 4, signal: ac.signal }, (p) => { setWork({ say: p.phase === 'audio' ? 'Listening to the sound' : `Watching ${clock(p.t)} of ${clock(p.durationS)}`, share: p.durationS ? p.t / p.durationS : 0 }); if (performance.now() - shown > 700 && p.phase === 'video') { shown = performance.now(); paint(source.current(), p.detections); } });
      setWork({ say: 'Saving stills', share: 1 }); const pics: string[] = []; for (const e of r.events.slice(0, 40)) pics.push(URL.createObjectURL(await shrink(drawBox(await source.frameAt(e.evidenceTimeS), e), 960)));
      setStills(pics); setResult(r); setChosen(new Set());
    } catch (e) { if (!ac.signal.aborted) setError((e as Error).message); } finally { setWork(null); }
  };
  const raise = async (f: Record<string, string>) => {
    if (!result || !source) return; const pick = [...chosen].sort((a, b) => a - b), events = pick.map((n) => result.events[n]!); if (!events.length) throw new Error('Choose at least one event first.');
    const r = await api.post<{ incidents: { id: string; ref: string; duplicate: boolean }[] }>('/incidents/analysis', {
      ...(cam ? { cameraId: cam.id } : { ...(f['orgId'] ? { orgId: f['orgId'] } : {}), place: f['place'], ...(pos ?? {}) }), ...(recorded ? { recordedAt: new Date(`${recorded}:00+05:30`).getTime() } : {}), synthetic: test, ...(cam ? {} : { basis: f['basis'] }),
      engine: { contract: result.contract, version: result.engineVersion, models: result.models.map((m) => m.id), sourceSha256: result.source.sha256, sampleFps: result.settings.sampleFps },
      events: events.map((e) => ({ type: e.type, confidence: e.confidence, startS: e.startS, endS: e.endS, bbox: e.bbox, explanation: e.explanation, evidenceTimeS: e.evidenceTimeS })),
    });
    const lost: string[] = []; for (const [k, i] of r.incidents.entries()) { const e = events[k]!; if (e.type.endsWith('_audio')) continue; try { await api.picture(i.id, await shrink(drawBox(await source.frameAt(e.evidenceTimeS), e)), `${e.label} at ${clock(e.evidenceTimeS)}`); } catch { lost.push(i.ref); } }
    setSent(r.incidents); if (lost.length) setError(`The incidents were raised, but the still for ${lost.join(', ')} could not be saved. Add it from the incident page.`);
  };
  return <Page
    title="Analyse video"
    lead="The video stays on this device. Only the events you choose, with one still each, are saved."
    actions={
      <div className="row">
        <AgentDrawerButton
          label="Ask Agent about Assessment"
          contextType="assessment"
          snapshot={result ? { sourceName: cam?.name ?? 'Local Video Analysis', sha256: result.source.sha256, events: result.events.map((e) => ({ type: e.type, label: e.label, confidence: e.confidence, startS: e.startS, endS: e.endS, explanation: e.explanation })) } : null}
        />
        <Link className="btn" to="/control/accuracy">How accurate is it?</Link>
      </div>
    }
  >
    <section className="card"><h2>1. Choose footage</h2><Field label="Video or picture" hint="Use only footage you are authorised to analyse. MP4 works best, up to 10 minutes.">{(a) => <input {...a} type="file" accept="video/*,image/*" disabled={!!work} onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); }} />}</Field>
      {source && <><Field label="Which camera is it from?">{(a) => <select {...a} value={camId} disabled={!!work} onChange={(e) => { const c = cams.data?.find((x) => x.id === e.target.value); setCamId(e.target.value); setScene(c?.scene ?? { zones: [] }); setAudio(false); }}><option value="">Not one of our cameras</option>{cams.data?.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
        <Field label="When was it recorded? (optional)">{(a) => <input {...a} type="datetime-local" value={recorded} onChange={(e) => setRecorded(e.target.value)} />}</Field>
        <Switch on={test} onChange={setTest} label="This is test or made-up footage" hint="It is labelled everywhere, never counted, and cannot be made public." />{!source.still && <Switch on={crash} onChange={setCrash} label="Also look for possible crashes (experimental)" hint="In our test this raised an alert on 15 of 20 ordinary traffic clips. Use it only to search footage you will watch yourself." />}{!source.still && <Switch on={audio} onChange={setAudio} disabled={!cam?.audioAllowed} label="Listen for alarms such as screams, breaking glass or explosions" hint={!cam?.audioAllowed ? 'Choose a camera where audio is authorised to use this.' : 'Turn this on only if the sound was recorded lawfully. Speech is not transcribed.'} />}</>}</section>
    {source && first && <section className="card"><h2>2. Mark the view</h2><p className="hint">Fire, smoke, fights and falls need no marking. Wrong direction, stopped vehicles, people on the road, restricted areas, crowds, speed and signals only work inside areas you mark.</p><SceneEditor picture={first} value={scene} onChange={setScene} /></section>}
    {source && <section className="card"><h2>3. Analyse</h2>{work ? <><p role="status">{work.say}</p><progress value={work.share} max={1} aria-label="Progress" /><canvas ref={live} className="live" aria-hidden="true" /><button className="btn" onClick={() => stop.current?.abort()}>Stop</button></> : <button className="btn primary" onClick={() => void run()}>{result ? 'Analyse again' : 'Start'}</button>}</section>}
    {!source && work && <p role="status">{work.say}</p>}{error && <p className="note bad" role="alert">{error}</p>}
    {result && <section className="card"><h2>4. Check what was found</h2><p>{result.events.length ? 'These are possible events. Look at each still, then choose the ones worth raising.' : 'No possible events were found. That does not prove nothing happened.'}</p>{result.source.analysedS < result.source.durationS - 1 && <p className="note bad">Only the first {clock(result.source.analysedS)} of {clock(result.source.durationS)} was analysed. Cut the rest into parts of up to 10 minutes and analyse each one.</p>}<p className="hint">{result.counts.vehicles} vehicles and {result.counts.people} people followed across {result.performance.framesAnalysed} frames in {(result.performance.wallMs / 1000).toFixed(1)} s, {result.performance.realTimeFactor} times real time on this device.</p>
      <ul className="found">{result.events.slice(0, 40).map((e, n) => <li key={n}><label><input type="checkbox" checked={chosen.has(n)} disabled={!!sent} onChange={(x) => { const s = new Set(chosen); if (x.target.checked) s.add(n); else s.delete(n); setChosen(s); }} /><img src={stills[n]} alt={`Still at ${clock(e.evidenceTimeS)}`} /><span><span className="row"><strong>{e.label}</strong><Sev of={EVENT_TYPES[e.type].severity} /></span><span>{e.explanation}</span><small>{clock(e.startS)} to {clock(e.endS)}. Model score {Math.round(e.confidence * 100)} of 100</small></span></label></li>)}</ul>
      {result.events.length > 0 && !sent && <Form submit={`Raise ${chosen.size || ''} ${chosen.size === 1 ? 'incident' : 'incidents'}`} onSend={raise}>{!cam && <><OrgField me={me} /><Field label="Where was it recorded?">{(a) => <input {...a} name="place" required minLength={2} maxLength={160} />}</Field><Field label="Who allowed this footage to be used, and on what legal basis?">{(a) => <input {...a} name="basis" required minLength={10} maxLength={300} />}</Field><PlacePicker value={pos} onChange={setPos} /></>}</Form>}
      {sent && <div className="note good" role="status"><p>Raised and waiting to be checked:</p><ul>{sent.map((s, n) => <li key={n}><Link to={`/control/incidents/${s.id}`}>{s.ref}</Link>{s.duplicate && ', added to an incident that was already open'}</li>)}</ul></div>}</section>}
  </Page>;
}
