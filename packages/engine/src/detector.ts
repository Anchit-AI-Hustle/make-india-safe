import type { Box, Detection, Pixels } from './contract.ts';

/** COCO classes the rules use. Everything else the detector reports is dropped. */
const COCO: Record<number, string> = { 0: 'person', 1: 'bicycle', 2: 'car', 3: 'motorcycle', 5: 'bus', 7: 'truck', 9: 'traffic light', 16: 'dog', 17: 'horse', 18: 'sheep', 19: 'cow', 20: 'elephant', 24: 'backpack', 26: 'handbag', 28: 'suitcase' };

export interface OrtLike {
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
  InferenceSession: { create(model: Uint8Array | ArrayBuffer | string, options?: object): Promise<OrtSession> };
}
export interface OrtSession { inputNames: readonly string[]; outputNames: readonly string[]; run(feeds: Record<string, never>): Promise<Record<string, { data: unknown; dims: readonly number[] }>> }

/** RGBA pixels, already resized, to a normalised CHW tensor. */
export function toTensor(p: Pixels, mean = [0, 0, 0], std = [1, 1, 1]): Float32Array {
  const n = p.width * p.height, out = new Float32Array(3 * n);
  for (let c = 0; c < 3; c++) { const m = mean[c]!, s = 1 / (255 * std[c]!), o = c * n, b = m / std[c]!; for (let i = 0; i < n; i++) out[o + i] = p.data[i * 4 + c]! * s - b; }
  return out;
}
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function decode(logits: Float32Array, boxes: Float32Array, queries: number, classes: number, minScore: number): Detection[] {
  const found: Detection[] = [];
  for (let q = 0; q < queries; q++) {
    let best = -1, score = -Infinity;
    for (let c = 0; c < classes; c++) { const x = logits[q * classes + c]!; if (x > score) { score = x; best = c; } }
    const cls = COCO[best], s = sigmoid(score);
    if (!cls || s < minScore) continue;
    const [cx, cy, w, h] = [boxes[q * 4]!, boxes[q * 4 + 1]!, boxes[q * 4 + 2]!, boxes[q * 4 + 3]!];
    const k = (x: number) => Math.min(1, Math.max(0, x));
    found.push({ cls, score: s, box: [k(cx - w / 2), k(cy - h / 2), k(cx + w / 2), k(cy + h / 2)] as Box });
  }
  return found.sort((a, b) => b.score - a.score);
}

export class Detector {
  static readonly SIZE = 640;
  private constructor(private ort: OrtLike, private session: OrtSession) {}
  static async load(ort: OrtLike, model: Uint8Array, options?: object) { return new Detector(ort, await ort.InferenceSession.create(model, options)); }
  async detect(p: Pixels, minScore = 0.25): Promise<Detection[]> {
    const input = new this.ort.Tensor('float32', toTensor(p), [1, 3, p.height, p.width]);
    const out = await this.session.run({ [this.session.inputNames[0]!]: input } as never);
    const lo = out['logits']!, bx = out['pred_boxes']!;
    return decode(lo.data as Float32Array, bx.data as Float32Array, lo.dims[1]!, lo.dims[2]!, minScore);
  }
}
