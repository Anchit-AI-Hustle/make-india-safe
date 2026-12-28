import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type Box, type Detection, type FrameObservation, type RuleSettings, type SceneConfig } from '../src/contract.ts';
import { crashRegions, lampIsRed } from '../src/engine.ts';
import { RuleEngine } from '../src/rules.ts';

// Synthetic movement, not footage: it checks the arithmetic of each rule.
const FPS = 5, all: SceneConfig['zones'][0]['polygon'] = [[0, 0], [1, 0], [1, 1], [0, 1]];
const road = (x: Partial<SceneConfig['zones'][0]> = {}): SceneConfig => ({ zones: [{ id: 'r', name: 'Main road', kind: 'road', polygon: all, ...x }] });
const at = (cls: string, cx: number, cy: number, w = 0.1, h = 0.1, score = 0.9): Detection => ({ cls, score, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] });
function play(seconds: number, frame: (t: number) => Detection[], scene: SceneConfig = { zones: [] }, rules: Partial<RuleSettings> = {}, more: (t: number) => Partial<FrameObservation> = () => ({})) {
  const r = new RuleEngine(scene, { ...DEFAULT_RULES, ...rules }, 16 / 9, { fire: 0.5, crash_region: 0.5, altercation: 0.6 });
  for (let n = 0; n <= seconds * FPS; n++) r.step({ t: n / FPS, detections: frame(n / FPS), ...more(n / FPS) });
  const e = r.finish(); return { events: e, types: [...new Set(e.map((x) => x.type))], counts: r.counts() };
}
describe('road rules', () => {
  it('raises wrong way only against the marked direction', () => {
    const go = (d: number) => play(5, (t) => [at('car', 0.5 + d * (t - 2.5) * 0.12, 0.5)], road({ direction: [1, 0] })).types;
    expect(go(-1)).toContain('wrong_way'); expect(go(1)).not.toContain('wrong_way');
  });
  it('raises a stopped vehicle after the set time, and not for moving traffic', () => {
    const e = play(26, () => [at('car', 0.5, 0.5)], road()).events; expect(e.map((x) => x.type)).toEqual(['stalled_vehicle']); expect(e[0]!.startS).toBeLessThan(2);
    expect(play(15, () => [at('car', 0.5, 0.5)], road()).types).toEqual([]);
  });
  it('does not call a rider a pedestrian', () => {
    expect(play(4, () => [at('person', 0.5, 0.5, 0.05, 0.2)], road()).types).toContain('pedestrian_on_road');
    expect(play(4, (t) => [at('motorcycle', 0.3 + t * 0.08, 0.6, 0.08, 0.12), at('person', 0.3 + t * 0.08, 0.54, 0.05, 0.16)], road()).types).not.toContain('pedestrian_on_road');
  });
  it('measures speed from marked distances, and never without them', () => {
    const ground: SceneConfig['ground'] = { image: [[0, 0], [1, 0], [1, 1], [0, 1]], metres: [[0, 0], [50, 0], [50, 20], [0, 20]] };
    const drive = (kmh: number, g = true) => play(3, (t) => [at('car', 0.05 + (kmh / 3.6 / 50) * t, 0.5, 0.12, 0.12)], { ...road({ speedLimitKmh: 40 }), ...(g ? { ground } : {}) });
    const fast = drive(54); expect(fast.types).toContain('overspeed'); expect(Number(/about (\d+)/.exec(fast.events.find((e) => e.type === 'overspeed')!.explanation)![1])).toBeCloseTo(54, -1);
    expect(drive(36).types).not.toContain('overspeed'); expect(drive(54, false).types).not.toContain('overspeed');
  });
  it('raises a red-light crossing only on red and in the controlled direction', () => {
    const s: SceneConfig = { zones: [], signal: { lamp: [0, 0, 0.1, 0.1], stopLine: [[0.5, 0], [0.5, 1]], direction: [1, 0] } };
    const run = (red: boolean | null, d = 1) => play(4, (t) => [at('car', 0.5 + d * (t - 2) * 0.12, 0.5)], s, {}, () => ({ signalRed: red })).types;
    expect(run(true)).toContain('red_light_crossing'); expect(run(false)).not.toContain('red_light_crossing'); expect(run(null)).not.toContain('red_light_crossing'); expect(run(true, -1)).not.toContain('red_light_crossing');
  });
  it('raises a collision on contact and a sudden stop, not for parked neighbours', () => {
    const on = { disabled: [] };
    const hit = play(5, (t) => [at('car', Math.min(0.2 + t * 0.15, 0.5), 0.5, 0.12, 0.12), at('car', 0.58, 0.5, 0.12, 0.12)], { zones: [] }, on); expect(hit.types).toContain('collision_suspected');
    expect(play(8, () => [at('car', 0.5, 0.5, 0.12, 0.12), at('car', 0.58, 0.5, 0.12, 0.12)], { zones: [] }, on).types).toEqual([]);
    expect(play(5, (t) => [at('car', Math.min(0.2 + t * 0.15, 0.5), 0.5, 0.12, 0.12), at('car', 0.58, 0.5, 0.12, 0.12)]).types, 'off unless asked for').toEqual([]);
  });
});
describe('public safety rules', () => {
  it('raises an entry only inside a restricted area', () => {
    const z = (x: number): SceneConfig => ({ zones: [{ id: 'z', name: 'Tracks', kind: 'restricted', polygon: [[x, 0], [x + 0.4, 0], [x + 0.4, 1], [x, 1]] }] });
    const walk = () => [at('person', 0.2, 0.5, 0.05, 0.2)]; expect(play(3, walk, z(0)).types).toEqual(['zone_intrusion']); expect(play(3, walk, z(0.5)).types).toEqual([]);
  });
  it('raises an unattended bag only when nobody is near', () => {
    const bag = at('suitcase', 0.5, 0.8, 0.04, 0.06); expect(play(26, () => [bag]).types).toEqual(['unattended_object']); expect(play(26, () => [bag, at('person', 0.53, 0.72, 0.05, 0.25)]).types).toEqual([]);
  });
  it('raises a fall when someone goes from upright to lying, not for someone lying all along', () => {
    // A fall takes most of a second, so the box changes shape over a few pictures.
    expect(play(6, (t) => { const k = Math.min(1, Math.max(0, (t - 2.4) / 0.8)); return [at('person', 0.5, 0.5 + 0.1 * k, 0.06 + 0.12 * k, 0.3 - 0.2 * k)]; }).types).toContain('fall_suspected');
    expect(play(6, () => [at('person', 0.5, 0.6, 0.18, 0.1)]).types).toEqual([]);
  });
  it('counts a crowd against the set limit', () => {
    const crowd = (n: number) => () => Array.from({ length: n }, (_, i) => at('person', 0.05 + (i % 10) * 0.1, 0.2 + Math.floor(i / 10) * 0.3, 0.04, 0.2));
    expect(play(3, crowd(20), {zones: []}, { crowdSize: 15 }).types).toContain('crowd_density'); expect(play(3, crowd(10), { zones: [] }, { crowdSize: 15 }).types).toEqual([]);
  });
  it('needs two classifier readings in agreement, and two people for a fight', () => {
    const head = (id: string, v: (t: number) => number, d: Detection[] = []) => play(5, () => d, { zones: [] }, {}, (t) => (Number.isInteger(t) ? { heads: { [id]: v(t) } } : {})).types;
    expect(head('fire', () => 0.9)).toEqual(['fire']); expect(head('fire', (t) => (t === 2 ? 0.9 : 0.1))).toEqual([]); expect(head('altercation', () => 0.9)).toEqual([]);
    expect(head('altercation', () => 0.9, [at('person', 0.4, 0.5, 0.05, 0.3), at('person', 0.5, 0.5, 0.05, 0.3)])).toEqual(['physical_altercation']);
  });
  it('can switch an event off, and hands live events over once', () => {
    expect(play(4, () => [at('person', 0.5, 0.5, 0.05, 0.2)], road(), { disabled: ['pedestrian_on_road'] }).types).toEqual([]);
    const r = new RuleEngine(road(), DEFAULT_RULES, 1.7, {}); let n = 0; for (let i = 0; i < 40; i++) { r.step({ t: i / 5, detections: [at('person', 0.5, 0.5, 0.05, 0.2)] }); n += r.fresh().length; } expect(n).toBe(1);
  });
});
describe('helpers', () => {
  it('reads a lamp as red, green or unreadable', () => {
    const lamp = (r: number, g: number, b: number) => lampIsRed({ width: 8, height: 8, data: new Uint8ClampedArray(Array.from({ length: 64 }, () => [r, g, b, 255]).flat()) });
    expect(lamp(230, 40, 30)).toBe(true); expect(lamp(30, 220, 90)).toBe(false); expect(lamp(20, 20, 20)).toBe(null);
  });
  it('looks for a crash at touching vehicles first', () => {
    const a: Box = [0.1, 0.1, 0.3, 0.3], b: Box = [0.25, 0.1, 0.45, 0.3], c: Box = [0.7, 0.7, 0.8, 0.8]; const r = crashRegions([a, b, c].map((box) => ({ cls: 'car', score: 0.8, box })));
    expect(r[0]).toEqual([0.1, 0.1, 0.45, 0.3]); expect(r).toHaveLength(4);
  });
});

describe('findings of the independent review', () => {
  const picture = (still: boolean, durationS = 1.2) => ({ name: 'x', width: 64, height: 64, durationS, sha256: null, still, async *frames(fps: number, maxS: number) { const px = { width: 1, height: 1, data: new Uint8ClampedArray(4) }; for (let n = 0; n / fps < Math.min(maxS, durationS); n++) yield { t: n / fps, at: () => px, crop: () => px }; } });
  const models = { detector: { detect: async () => [] }, heads: { thresholds: () => ({ fire: 0.5 }), classify: async () => ({ fire: 0.99 }) }, audio: null, runtime: 'stub' } as unknown as import('../src/engine.ts').Models;
  it('can report a fire in a single picture', async () => { const { analyse } = await import('../src/engine.ts'); expect((await analyse(picture(true), models, { sampleFps: 5 })).events.map((e) => e.type)).toEqual(['fire']); });
  it('says how much of a long file was analysed', async () => { const { analyse } = await import('../src/engine.ts'); expect((await analyse(picture(false, 1200), models, { sampleFps: 1 })).source).toMatchObject({ durationS: 1200, analysedS: 600 }); });
  it('keeps watching when the ground points are unusable', async () => { const { analyse } = await import('../src/engine.ts'); expect((await analyse(picture(false), models, { scene: { zones: [], ground: { image: [[0, 0], [0.1, 0.1], [0.2, 0.2], [0.3, 0.3]], metres: [[0, 0], [1, 0], [1, 1], [0, 1]] } } })).contract).toBe('engine/v1'); });
});

describe('a slow machine that skips pictures', () => {
  it.each([2.2, 1.6, 1.1])('still sees a standing animal at about %s pictures a second', (fps) => {
    const r = new RuleEngine({ zones: [{ id: 'z', name: 'the road', kind: 'road', polygon: [[0, 0], [1, 0], [1, 1], [0, 1]] }] }, DEFAULT_RULES, 16 / 9, {});
    for (let n = 0; n < 15; n++) r.step({ t: n / fps + (n % 3) * 0.04, detections: [{ cls: 'cow', score: 0.8, box: [0.4, 0.4, 0.6, 0.7] }] });
    expect(r.finish([]).map((e) => e.type)).toEqual(['animal_on_road']);
  });
  it('does not call a glimpse an event', () => {
    const r = new RuleEngine({ zones: [{ id: 'z', name: 'the road', kind: 'road', polygon: [[0, 0], [1, 0], [1, 1], [0, 1]] }] }, DEFAULT_RULES, 16 / 9, {});
    for (let n = 0; n < 15; n++) r.step({ t: n / 1.6, detections: n < 2 ? [{ cls: 'cow', score: 0.8, box: [0.4, 0.4, 0.6, 0.7] }] : [] });
    expect(r.finish([])).toEqual([]);
  });
});
