import { groundIsUsable, ANIMALS, BAGS, EVENT_TYPES, VEHICLES, type Box, type EngineEvent, type EventType, type FrameObservation, type Point, type RuleSettings, type SceneConfig, type Zone } from './contract.ts';
import { Tracker, centre, foot, iou, type Track } from './tracker.ts';

export function inside(p: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
/** Homography from image fractions to ground metres, solved from four point pairs. */
export function homography(from: Point[], to: Point[]): (p: Point) => Point {
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!, [u, v] = to[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    const d = a[c]![c]!; if (Math.abs(d) < 1e-12) throw new Error('The four calibration points must not lie on one line.');
    for (let k = c; k < 9; k++) a[c]![k]! /= d;
    for (let r = 0; r < 8; r++) if (r !== c) { const f = a[r]![c]!; for (let k = c; k < 9; k++) a[r]![k]! -= f * a[c]![k]!; }
  }
  const h = a.map((r) => r[8]!);
  return ([x, y]) => { const w = h[6]! * x + h[7]! * y + 1; return [(h[0]! * x + h[1]! * y + h[2]!) / w, (h[3]! * x + h[4]! * y + h[5]!) / w]; };
}

const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? s[s.length >> 1]! : 0; };
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const union = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

interface Open { type: EventType; key: string; startS: number; lastS: number; peak: number; bbox: Box | null; tracks: Set<number>; why: string; evidence: number; hits: number }

/** Turns per-frame observations into events. Pure and deterministic, so every rule can be unit tested without a model. */
export class RuleEngine {
  readonly tracker = new Tracker();
  private open = new Map<string, Open>();
  private done: Open[] = [];
  private opened: Open[] = [];
  private toGround: ((p: Point) => Point) | null;
  private smooth: Record<string, number[]> = {};
  private lastSide = new Map<number, number>();
  private vehicles = new Set<number>();
  private people = new Set<number>();
  private crowdSpeed: number[] = [];

  constructor(private scene: SceneConfig, private rules: RuleSettings, private aspect: number, private headThresholds: Record<string, number>) {
    this.toGround = scene.ground && groundIsUsable(scene.ground) ? homography(scene.ground.image, scene.ground.metres) : null;
  }

  /** Raises or extends an event. `gap` is how long it may pause before a new event starts. */
  private raise(type: EventType, key: string, t: number, conf: number, bbox: Box | null, tracks: number[], why: string, startS = t, gap = 4) {
    if (this.rules.disabled.includes(type)) return;
    const k = `${type}:${key}`, cur = this.open.get(k);
    if (cur && t - cur.lastS <= gap) {
      cur.lastS = t; cur.hits++; tracks.forEach((x) => cur.tracks.add(x));
      if (conf > cur.peak) { cur.peak = conf; cur.bbox = bbox; cur.why = why; cur.evidence = t; }
      return;
    }
    if (cur) this.done.push(cur);
    const o: Open = { type, key, startS, lastS: t, peak: conf, bbox, tracks: new Set(tracks), why, evidence: t, hits: 1 };
    this.open.set(k, o); this.opened.push(o);
  }

  private at(k: Track, t: number) { let p = k.points[0]!; for (const q of k.points) if (q.t <= t + 1e-6) p = q; else break; return p; }
  /** Usual time between pictures. A slow machine skips pictures, so time windows stretch to hold enough of them. */
  private pace = 0; private steps: number[] = []; private lastT: number | null = null;
  private since(k: Track, window: number) { const s = Math.max(window, this.pace * 4), end = k.points[k.points.length - 1]!.t; return k.points.filter((p) => p.t >= end - s - 1e-6); }
  /** Displacement over the window in box heights, corrected for frame aspect. */
  private moved(k: Track, s: number) {
    const w = this.since(k, s); if (w.length < 2) return 0;
    const a = centre(w[0]!.box), b = centre(w[w.length - 1]!.box), h = Math.max(1e-3, median(w.map((p) => p.box[3] - p.box[1])));
    return Math.hypot((b[0] - a[0]) * this.aspect, b[1] - a[1]) / h;
  }
  /** Seconds the object has stayed within a third of its own height of where it is now. */
  private still(k: Track) {
    const end = k.points[k.points.length - 1]!, c = centre(end.box), h = end.box[3] - end.box[1]; let from = end.t;
    for (let i = k.points.length - 1; i >= 0; i--) { const p = k.points[i]!, q = centre(p.box); if (Math.hypot((q[0] - c[0]) * this.aspect, q[1] - c[1]) > h * 0.33) break; from = p.t; }
    return end.t - from;
  }
  private groundVelocity(k: Track, s = 1): Point | null {
    if (!this.toGround) return null; const w = this.since(k, s); if (w.length < 3) return null;
    const dt = w[w.length - 1]!.t - w[0]!.t; if (dt < 0.5 * s) return null;
    const a = this.toGround(foot(w[0]!.box)), b = this.toGround(foot(w[w.length - 1]!.box));
    return [(b[0] - a[0]) / dt, (b[1] - a[1]) / dt];
  }
  private speedAt(k: Track, t: number, window = 0.8) {
    const s = Math.max(window, this.pace * 2), w = k.points.filter((p) => p.t >= t - s && p.t <= t + 1e-6); if (w.length < 2) return null;
    const a = centre(w[0]!.box), b = centre(w[w.length - 1]!.box), h = median(w.map((p) => p.box[3] - p.box[1]));
    return Math.hypot((b[0] - a[0]) * this.aspect, b[1] - a[1]) / Math.max(h, 1e-3) / Math.max(w[w.length - 1]!.t - w[0]!.t, 1e-3);
  }

  step(o: FrameObservation) {
    const t = o.t; if (this.lastT !== null) { this.steps.push(t - this.lastT); if (this.steps.length > 9) this.steps.shift(); this.pace = median(this.steps); } this.lastT = t;
    const live = this.tracker.update(t, o.detections.filter((d) => d.cls !== 'traffic light'));
    const known = live.filter((k) => k.hits >= 3), box = (k: Track) => k.points[k.points.length - 1]!.box, conf = (k: Track) => median(k.points.slice(-5).map((p) => p.score));
    const cars = known.filter((k) => VEHICLES.has(k.cls)), folk = known.filter((k) => k.cls === 'person');
    cars.forEach((k) => this.vehicles.add(k.id)); folk.forEach((k) => this.people.add(k.id));
    const two = cars.filter((k) => k.cls === 'motorcycle' || k.cls === 'bicycle');
    const riding = (p: Track) => [...two, ...cars.filter((c) => c.cls !== 'bicycle' && c.cls !== 'motorcycle')].some((m) => {
      const b = box(p), v = box(m), ix = Math.min(b[2], v[2]) - Math.max(b[0], v[0]), iy = Math.min(b[3], v[3]) - Math.max(b[1], v[1]);
      return ix > 0 && iy > 0 && (ix * iy) / ((b[2] - b[0]) * (b[3] - b[1])) > 0.25;
    });
    const zones = (kind: Zone['kind']) => this.scene.zones.filter((z) => z.kind === kind && z.polygon.length >= 3);
    const seen = (k: Track, z: Zone, s: number) => { const w = this.since(k, s); return w.length >= 3 && w[w.length - 1]!.t - w[0]!.t >= s * 0.7 && w.every((p) => inside(foot(p.box), z.polygon)); };

    for (const z of zones('road')) {
      const inZone = cars.filter((k) => inside(foot(box(k)), z.polygon));
      if (z.direction) for (const k of inZone) {
        const w = this.since(k, 1.5); if (w.length < 4 || this.moved(k, 1.5) < 0.6) continue;
        const a = centre(w[0]!.box), b = centre(w[w.length - 1]!.box), d: Point = [(b[0] - a[0]) * this.aspect, b[1] - a[1]], z2: Point = [z.direction[0] * this.aspect, z.direction[1]];
        const cos = (d[0] * z2[0] + d[1] * z2[1]) / (Math.hypot(...d) * Math.hypot(...z2) || 1);
        if (cos < -0.7) this.raise('wrong_way', `${z.id}:${k.id}`, t, conf(k) * -cos, box(k), [k.id], `A ${k.cls} moved against the permitted direction in ${z.name}.`);
      }
      for (const k of inZone) if (k.cls !== 'bicycle' && this.still(k) >= this.rules.stalledSeconds)
        this.raise('stalled_vehicle', `${z.id}:${k.id}`, t, conf(k), box(k), [k.id], `A ${k.cls} has not moved in ${z.name} for ${Math.round(this.still(k))} seconds.`, t - this.still(k));
      for (const p of folk) if (!riding(p) && seen(p, z, 1))
        this.raise('pedestrian_on_road', `${z.id}`, t, conf(p), box(p), [p.id], `A person on foot is on the carriageway in ${z.name}.`);
      for (const k of known) if (ANIMALS.has(k.cls) && seen(k, z, 1))
        this.raise('animal_on_road', z.id, t, conf(k), box(k), [k.id], `An animal (${k.cls}) is on the carriageway in ${z.name}.`);
      const slow = inZone.filter((k) => (this.speedAt(k, t, 2) ?? 9) < 0.25);
      if (inZone.length >= this.rules.congestionVehicles && slow.length >= inZone.length * 0.6) {
        const key = `c:${z.id}`; (this.smooth[key] ??= []).push(t);
        if (t - this.smooth[key]![0]! >= 8) this.raise('congestion', z.id, t, slow.length / inZone.length, null, [], `${inZone.length} vehicles in ${z.name}, most of them barely moving.`, this.smooth[key]![0]!, 10);
      } else this.smooth[`c:${z.id}`] = [];
      if (z.speedLimitKmh && this.toGround) for (const k of inZone) {
        const v = this.groundVelocity(k); if (!v) continue; const kmh = Math.hypot(...v) * 3.6;
        if (kmh > z.speedLimitKmh * (1 + this.rules.speedTolerance) && kmh < 220)
          this.raise('overspeed', `${z.id}:${k.id}`, t, Math.min(1, conf(k)), box(k), [k.id], `A ${k.cls} measured about ${Math.round(kmh)} km/h where the limit is ${z.speedLimitKmh}. The figure is an estimate, not evidence for a penalty.`);
      }
    }
    for (const z of zones('emergency_access')) for (const k of cars) if (inside(foot(box(k)), z.polygon) && this.still(k) >= this.rules.stalledSeconds)
      this.raise('access_blocked', `${z.id}:${k.id}`, t, conf(k), box(k), [k.id], `A ${k.cls} is blocking ${z.name}.`, t - this.still(k));
    for (const z of zones('restricted')) for (const p of folk) if (seen(p, z, 1))
      this.raise('zone_intrusion', z.id, t, conf(p), box(p), [p.id], `A person entered ${z.name}.`);

    for (const m of two.filter((k) => k.cls === 'motorcycle')) {
      const b = box(m), w = b[2] - b[0], up: Box = [b[0] - w * 0.1, b[1] - (b[3] - b[1]) * 0.9, b[2] + w * 0.1, b[3]];
      const riders = folk.filter((p) => { const q = box(p), f = foot(q), c = centre(q); return c[0] > up[0] && c[0] < up[2] && c[1] > up[1] && f[1] < b[3] + (b[3] - b[1]) * 0.15 && iou(q, b) > 0.05; });
      if (riders.length >= 3) { const key = `r:${m.id}`; (this.smooth[key] ??= []).push(t); if (this.smooth[key]!.length >= 3) this.raise('triple_riding', `${m.id}`, t, Math.min(...riders.map(conf)), riders.map(box).reduce(union, b), [m.id, ...riders.map((r) => r.id)], `${riders.length} people appear to be on one motorcycle.`); }
    }

    for (const g of known.filter((k) => BAGS.has(k.cls))) {
      const b = box(g), h = b[3] - b[1], s = this.still(g);
      const near = folk.some((p) => { const q = box(p); return dist([foot(q)[0] * this.aspect, foot(q)[1]], [foot(b)[0] * this.aspect, foot(b)[1]]) < Math.max(h * 2.5, (q[3] - q[1]) * 0.8); });
      const key = `u:${g.id}`; if (near) this.smooth[key] = []; else (this.smooth[key] ??= []).push(t);
      const alone = this.smooth[key]!.length ? t - this.smooth[key]![0]! : 0;
      if (Math.min(s, alone) >= this.rules.unattendedSeconds) this.raise('unattended_object', `${g.id}`, t, conf(g), b, [g.id], `A ${g.cls} has been still with nobody near it for ${Math.round(Math.min(s, alone))} seconds.`, t - alone);
    }

    for (const p of folk) if (!riding(p)) {
      const ratio = (q: Box) => (q[3] - q[1]) / Math.max((q[2] - q[0]) * this.aspect, 1e-3);
      const low = this.since(p, 1.2); if (low.length < 3 || !low.every((q) => ratio(q.box) < 0.85) || low[low.length - 1]!.t - low[0]!.t < 0.8) continue;
      const before = p.points.filter((q) => q.t < low[0]!.t && q.t >= low[0]!.t - 2.5);
      if (before.length >= 2 && before.slice(0, Math.max(2, before.length >> 1)).every((q) => ratio(q.box) > 1.3) && box(p)[1] > before[0]!.box[1])
        this.raise('fall_suspected', `${p.id}`, t, conf(p), box(p), [p.id], 'A person went from upright to lying within about two seconds and stayed down.', low[0]!.t, 8);
    }

    const crowdZones = zones('crowd'), pool = crowdZones.length ? folk.filter((p) => crowdZones.some((z) => inside(foot(box(p)), z.polygon))) : folk;
    if (pool.length >= this.rules.crowdSize) this.raise('crowd_density', 'all', t, Math.min(1, pool.length / (this.rules.crowdSize * 1.5)), pool.map(box).reduce(union), [], `${pool.length} people counted, above the set limit of ${this.rules.crowdSize}.`, t, 10);
    if (pool.length >= 8) {
      const v = median(pool.map((p) => this.speedAt(p, t) ?? 0)), base = median(this.crowdSpeed.slice(-40, -5));
      if (this.crowdSpeed.length > 15 && v > 1.2 && v > base * 3) this.raise('crowd_surge', 'all', t, Math.min(1, v / 3), pool.map(box).reduce(union), [], `${pool.length} people suddenly began moving much faster than before.`);
      this.crowdSpeed.push(v);
    }

    this.contacts(t, cars, folk.filter((p) => !riding(p)), box, conf);
    this.signal(o, cars, box, conf);
    if (o.heads) this.scenes(o, folk);
  }

  private contacts(t: number, cars: Track[], folk: Track[], box: (k: Track) => Box, conf: (k: Track) => number) {
    const all = [...cars, ...folk];
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = cars[i]!, b = all[j]!;
      if (a.points[0]!.t > t - 1.2 || b.points[0]!.t > t - 1.2) continue;
      // A rider and their own two-wheeler always overlap; so do parked neighbours. Require contact that begins while something is moving, then a sudden stop.
      const was = iou(this.at(a, t - 1.2).box, this.at(b, t - 1.2).box), now = iou(box(a), box(b));
      const before = Math.max(this.speedAt(a, t - 0.6) ?? 0, this.speedAt(b, t - 0.6) ?? 0), after = Math.max(this.speedAt(a, t, 0.5) ?? 0, this.speedAt(b, t, 0.5) ?? 0);
      if (was < 0.02 && now > 0.08 && before > 1 && after < before * 0.3)
        this.raise('collision_suspected', `p:${[a.id, b.id].sort().join('-')}`, t, Math.min(0.7, 0.4 + (before - after) / 6) * Math.min(conf(a), conf(b)) / 0.8, union(box(a), box(b)), [a.id, b.id], `A ${a.cls} and a ${b.cls} came into contact and stopped abruptly.`);
      if (!this.toGround) continue;
      const va = this.groundVelocity(a), vb = this.groundVelocity(b); if (!va || !vb) continue;
      const pa = this.toGround(foot(box(a))), pb = this.toGround(foot(box(b))), r: Point = [pb[0] - pa[0], pb[1] - pa[1]], v: Point = [vb[0] - va[0], vb[1] - va[1]], vv = v[0] ** 2 + v[1] ** 2;
      if (vv < 9) continue;
      const ttc = -(r[0] * v[0] + r[1] * v[1]) / vv, gap = Math.hypot(r[0] + v[0] * ttc, r[1] + v[1] * ttc);
      if (ttc > 0 && ttc < 1.5 && gap < 1.2) this.raise('near_miss', [a.id, b.id].sort().join('-'), t, Math.min(1, 1.5 / (ttc + 1)) * Math.min(conf(a), conf(b)), union(box(a), box(b)), [a.id, b.id], `A ${a.cls} and a ${b.cls} were on course to meet in about ${ttc.toFixed(1)} seconds.`);
    }
  }

  private signal(o: FrameObservation, cars: Track[], box: (k: Track) => Box, conf: (k: Track) => number) {
    const s = this.scene.signal; if (!s) return;
    for (const k of cars) {
      const p = foot(box(k)), side = Math.sign(cross(s.stopLine[0], s.stopLine[1], p)), prev = this.lastSide.get(k.id);
      if (side) this.lastSide.set(k.id, side);
      if (!o.signalRed || !prev || !side || side === prev) continue;
      const q = foot(this.at(k, o.t - 0.8).box), d: Point = [p[0] - q[0], p[1] - q[1]], [a, b] = s.stopLine;
      const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (dist(a, b) ** 2 || 1);
      if (along >= 0 && along <= 1 && d[0] * s.direction[0] + d[1] * s.direction[1] > 0) this.raise('red_light_crossing', `${k.id}`, o.t, conf(k), box(k), [k.id], `A ${k.cls} crossed the stop line while the signal looked red.`);
    }
  }

  private scenes(o: FrameObservation, folk: Track[]) {
    const say: Record<string, [EventType, string]> = {
      crash_region: ['collision_suspected', 'The vehicles here look like a road collision.'], fire: ['fire', 'Flames appear to be visible.'],
      smoke: ['smoke', 'Smoke appears to be visible.'], altercation: ['physical_altercation', 'People appear to be in a physical struggle.'],
    };
    for (const [id, p] of Object.entries(o.heads!)) {
      const map = say[id]; if (!map) continue;
      const w = (this.smooth[`h:${id}`] ??= []); w.push(p); if (w.length > 3) w.shift();
      const mean = w.reduce((a, b) => a + b, 0) / w.length;
      if (w.length < 2 || mean < (this.headThresholds[id] ?? 0.5)) continue;
      if (id === 'altercation' && folk.length < 2) continue;
      const box = id === 'altercation' ? folk.map((k) => k.points[k.points.length - 1]!.box).reduce(union) : (o.headBoxes?.[id] ?? null);
      this.raise(map[0], 'scene', o.t, mean, box, [], map[1], o.t, 6);
    }
  }

  /** Events that began since the last call, for live cameras that cannot wait for the end. */
  fresh(): EngineEvent[] { const x = this.opened; this.opened = []; return x.map(shape); }
  counts() { return { vehicles: this.vehicles.size, people: this.people.size }; }
  finish(extra: EngineEvent[] = []): EngineEvent[] {
    // Track contact and the scene classifier can both fire for one crash: keep one event and say that both agreed.
    const all = [...this.done, ...this.open.values()].sort((a, b) => a.startS - b.startS), out: Open[] = [];
    for (const e of all) {
      const same = e.type === 'collision_suspected' && out.find((x) => x.type === e.type && e.startS - x.lastS < 4);
      if (!same) { out.push({ ...e }); continue; }
      const mixed = (same.key === 'scene') !== (e.key === 'scene');
      if (mixed && !same.why.endsWith('agree.')) { same.peak = 1 - (1 - same.peak) * (1 - e.peak); same.why = `${same.key === 'scene' ? e.why : same.why} The scene classifier and object movement agree.`; }
      else same.peak = Math.max(same.peak, e.peak);
      same.bbox ??= e.bbox; same.lastS = Math.max(same.lastS, e.lastS); e.tracks.forEach((x) => same.tracks.add(x));
    }
    return [...out.map(shape), ...extra].sort((a, b) => a.startS - b.startS);
  }
}
const shape = (e: Open): EngineEvent => ({
  type: e.type, label: EVENT_TYPES[e.type].label, severity: EVENT_TYPES[e.type].severity, confidence: +Math.min(0.99, e.peak).toFixed(3),
  startS: +Math.max(0, e.startS).toFixed(2), endS: +e.lastS.toFixed(2), bbox: e.bbox ? (e.bbox.map((x) => +Math.min(1, Math.max(0, x)).toFixed(4)) as Box) : null,
  trackIds: [...e.tracks], explanation: e.why, evidenceTimeS: +e.evidence.toFixed(2),
});
