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

const ALLOWED_IMAGE_HOSTS = new Set([
  'images.data.gov.sg',
  's3-eu-west-1.amazonaws.com',
  'webcams.nyctmc.org',
  'cwwp2.dot.ca.gov',
]);
const FRAME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const CLIP_TYPE = 'video/mp4';
const FRAME_LIMIT = 5 * 1024 * 1024;
const CLIP_LIMIT = 15 * 1024 * 1024;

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

export async function proxyCctvFrame(rawUrl: string | null): Promise<Response> {
  if (!rawUrl) return new Response('Missing url', { status: 400 });
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { return new Response('Invalid url', { status: 400 }); }
  if (parsed.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) {
    return new Response('Host not allowed', { status: 403 });
  }
  if (parsed.hostname === 's3-eu-west-1.amazonaws.com' && !parsed.pathname.startsWith('/jamcams.tfl.gov.uk/')) {
    return new Response('Host not allowed', { status: 403 });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const upstream = await fetch(parsed.toString(), {
      headers: { 'user-agent': 'MakeIndiaSafe-GodsEye/1.0' },
      redirect: 'manual',
      signal: controller.signal,
    });
    if (upstream.status >= 300 && upstream.status < 400) return new Response('Upstream redirects are not allowed', { status: 403 });
    if (!upstream.ok || !upstream.body) return new Response('Upstream unavailable', { status: 502 });
    const contentType = (upstream.headers.get('content-type') ?? '').split(';', 1)[0]!.trim().toLowerCase();
    if (!FRAME_TYPES.has(contentType) && contentType !== CLIP_TYPE) return new Response('Unsupported upstream content type', { status: 415 });
    const limit = contentType === CLIP_TYPE ? CLIP_LIMIT : FRAME_LIMIT;
    const declaredLength = Number(upstream.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > limit) return new Response('Upstream frame is too large', { status: 413 });

    const reader = upstream.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel();
          return new Response('Upstream frame is too large', { status: 413 });
        }
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new Response(bytes, {
      status: 200,
      headers: {
        'content-type': contentType,
        'cache-control': 'no-store',
        'cross-origin-resource-policy': 'same-origin',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response('Upstream error', { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
