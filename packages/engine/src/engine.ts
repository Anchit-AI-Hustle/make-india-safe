import { CONTRACT, DEFAULT_RULES, ENGINE_VERSION, type AnalyseOptions, type Box, type Detection, type EngineEvent, type EngineResult, type Pixels } from './contract.ts';
import type { AudioEvents } from './audio.ts';
import type { Detector } from './detector.ts';
import type { SceneHeads } from './heads.ts';
import { grow } from './pixels.ts';
import { RuleEngine } from './rules.ts';
import { iou } from './tracker.ts';

/** Where frames come from. The browser and Node each provide one; the engine itself never touches a network or a disk. */
export interface FrameSource {
  name: string; width: number; height: number; durationS: number; sha256: string | null;
  /** One picture shown for a moment, so every frame is classified. */
  still?: boolean;
  frames(fps: number, maxS: number): AsyncIterable<{ t: number; at(size: number): Pixels; crop(box: Box, size: number): Pixels; /** The whole frame, where the source keeps it. */ full?(): Pixels }>;
  audio?(maxS: number): Promise<Float32Array | null>;
}
export interface Progress { t: number; durationS: number; detections: Detection[]; heads: Record<string, number> | null; phase: 'video' | 'audio' }
export interface Models { detector: Detector; heads: SceneHeads | null; audio: AudioEvents | null; runtime: string }

export const MODEL_CARDS = {
  detector: { id: 'D-FINE nano (COCO)', version: 'ustc-community/dfine-nano-coco', licence: 'Apache-2.0' },
  heads: { id: 'DINOv2 small with safety classifiers', version: 'facebook/dinov2-small', licence: 'Apache-2.0' },
  audio: { id: 'YAMNet', version: 'google/yamnet/1', licence: 'Apache-2.0' },
};

/** Places a crash could be: each touching pair of vehicles, then each vehicle. */
export function crashRegions(detections: Detection[], limit = 6): Box[] {
  const v = detections.filter((d) => d.score > 0.3 && ['car', 'motorcycle', 'bus', 'truck'].includes(d.cls)).map((d) => d.box).filter((b, i, a) => !a.slice(0, i).some((x) => iou(x, b) >= 0.7)).slice(0, 12), pairs: Box[] = [];
  v.forEach((a, i) => v.slice(i + 1).forEach((b) => { if (iou(a, b) > 0.02) pairs.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]); }));
  return [...pairs.slice(0, limit), ...v].slice(0, limit);
}
async function classify(heads: SceneHeads, f: { at(size: number): Pixels; crop(box: Box, size: number): Pixels }, detections: Detection[], crash: boolean) {
  const scores = await heads.classify(f.at(224)); delete scores['crash_region']; const boxes: Record<string, Box> = {};
  if (crash) for (const b of crashRegions(detections)) { const p = (await heads.classify(f.crop(grow(b, 0.15), 224)))['crash_region'] ?? 0; if (p > (scores['crash_region'] ?? 0)) { scores['crash_region'] = p; boxes['crash_region'] = b; } }
  return { scores, boxes };
}

/** Share of saturated red in the lamp area. Null when the lamp is too dark to read. */
export function lampIsRed(p: Pixels): boolean | null {
  let red = 0, lit = 0; const n = p.width * p.height;
  for (let i = 0; i < n; i++) { const r = p.data[i * 4]!, g = p.data[i * 4 + 1]!, b = p.data[i * 4 + 2]!, m = Math.max(r, g, b); if (m < 120 || m - Math.min(r, g, b) < 60) continue; lit++; if (r === m && g < r * 0.6 && b < r * 0.65) red++; }
  return lit < n * 0.01 ? null : red / lit > 0.6;
}

export async function analyse(source: FrameSource, models: Models, options: AnalyseOptions = {}, onProgress?: (p: Progress) => void, onEvent?: (e: EngineEvent, frame: Pixels | null) => void): Promise<EngineResult> {
  const sampleFps = Math.min(10, Math.max(1, options.sampleFps ?? 5)), headEvery = options.headEvery ?? (source.still ? 1 : sampleFps), scene = options.scene ?? { zones: [] };
  const maxS = Math.min(source.durationS || Infinity, options.maxDurationS ?? 600), started = performance.now();
  const settings = { ...DEFAULT_RULES, ...options.rules }, rules = new RuleEngine(scene, settings, source.width / source.height, models.heads?.thresholds() ?? {});
  const took: number[] = []; let n = 0, lastT = 0;
  for await (const f of source.frames(sampleFps, maxS)) {
    options.signal?.throwIfAborted();
    const s = performance.now(), detections = await models.detector.detect(f.at(640), options.minScore ?? 0.25); took.push(performance.now() - s);
    const heads = models.heads && headEvery > 0 && n % headEvery === 0 ? await classify(models.heads, f, detections, !settings.disabled.includes('collision_suspected')) : null;
    rules.step({ t: f.t, detections, ...(heads ? { heads: heads.scores, headBoxes: heads.boxes } : {}), signalRed: scene.signal ? lampIsRed(f.crop(scene.signal.lamp, 24)) : null });
    if (onEvent) for (const e of rules.fresh()) onEvent(e, f.full?.() ?? null);
    n++; lastT = f.t; onProgress?.({ t: f.t, durationS: maxS, detections, heads: heads?.scores ?? null, phase: 'video' });
  }
  if (!n) throw new Error('No frames could be read from this footage.');
  let sounds: Awaited<ReturnType<AudioEvents['analyse']>> = [];
  if (options.audio && models.audio && source.audio) { onProgress?.({ t: lastT, durationS: maxS, detections: [], heads: null, phase: 'audio' }); const x = await source.audio(maxS); if (x) sounds = await models.audio.analyse(x); }
  const wallMs = Math.round(performance.now() - started), covered = Math.max(lastT, 1 / sampleFps);
  return {
    contract: CONTRACT, engineVersion: ENGINE_VERSION,
    models: [MODEL_CARDS.detector, ...(models.heads ? [MODEL_CARDS.heads] : []), ...(options.audio && models.audio ? [MODEL_CARDS.audio] : [])],
    source: { name: source.name, durationS: +(source.durationS || covered).toFixed(2), analysedS: +Math.min(source.durationS || Infinity, maxS, lastT + 1 / sampleFps).toFixed(2), width: source.width, height: source.height, sha256: source.sha256 },
    settings: { sampleFps, headEvery, audio: Boolean(options.audio && models.audio) },
    performance: { framesAnalysed: n, wallMs, detectMsMedian: Math.round([...took].sort((a, b) => a - b)[took.length >> 1]!), realTimeFactor: +(covered / (wallMs / 1000)).toFixed(2), runtime: models.runtime },
    counts: rules.counts(), events: rules.finish(sounds),
  };
}
