import type { Severity } from '@mis/engine/contract';

export type Role = 'admin' | 'supervisor' | 'operator' | 'responder' | 'auditor';
export type State = 'new' | 'verified' | 'dismissed' | 'assigned' | 'acknowledged' | 'on_scene' | 'resolved';
export interface Me { user: { id: string; name: string; email: string; role: Role; orgId: string | null; mfa: boolean; onDuty: boolean }; organisation: { id: string; name: string; area: string } | null; unread: number }
export interface Incident {
  id: string; ref: string; orgId: string; organisation: string; category: string; label: string; severity: Severity; state: State; origin: 'analysis' | 'camera' | 'public' | 'manual'; cameraId: string | null;
  lat: number | null; lon: number | null; place: string; summary: string; confidence: number | null; synthetic: number; seen: number; occurredAt: number; createdAt: number; updatedAt: number; escalation: number; dueAt: number | null; closedAt: number | null; outcome: string | null; legalHold: number; assignedTo: string | null; assignee: string | null;
}
export interface IncidentDetail extends Incident {
  detection: { source: string | null; startS: number; endS: number; engine: string; models: string[] } | null; verifiedBy: string | null; contact: string | null;
  timeline: { at: number; kind: string; note: string; actor: string | null }[]; evidence: { id: string; type: string; bytes: number; sha256: string; caption: string; createdAt: number }[]; advisory: { id: string; published: number } | null;
}
export interface Camera { id: string; orgId: string; organisation: string; name: string; place: string; lat: number; lon: number; source: 'upload' | 'edge'; owner: string; lawfulBasis: string; audioAllowed: number; scene: import('@mis/engine/contract').SceneConfig; hasKey: boolean; online: boolean; frameAt: number | null; active: number }
export interface Org { id: string; name: string; kind: string; area: string; active: number }
export interface Person { id: string; orgId: string | null; organisation: string | null; name: string; email: string; role: Role; onDuty: number; active: number; mfa: number; lastLogin: number | null; invited: number; openWork: number }
export interface Category { id: string; label: string; grp: string; severity: Severity; builtin: number; active: number }
export interface Advisory { id: string; title: string; message: string; level: 'info' | 'caution' | 'danger'; area: string; lat: number | null; lon: number | null; publishedAt: number | null; expiresAt: number | null }
export interface DeskAdvisory extends Advisory { incidentId: string | null; ref: string | null; published: number; publishedBy: string | null }
export interface PublicData { welcome: string; show: Record<'advisories' | 'map' | 'stats' | 'reports', boolean>; advisories: Advisory[]; stats: { resolved30d: number; open: number } | null; categories: { id: string; label: string }[]; areas: { id: string; name: string; area: string }[]; needsSetup: boolean }

export class ApiError extends Error { constructor(readonly status: number, message: string, readonly fields: { field: string; message: string }[] = []) { super(message); } }

import { handleLocalControlRequest, isLocalSessionActive } from './localControl.ts';

async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const raw = body instanceof Blob;
  if (path === '/session' && method === 'GET' && isLocalSessionActive()) return handleLocalControlRequest(method, path);
  let r = await fetch(`/api/v1${path}`, { method, credentials: 'same-origin', headers: { 'x-mis': '1', ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: raw ? body : JSON.stringify(body) } : {}) })
    .catch(() => { throw new ApiError(0, 'There is no connection. Check your internet and try again.'); });
  if (r.status === 503) r = await handleLocalControlRequest(method, path, body);
  if (r.ok) return r;
  const e = (await r.json().catch(() => null)) as { error?: string; fields?: { field: string; message: string }[] } | null;
  if (r.status === 401 && path !== '/me' && !path.startsWith('/auth/')) window.dispatchEvent(new Event('mis-signed-out'));
  throw new ApiError(r.status, e?.error ?? 'The service did not answer properly. Try again in a moment.', e?.fields);
}
const json = async <T,>(r: Promise<Response>): Promise<T> => (await r).json() as Promise<T>;
export const api = {
  get: <T,>(p: string) => json<T>(send('GET', p)),
  post: <T = unknown,>(p: string, b: unknown = {}) => json<T>(send('POST', p, b)),
  put: <T = unknown,>(p: string, b: unknown) => json<T>(send('PUT', p, b)),
  del: <T = unknown,>(p: string, b: unknown = {}) => json<T>(send('DELETE', p, b)),
  blob: async (p: string) => (await send('GET', p)).blob(),
  async picture(incidentId: string, picture: Blob, caption: string) {
    const sha = hex(await crypto.subtle.digest('SHA-256', await picture.arrayBuffer()));
    return json<{ id: string }>(send('POST', `/incidents/${incidentId}/evidence`, picture, { 'content-type': picture.type, 'x-sha256': sha, 'x-caption': encodeURIComponent(caption) }));
  },
};
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** The password is stretched here and never leaves the device; the server keeps only a keyed hash of the result. */
export async function passwordProof(email: string, password: string): Promise<string> {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(`make-india-safe:${email.trim().toLowerCase()}`), iterations: 600_000 }, key, 256));
}

/** Pictures are redrawn before upload, which shrinks them and strips location and camera details from the file. */
export async function shrink(src: Blob | HTMLCanvasElement, max = 1280): Promise<Blob> {
  const im = src instanceof Blob ? await createImageBitmap(src).catch(() => { throw new Error('This picture could not be opened. Use a JPEG, PNG or WebP file.'); }) : src;
  const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be saved.'))), 'image/jpeg', 0.85));
}
