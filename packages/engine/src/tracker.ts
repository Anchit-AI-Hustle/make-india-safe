import type { Box, Detection } from './contract.ts';
import { VEHICLES } from './contract.ts';

export interface TrackPoint { t: number; box: Box; score: number }
export interface Track { id: number; cls: string; points: TrackPoint[]; misses: number; hits: number; votes: Record<string, number>; v: Box }

/** Overlap of two boxes after growing each by `pad` of its own size, which keeps fast objects matched at low frame rates. */
export function iou(a: Box, b: Box, pad = 0): number {
  const g = (x: Box): Box => { const w = (x[2] - x[0]) * pad, h = (x[3] - x[1]) * pad; return [x[0] - w, x[1] - h, x[2] + w, x[3] + h]; };
  const p = g(a), q = g(b);
  const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((p[2] - p[0]) * (p[3] - p[1]) + (q[2] - q[0]) * (q[3] - q[1]) - inter);
}
export const centre = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] as [number, number];
export const foot = (b: Box) => [(b[0] + b[2]) / 2, b[3]] as [number, number];

/** Minimum-cost assignment (Hungarian). Returns the column for each row, or -1. */
export function assign(cost: number[][], limit: number): number[] {
  const n = cost.length, m = cost[0]?.length ?? 0;
  if (!n || !m) return Array(n).fill(-1);
  const size = Math.max(n, m), big = 1e6;
  const c = (i: number, j: number) => (i < n && j < m ? Math.min(cost[i]![j]!, big) : big);
  const u = Array(size + 1).fill(0), v = Array(size + 1).fill(0), p = Array(size + 1).fill(0), way = Array(size + 1).fill(0);
  for (let i = 1; i <= size; i++) {
    p[0] = i; let j0 = 0; const minv = Array(size + 1).fill(Infinity), used = Array(size + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= size; j++) if (!used[j]) {
        const cur = c(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= size; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j] >= 1 && p[j] <= n && cost[p[j] - 1]![j - 1]! <= limit) out[p[j] - 1] = j - 1;
  return out;
}

const family = (c: string) => (VEHICLES.has(c) && c !== 'bicycle' && c !== 'motorcycle' ? 'motor' : c);

/** ByteTrack-style two-pass association: confident boxes first, then weak boxes to rescue tracks that would be lost. */
export class Tracker {
  tracks: Track[] = [];
  finished: Track[] = [];
  private next = 1;
  private gap = 0; private lastT: number | null = null;
  constructor(private high = 0.45, private maxMissS = 1.2) {}

  update(t: number, dets: Detection[]): Track[] {
    // Smoothed time between pictures, so one missed picture on a slow machine does not end a track.
    if (this.lastT !== null) this.gap = this.gap ? 0.8 * this.gap + 0.2 * (t - this.lastT) : t - this.lastT; this.lastT = t;
    const predicted = this.tracks.map((k) => {
      const last = k.points[k.points.length - 1]!, dt = t - last.t;
      return last.box.map((x, i) => x + k.v[i]! * dt) as Box;
    });
    const free = new Set(this.tracks.map((_, i) => i));
    const pass = (pool: Detection[], pad: number, minIou: number) => {
      const rows = [...free];
      const cost = rows.map((r) => pool.map((d) => (family(d.cls) === family(this.tracks[r]!.cls) ? 1 - iou(predicted[r]!, d.box, pad) : 1e6)));
      const got = assign(cost, 1 - minIou), used = new Set<number>();
      got.forEach((j, k) => { if (j < 0) return; used.add(j); free.delete(rows[k]!); this.extend(this.tracks[rows[k]!]!, t, pool[j]!); });
      return pool.filter((_, j) => !used.has(j));
    };
    const strong = dets.filter((d) => d.score >= this.high), weak = dets.filter((d) => d.score < this.high);
    const left = pass(strong, 0.3, 0.12);
    pass(weak, 0.1, 0.3);
    for (const i of free) this.tracks[i]!.misses++;
    for (const d of left) this.tracks.push({ id: this.next++, cls: d.cls, points: [{ t, box: d.box, score: d.score }], misses: 0, hits: 1, votes: { [d.cls]: d.score }, v: [0, 0, 0, 0] });
    this.tracks = this.tracks.filter((k) => {
      if (t - k.points[k.points.length - 1]!.t <= Math.max(this.maxMissS, this.gap * 2.5)) return true;
      this.finished.push(k); return false;
    });
    return this.tracks.filter((k) => k.misses === 0 || k.points[k.points.length - 1]!.t === t);
  }

  private extend(k: Track, t: number, d: Detection) {
    const last = k.points[k.points.length - 1]!, dt = Math.max(t - last.t, 1e-3);
    k.v = k.v.map((v, i) => (k.hits < 2 ? (d.box[i]! - last.box[i]!) / dt : 0.5 * v + (0.5 * (d.box[i]! - last.box[i]!)) / dt)) as Box;
    k.points.push({ t, box: d.box, score: d.score });
    k.hits++; k.misses = 0; k.votes[d.cls] = (k.votes[d.cls] ?? 0) + d.score;
    k.cls = Object.entries(k.votes).sort((a, b) => b[1] - a[1])[0]![0];
  }
  all() { return [...this.finished, ...this.tracks]; }
}
