import type { Pixels } from './contract.ts';
import { toTensor, type OrtLike, type OrtSession } from './detector.ts';

export interface HeadWeights { id: string; dim: number; threshold: number; bias: number; weights: string }
export interface HeadsFile { version: string; backbone: string; heads: HeadWeights[] }
interface Head { id: string; threshold: number; bias: number; w: Float32Array }

function floats(b64: string): Float32Array {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Float32Array(u.buffer);
}

/** Linear classifiers trained on frozen DINOv2 features. See eval/ for data, splits and scores. */
export class SceneHeads {
  static readonly SIZE = 224;
  private constructor(private ort: OrtLike, private session: OrtSession, readonly heads: Head[]) {}
  static async load(ort: OrtLike, backbone: Uint8Array, file: HeadsFile, options?: object) {
    const heads = file.heads.map((h) => ({ id: h.id, threshold: h.threshold, bias: h.bias, w: floats(h.weights) }));
    return new SceneHeads(ort, await ort.InferenceSession.create(backbone, options), heads);
  }
  async features(p: Pixels): Promise<Float32Array> {
    const input = new this.ort.Tensor('float32', toTensor(p, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]), [1, 3, p.height, p.width]);
    const out = await this.session.run({ [this.session.inputNames[0]!]: input } as never);
    const h = out[this.session.outputNames[0]!]!, d = h.dims[2]!, n = h.dims[1]!, x = h.data as Float32Array;
    const f = new Float32Array(2 * d);
    for (let i = 0; i < d; i++) { f[i] = x[i]!; let s = 0; for (let k = 1; k < n; k++) s += x[k * d + i]!; f[d + i] = s / (n - 1); }
    return f;
  }
  score(f: Float32Array): Record<string, number> {
    return Object.fromEntries(this.heads.map((h) => { let z = h.bias; for (let i = 0; i < f.length; i++) z += h.w[i]! * f[i]!; return [h.id, 1 / (1 + Math.exp(-z))]; }));
  }
  async classify(p: Pixels) { return this.score(await this.features(p)); }
  thresholds() { return Object.fromEntries(this.heads.map((h) => [h.id, h.threshold])); }
}
