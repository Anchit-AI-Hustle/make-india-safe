import { AudioEvents, AUDIO_RATE } from './audio.ts';
import type { Pixels } from './contract.ts';
import { Detector, type OrtLike } from './detector.ts';
import type { FrameSource, Models } from './engine.ts';
import { SceneHeads } from './heads.ts';

/** Downloads the models once; the browser cache and this Cache Storage entry keep them for later visits. */
async function fetchModel(url: string, onBytes: (n: number) => void): Promise<Uint8Array> {
  const cache = await globalThis.caches?.open('mis-engine-v1').catch(() => null), hit = await cache?.match(url);
  const res = hit ?? (await fetch(url)); if (!res.ok || !res.body) throw new Error(`A model file could not be downloaded (${res.status}). Check the connection and try again.`);
  if (!hit) cache?.put(url, res.clone()).catch(() => {});
  const parts: Uint8Array[] = []; let size = 0; const r = res.body.getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); size += value.length; onBytes(value.length); }
  const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}

type Ort = typeof import('onnxruntime-web/wasm');
let loaded: Promise<Models> | null = null, audioModel: Promise<AudioEvents> | null = null;
const BYTES = 15434994 + 24427763;
export async function loadModels(base: string, opts: { audio?: boolean } = {}, onProgress: (share: number) => void = () => {}): Promise<Models> {
  // Loaded from its own address, not bundled: the runtime starts its background worker from the file it came from.
  const ort = (await import(/* @vite-ignore */ `${base}ort.wasm.min.mjs`)) as Ort;
  ort.env.wasm.wasmPaths = base; ort.env.wasm.proxy = true;
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const like = ort as unknown as OrtLike, o = { executionProviders: ['wasm'] };
  loaded ??= (async () => {
    let got = 0; const tick = (n: number) => onProgress(Math.min(1, (got += n) / BYTES));
    const [d, b, h] = await Promise.all([fetchModel(`${base}dfine-nano.onnx`, tick), fetchModel(`${base}dinov2-small-int8.onnx`, tick), fetch(`${base}heads.json`).then((r) => r.json())]);
    return { detector: await Detector.load(like, d, o), heads: await SceneHeads.load(like, b, h, o), audio: null, runtime: `onnxruntime-web, ${ort.env.wasm.numThreads} thread(s)` };
  })().catch((e) => { loaded = null; throw e; });
  const m = await loaded;
  if (opts.audio) audioModel ??= fetchModel(`${base}yamnet.onnx`, () => {}).then((b) => AudioEvents.load(like, b, o)).catch((e) => { audioModel = null; throw e; });
  return { ...m, audio: opts.audio ? await audioModel : null };
}

function painter(src: CanvasImageSource, w: number, h: number) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return (size: number, b = [0, 0, 1, 1]): Pixels => {
    canvas.width = canvas.height = size; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, b[0]! * w, b[1]! * h, Math.max(1, (b[2]! - b[0]!) * w), Math.max(1, (b[3]! - b[1]!) * h), 0, 0, size, size);
    return { width: size, height: size, data: ctx.getImageData(0, 0, size, size).data };
  };
}
const hash = async (f: Blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('');

export interface BrowserSource extends FrameSource { still: boolean; frameAt(t: number): Promise<HTMLCanvasElement>; /** The frame being analysed now, for a preview. */ current(): HTMLCanvasElement; close(): void }

export async function openFile(file: Blob & { name?: string }): Promise<BrowserSource> {
  const name = file.name ?? 'footage', sha256 = file.size < 300e6 ? await hash(file) : null;
  if (file.type.startsWith('image/')) {
    const bmp = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be opened. Use a JPEG, PNG or WebP file.'); }), read = painter(bmp, bmp.width, bmp.height);
    const canvas = () => { const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d')!.drawImage(bmp, 0, 0); return c; };
    return { name, sha256, width: bmp.width, height: bmp.height, durationS: 1.2, still: true, async *frames() { for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) yield { t, at: (s) => read(s), crop: (b, s) => read(s, b) }; }, frameAt: async () => canvas(), current: canvas, close: () => bmp.close() };
  }
  const video = document.createElement('video'), url = URL.createObjectURL(file); video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
  const fail = () => new Error('This browser cannot play the video. Convert it to MP4 (H.264) and try again.');
  await new Promise<void>((ok, no) => { video.onloadeddata = () => ok(); video.onerror = () => no(fail()); setTimeout(() => no(fail()), 20000); });
  if (!Number.isFinite(video.duration)) { video.currentTime = 1e7; await new Promise((r) => { video.ondurationchange = r; setTimeout(r, 5000); }); }
  if (!video.videoWidth || !Number.isFinite(video.duration)) throw fail();
  const seek = (t: number) => new Promise<void>((ok, no) => {
    const target = Math.min(t, Math.max(0, video.duration - 0.01)), timer = setTimeout(() => no(new Error('The video stopped responding while it was being read.')), 15000);
    video.onseeked = () => { clearTimeout(timer); ok(); }; video.currentTime = target;
  });
  const read = painter(video, video.videoWidth, video.videoHeight);
  const current = () => { const c = document.createElement('canvas'), k = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight)); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height); return c; };
  return {
    name, sha256, width: video.videoWidth, height: video.videoHeight, durationS: video.duration, still: false,
    async *frames(fps, maxS) { for (let n = 0; n / fps < Math.min(maxS, video.duration); n++) { await seek(n / fps); yield { t: n / fps, at: (s) => read(s), crop: (b, s) => read(s, b) }; } },
    current, async frameAt(t) { await seek(t); return current(); },
    async audio(maxS) {
      const ctx = new OfflineAudioContext(1, AUDIO_RATE, AUDIO_RATE), raw = await ctx.decodeAudioData(await file.arrayBuffer()).catch(() => null); if (!raw) return null;
      const mono = new Float32Array(Math.min(raw.length, Math.floor(maxS * AUDIO_RATE))); for (let c = 0; c < raw.numberOfChannels; c++) { const x = raw.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i]! += x[i]! / raw.numberOfChannels; } return mono;
    },
    close() { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); },
  };
}
