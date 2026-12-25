import type { Box, Pixels } from './contract.ts';

/** Area-averaging resize of a region, so small models see the same picture on every platform. */
export function resize(p: Pixels, w: number, h: number, box: Box = [0, 0, 1, 1]): Pixels {
  const x0 = Math.floor(box[0] * p.width), y0 = Math.floor(box[1] * p.height), sw = Math.max(1, Math.ceil(box[2] * p.width) - x0), sh = Math.max(1, Math.ceil(box[3] * p.height) - y0);
  const out = new Uint8ClampedArray(w * h * 4), s = p.data, W = p.width;
  const down = sw >= w && sh >= h;
  for (let y = 0; y < h; y++) {
    const fy = ((y + 0.5) * sh) / h - 0.5, ya = down ? Math.floor((y * sh) / h) : Math.max(0, Math.floor(fy)), yb = down ? Math.max(ya + 1, Math.floor(((y + 1) * sh) / h)) : Math.min(sh - 1, ya + 1), wy = Math.max(0, fy - ya);
    for (let x = 0; x < w; x++) {
      const fx = ((x + 0.5) * sw) / w - 0.5, xa = down ? Math.floor((x * sw) / w) : Math.max(0, Math.floor(fx)), xb = down ? Math.max(xa + 1, Math.floor(((x + 1) * sw) / w)) : Math.min(sw - 1, xa + 1), wx = Math.max(0, fx - xa), o = (y * w + x) * 4;
      if (down) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let v = ya; v < yb; v++) for (let u = xa; u < xb; u++) { const i = ((y0 + v) * W + x0 + u) * 4; r += s[i]!; g += s[i + 1]!; b += s[i + 2]!; n++; }
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
      } else for (let c = 0; c < 3; c++) {
        const i = (v: number, u: number) => s[((y0 + v) * W + x0 + u) * 4 + c]!;
        out[o + c] = (i(ya, xa) * (1 - wx) + i(ya, xb) * wx) * (1 - wy) + (i(yb, xa) * (1 - wx) + i(yb, xb) * wx) * wy;
      }
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}
/** Grows a box by a share of its size and keeps it inside the frame. */
export const grow = (b: Box, m: number): Box => { const w = (b[2] - b[0]) * m, h = (b[3] - b[1]) * m; return [Math.max(0, b[0] - w), Math.max(0, b[1] - h), Math.min(1, b[2] + w), Math.min(1, b[3] + h)]; };
