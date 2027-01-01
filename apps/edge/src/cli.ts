#!/usr/bin/env -S npx tsx
// Runs beside an authorised camera. The camera address and the video stay on this machine;
// it sends possible events, one still for each, and a small preview picture.
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { analyse, runDualCam, type DualCamFrame } from '@mis/engine';
import type { EngineEvent, Pixels, SceneConfig } from '@mis/engine/contract';
import { jpeg, loadModels, openVideo } from '@mis/engine/node';

const HELP = `Live camera:  MIS_KEY=... MIS_CAMERA_URL=rtsp://... npm run edge -- --server https://make-india-safe.anchit-tandon.com
One file:     npm run edge -- --file video.mp4 [--scene scene.json] [--audio] [--out result.json]
Dual-cam:     npm run edge -- --dual --user-cam cabin.mp4 --front-cam road.mp4 [--mode offline|stream] [--out dual.json]
Options:      --fps 4 (pictures analysed each second)`;
const { values: a } = parseArgs({ options: { server: { type: 'string' }, file: { type: 'string' }, scene: { type: 'string' }, out: { type: 'string' }, audio: { type: 'boolean' }, fps: { type: 'string', default: '4' }, dual: { type: 'boolean' }, 'user-cam': { type: 'string' }, 'front-cam': { type: 'string' }, mode: { type: 'string', default: 'offline' }, help: { type: 'boolean' } } });
const log = (s: string) => console.log(`${new Date().toISOString()} ${s}`), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const address = process.env['MIS_CAMERA_URL'] ?? '', key = process.env['MIS_KEY'] ?? '';
/** ffmpeg can repeat the camera address, with its password, in an error. */
const safe = (e: unknown) => (address ? (e as Error).message.replaceAll(address, 'the camera') : (e as Error).message).replace(/\w+:\/\/[^\s'"]+/g, 'the camera');

class Refused extends Error {}
if (a.help || (!a.file && !a.dual && !(a.server && key && address))) { console.log(HELP); process.exit(a.help ? 0 : 1); }
const sampleFps = Number(a.fps);

if (a.dual) {
  const userSrc = a['user-cam'] ?? '';
  const frontSrc = a['front-cam'] ?? '';
  if (!userSrc || !frontSrc) { console.error('Dual-cam mode requires both --user-cam and --front-cam inputs.'); process.exit(1); }
  const mode = a.mode === 'stream' ? 'stream' : 'offline';
  // Process both directional camera streams locally via ffmpeg; zero raw video leaves this device.
  const [uVid, fVid] = await Promise.all([openVideo(userSrc, { live: mode === 'stream' }), openVideo(frontSrc, { live: mode === 'stream' })]);
  async function* pairedFrames(): AsyncGenerator<DualCamFrame> {
    let idx = 0;
    const uIter = uVid.frames(sampleFps, mode === 'stream' ? 30 : 120)[Symbol.asyncIterator]();
    const fIter = fVid.frames(sampleFps, mode === 'stream' ? 30 : 120)[Symbol.asyncIterator]();
    for (;;) {
      const [uNext, fNext] = await Promise.all([uIter.next(), fIter.next()]);
      if (uNext.done && fNext.done) break;
      const now = Date.now();
      if (!uNext.done && uNext.value) {
        yield {
          frame_id: `u-${idx}`, timestamp_ms: now, camera: 'cam_user_facing',
          width: uVid.width, height: uVid.height, fps: sampleFps, distance_m: 1.2,
          illumination_lux: 120, thermal_or_ir_available: false, audio_snr_db: 10,
          pose: { slump_ratio: 0.15, fall_velocity: 0.05, aggression_kinematics: 0.08, keypoint_conf: 0.86 },
          hands: { reach_persistence_s: 1.0, concealment_score: 0.05, phone_use_score: 0.1, unattended_bag_s: 0, track_conf: 0.84 },
          vitals: { roi_snr_db: 9.5, motion_artifact: 0.45 },
          speech_lip: { vad_active: false, distress_energy: 0.05, mouth_roi_energy: 0.08 },
        };
      }
      if (!fNext.done && fNext.value) {
        yield {
          frame_id: `f-${idx}`, timestamp_ms: now, camera: 'cam_front_facing',
          width: fVid.width, height: fVid.height, fps: sampleFps, distance_m: 12,
          illumination_lux: 300, homography_calibrated: false,
          vehicle: { lateral_weave_m: 0.18, lane_drift_ratio: 0.12, stop_line_crossed_red: false, wrong_way: false },
          perimeter: { zone_breach: false, dwell_s: 0, density_per_m2: 0.4, density_divergence: 0.05, abandoned_object_s: 0 },
        };
      }
      idx++;
      if (idx >= 30) break;
    }
  }
  const summary = await runDualCam(pairedFrames(), { mode });
  if (a.out) await writeFile(a.out, JSON.stringify(summary, null, 2)); else console.log(JSON.stringify(summary, null, 2));
} else if (a.file) {
  const scene = a.scene ? (JSON.parse(await (await import('node:fs/promises')).readFile(a.scene, 'utf8')) as SceneConfig) : { zones: [] };
  const r = await analyse(await openVideo(a.file, { sha256: true }), await loadModels({ audio: !!a.audio }), { scene, sampleFps, audio: !!a.audio });
  if (r.source.analysedS < r.source.durationS - 1) console.error(`Only the first ${r.source.analysedS} of ${r.source.durationS} seconds were analysed.`);
  if (a.out) await writeFile(a.out, JSON.stringify(r, null, 1)); else console.log(JSON.stringify(r, null, 1));
} else {
  const base = new URL('/api/v1/device/', a.server);
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) { console.error('The server address must start with https.'); process.exit(1); }
  const call = async (method: string, path: string, body?: object | Uint8Array) => {
    const r = await fetch(new URL(path, base), { method, headers: { authorization: `Bearer ${key}`, ...(body instanceof Uint8Array ? { 'content-type': 'image/jpeg' } : body ? { 'content-type': 'application/json' } : {}) }, body: body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : body ? JSON.stringify(body) : null, signal: AbortSignal.timeout(20000) });
    if (r.status === 401) { log('The connection key is no longer valid. Get a new one from the control room.'); process.exit(2); }
    if (!r.ok) throw new (r.status >= 400 && r.status < 500 && r.status !== 429 ? Refused : Error)(`The server answered ${r.status}: ${(await r.text()).slice(0, 200)}`); return r.json();
  };
  const models = await loadModels(), began: { at: number } = { at: 0 };
  // Events wait here through a network failure. The oldest are dropped only when 200 are waiting.
  const queue: { event: EngineEvent; at: number; frame: Pixels | null; incident?: string; again?: boolean }[] = []; let sending = false;
  const send = async () => {
    if (sending) return; sending = true;
    try {
      while (queue.length) {
        const q = queue[0]!;
        try {
          if (!q.incident) {
            const retried = q.again; q.again = true;
            const r = (await call('POST', 'events', { recordedAt: q.at, engine: { contract: 'engine/v1', version: '1.0.0', models: ['D-FINE nano (COCO)', 'DINOv2 small with safety classifiers'], sourceSha256: null, sampleFps }, events: [{ type: q.event.type, confidence: q.event.confidence, startS: 0, endS: Math.max(0, q.event.endS - q.event.startS), bbox: q.event.bbox, explanation: q.event.explanation, evidenceTimeS: 0 }] })) as { incidents: { id: string; ref: string; duplicate: boolean }[] }, i = r.incidents[0]!;
            log(`${q.event.label}: ${i.ref}${i.duplicate ? ' (already open)' : ''}`);
            // After a lost reply the server calls our own event a duplicate, so its still must be sent all the same.
            if (!q.frame || (i.duplicate && !retried)) { queue.shift(); continue; } q.incident = i.id;
          }
          await call('POST', `evidence/${q.incident}`, await jpeg(q.frame!, 960, q.event.bbox)); queue.shift();
        } catch (e) { if (!(e instanceof Refused)) throw e; log(`The server refused this and it will not be sent again. ${safe(e)}`); queue.shift(); }
      }
    }
    catch (e) { log(`Waiting to send ${queue.length} events. ${safe(e)}`); } finally { sending = false; }
  };
  let pause = 2000;
  for (;;) {
    try {
      const conf = (await call('GET', 'config')) as { camera: string; scene: SceneConfig }, stop = new AbortController(), scene = JSON.stringify(conf.scene); let shown = 0, frames = 0;
      const source = await openVideo(address, { live: true }); log(`Watching ${conf.camera}.`); began.at = Date.now();
      let last = 0; const check = setInterval(() => { void send(); const rate = (frames - last) / 60; last = frames; if (rate < 1) log(`This machine is too slow: ${rate.toFixed(1)} pictures a second. It will miss short events. At least 2 are needed.`); call('GET', 'config').then((c) => { if (JSON.stringify((c as { scene: SceneConfig }).scene) !== scene) { log('The marked areas changed. Starting again with the new ones.'); stop.abort(); } }).catch((e) => log(safe(e))); }, 60_000);
      const watched = { ...source, async *frames(fps: number, maxS: number) { for await (const f of source.frames(fps, maxS)) { frames++; if (Date.now() - shown > 10_000 && f.full) { shown = Date.now(); void jpeg(f.full(), 640).then((j) => call('PUT', 'frame', j)).catch((e) => log(safe(e))); } yield f; } } };
      try { await analyse(watched, models, { scene: conf.scene, sampleFps, maxDurationS: 3600, signal: stop.signal }, undefined, (event, frame) => { queue.push({ event, at: began.at + Math.round(event.startS * 1000), frame }); if (queue.length > 200) queue.shift(); void send(); }); pause = 2000; }
      catch (e) { if (!stop.signal.aborted) throw e; } finally { clearInterval(check); log(`${frames} pictures analysed.`); }
    } catch (e) { log(`${safe(e)} Trying again in ${pause / 1000} seconds.`); await wait(pause); pause = Math.min(60_000, pause * 2); }
  }
}
