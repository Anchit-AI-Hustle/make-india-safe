export interface LiveCctvFeed {
  id: string;
  provider: 'india-authorised';
  city: string;
  country: string;
  name: string;
  lat: number;
  lon: number;
  imageUrl: string;
  videoUrl: string | null;
  updatedAt: string;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 15 * 1024 * 1024;

function isAllowedPublicFeedUrl(parsed: URL): boolean {
  if (parsed.protocol !== 'https:') return false;
  // India only: authorised Indian government camera hosts.
  if (parsed.hostname.endsWith('.gov.in') || parsed.hostname.endsWith('.nic.in')) return true;
  return false;
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

async function fetchJson<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'user-agent': 'MakeIndiaSafe-GodsEye/1.0' } });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveCctvFeeds(): Promise<{ feeds: LiveCctvFeed[]; counts: Record<string, number>; fetchedAt: string }> {
  // India-only: no foreign camera feeds. Indian feeds appear here only when an
  // authorised Indian camera owner connects them through the control room.
  return { feeds: [], counts: { 'india-authorised': 0 }, fetchedAt: new Date().toISOString() };
}

async function fetchMediaStrict(parsed: URL): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 6000);
  try {
    const upstream = await fetch(parsed.toString(), {
      signal: ac.signal,
      redirect: 'manual',
      headers: { 'user-agent': 'MakeIndiaSafe-GodsEye/1.0' },
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return new Response('Redirects are not permitted', { status: 403 });
    }
    if (!upstream.ok || !upstream.body) return new Response('Upstream unavailable', { status: 502 });
    const rawCt = (upstream.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
    const isOctet = rawCt === '' || rawCt === 'application/octet-stream' || rawCt === 'binary/octet-stream';
    if (!ALLOWED_IMAGE_TYPES.has(rawCt) && !isOctet) {
      return new Response('Unsupported media type', { status: 415 });
    }
    const maxBytes = rawCt === 'video/mp4' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    const cl = Number(upstream.headers.get('content-length') ?? 0);
    if (cl > maxBytes) return new Response('Media too large', { status: 413 });
    const buf = new Uint8Array(await upstream.arrayBuffer());
    if (buf.byteLength > maxBytes) return new Response('Media too large', { status: 413 });
    let finalCt = rawCt;
    if (isOctet) {
      if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) finalCt = 'image/jpeg';
      else if (buf.byteLength >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) finalCt = 'image/png';
      else if (buf.byteLength >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) finalCt = 'image/webp';
      else return new Response('Unsupported media type', { status: 415 });
    }
    return new Response(buf, {
      status: 200,
      headers: {
        'content-type': finalCt,
        'cache-control': 'no-store',
        'cross-origin-resource-policy': 'same-origin',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response('Upstream error or timeout', { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}


export async function proxyCctvFrame(rawUrl: string | null): Promise<Response> {
  if (!rawUrl) return new Response('Missing url', { status: 400 });
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { return new Response('Invalid url', { status: 400 }); }
  if (!isAllowedPublicFeedUrl(parsed)) {
    return new Response('Host or path not allowed', { status: 403 });
  }
  return fetchMediaStrict(parsed);
}

export async function proxyCustomCameraUrl(rawUrl: string | null): Promise<Response> {
  if (!rawUrl) return new Response('Missing url', { status: 400 });
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { return new Response('Invalid url', { status: 400 }); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || isPrivateOrLocalHost(parsed.hostname)) {
    return new Response('Custom camera URL blocked by SSRF policy', { status: 403 });
  }
  return fetchMediaStrict(parsed);
}
