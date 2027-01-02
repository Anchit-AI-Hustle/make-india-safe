import { inIndia, kmBetween } from '@mis/engine/safety';

export interface Place { id: string; city: string; name: string; lat: number; lon: number; heading: number }
export interface Target { lat: number; lon: number; zoom: number; label: string; heading: number; placeId?: string; /** Changes with every request, so asking for the same place again still moves the map. */ n?: number }

/** Places to look at. None of them has a camera. Each was opened by hand on 2 January 2027, and Google had a 360 picture taken outdoors there. */
export const PLACES: Place[] = [
  { id: 'IND-DEL-01', city: 'New Delhi', name: 'Outer Ring Road, Greater Kailash 2', lat: 28.5417, lon: 77.2387, heading: 95 },
  { id: 'IND-DEL-02', city: 'New Delhi', name: 'Connaught Circus', lat: 28.6305, lon: 77.2215, heading: 300 },
  { id: 'IND-DEL-03', city: 'New Delhi', name: 'C-Hexagon, India Gate', lat: 28.615, lon: 77.229, heading: 135 },
  { id: 'IND-NOI-01', city: 'Noida', name: 'Road beside the DND Flyway', lat: 28.5712, lon: 77.31, heading: 290 },
  { id: 'IND-NOI-02', city: 'Noida', name: 'Sector 18 market', lat: 28.5693, lon: 77.3235, heading: 90 },
  { id: 'IND-GGN-01', city: 'Gurugram', name: 'DLF Cyber City', lat: 28.493, lon: 77.088, heading: 30 },
  { id: 'IND-MUM-01', city: 'Mumbai', name: 'Bandra Kurla Complex', lat: 19.068, lon: 72.869, heading: 90 },
  { id: 'IND-BLR-01', city: 'Bengaluru', name: 'Silk Board junction', lat: 12.9177, lon: 77.6238, heading: 85 },
  { id: 'IND-CHE-01', city: 'Chennai', name: 'Kamarajar Salai, Marina Beach', lat: 13.057, lon: 80.2818, heading: 180 },
  { id: 'IND-HYD-01', city: 'Hyderabad', name: 'HITEC City Main Road', lat: 17.4498, lon: 78.38, heading: 120 },
  { id: 'IND-KOL-01', city: 'Kolkata', name: 'Howrah Bridge', lat: 22.5851, lon: 88.3468, heading: 270 },
  { id: 'IND-ATT-01', city: 'Attari', name: 'Attari village, near the border', lat: 31.601, lon: 74.61, heading: 290 },
];
export const QUICK = ['IND-DEL-02', 'IND-MUM-01', 'IND-BLR-01', 'IND-CHE-01', 'IND-KOL-01'].map((id) => PLACES.find((p) => p.id === id)!);
export const toTarget = (p: Place): Target => ({ lat: p.lat, lon: p.lon, zoom: 17, label: `${p.name}, ${p.city}`, heading: p.heading, placeId: p.id });
export const nearestPlaces = (to: { lat: number; lon: number }) => PLACES.map((p) => ({ ...p, km: kmBetween(to, p) })).sort((a, b) => a.km - b.km);

const SHORT: [RegExp, string][] = [
  [/\bgk\s*-?\s*(?:2|ii)\b/gi, 'Greater Kailash II, Delhi'], [/\bgk\s*-?\s*(?:1|i)\b/gi, 'Greater Kailash I, Delhi'],
  [/\bcr\s*park\b/gi, 'Chittaranjan Park, Delhi'], [/\bcp\b/gi, 'Connaught Place, New Delhi'], [/\bbkc\b/gi, 'Bandra Kurla Complex, Mumbai'],
  [/\bhsr\b/gi, 'HSR Layout, Bengaluru'], [/\bdlf\s*cyber\s*city\b/gi, 'DLF Cyber City, Gurugram'], [/\bsec(?:tor)?\.?\s*(\d+[a-z]?)\b/gi, 'Sector $1'],
];
const expand = (raw: string) => SHORT.reduce((q, [re, to]) => q.replace(re, to), raw.trim().replace(/\s+/g, ' ')).replace(/\b(New Delhi|Delhi|Mumbai|Bengaluru|Gurugram)\b(?:,?\s*(?:New Delhi|Delhi|Mumbai|Bengaluru|Bangalore|Gurugram|Gurgaon))+/gi, '$1');

export type Found = { lat: number; lon: number; name: string } | { error: string };
/** Looks only in India, and says why when nothing comes back. */
export async function findPlace(raw: string): Promise<Found> {
  const q = raw.trim();
  if (q.length < 2) return { error: 'Type at least two letters.' };
  const m = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (m) { const p = { lat: Number(m[1]), lon: Number(m[2]) }; return inIndia(p) ? { ...p, name: `${p.lat}, ${p.lon}` } : { error: 'Only places in India can be shown.' }; }
  try {
    const ask = async (text: string) => {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(text)}`);
      if (!r.ok) throw new Error();
      return ((await r.json()) as { lat: string; lon: string; display_name: string }[])[0];
    };
    const long = expand(q), hit = (await ask(long)) ?? (long.toLowerCase() === q.toLowerCase() ? undefined : await ask(q));
    return hit ? { lat: +(+hit.lat).toFixed(6), lon: +(+hit.lon).toFixed(6), name: hit.display_name.split(',').slice(0, 3).join(',') } : { error: `"${q}" was not found in India. Try adding the city.` };
  } catch { return { error: 'The place search did not answer. Try again, or tap the map.' }; }
}
