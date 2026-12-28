import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256 = (x: string | Uint8Array) => createHash('sha256').update(x).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const hmac = (key: Uint8Array, x: string) => createHmac('sha256', key).update(x).digest('hex');
export const same = (a: string, b: string) => { const x = Buffer.from(sha256(a)), y = Buffer.from(sha256(b)); return timingSafeEqual(x, y); };

/** AES-256-GCM. `label` ties the ciphertext to its record, so a blob moved to another row will not open. */
export function seal(key: Uint8Array, data: Uint8Array, label: string): Uint8Array {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(label));
  const body = Buffer.concat([c.update(data), c.final()]); return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body]));
}
export function open(key: Uint8Array, box: Uint8Array, label: string): Uint8Array {
  const b = Buffer.from(box), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAAD(Buffer.from(label)); d.setAuthTag(b.subarray(12, 28));
  return new Uint8Array(Buffer.concat([d.update(b.subarray(28)), d.final()]));
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b: Uint8Array) { let bits = '', out = ''; for (const x of b) bits += x.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; }
export const newTotpSecret = () => base32(randomBytes(20));
export function totp(secret: string, step: number) {
  let bits = ''; for (const c of secret) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2))), msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(msg).digest(), o = h[19]! & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Returns the matching 30-second step, or 0. A step that was already used is refused. */
export function checkTotp(secret: string, code: string, last: number, now = Date.now()) {
  const s = Math.floor(now / 30000); for (const k of [s, s - 1, s + 1]) if (k > last && same(totp(secret, k), code)) return k; return 0;
}
