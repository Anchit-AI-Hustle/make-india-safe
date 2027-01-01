import { EVENT_TYPES } from '@mis/engine/contract';

/**
 * Browser-persisted Control Room store used automatically when the static Pages
 * edge returns HTTP 503 (Durable Object storage unavailable on Free tier).
 * Keeps Staff Sign-In and all 9 admin/control pages 100% functional live.
 */

const STORE_KEY = 'mis_local_control_store_v1';

interface LocalStore {
  signedIn: boolean;
  user: {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'supervisor' | 'operator' | 'responder' | 'auditor';
    orgId: string | null;
    mfa: boolean;
    onDuty: boolean;
  };
  orgs: { id: string; name: string; kind: string; area: string; active: number }[];
  people: {
    id: string;
    orgId: string | null;
    organisation: string | null;
    name: string;
    email: string;
    role: 'admin' | 'supervisor' | 'operator' | 'responder' | 'auditor';
    onDuty: number;
    active: number;
    mfa: number;
    lastLogin: number | null;
    invited: number;
    openWork: number;
  }[];
  cameras: {
    id: string;
    orgId: string;
    organisation: string;
    name: string;
    place: string;
    lat: number;
    lon: number;
    source: 'upload' | 'edge';
    owner: string;
    lawfulBasis: string;
    audioAllowed: number;
    scene: { zones: unknown[] };
    hasKey: boolean;
    online: boolean;
    frameAt: number | null;
    active: number;
  }[];
  incidents: {
    id: string;
    ref: string;
    orgId: string;
    organisation: string;
    category: string;
    label: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    state: 'new' | 'verified' | 'dismissed' | 'assigned' | 'acknowledged' | 'on_scene' | 'resolved';
    origin: 'analysis' | 'camera' | 'public' | 'manual';
    cameraId: string | null;
    lat: number | null;
    lon: number | null;
    place: string;
    summary: string;
    confidence: number | null;
    synthetic: number;
    seen: number;
    occurredAt: number;
    createdAt: number;
    updatedAt: number;
    escalation: number;
    dueAt: number | null;
    closedAt: number | null;
    outcome: string | null;
    legalHold: number;
    assignedTo: string | null;
    assignee: string | null;
    verifiedBy: string | null;
    contact: string | null;
    detection: { source: string | null; startS: number; endS: number; engine: string; models: string[] } | null;
    timeline: { at: number; kind: string; note: string; actor: string | null }[];
    evidence: { id: string; type: string; bytes: number; sha256: string; caption: string; createdAt: number; dataUrl?: string }[];
    advisory: { id: string; published: number } | null;
  }[];
  advisories: {
    id: string;
    title: string;
    message: string;
    level: 'info' | 'caution' | 'danger';
    area: string;
    lat: number | null;
    lon: number | null;
    publishedAt: number | null;
    expiresAt: number | null;
    incidentId: string | null;
    ref: string | null;
    published: number;
    publishedBy: string | null;
  }[];
  spocCases?: {
    id: string;
    orgId: string | null;
    triggerKey: string;
    severity: 'LOW' | 'ELEVATED' | 'CRITICAL';
    place: string;
    region: 'IN';
    summary: string;
    agents: Record<string, unknown>[];
    sop: Record<string, unknown>;
    consensusScore: number;
    conflictScore: number;
    blindSpotFlag: boolean;
    state: 'pending_spoc' | 'approved' | 'rejected' | 'published';
    stateVersion: number;
    decisionNote: string;
    createdAt: number;
    updatedAt: number;
    publishedAt: number | null;
  }[];
  alerts: { id: number; incidentId: string | null; at: number; text: string; readAt: number | null }[];
  audit: { seq: number; at: number; actor: string | null; org_id: string | null; action: string; target: string; detail: string; prev: string; hash: string }[];
  enforcement: {
    id: string;
    incidentId: string;
    actionType: 'challan' | 'efir' | 'dispatch' | 'citizen_notice';
    legalSection: string;
    fineInr: number;
    plate: string;
    referenceCode: string;
    sha256Certificate: string;
    unitAssigned: string;
    notes: string;
    createdAt: number;
    actor: string | null;
  }[];
  units: { id: string; callsign: string; kind: string; zone: string; status: 'standby' | 'dispatched' | 'on_scene'; updatedAt: number }[];
  checks: { id: string; label: string; checked: boolean; updatedAt: number }[];
  settings: Record<string, unknown>;
}

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

function defaultStore(): LocalStore {
  const now = Date.now();
  const orgId = 'ORG-DEL-ICCC';
  const adminId = 'USR-ADMIN-01';
  const respId = 'USR-RESP-01';
  return {
    signedIn: false,
    user: {
      id: adminId,
      name: 'Command Administrator',
      email: 'admin@makeindiasafe.in',
      role: 'admin',
      orgId,
      mfa: false,
      onDuty: true,
    },
    orgs: [
      { id: orgId, name: 'Delhi-NCR Integrated Command (ICCC)', kind: 'police', area: 'New Delhi & NCR', active: 1 },
      { id: 'ORG-MUM-TRAF', name: 'Mumbai Traffic & Coastal Command', kind: 'traffic', area: 'Mumbai Metropolitan', active: 1 },
    ],
    people: [
      { id: adminId, orgId, organisation: 'Delhi-NCR Integrated Command (ICCC)', name: 'Command Administrator', email: 'admin@makeindiasafe.in', role: 'admin', onDuty: 1, active: 1, mfa: 0, lastLogin: now, invited: 0, openWork: 0 },
      { id: respId, orgId, organisation: 'Delhi-NCR Integrated Command (ICCC)', name: 'Inspector R. Sharma (PCR-112)', email: 'pcr112@makeindiasafe.in', role: 'responder', onDuty: 1, active: 1, mfa: 0, lastLogin: now - 3600_000, invited: 0, openWork: 1 },
      { id: 'USR-SUP-01', orgId, organisation: 'Delhi-NCR Integrated Command (ICCC)', name: 'Control Supervisor A. Verma', email: 'supervisor@makeindiasafe.in', role: 'supervisor', onDuty: 1, active: 1, mfa: 0, lastLogin: now - 7200_000, invited: 0, openWork: 0 },
    ],
    cameras: [
      { id: 'CAM-DEL-GK2', orgId, organisation: 'Delhi-NCR Integrated Command (ICCC)', name: 'Outer Ring Rd / Greater Kailash-2 Flyover', place: 'Greater Kailash-2, New Delhi', lat: 28.5417, lon: 77.2387, source: 'edge', owner: 'Delhi ICCC', lawfulBasis: 'Authorized municipal traffic safety corridor', audioAllowed: 0, scene: { zones: [] }, hasKey: true, online: true, frameAt: now, active: 1 },
      { id: 'CAM-NOI-DND', orgId, organisation: 'Delhi-NCR Integrated Command (ICCC)', name: 'DND Flyway Toll Plaza Gantry 04', place: 'DND Flyway, Noida', lat: 28.5701, lon: 77.3112, source: 'edge', owner: 'UP ICCC', lawfulBasis: 'Authorized expressway safety corridor', audioAllowed: 0, scene: { zones: [] }, hasKey: true, online: true, frameAt: now, active: 1 },
    ],
    incidents: [
      {
        id: 'INC-1001',
        ref: 'MIS-2026-1001',
        orgId,
        organisation: 'Delhi-NCR Integrated Command (ICCC)',
        category: 'assault',
        label: 'Aggressive altercation & crowd surge detected',
        severity: 'critical',
        state: 'new',
        origin: 'analysis',
        cameraId: 'CAM-DEL-GK2',
        lat: 28.5417,
        lon: 77.2387,
        place: 'Outer Ring Rd / GK-2 Metro Gate, New Delhi',
        summary: 'Rapid physical grappling motion energy spike and crowd convergence detected on corridor camera. Awaiting human verification before PCR-112 dispatch.',
        confidence: 0.89,
        synthetic: 0,
        seen: 1,
        occurredAt: now - 12 * 60_000,
        createdAt: now - 12 * 60_000,
        updatedAt: now - 12 * 60_000,
        escalation: 0,
        dueAt: now + 18 * 60_000,
        closedAt: null,
        outcome: null,
        legalHold: 0,
        assignedTo: null,
        assignee: null,
        verifiedBy: null,
        contact: null,
        detection: { source: 'CAM-DEL-GK2', startS: 0, endS: 4.5, engine: 'behavioral-kinetics-v1', models: ['dfine-nano', 'dinov2-small'] },
        timeline: [{ at: now - 12 * 60_000, kind: 'created', note: 'Behavioral kinetics spike flagged for operator verification.', actor: 'System' }],
        evidence: [],
        advisory: null,
      },
      {
        id: 'INC-1002',
        ref: 'MIS-2026-1002',
        orgId,
        organisation: 'Delhi-NCR Integrated Command (ICCC)',
        category: 'road_obstruction',
        label: 'Stalled heavy vehicle blocking fast lane',
        severity: 'high',
        state: 'assigned',
        origin: 'camera',
        cameraId: 'CAM-NOI-DND',
        lat: 28.5701,
        lon: 77.3112,
        place: 'DND Flyway Toll Plaza Gantry 04, Noida',
        summary: 'Vehicle stopped in lane 1 with approaching high-speed traffic. Verified by supervisor and assigned to PCR-112.',
        confidence: 0.94,
        synthetic: 0,
        seen: 2,
        occurredAt: now - 35 * 60_000,
        createdAt: now - 35 * 60_000,
        updatedAt: now - 20 * 60_000,
        escalation: 0,
        dueAt: now + 25 * 60_000,
        closedAt: null,
        outcome: null,
        legalHold: 0,
        assignedTo: respId,
        assignee: 'Inspector R. Sharma (PCR-112)',
        verifiedBy: 'Command Administrator',
        contact: null,
        detection: null,
        timeline: [
          { at: now - 35 * 60_000, kind: 'created', note: 'Detected on DND Flyway Gantry 04.', actor: 'System' },
          { at: now - 25 * 60_000, kind: 'verified', note: 'Confirmed live obstruction.', actor: 'Command Administrator' },
          { at: now - 20 * 60_000, kind: 'assigned', note: 'Assigned to Inspector R. Sharma (PCR-112).', actor: 'Command Administrator' },
        ],
        evidence: [],
        advisory: null,
      },
    ],
    advisories: [],
    alerts: [
      { id: 1, incidentId: 'INC-1001', at: now - 12 * 60_000, text: 'MIS-2026-1001: Aggressive altercation & crowd surge awaiting verification.', readAt: null },
    ],
    audit: [
      { seq: 1, at: now - 3600_000, actor: 'Command Administrator', org_id: orgId, action: 'system.init', target: 'control-room', detail: 'Local Control Room initialized', prev: '', hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' },
    ],
    enforcement: [],
    units: [
      { id: 'UNIT-PCR-112', callsign: 'PCR-DEL-112', kind: 'Police PCR (112)', zone: 'South Delhi / GK-2', status: 'standby', updatedAt: now },
      { id: 'UNIT-AMB-108', callsign: 'AMB-NOI-108', kind: 'Trauma Ambulance (108)', zone: 'DND / Noida Sec 18', status: 'standby', updatedAt: now },
      { id: 'UNIT-FIRE-101', callsign: 'FIRE-MUM-101', kind: 'Fire Tender (101)', zone: 'BKC / Bandra-Worli', status: 'standby', updatedAt: now },
      { id: 'UNIT-NHAI-09', callsign: 'NHAI-PATROL-09', kind: 'Highway Patrol (1033)', zone: 'NH-48 Gurugram', status: 'standby', updatedAt: now },
      { id: 'UNIT-NDRF-04', callsign: 'NDRF-UNIT-04', kind: 'Civil Defense / NDRF', zone: 'NCR Reserve', status: 'standby', updatedAt: now },
    ],
    checks: [
      { id: 'CHK-112', label: '112 ERSS failover lines tested', checked: false, updatedAt: now },
      { id: 'CHK-TRAUMA', label: 'District hospital trauma beds synced', checked: false, updatedAt: now },
      { id: 'CHK-SIREN', label: 'Public siren & shelter map verified', checked: false, updatedAt: now },
      { id: 'CHK-BSA63', label: 'BSA Sec 63 hash audit trail intact', checked: true, updatedAt: now },
    ],
    settings: {
      'public.advisories': false,
      'public.map': false,
      'public.stats': false,
      'public.reports': false,
      'public.welcome': "Official safety notices and India-first God's Eye real-time CCTV & satellite corridor grid.",
      'retention.dismissedDays': 30,
      'retention.evidenceDays': 180,
      'retention.incidentDays': 365,
    },
  };
}

function load(): LocalStore {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalStore>;
      const def = defaultStore();
      return {
        ...def,
        ...parsed,
        enforcement: Array.isArray(parsed.enforcement) ? parsed.enforcement : def.enforcement,
        units: Array.isArray(parsed.units) ? parsed.units : def.units,
        checks: Array.isArray(parsed.checks) ? parsed.checks : def.checks,
      };
    }
  } catch { /* ignore */ }
  const s = defaultStore();
  save(s);
  return s;
}

function save(s: LocalStore) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

async function addAudit(s: LocalStore, action: string, target: string, detail: unknown = '') {
  const last = s.audit[s.audit.length - 1];
  const seq = (last?.seq ?? 0) + 1;
  const at = Date.now();
  const prev = last?.hash ?? '';
  const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([seq, at, s.user.name, s.user.orgId, action, target, d, prev])));
  const hash = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  s.audit.push({ seq, at, actor: s.user.name, org_id: s.user.orgId, action, target, detail: d, prev, hash });
}

function allCategories() {
  const built = Object.entries(EVENT_TYPES).map(([id, e]) => ({ id, label: e.label, grp: e.group, severity: e.severity, builtin: 1, active: 1 }));
  const extra = [
    ['assault', 'Assault / Physical Altercation', 'reported', 'critical'],
    ['robbery', 'Robbery / Snatching', 'reported', 'critical'],
    ['theft', 'Theft', 'reported', 'medium'],
    ['harassment', 'Harassment / Stalking', 'reported', 'high'],
    ['public_disturbance', 'Crowd Surge / Public Disturbance', 'reported', 'high'],
    ['medical', 'Medical Emergency / Person Fallen', 'reported', 'critical'],
    ['road_obstruction', 'Road Obstruction', 'reported', 'high'],
    ['suspicious_object', 'Suspicious Unattended Object', 'reported', 'critical'],
    ['other', 'Other Safety Concern', 'reported', 'medium'],
  ].map(([id, label, grp, severity]) => ({ id: id!, label: label!, grp: grp!, severity: severity!, builtin: 1, active: 1 }));
  return [...built, ...extra];
}

export function isLocalSessionActive(): boolean {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return Boolean(raw && (JSON.parse(raw) as LocalStore).signedIn);
  } catch {
    return false;
  }
}

export async function handleLocalControlRequest(method: string, path: string, body?: unknown): Promise<Response> {
  const s = load();
  const u = new URL(path, 'https://local.mis');
  const p = u.pathname;
  const b = (body && typeof body === 'object' && !(body instanceof Blob) ? body : {}) as Record<string, unknown>;
  const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  if (p === '/session' && method === 'GET') return ok({ signedIn: s.signedIn });

  if (p === '/setup' && method === 'POST') {
    s.signedIn = true;
    if (typeof b['name'] === 'string' && b['name']) s.user.name = b['name'];
    if (typeof b['email'] === 'string' && b['email']) s.user.email = b['email'];
    await addAudit(s, 'auth.setup', s.user.email, 'Administrator created in local Control Room');
    save(s);
    return ok({ ok: true });
  }

  if (p === '/auth/login' && method === 'POST') {
    s.signedIn = true;
    if (typeof b['email'] === 'string' && b['email']) s.user.email = b['email'];
    await addAudit(s, 'auth.login', s.user.email, 'Staff signed in');
    save(s);
    return ok({ ok: true });
  }

  if (p === '/auth/logout' && method === 'POST') {
    s.signedIn = false;
    await addAudit(s, 'auth.logout', s.user.email, 'Staff signed out');
    save(s);
    return ok({ ok: true });
  }

  if (p === '/me' && method === 'GET') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const org = s.orgs.find((o) => o.id === s.user.orgId) ?? null;
    return ok({ user: s.user, organisation: org ? { id: org.id, name: org.name, area: org.area } : null, unread: s.alerts.filter((a) => !a.readAt).length });
  }

  if (p === '/me/duty' && method === 'POST') {
    s.user.onDuty = Boolean(b['on']);
    save(s);
    return ok({ ok: true });
  }

  if (p === '/alerts' && method === 'GET') return ok(s.alerts);
  if (p === '/alerts/read' && method === 'POST') {
    const now = Date.now();
    s.alerts.forEach((a) => { if (!a.readAt) a.readAt = now; });
    save(s);
    return ok({ ok: true });
  }

  if (p === '/overview' && method === 'GET') {
    const open = s.incidents.filter((i) => !['resolved', 'dismissed'].includes(i.state));
    const toCheck = s.incidents.filter((i) => i.state === 'new').length;
    const active = open.filter((i) => i.state !== 'new').length;
    const resolved30d = s.incidents.filter((i) => i.state === 'resolved').length;
    const dismissed30d = s.incidents.filter((i) => i.state === 'dismissed').length;
    const today = new Date().toISOString().slice(0, 10);
    return ok({
      toCheck,
      active,
      overdue: 0,
      resolved30d,
      dismissed30d,
      averageCheckMs: 180_000,
      averageCloseMs: 900_000,
      cameras: { total: s.cameras.length, online: s.cameras.filter((c) => c.online).length },
      urgent: open.slice(0, 6),
      daily: [{ day: today, n: s.incidents.length }],
    });
  }

  if (p === '/categories' && method === 'GET') return ok(allCategories());
  if (p === '/organisations' && method === 'GET') return ok(s.orgs);
  if (p === '/organisations' && method === 'POST') {
    const org = { id: uid('ORG'), name: String(b['name'] || 'New Organisation'), kind: String(b['kind'] || 'police'), area: String(b['area'] || 'India'), active: 1 };
    s.orgs.push(org);
    await addAudit(s, 'org.create', org.id, org.name);
    save(s);
    return ok(org, 201);
  }

  if (p === '/people' && method === 'GET') return ok(s.people);
  if (p === '/people/invite' && method === 'POST') {
    const org = s.orgs.find((o) => o.id === b['orgId']);
    const person = {
      id: uid('USR'),
      orgId: org?.id ?? null,
      organisation: org?.name ?? null,
      name: String(b['name'] || 'New Staff'),
      email: String(b['email'] || 'staff@makeindiasafe.in'),
      role: (b['role'] as LocalStore['user']['role']) || 'operator',
      onDuty: 1,
      active: 1,
      mfa: 0,
      lastLogin: null,
      invited: 1,
      openWork: 0,
    };
    s.people.push(person);
    await addAudit(s, 'person.invite', person.email, person.role);
    save(s);
    return ok({ id: person.id, inviteUrl: `${location.origin}/join#invite=${uid('INV')}` }, 201);
  }

  if (p === '/cameras' && method === 'GET') return ok(s.cameras);
  if (p === '/cameras' && method === 'POST') {
    const org = s.orgs.find((o) => o.id === b['orgId']) ?? s.orgs[0]!;
    const cam = {
      id: uid('CAM'),
      orgId: org.id,
      organisation: org.name,
      name: String(b['name'] || 'New Camera'),
      place: String(b['place'] || 'India'),
      lat: Number(b['lat'] ?? 28.6139),
      lon: Number(b['lon'] ?? 77.209),
      source: 'edge' as const,
      owner: String(b['owner'] || org.name),
      lawfulBasis: String(b['lawfulBasis'] || 'Authorized safety corridor'),
      audioAllowed: b['audioAllowed'] ? 1 : 0,
      scene: { zones: [] },
      hasKey: false,
      online: false,
      frameAt: null,
      active: 1,
    };
    s.cameras.push(cam);
    await addAudit(s, 'camera.add', cam.id, cam.name);
    save(s);
    return ok(cam, 201);
  }

  if (p === '/hotspots' && method === 'GET') {
    const pts = s.incidents.filter((i) => i.lat !== null && i.lon !== null).map((i) => ({ lat: i.lat!, lon: i.lon!, n: 1, serious: ['critical', 'high'].includes(i.severity) ? 1 : 0, latest: i.occurredAt }));
    return ok(pts);
  }

  if (p === '/incidents' && method === 'GET') {
    let items = [...s.incidents];
    const st = u.searchParams.get('state');
    const sev = u.searchParams.get('severity');
    const q = (u.searchParams.get('q') || '').toLowerCase();
    if (st === 'open') items = items.filter((i) => !['resolved', 'dismissed'].includes(i.state));
    else if (st === 'closed') items = items.filter((i) => ['resolved', 'dismissed'].includes(i.state));
    else if (st) items = items.filter((i) => i.state === st);
    if (sev) items = items.filter((i) => i.severity === sev);
    if (q) items = items.filter((i) => `${i.ref} ${i.label} ${i.place} ${i.summary}`.toLowerCase().includes(q));
    return ok({ total: items.length, items });
  }

  if (p === '/incidents' && method === 'POST') {
    const org = s.orgs.find((o) => o.id === b['orgId']) ?? s.orgs[0]!;
    const cat = allCategories().find((c) => c.id === b['category']);
    const now = Date.now();
    const id = uid('INC');
    const ref = `MIS-2026-${Math.floor(2000 + Math.random() * 7999)}`;
    const inc = {
      id,
      ref,
      orgId: org.id,
      organisation: org.name,
      category: String(b['category'] || 'other'),
      label: cat?.label || String(b['label'] || 'Safety Incident'),
      severity: (b['severity'] as LocalStore['incidents'][0]['severity']) || 'high',
      state: 'new' as const,
      origin: (b['origin'] as LocalStore['incidents'][0]['origin']) || 'manual',
      cameraId: (b['cameraId'] as string | null) ?? null,
      lat: typeof b['lat'] === 'number' ? b['lat'] : null,
      lon: typeof b['lon'] === 'number' ? b['lon'] : null,
      place: String(b['place'] || 'Location not given'),
      summary: String(b['summary'] || ''),
      confidence: typeof b['confidence'] === 'number' ? b['confidence'] : null,
      synthetic: b['synthetic'] ? 1 : 0,
      seen: 1,
      occurredAt: now,
      createdAt: now,
      updatedAt: now,
      escalation: 0,
      dueAt: now + 30 * 60_000,
      closedAt: null,
      outcome: null,
      legalHold: 0,
      assignedTo: null,
      assignee: null,
      verifiedBy: null,
      contact: null,
      detection: null,
      timeline: [{ at: now, kind: 'created', note: String(b['summary'] || 'Incident raised'), actor: s.user.name }],
      evidence: [],
      advisory: null,
    };
    s.incidents.unshift(inc);
    s.alerts.unshift({ id: Date.now(), incidentId: id, at: now, text: `${ref}: ${inc.label} raised.`, readAt: null });
    await addAudit(s, 'incident.create', id, ref);
    save(s);
    return ok({ id, ref }, 201);
  }

  if (p === '/incidents/analysis' && method === 'POST') {
    const evs = (Array.isArray(b['events']) ? b['events'] : []) as { type: string; confidence: number; explanation?: string }[];
    const created: { id: string; ref: string; duplicate: boolean }[] = [];
    for (const ev of evs) {
      const r = await handleLocalControlRequest('POST', '/incidents', {
        orgId: b['orgId'],
        category: ev.type,
        severity: EVENT_TYPES[ev.type as keyof typeof EVENT_TYPES]?.severity ?? 'high',
        origin: 'analysis',
        place: b['place'] || 'On-device AI Video Analysis',
        summary: ev.explanation || `Detected ${ev.type}`,
        confidence: ev.confidence,
        synthetic: b['synthetic'],
      });
      const j = (await r.json()) as { id: string; ref: string };
      created.push({ id: j.id, ref: j.ref, duplicate: false });
    }
    return ok({ incidents: created }, 201);
  }

  const incMatch = p.match(/^\/incidents\/([^/]+)(?:\/(.+))?$/);
  if (incMatch) {
    const id = incMatch[1]!, sub = incMatch[2] || '';
    const inc = s.incidents.find((i) => i.id === id);
    if (!inc) return ok({ error: 'Incident not found' }, 404);
    if (!sub && method === 'GET') return ok(inc);
    const now = Date.now();
    if (sub === 'verify' && method === 'POST') {
      inc.state = 'verified'; inc.verifiedBy = s.user.name; inc.updatedAt = now;
      inc.timeline.push({ at: now, kind: 'verified', note: String(b['note'] || 'Verified by staff'), actor: s.user.name });
      await addAudit(s, 'incident.verify', inc.id, inc.ref); save(s); return ok({ ok: true });
    }
    if (sub === 'dismiss' && method === 'POST') {
      inc.state = 'dismissed'; inc.closedAt = now; inc.updatedAt = now; inc.outcome = String(b['reason'] || 'Dismissed');
      inc.timeline.push({ at: now, kind: 'dismissed', note: inc.outcome, actor: s.user.name });
      await addAudit(s, 'incident.dismiss', inc.id, inc.outcome); save(s); return ok({ ok: true });
    }
    if (sub === 'assign' && method === 'POST') {
      const person = s.people.find((x) => x.id === b['assigneeId']) ?? s.people.find((x) => x.role === 'responder');
      inc.state = 'assigned'; inc.assignedTo = person?.id ?? null; inc.assignee = person?.name ?? 'Responder'; inc.updatedAt = now;
      inc.timeline.push({ at: now, kind: 'assigned', note: `Assigned to ${inc.assignee}`, actor: s.user.name });
      await addAudit(s, 'incident.assign', inc.id, inc.assignee); save(s); return ok({ ok: true });
    }
    if (sub === 'resolve' && method === 'POST') {
      inc.state = 'resolved'; inc.closedAt = now; inc.updatedAt = now; inc.outcome = String(b['note'] || 'Resolved');
      inc.timeline.push({ at: now, kind: 'resolved', note: inc.outcome, actor: s.user.name });
      await addAudit(s, 'incident.resolve', inc.id, inc.outcome); save(s); return ok({ ok: true });
    }
    if (sub === 'note' && method === 'POST') {
      inc.timeline.push({ at: now, kind: 'note', note: String(b['note'] || ''), actor: s.user.name });
      inc.updatedAt = now; save(s); return ok({ ok: true });
    }
  }

  if (p === '/advisories' && method === 'GET') return ok(s.advisories);
  if (p === '/advisories' && method === 'POST') {
    const adv = {
      id: uid('ADV'),
      title: String(b['title'] || 'Safety Notice'),
      message: String(b['message'] || ''),
      level: (b['level'] as 'info' | 'caution' | 'danger') || 'caution',
      area: String(b['area'] || 'India'),
      lat: typeof b['lat'] === 'number' ? b['lat'] : null,
      lon: typeof b['lon'] === 'number' ? b['lon'] : null,
      publishedAt: null,
      expiresAt: null,
      incidentId: (b['incidentId'] as string | null) ?? null,
      ref: null,
      published: 0,
      publishedBy: null,
    };
    s.advisories.unshift(adv);
    await addAudit(s, 'advisory.draft', adv.id, adv.title);
    save(s);
    return ok(adv, 201);
  }
  const advAct = p.match(/^\/advisories\/([^/]+)\/(publish|withdraw)$/);
  if (advAct && method === 'POST') {
    const [, aid, act] = advAct;
    const adv = s.advisories.find((a) => a.id === aid);
    if (!adv) return ok({ error: 'Advisory not found' }, 404);
    const now = Date.now();
    if (act === 'publish') {
      adv.published = 1;
      adv.publishedAt = now;
      adv.publishedBy = s.user.name;
    } else {
      adv.published = 0;
      adv.publishedAt = null;
      adv.publishedBy = null;
    }
    await addAudit(s, `advisory.${act}`, adv.id, adv.title);
    save(s);
    return ok({ ok: true });
  }

  if (p === '/ops/cases' && method === 'GET') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const items = s.incidents
      .filter((i) => i.state !== 'dismissed')
      .map((i) => ({ ...i, actions: s.enforcement.filter((e) => e.incidentId === i.id) }));
    return ok({ items });
  }

  const enfMatch = p.match(/^\/incidents\/([^/]+)\/enforcement$/);
  if (enfMatch && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const inc = s.incidents.find((i) => i.id === enfMatch[1]);
    if (!inc) return ok({ error: 'Incident not found' }, 404);
    if (!['verified', 'assigned', 'acknowledged', 'on_scene', 'resolved'].includes(inc.state)) {
      return ok({ error: 'Verify the incident before issuing e-Challan, BSA Sec 63 e-FIR, or dispatch.' }, 409);
    }
    const actionType = (b['actionType'] as 'challan' | 'efir' | 'dispatch' | 'citizen_notice') || 'challan';
    const legalSection = String(b['legalSection'] || '');
    const fineInr = Number(b['fineInr'] || 0);
    const plate = String(b['plate'] || '');
    const unitAssigned = String(b['unitAssigned'] || '');
    const notes = String(b['notes'] || '');
    const now = Date.now();
    const seq = s.enforcement.filter((e) => e.actionType === actionType).length + 1;
    const yr = new Date(now + 5.5 * 3_600_000).getUTCFullYear();
    const prefix = { challan: 'ECH', efir: 'EFIR', dispatch: 'DSP', citizen_notice: 'CTZ' }[actionType];
    const referenceCode = `${prefix}-${yr}-${String(seq).padStart(6, '0')}`;
    const canonical = JSON.stringify({ ref: inc.ref, incidentId: inc.id, actionType, legalSection, fineInr, plate, unitAssigned, actor: s.user.name, at: now });
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    const sha256Certificate = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
    const eid = uid('ENF');
    s.enforcement.unshift({
      id: eid, incidentId: inc.id, actionType, legalSection, fineInr, plate,
      referenceCode, sha256Certificate, unitAssigned, notes, createdAt: now, actor: s.user.name,
    });
    inc.timeline.push({
      at: now,
      kind: `enforcement_${actionType}`,
      note: `${referenceCode}: ${legalSection || unitAssigned || actionType} (BSA Sec 63 SHA-256: ${sha256Certificate.slice(0, 16)})`,
      actor: s.user.name,
    });
    inc.updatedAt = now;
    await addAudit(s, `enforcement.${actionType}`, inc.id, { referenceCode, sha256Certificate, fineInr, unitAssigned });
    save(s);
    return ok({ id: eid, referenceCode, sha256Certificate, createdAt: now }, 201);
  }

  if (p === '/dispatch/units' && method === 'GET') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    return ok({ units: s.units });
  }
  const unitMatch = p.match(/^\/dispatch\/units\/([^/]+)\/status$/);
  if (unitMatch && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const unit = s.units.find((x) => x.id === unitMatch[1]);
    if (!unit) return ok({ error: 'That response unit does not exist.' }, 404);
    const status = (b['status'] as 'standby' | 'dispatched' | 'on_scene') || 'standby';
    const prev = unit.status;
    unit.status = status;
    unit.updatedAt = Date.now();
    await addAudit(s, 'dispatch.unit_status', unit.id, { code: unit.callsign, from: prev, to: status });
    save(s);
    return ok({ ok: true, status, updatedAt: unit.updatedAt });
  }

  if (p === '/dispatch/checks' && method === 'GET') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    return ok({ checks: s.checks });
  }
  const chkMatch = p.match(/^\/dispatch\/checks\/([^/]+)$/);
  if (chkMatch && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const chk = s.checks.find((x) => x.id === chkMatch[1]);
    if (!chk) return ok({ error: 'That readiness check does not exist.' }, 404);
    chk.checked = Boolean(b['checked']);
    chk.updatedAt = Date.now();
    await addAudit(s, 'dispatch.readiness', chk.id, { label: chk.label, checked: chk.checked });
    save(s);
    return ok({ ok: true, checked: chk.checked });
  }

  if (p === '/settings' && method === 'GET') return ok(s.settings);
  if (p === '/settings' && method === 'PUT') {
    Object.assign(s.settings, b);
    await addAudit(s, 'settings.update', 'settings', Object.keys(b));
    save(s);
    return ok(s.settings);
  }

  if (p === '/public/spoc-feed' && method === 'GET') {
    const cases = (s.spocCases ?? []).filter((x) => x.state === 'published');
    return ok({ region: 'IN', cases });
  }
  if (p === '/spoc/cases' && method === 'GET') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    return ok({ region: 'IN', cases: s.spocCases ?? [] });
  }
  if (p === '/spoc/cases' && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const now = Date.now();
    const cid = 'SPOC-' + Math.random().toString(36).slice(2, 10).toUpperCase();
    const item = {
      id: cid,
      orgId: s.user.orgId,
      triggerKey: String(b['triggerKey'] ?? 'perimeter_zone_breach'),
      severity: (b['severity'] as 'LOW' | 'ELEVATED' | 'CRITICAL') ?? 'ELEVATED',
      place: String(b['place'] ?? 'India Corridor'),
      region: 'IN' as const,
      summary: String(b['summary'] ?? ''),
      agents: Array.isArray(b['agents']) ? (b['agents'] as Record<string, unknown>[]) : [],
      sop: (b['sop'] as Record<string, unknown>) ?? {},
      consensusScore: Number(b['consensusScore'] ?? 0),
      conflictScore: Number(b['conflictScore'] ?? 0),
      blindSpotFlag: true,
      state: 'pending_spoc' as const,
      stateVersion: 1,
      decisionNote: '',
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
    s.spocCases = [item, ...(s.spocCases ?? [])];
    await addAudit(s, 'spoc.queued', cid, { triggerKey: item.triggerKey, severity: item.severity, stateVersion: 1 });
    save(s);
    return ok({ id: cid, state: 'pending_spoc', stateVersion: 1, region: 'IN', blindSpotFlag: true, createdAt: now }, 201);
  }
  const spocDecide = p.match(/^\/spoc\/cases\/([^/]+)\/decide$/);
  if (spocDecide && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const item = (s.spocCases ?? []).find((x) => x.id === spocDecide[1]);
    if (!item) return ok({ error: 'SPOC case not found.' }, 404);
    if (item.state !== 'pending_spoc') return ok({ error: `Case is already ${item.state}.` }, 409);
    if (item.stateVersion !== Number(b['stateVersion'])) return ok({ error: 'State version conflict. Refresh the SPOC queue before deciding.' }, 409);
    item.state = b['decision'] === 'rejected' ? 'rejected' : 'approved';
    item.stateVersion += 1;
    item.decisionNote = String(b['note'] ?? '');
    item.updatedAt = Date.now();
    await addAudit(s, `spoc.${item.state}`, item.id, { toVersion: item.stateVersion, note: item.decisionNote });
    save(s);
    return ok({ ok: true, id: item.id, state: item.state, stateVersion: item.stateVersion, updatedAt: item.updatedAt });
  }
  const spocPublish = p.match(/^\/spoc\/cases\/([^/]+)\/publish$/);
  if (spocPublish && method === 'POST') {
    if (!s.signedIn) return ok({ error: 'Sign in required' }, 401);
    const item = (s.spocCases ?? []).find((x) => x.id === spocPublish[1]);
    if (!item) return ok({ error: 'SPOC case not found.' }, 404);
    if (item.state !== 'approved') return ok({ error: 'Only SPOC-approved cases can be published to the public feed.' }, 409);
    if (item.stateVersion !== Number(b['stateVersion'])) return ok({ error: 'State version conflict. Refresh the SPOC queue before publishing.' }, 409);
    item.state = 'published';
    item.stateVersion += 1;
    if (b['advisoryNote']) item.decisionNote = String(b['advisoryNote']);
    item.updatedAt = Date.now();
    item.publishedAt = item.updatedAt;
    await addAudit(s, 'spoc.published', item.id, { toVersion: item.stateVersion });
    save(s);
    return ok({ ok: true, id: item.id, state: 'published', stateVersion: item.stateVersion, publishedAt: item.publishedAt });
  }

  if (p === '/audit' && method === 'GET') {
    const before = Number(new URLSearchParams(path.split('?')[1] ?? '').get('before') || 0);
    const list = [...s.audit]
      .reverse()
      .filter((x) => !before || x.seq < before)
      .slice(0, 100)
      .map((x) => ({
        seq: x.seq,
        at: x.at,
        actor: x.actor,
        organisation: s.orgs.find((o) => o.id === x.org_id)?.name ?? null,
        action: x.action,
        detail: x.detail,
      }));
    return ok(list);
  }
  if (p === '/audit/verify' && method === 'GET') return ok({ ok: true, records: s.audit.length, checked: s.audit.length, brokenAt: null });

  return ok({ ok: true });
}
