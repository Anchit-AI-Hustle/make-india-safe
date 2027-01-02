import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { EngineResult } from '@mis/engine/contract';
import { EVENT_TYPES } from '@mis/engine/contract';
import { AgentDrawerButton } from './agent.tsx';
import { api, ApiError, shrink, type Camera, type Me, type PublicData } from './api.ts';
import { Dialog, Field, Form, OrgField, Sev, when } from './ui.tsx';

export type CameraState = 'checking' | 'no-server' | 'signed-out' | 'wrong-role' | 'ready' | 'failed';
/** Cameras that their owners have connected. A check that fails is never shown as "no cameras". */
export function useCameras(): { state: CameraState; cameras: Camera[]; me: Me | null; check: () => Promise<void> } {
  const [d, set] = useState<{ state: CameraState; cameras: Camera[]; me: Me | null }>({ state: 'checking', cameras: [], me: null });
  const check = useCallback(async () => {
    let me: Me | null = null;
    try {
      if ((await api.get<PublicData>('/public')).connected === false) return set({ state: 'no-server', cameras: [], me });
      if (!(await api.get<{ signedIn: boolean }>('/session')).signedIn) return set({ state: 'signed-out', cameras: [], me });
      me = await api.get<Me>('/me');
      set({ state: 'ready', me, cameras: (await api.get<Camera[]>('/cameras')).filter((c) => c.active) });
    } catch (e) { set({ state: e instanceof ApiError && e.status === 403 ? 'wrong-role' : e instanceof ApiError && e.status === 401 ? 'signed-out' : 'failed', cameras: [], me }); }
  }, []);
  useEffect(() => { void check(); const t = setInterval(() => { if (!document.hidden) void check(); }, 15_000); return () => clearInterval(t); }, [check]);
  return { ...d, check };
}

export function CameraNote({ state, count }: { state: CameraState; count: number }) {
  if (state === 'checking') return <p className="note" role="status">Checking for connected cameras</p>;
  if (state === 'failed') return <p className="note bad" role="alert"><strong>The cameras could not be checked.</strong> This does not mean that there are none. We try again every 15 seconds.</p>;
  if (state === 'signed-out') return <p className="note" role="status"><strong>Only signed-in staff can see connected cameras.</strong> <Link to="/control">Staff sign-in</Link></p>;
  if (state === 'wrong-role') return <p className="note" role="status"><strong>Your role cannot see connected cameras.</strong> Ask an administrator if you need to.</p>;
  if (state === 'ready' && count) return null;
  return <p className="note" role="status"><strong>No camera is connected to this site yet.</strong> A camera appears here only after its owner allows it, a supervisor records who owns it and the legal basis, and a computer beside it starts sending pictures. {state === 'ready' ? <Link to="/control/cameras">Add a camera</Link> : 'This needs the control room server, which is not running on this site yet.'}</p>;
}

/** The latest still from a registered camera, always with its age. */
export function CameraTile({ cam, onShow }: { cam: Camera; onShow?: () => void }) {
  const [src, setSrc] = useState<string | null>(null), [bad, setBad] = useState(''), [now, setNow] = useState(Date.now), got = useMemo(() => Date.now(), [cam]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!cam.frameAt) { setSrc(null); setBad(''); return; }
    let url = '', gone = false;
    api.blob(`/cameras/${cam.id}/frame`).then((b) => { if (!gone) { setSrc((url = URL.createObjectURL(b))); setBad(''); } }).catch((e) => { if (!gone) { setSrc(null); setBad(e instanceof ApiError && e.status === 403 ? 'Your role cannot see this picture' : 'The picture could not be loaded'); } });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [cam.id, cam.frameAt]);
  // The age comes from the server, because the clock of this device may be wrong.
  const age = cam.frameAt ? Math.max(0, Math.round((cam.frameAge != null ? cam.frameAge + now - got : now - cam.frameAt) / 1000)) : null, live = !!src && age !== null && age <= 45;
  return <article className="ge-cam" data-camera={cam.id}>
    {src ? <img className="ge-frame" src={src} alt={`Latest picture from ${cam.name}`} /> : <div className="ge-frame none">{bad || (cam.frameAt ? 'Loading the picture' : 'No picture received')}</div>}
    <div className="ge-cam-body"><h3 className="ge-cam-title">{cam.name}</h3><p className="hint">{cam.place}. Owner: {cam.owner}</p>
      <p className="row"><span className={`tag ${live ? 'st-resolved' : 'late'}`}>{live ? 'Live' : !cam.online ? 'Not connected' : bad ? 'Connected, picture not shown' : 'Connected, picture delayed'}</span>{age !== null && <small>picture from {age < 120 ? `${age} second${age === 1 ? '' : 's'} ago` : `${Math.round(age / 60)} minutes ago`}</small>}</p>
      {onShow && <div className="row"><button type="button" className="btn small" onClick={onShow}>Show on the map</button></div>}</div>
  </article>;
}

interface Shot { id: number; at: number; url: string; blob: Blob; sha: string; scan?: 'busy' | EngineResult; error?: string; sent?: string }
/** A real live picture from the camera of the phone or computer in use. Nothing leaves it unless a person sends it. */
export function DeviceCamera({ me }: { me: Me | null }) {
  const staff = !!me && ['admin', 'supervisor', 'operator'].includes(me.user.role), here = useRef(true), [opening, setOpening] = useState(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [stream, setStream] = useState<MediaStream | null>(null), [flow, setFlow] = useState<'Starting' | 'Live' | 'Picture has stopped'>('Starting'), [say, setSay] = useState(''), [shots, setShots] = useState<Shot[]>([]), [send, setSend] = useState<Shot | null>(null);
  const video = useRef<HTMLVideoElement>(null), all = useRef<Shot[]>([]); all.current = shots;
  useEffect(() => () => all.current.forEach((s) => URL.revokeObjectURL(s.url)), []);
  useEffect(() => {
    const v = video.current; if (!stream || !v) return;
    v.srcObject = stream; setFlow('Starting'); let seen = -1, at = Date.now();
    const t = setInterval(() => { if (document.hidden) { at = Date.now(); return; } const n = v.getVideoPlaybackQuality().totalVideoFrames; if (n !== seen) { seen = n; at = Date.now(); if (v.videoWidth) setFlow('Live'); } if (Date.now() - at > 3000 || stream.getVideoTracks().every((x) => x.readyState === 'ended')) setFlow('Picture has stopped'); }, 500);
    return () => { clearInterval(t); stream.getTracks().forEach((x) => x.stop()); };
  }, [stream]);
  const patch = (id: number, p: Partial<Shot>) => setShots((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const start = async () => { setSay(''); setOpening(true); try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); /* The person may have left the page while the browser was asking. */ if (here.current) setStream(s); else s.getTracks().forEach((x) => x.stop()); } catch { setSay('The camera could not be opened. Allow camera access in your browser, and check that no other app is using it.'); } finally { setOpening(false); } };
  const take = async () => {
    const v = video.current; if (!v?.videoWidth) return setSay('There is no picture yet. Wait a moment.');
    const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d')!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); if (!blob) return setSay('The picture could not be saved. Try again.');
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
    setSay('Picture taken.'); setShots((l) => { l.slice(5).forEach((s) => URL.revokeObjectURL(s.url)); return [{ id: Date.now(), at: Date.now(), url: URL.createObjectURL(blob), blob, sha }, ...l.slice(0, 5)]; });
  };
  const scan = async (s: Shot) => {
    patch(s.id, { scan: 'busy', error: undefined });
    try {
      const [{ loadModels, openFile }, { analyse }] = await Promise.all([import('@mis/engine/browser'), import('@mis/engine')]), models = await loadModels(`${location.origin}/engine/v1/`, { audio: false }), file = await openFile(new File([s.blob], 'picture.png', { type: 'image/png' }));
      try { patch(s.id, { scan: await analyse(file, models, { scene: { zones: [] }, audio: false, sampleFps: 2 }) }); } finally { file.close(); }
    } catch (e) { patch(s.id, { scan: undefined, error: `The check did not finish, so nothing is known about this picture. ${(e as Error).message}` }); }
  };
  const raise = async (s: Shot, f: Record<string, string>) => {
    if (!s.scan || s.scan === 'busy') return; const r = s.scan;
    const { incidents } = await api.post<{ incidents: { id: string; ref: string }[] }>('/incidents/analysis', {
      ...(f['orgId'] ? { orgId: f['orgId'] } : {}), place: f['place'], basis: f['basis'], recordedAt: s.at, engine: { contract: r.contract, version: r.engineVersion, models: r.models.map((m) => m.id), sourceSha256: s.sha, sampleFps: r.settings.sampleFps },
      events: r.events.slice(0, 5).map((e) => ({ type: e.type, confidence: e.confidence, startS: e.startS, endS: e.endS, bbox: e.bbox, explanation: e.explanation, evidenceTimeS: e.evidenceTimeS })),
    });
    const pic = await shrink(new File([s.blob], 'picture.png', { type: 'image/png' }), 960); let kept = true;
    for (const i of incidents) await api.picture(i.id, pic, `Picture taken ${when(s.at)}`).catch(() => { kept = false; });
    patch(s.id, { sent: `Sent for checking: ${incidents.map((i) => i.ref).join(', ')}.${kept ? '' : ' The picture itself could not be attached.'} A person decides what happens next.` }); setSend(null);
  };
  return <section className="card"><h2>This device's camera</h2>
    <p className="hint">See a real live picture from the phone or computer you are using. It stays on your device.</p>
    {stream ? <><p className="row"><span data-testid="device-camera" role="status" className={`tag ${flow === 'Live' ? 'st-resolved' : 'late'}`}>{flow}</span></p><video ref={video} autoPlay playsInline muted className="live" aria-label="Live picture from this device's camera" />
      <div className="row"><button type="button" className="btn primary" disabled={flow !== 'Live'} onClick={() => void take()}>Take a picture</button><button type="button" className="btn" onClick={() => setStream(null)}>Stop the camera</button></div></>
      : <div className="row"><button type="button" className="btn primary" disabled={opening} onClick={() => void start()}>{opening ? 'Waiting for permission' : 'Use this device\'s camera'}</button></div>}
    {say && <p className="hint" role="status">{say}</p>}
    {shots.length > 0 && <div className="ge-grid">{shots.map((s) => { const r = s.scan === 'busy' ? undefined : s.scan; return <article key={s.id} className="ge-cam" data-capture><img className="ge-frame" src={s.url} alt={`Picture taken ${when(s.at)}`} /><div className="ge-cam-body">
      <h3 className="ge-cam-title">{when(s.at)}</h3><small>Place not recorded. File fingerprint: <code>{s.sha.slice(0, 12)}</code>, which shows only whether the file was changed.</small>
      <div className="row"><button type="button" className="btn small primary" disabled={s.scan === 'busy'} onClick={() => void scan(s)}>{s.scan === 'busy' ? 'Checking' : 'Check with AI'}</button><a className="btn small" href={s.url} download={`make-india-safe-${s.id}.png`}>Download</a>
        {r && <AgentDrawerButton label="Ask the assistant" contextType="gods_eye" snapshot={{ sourceName: 'This device\'s camera', sha256: s.sha, events: r.events.map((e) => ({ type: e.type, label: e.label, confidence: e.confidence, startS: e.startS, endS: e.endS, explanation: e.explanation })) }} />}</div>
      {s.error && <p className="note bad" role="alert">{s.error}</p>}
      {r && (r.events.length ? <><ul className="lines">{r.events.map((e, n) => <li key={n}><span className="row"><Sev of={EVENT_TYPES[e.type].severity} /><strong>{e.label}</strong></span><small>AI score {Math.round(e.confidence * 100)}%</small></li>)}</ul>{staff && !s.sent && <button type="button" className="btn small" onClick={() => setSend(s)}>Send to the control room</button>}</>
        : <p className="hint" role="status">The AI found nothing it knows. That does not mean the place is safe.</p>)}
      {r && !staff && <p className="hint">If you can see danger, <Link to="/report">report it yourself</Link> or call 112.</p>}
      {s.sent && <p className="note good" role="status">{s.sent}</p>}</div></article>; })}</div>}
    {send && <Dialog title="Send to the control room" onClose={() => setSend(null)}><p>A person there checks it before anyone is sent.</p><Form submit="Send" onSend={(f) => raise(send, f)}>{me && <OrgField me={me} />}
      <Field label="Where was this picture taken?">{(a) => <input {...a} name="place" minLength={2} maxLength={160} required />}</Field><Field label="Who allowed it, and on what legal basis?">{(a) => <textarea {...a} name="basis" rows={2} minLength={10} maxLength={300} required />}</Field></Form></Dialog>}
  </section>;
}
