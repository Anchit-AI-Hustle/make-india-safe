export interface LiveCctvFeed {
  id: string;
  provider: 'tfl-london' | 'nyc-dot' | 'caltrans-la' | 'lta-singapore';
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
  if (parsed.hostname === 'images.data.gov.sg') return true;
  if (parsed.hostname === 'webcams.nyctmc.org') return true;
  if (parsed.hostname === 'cwwp2.dot.ca.gov') return true;
  if (parsed.hostname === 's3-eu-west-1.amazonaws.com' && parsed.pathname.startsWith('/jamcams.tfl.gov.uk/')) return true;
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
  const [sg, tfl, nyc, cal] = await Promise.all([
    fetchJson<{ items?: { cameras?: { camera_id: string; timestamp: string; image: string; location: { latitude: number; longitude: number } }[] }[] }>('https://api.data.gov.sg/v1/transport/traffic-images'),
    fetchJson<{ id: string; commonName: string; lat: number; lon: number; additionalProperties?: { key: string; value: string }[] }[]>('https://api.tfl.gov.uk/Place/Type/JamCam'),
    fetchJson<{ id: string; name: string; latitude: number; longitude: number; imageUrl: string; isOnline: string }[]>('https://webcams.nyctmc.org/api/cameras'),
    fetchJson<{ data?: { cctv?: { index?: string; inService?: string; location?: { locationName?: string; latitude?: string; longitude?: string }; imageData?: { static?: { currentImageURL?: string }; streamingVideoURL?: string } } }[] }>('https://cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json'),
  ]);

  const now = new Date().toISOString();
  const feeds: LiveCctvFeed[] = [];
  const counts: Record<string, number> = { 'lta-singapore': 0, 'tfl-london': 0, 'nyc-dot': 0, 'caltrans-la': 0 };

  for (const c of (sg?.items?.[0]?.cameras ?? []).slice(0, 20)) {
    if (!c.image || !c.location) continue;
    feeds.push({
      id: `SG-LTA-${c.camera_id}`,
      provider: 'lta-singapore',
      city: 'Singapore',
      country: 'Singapore',
      name: `LTA Expressway Cam ${c.camera_id}`,
      lat: Number(c.location.latitude),
      lon: Number(c.location.longitude),
      imageUrl: c.image,
      videoUrl: null,
      updatedAt: c.timestamp || now,
    });
    counts['lta-singapore']!++;
  }

  for (const c of (tfl ?? []).filter((x) => x.additionalProperties?.some((p) => p.key === 'available' && p.value === 'true')).slice(0, 24)) {
    const img = c.additionalProperties?.find((p) => p.key === 'imageUrl')?.value;
    const vid = c.additionalProperties?.find((p) => p.key === 'videoUrl')?.value ?? null;
    if (!img) continue;
    feeds.push({
      id: `UK-TFL-${c.id.replace(/^JamCams_/, '')}`,
      provider: 'tfl-london',
      city: 'London',
      country: 'UK',
      name: c.commonName || c.id,
      lat: Number(c.lat),
      lon: Number(c.lon),
      imageUrl: img,
      videoUrl: vid,
      updatedAt: now,
    });
    counts['tfl-london']!++;
  }

  for (const c of (nyc ?? []).filter((x) => String(x.isOnline) === 'true' && x.imageUrl).slice(0, 24)) {
    feeds.push({
      id: `US-NYC-${c.id.slice(0, 6).toUpperCase()}`,
      provider: 'nyc-dot',
      city: 'New York',
      country: 'USA',
      name: c.name || 'NYC DOT Traffic Cam',
      lat: Number(c.latitude),
      lon: Number(c.longitude),
      imageUrl: c.imageUrl,
      videoUrl: null,
      updatedAt: now,
    });
    counts['nyc-dot']!++;
  }

  for (const row of (cal?.data ?? []).filter((x) => x.cctv?.inService === 'true' && x.cctv?.imageData?.static?.currentImageURL).slice(0, 24)) {
    const c = row.cctv!;
    const lat = Number(c.location?.latitude), lon = Number(c.location?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    feeds.push({
      id: `US-CA-${c.index ?? feeds.length}`,
      provider: 'caltrans-la',
      city: 'Los Angeles',
      country: 'USA',
      name: c.location?.locationName || 'Caltrans Highway Cam',
      lat,
      lon,
      imageUrl: c.imageData!.static!.currentImageURL!,
      videoUrl: c.imageData?.streamingVideoURL || null,
      updatedAt: now,
    });
    counts['caltrans-la']!++;
  }

  return { feeds, counts, fetchedAt: now };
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
