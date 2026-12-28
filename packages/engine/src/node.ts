import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as ort from 'onnxruntime-node';
import { AudioEvents, AUDIO_RATE } from './audio.ts';
import type { Box, Pixels } from './contract.ts';
import { Detector, type OrtLike } from './detector.ts';
import type { FrameSource, Models } from './engine.ts';
import { SceneHeads } from './heads.ts';
import { resize } from './pixels.ts';

export const MODEL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../models');
export async function loadModels(opts: { audio?: boolean; heads?: boolean; threads?: number; dir?: string } = {}): Promise<Models> {
  const dir = opts.dir ?? MODEL_DIR, o = { intraOpNumThreads: opts.threads ?? 0 }, like = ort as unknown as OrtLike;
  const read = (f: string) => readFile(join(dir, f)) as Promise<Uint8Array>;
  return {
    detector: await Detector.load(like, await read('dfine-nano.onnx'), o),
    heads: opts.heads === false ? null : await SceneHeads.load(like, await read('dinov2-small-int8.onnx'), JSON.parse(await readFile(join(dir, 'heads.json'), 'utf8')), o),
    audio: opts.audio ? await AudioEvents.load(like, await read('yamnet.onnx'), o) : null, runtime: 'onnxruntime-node',
  };
}

const run = promisify(execFile);
/** Reads a file or an authorised RTSP address through ffmpeg. */
export async function openVideo(path: string, opts: { live?: boolean; sha256?: boolean } = {}): Promise<FrameSource> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:format=duration', '-of', 'json', path], { timeout: 20000 });
  const info = JSON.parse(stdout), st = info.streams?.[0]; if (!st) throw new Error('This file has no video track.');
  const turned = Math.abs(st.side_data_list?.find((x: { rotation?: number }) => x.rotation)?.rotation ?? 0) % 180 === 90;
  const [iw, ih] = turned ? [st.height, st.width] : [st.width, st.height], k = Math.min(1, 1280 / Math.max(iw, ih)), w = Math.max(2, Math.round((iw * k) / 2) * 2), h = Math.max(2, Math.round((ih * k) / 2) * 2);
  let sha256: string | null = null;
  if (opts.sha256 && !opts.live) { const d = createHash('sha256'); for await (const c of createReadStream(path)) d.update(c); sha256 = d.digest('hex'); }
  return {
    name: opts.live ? 'live camera' : basename(path), width: iw, height: ih, durationS: Number(info.format?.duration) || 0, sha256,
    async *frames(fps, maxS) {
      if (opts.live) { yield* newest(path, w, h, fps, maxS); return; }
      const args = ['-v', 'error', '-nostdin', ...(Number.isFinite(maxS) ? ['-t', String(maxS)] : []), '-i', path, '-an', '-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'];
      const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] }), size = w * h * 4; let err = '', buf = Buffer.alloc(size), at = 0, n = 0;
      p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
      try {
        for await (const c of p.stdout as AsyncIterable<Buffer>) for (let i = 0; i < c.length;) {
          const take = Math.min(size - at, c.length - i); c.copy(buf, at, i, i + take); at += take; i += take;
          if (at === size) { const full = { width: w, height: h, data: buf }; buf = Buffer.alloc(size); at = 0; yield { t: n++ / fps, at: (s) => resize(full, s, s), crop: (b, s) => resize(full, s, s, b), full: () => full }; }
        }
        if (!n && err) throw new Error(`ffmpeg could not read the video: ${err.trim()}`);
      } finally { p.kill('SIGKILL'); }
    },
    async audio(maxS) {
      const parts: Buffer[] = [], p = spawn('ffmpeg', ['-v', 'error', '-nostdin', '-t', String(maxS), '-i', path, '-vn', '-ac', '1', '-ar', String(AUDIO_RATE), '-f', 'f32le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
      for await (const c of p.stdout as AsyncIterable<Buffer>) parts.push(c);
      const b = Buffer.concat(parts); return b.length < 4 ? null : new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
    },
  };
}

/** Live pictures. A machine that cannot keep up skips to the newest frame instead of falling behind. */
async function* newest(address: string, w: number, h: number, fps: number, maxS: number) {
  const net = /^rtsps?:/i.test(address) ? ['-rtsp_transport', 'tcp', '-timeout', '15000000'] : /^https?:/i.test(address) ? ['-rw_timeout', '15000000'] : ['-re'];
  const p = spawn('ffmpeg', ['-v', 'error', '-nostdin', ...net, '-i', address, '-an', '-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const size = w * h * 4, began = Date.now(); let buf = Buffer.alloc(size), at = 0, latest: { t: number; data: Buffer } | null = null, over = false, err = '', wake = () => {};
  p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
  p.stdout.on('data', (c: Buffer) => { for (let i = 0; i < c.length;) { const take = Math.min(size - at, c.length - i); c.copy(buf, at, i, i + take); at += take; i += take; if (at === size) { latest = { t: (Date.now() - began) / 1000, data: buf }; buf = Buffer.alloc(size); at = 0; wake(); } } });
  p.on('error', (e) => { err = e.message; over = true; wake(); }); p.on('close', () => { over = true; wake(); });
  try {
    for (;;) {
      if (!latest && !over) { let timer: NodeJS.Timeout | undefined; await new Promise<void>((ok, no) => { wake = ok; timer = setTimeout(() => no(new Error('The camera stopped sending pictures.')), 30000); }).finally(() => clearTimeout(timer)); }
      const f = latest as { t: number; data: Buffer } | null; latest = null;
      if (!f) { if (over) { if (err) throw new Error(`The camera connection ended. ${err.trim()}`); return; } continue; }
      if (f.t > maxS) return; const full: Pixels = { width: w, height: h, data: f.data };
      yield { t: f.t, at: (s: number) => resize(full, s, s), crop: (b: Box, s: number) => resize(full, s, s, b), full: () => full };
    }
  } finally { p.kill('SIGKILL'); }
}

/** Encodes a frame as JPEG, with an optional box drawn on it. */
export function jpeg(p: Pixels, width = 960, box: Box | null = null): Promise<Uint8Array> {
  const draw = box ? [`drawbox=x=${Math.round(box[0] * p.width)}:y=${Math.round(box[1] * p.height)}:w=${Math.max(2, Math.round((box[2] - box[0]) * p.width))}:h=${Math.max(2, Math.round((box[3] - box[1]) * p.height))}:color=yellow:t=4`] : [];
  const f = spawn('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${p.width}x${p.height}`, '-i', 'pipe:0', '-vf', [...draw, `scale='min(${width},iw)':-2`].join(','), '-frames:v', '1', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'], { stdio: ['pipe', 'pipe', 'ignore'] });
  return new Promise((ok, no) => { const out: Buffer[] = []; f.stdout.on('data', (d) => out.push(d)); f.on('error', no); f.stdin.on('error', () => {}); f.on('close', (c) => (c === 0 && out.length ? ok(new Uint8Array(Buffer.concat(out))) : no(new Error('The still could not be made.')))); f.stdin.end(p.data); });
}
