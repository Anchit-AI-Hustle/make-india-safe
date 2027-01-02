import { DurableObject } from 'cloudflare:workers';
import { EVENT_TYPES, type Severity } from '@mis/engine/contract';
import { buildApp } from './app.ts';
import { DAY, DEFAULT_SETTINGS, DUE, MIN, type Role, type Row, type Settings } from './common.ts';
import { MIGRATIONS } from './schema.ts';
import { sha256, token } from './secure.ts';

export interface Env {
  CORE: DurableObjectNamespace<Core>;
  ASSETS: Fetcher;
  /** SHA-256 of the one-time code that creates the first administrator. */
  SETUP_CODE_HASH: string;
  /** Optional 32-byte base64 key. Without it, a key is generated and kept inside the database's own storage. */
  APP_SECRET?: string;
  /** Optional LLM API keys for Agent Mode. Falls back to grounded-local deterministic Q&A when unset. */
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

export function toBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return new Uint8Array(v as number[]);
  if (typeof v === 'string') return new Uint8Array(Buffer.from(v, 'base64'));
  return new Uint8Array();
}

export function fromBytes(b: Uint8Array): string {
  return Buffer.from(b).toString('base64');
}

/** One object holds the whole database, so a change and its audit record are saved together or not at all. */
export class Core extends DurableObject<Env> {
  override readonly env: Env;
  key!: Uint8Array;
  private readonly app: ReturnType<typeof buildApp>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.env = env;
    this.app = buildApp(this);
    void ctx.blockConcurrencyWhile(async () => {
      await this.migrateAndInit();
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 5 * MIN);
    });
  }

  override fetch(req: Request): Response | Promise<Response> { return this.app.fetch(req); }

  override async alarm() {
    await this.ctx.storage.setAlarm(Date.now() + 5 * MIN);
    await this.sweep(Date.now());
  }

  private async migrateAndInit() {
    await this.run('CREATE TABLE IF NOT EXISTS migrations (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)');
    const row = await this.one<{ n: number }>('SELECT coalesce(max(n), 0) AS n FROM migrations');
    const at = Number(row?.n ?? 0);
    for (let i = at; i < MIGRATIONS.length; i++) {
      await this.tx(async () => {
        for (const stmt of MIGRATIONS[i]!) await this.run(stmt);
        await this.run('INSERT OR IGNORE INTO migrations (n, at) VALUES (?, ?)', i + 1, Date.now());
      });
    }
    for (const [id, e] of Object.entries(EVENT_TYPES)) {
      await this.run(
        'INSERT INTO categories (id, label, grp, severity, builtin) VALUES (?, ?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET label = excluded.label',
        id, e.label, e.group, e.severity
      );
    }
    for (const [id, label, sev] of [
      ['assault', 'Assault', 'high'],
      ['robbery', 'Robbery', 'critical'],
      ['theft', 'Theft', 'medium'],
      ['burglary', 'Burglary', 'high'],
      ['vandalism', 'Vandalism or property damage', 'medium'],
      ['harassment', 'Harassment or intimidation', 'high'],
      ['public_disturbance', 'Public disturbance', 'medium'],
      ['medical', 'Medical emergency', 'critical'],
      ['road_obstruction', 'Road obstruction', 'high'],
      ['suspicious_object', 'Suspicious object', 'critical'],
      ['other', 'Other safety concern', 'medium'],
    ] as const) {
      await this.run("INSERT OR IGNORE INTO categories (id, label, grp, severity, builtin) VALUES (?, ?, 'reported', ?, 1)", id, label, sev);
    }
    const rawKey = this.env.APP_SECRET ? sha256(this.env.APP_SECRET) : await this.localKey();
    this.key = new Uint8Array(Buffer.from(rawKey, 'hex'));
  }

  private async localKey(): Promise<string> {
    const r = await this.one<{ value: string }>("SELECT value FROM settings WHERE key = 'internal.key'");
    if (r) return String(r.value);
    const k = sha256(token(48));
    await this.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('internal.key', ?)", k);
    const after = await this.one<{ value: string }>("SELECT value FROM settings WHERE key = 'internal.key'");
    return String(after?.value ?? k);
  }

  private exec(q: string, a: unknown[]) {
    return this.ctx.storage.sql.exec(q, ...a.map((v) => (typeof v === 'boolean' ? Number(v) : v ?? null) as SqlStorageValue));
  }

  async tx<T>(f: () => Promise<T>): Promise<T> {
    return await this.ctx.storage.transaction(f);
  }

  async all<T = Row>(q: string, ...a: unknown[]): Promise<T[]> {
    return this.exec(q, a).toArray() as T[];
  }

  async one<T = Row>(q: string, ...a: unknown[]): Promise<T | null> {
    return (this.exec(q, a).toArray()[0] as T | undefined) ?? null;
  }

  async run(q: string, ...a: unknown[]): Promise<number> {
    this.exec(q, a).toArray();
    return Number(this.exec('SELECT changes() AS n', []).one()['n']);
  }

  async settings(): Promise<Settings> {
    const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const r of await this.all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key NOT LIKE 'internal.%'")) {
      if (String(r.key) in s) s[String(r.key)] = JSON.parse(String(r.value));
    }
    return s as Settings;
  }

  /** Each record carries the hash of the one before it, so an edit or a gap anywhere breaks the chain. */
  async audit(actor: string | null, org: string | null, action: string, target = '', detail: unknown = '') {
    // No await between reading the last record and adding the next, so two requests can never claim the same place.
    const last = this.exec('SELECT seq, hash FROM audit ORDER BY seq DESC LIMIT 1', []).toArray()[0] as { seq: number; hash: string } | undefined;
    const at = Date.now(), seq = (last?.seq ?? 0) + 1, prev = last?.hash ?? '';
    const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
    this.exec('INSERT INTO audit VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      seq, at, actor, org, action, target, d, prev, sha256(JSON.stringify([seq, at, actor, org, action, target, d, prev])),
    ]).toArray();
  }

  async verifyAudit(): Promise<{ ok: boolean; records: number; brokenAt: number | null }> {
    let prev = '', n = 0;
    for (const r of await this.all<Row>('SELECT * FROM audit ORDER BY seq')) {
      n++;
      const h = sha256(JSON.stringify([r['seq'], r['at'], r['actor'], r['org_id'], r['action'], r['target'], r['detail'], r['prev']]));
      if (r['seq'] !== n || r['prev'] !== prev || r['hash'] !== h) return { ok: false, records: n, brokenAt: Number(r['seq']) };
      prev = String(r['hash']);
    }
    return { ok: true, records: n, brokenAt: null };
  }

  /** Counts attempts in a window. Returns false once the limit is passed. */
  async allow(key: string, limit: number, windowMs: number): Promise<boolean> {
    const now = Date.now(), k = sha256(key);
    await this.run(
      'INSERT INTO limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN resets_at <= ? THEN 1 ELSE count + 1 END, resets_at = CASE WHEN resets_at <= ? THEN ? ELSE resets_at END',
      k, now + windowMs, now, now, now + windowMs
    );
    const row = await this.one<{ count: number }>('SELECT count FROM limits WHERE key = ?', k);
    return Number(row?.count ?? 0) <= limit;
  }

  async note(incident: string, actor: string | null, kind: string, text = '') {
    await this.run('INSERT INTO timeline (incident_id, at, actor, kind, note) VALUES (?, ?, ?, ?, ?)', incident, Date.now(), actor, kind, text);
  }

  async alertUsers(ids: string[], incident: string, text: string) {
    for (const id of ids) await this.run('INSERT INTO alerts (user_id, incident_id, at, text) VALUES (?, ?, ?, ?)', id, incident, Date.now(), text);
  }

  async staff(org: string, roles: Role[]): Promise<string[]> {
    const rows = await this.all<{ id: string }>(
      `SELECT id FROM users WHERE active = 1 AND org_id = ? AND role IN (${roles.map(() => '?').join(',')})`,
      org, ...roles
    );
    return rows.map((r) => r.id);
  }

  /** Escalates overdue incidents and applies retention. Nothing here contacts anyone outside the platform. */
  async sweep(now: number) {
    const overdue = await this.all<{ id: string; ref: string; org_id: string; state: string; severity: Severity; escalation: number }>(
      'SELECT id, ref, org_id, state, severity, escalation FROM incidents WHERE due_at IS NOT NULL AND due_at <= ? LIMIT 100',
      now
    );
    for (const i of overdue) {
      const level = i.escalation + 1, what = i.state === 'new' ? 'has not been checked' : 'has not been acknowledged';
      await this.run('UPDATE incidents SET escalation = ?, due_at = ?, updated_at = ? WHERE id = ?', level, level >= 3 ? null : now + DUE[i.severity], now, i.id);
      await this.note(i.id, null, 'escalated', `Level ${level}: ${what} in time.`);
      const admins = level >= 2 ? (await this.all<{ id: string }>("SELECT id FROM users WHERE active = 1 AND role = 'admin'")).map((r) => r.id) : [];
      await this.alertUsers([...(await this.staff(i.org_id, ['supervisor'])), ...admins], i.id, `${i.ref} ${what} in time.`);
      await this.audit(null, i.org_id, 'incident.escalate', i.id, { level });
    }
    const s = await this.settings();
    const drop = async (q: string, ...a: unknown[]) => {
      const items = await this.all<{ id: string; sha256: string; org_id: string; incident_id: string }>(
        `SELECT e.id, e.sha256, i.org_id, e.incident_id FROM evidence e JOIN incidents i ON i.id = e.incident_id WHERE i.legal_hold = 0 AND ${q} LIMIT 200`,
        ...a
      );
      for (const e of items) {
        await this.run('DELETE FROM evidence WHERE id = ?', e.id);
        await this.note(e.incident_id, null, 'evidence_expired', 'Evidence deleted at the end of its retention period.');
        await this.audit(null, e.org_id, 'evidence.expire', e.id, { sha256: e.sha256 });
      }
    };
    await drop("i.state = 'dismissed' AND i.closed_at < ?", now - s['retention.dismissedDays'] * DAY);
    await drop("i.state = 'resolved' AND i.closed_at < ?", now - s['retention.evidenceDays'] * DAY);
    const expired = await this.all<{ id: string; org_id: string; ref: string }>(
      "SELECT id, org_id, ref FROM incidents WHERE legal_hold = 0 AND state IN ('resolved','dismissed') AND closed_at < ? LIMIT 100",
      now - s['retention.incidentDays'] * DAY
    );
    for (const i of expired) {
      await this.run('DELETE FROM incidents WHERE id = ?', i.id);
      await this.audit(null, i.org_id, 'incident.expire', i.id, i.ref);
    }
    await this.run('DELETE FROM sessions WHERE expires_at < ?', now);
    await this.run('DELETE FROM limits WHERE resets_at < ?', now);
    await this.run('UPDATE cameras SET frame = NULL, frame_at = NULL WHERE frame_at < ?', now - 10 * MIN);
    await this.run('DELETE FROM alerts WHERE at < ?', now - 30 * DAY);
    await this.run("DELETE FROM reporting_log WHERE received_at < ? OR (kind = 'pulse' AND received_at < ?)", now - 30 * DAY, now - 7 * DAY);
    await this.run('DELETE FROM safety_actions WHERE updated_at < ?', now - 90 * DAY);
    await this.run('DELETE FROM spoc_cases WHERE synthetic = 1 AND updated_at < ?', now - 7 * DAY);
  }
}
