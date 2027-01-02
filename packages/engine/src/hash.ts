/** SHA-256 in plain code, because the browser's own version cannot be used inside a synchronous step. Integrity only: it shows a record was not changed, never that it is true. */
const K = new Uint32Array(64), H0 = new Uint32Array(8);
{ let n = 2, i = 0; const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0; while (i < 64) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { if (i < 8) H0[i] = frac(Math.sqrt(n)); K[i++] = frac(Math.cbrt(n)); } n++; } }
const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export function sha256Hex(text: string): string {
  const src = new TextEncoder().encode(text), b = new Uint8Array((((src.length + 8) >> 6) + 1) * 64); b.set(src); b[src.length] = 0x80;
  const v = new DataView(b.buffer); v.setUint32(b.length - 8, Math.floor(src.length / 2 ** 29)); v.setUint32(b.length - 4, (src.length << 3) >>> 0);
  const h = Uint32Array.from(H0), w = new Uint32Array(64);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const x = w[i - 15]!, y = w[i - 2]!; w[i] = w[i - 16]! + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10)); }
    let [a, c, d, e, f, g, j, k] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (rot(f, 6) ^ rot(f, 11) ^ rot(f, 25)) + ((f & g) ^ (~f & j)) + K[i]! + w[i]!) >>> 0, t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) >>> 0;
      k = j; j = g; g = f; f = (e + t1) >>> 0; e = d; d = c; c = a; a = (t1 + t2) >>> 0;
    }
    [a, c, d, e, f, g, j, k].forEach((x, i) => { h[i] = h[i]! + x; });
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}
