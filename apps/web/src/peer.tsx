import { useState } from 'react';
import { PLACES } from '@mis/engine/safety';
import { reporting } from './reporting.ts';
import { clock } from './statusBar.tsx';
import { Dialog } from './ui.tsx';

const PEER = 'https://ngominhtam1998.github.io/quakeshield-desk', BRIDGE = `${PEER}/bridge/action-bridge.html`, ACTION = 'get_air_wildfire_aqi';
interface Bridge { connect(): Promise<void>; request(type: string, payload?: object): Promise<unknown>; dispose(): void }
interface Exchange { sentAt: number; gotAt: number; offers: string[]; request: object; response: unknown }

/** A real call to another team's site, deployed and run by them. It goes out only after the person agrees. */
export function PeerCall() {
  const [place, setPlace] = useState(PLACES[3]!.id), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [got, setGot] = useState<Exchange | null>(null);
  const p = PLACES.find((x) => x.id === place)!, args = { lat: Math.round(p.lat * 10) / 10, lon: Math.round(p.lon * 10) / 10 };
  const call = async () => {
    setAsk(false); setBusy(true); setError(''); setGot(null); let b: Bridge | undefined; const sentAt = Date.now();
    try {
      const { ActionBridgeClient } = (await import(/* @vite-ignore */ `${location.origin}/runtime/action-transport.js`)) as { ActionBridgeClient: new (url: string, brand: string) => Bridge };
      b = new ActionBridgeClient(BRIDGE, 'QuakeShield Desk'); await b.connect(); const offers = ((await b.request('catalog')) as { name: string; effect: string }[]).filter((x) => x.effect === 'read').map((x) => x.name); if (!offers.includes(ACTION)) throw new Error('QuakeShield Desk no longer offers this.');
      const request = { name: ACTION, requestId: crypto.randomUUID(), args }; setGot({ sentAt, offers, request, response: await b.request('execute', request), gotAt: Date.now() }); reporting.note('update', `QuakeShield Desk answered a request for air quality near ${p.name}.`, 'peer');
    } catch (e) { setError(`QuakeShield Desk did not answer. ${(e as Error).message}`); reporting.note('update', 'QuakeShield Desk did not answer a request.', 'peer'); } finally { b?.dispose(); setBusy(false); }
  };
  return <section className="card" aria-labelledby="peer"><h2 id="peer">Ask another site's agent</h2>
    <p>QuakeShield Desk is a separate site, built and hosted by another team. This asks it for the air quality and smoke it reads from public sources.</p>
    <div className="row"><label className="inline-field">Near <select value={place} onChange={(e) => setPlace(e.target.value)}>{PLACES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label><button className="btn primary" disabled={busy} onClick={() => setAsk(true)}>{busy ? 'Waiting for an answer' : 'Ask QuakeShield Desk'}</button></div>
    {error && <p className="note bad" role="alert">{error}</p>}
    {got && <div className="note good" role="status" data-peer="answered"><p><strong>QuakeShield Desk answered</strong> in {((got.gotAt - got.sentAt) / 1000).toFixed(1)} seconds, at {clock(got.gotAt)}. This is their data. It was not checked here.</p><p>It offers {got.offers.map((o) => o.replaceAll('_', ' ')).join(', ')}.</p><details open><summary>What was sent and what came back</summary><pre className="exchange" tabIndex={0} aria-label="Request and answer">{JSON.stringify({ to: BRIDGE, request: got.request, response: got.response }, null, 2)}</pre></details></div>}
    {ask && <Dialog title="Send this to QuakeShield Desk?" onClose={() => setAsk(false)}><p>Only this is sent to {new URL(PEER).host}: latitude {args.lat}, longitude {args.lon}, rounded to about 11 km. It is the place you picked from the list, not your location.</p><button className="btn primary" onClick={() => void call()}>Yes, send it</button></Dialog>}
  </section>;
}
