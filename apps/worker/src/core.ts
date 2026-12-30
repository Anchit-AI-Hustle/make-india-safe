import { DurableObject } from 'cloudflare:workers';
import { EVENT_TYPES, type Severity } from '@mis/engine/contract';
import { buildApp } from './app.ts';
import { DAY, DEFAULT_SETTINGS, DUE, MIN, type Role, type Row, type Settings } from './common.ts';
import { MIGRATIONS } from './schema.ts';
import { sha256, token } from './secure.ts';

export interface Env {
  CORE?: DurableObjectNamespace<Core>;
  ASSETS: Fetcher;
  /** SHA-256 of the one-time code that creates the first administrator. */
  SETUP_CODE_HASH: string;
  /** Optional 32-byte base64 key. Without it, a key is generated and kept inside the database's own storage. */
  APP_SECRET?: string;
}
export class Core extends DurableObject<Env> {
  readonly sql: SqlStorage;
  readonly key: Uint8Array;
  private app: ReturnType<typeof buildApp>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.migrate();
    this.key = new Uint8Array(Buffer.from(env.APP_SECRET ? sha256(env.APP_SECRET) : this.localKey(), 'hex'));
    this.app = buildApp(this);
    void ctx.blockConcurrencyWhile(async () => { if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 5 * MIN); });
  }
  override fetch(req: Request) { return this.app.fetch(req); }

  private migrate() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS migrations (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)');
    const at = Number(this.one('SELECT coalesce(max(n), 0) n FROM migrations')!['n']);
    MIGRATIONS.slice(at).forEach((m, i) => this.tx(() => { this.sql.exec(m); this.sql.exec('INSERT INTO migrations VALUES (?, ?)', at + i + 1, Date.now()); }));
    for (const [id, e] of Object.entries(EVENT_TYPES)) this.sql.exec('INSERT INTO categories (id, label, grp, severity, builtin) VALUES (?, ?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET label = excluded.label', id, e.label, e.group, e.severity);
    for (const [id, label, sev] of [['assault', 'Assault', 'high'], ['robbery', 'Robbery', 'critical'], ['theft', 'Theft', 'medium'], ['burglary', 'Burglary', 'high'], ['vandalism', 'Vandalism or property damage', 'medium'], ['harassment', 'Harassment or intimidation', 'high'], ['public_disturbance', 'Public disturbance', 'medium'], ['medical', 'Medical emergency', 'critical'], ['road_obstruction', 'Road obstruction', 'high'], ['suspicious_object', 'Suspicious object', 'critical'], ['other', 'Other safety concern', 'medium']] as const)
      this.sql.exec("INSERT OR IGNORE INTO categories (id, label, grp, severity, builtin) VALUES (?, ?, 'reported', ?, 1)", id, label, sev);
  }
  private localKey(): string {
    const r = this.one("SELECT value FROM settings WHERE key = 'internal.key'"); if (r) return String(r['value']);
    const k = sha256(token(48)); this.sql.exec("INSERT INTO settings VALUES ('internal.key', ?)", k); return k;
  }

  tx<T>(f: () => T): T { return this.ctx.storage.transactionSync(f); }
  all<T = Row>(q: string, ...a: SqlStorageValue[]): T[] { return this.sql.exec(q, ...a).toArray() as T[]; }
  one<T = Row>(q: string, ...a: SqlStorageValue[]): T | null { return this.all<T>(q, ...a)[0] ?? null; }
  run(q: string, ...a: SqlStorageValue[]) { const c = this.sql.exec(q, ...a); c.toArray(); return c.rowsWritten; }

  settings(): Settings {
    const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const r of this.all("SELECT key, value FROM settings WHERE key NOT LIKE 'internal.%'")) if (String(r['key']) in s) s[String(r['key'])] = JSON.parse(String(r['value']));
    return s as Settings;
  }
  /** Each record carries the hash of the one before it, so an edit or a gap anywhere breaks the chain. */
  audit(actor: string | null, org: string | null, action: string, target = '', detail: unknown = '') {
    const last = this.one<{ seq: number; hash: string }>('SELECT seq, hash FROM audit ORDER BY seq DESC LIMIT 1'), at = Date.now(), seq = (last?.seq ?? 0) + 1, prev = last?.hash ?? '';
    const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
    this.sql.exec('INSERT INTO audit VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', seq, at, actor, org, action, target, d, prev, sha256(JSON.stringify([seq, at, actor, org, action, target, d, prev])));
  }
  verifyAudit(): { ok: boolean; records: number; brokenAt: number | null } {
    let prev = '', n = 0;
    for (const r of this.sql.exec('SELECT * FROM audit ORDER BY seq')) {
      n++; const h = sha256(JSON.stringify([r['seq'], r['at'], r['actor'], r['org_id'], r['action'], r['target'], r['detail'], r['prev']]));
      if (r['seq'] !== n || r['prev'] !== prev || r['hash'] !== h) return { ok: false, records: n, brokenAt: Number(r['seq']) }; prev = String(r['hash']);
    }
    return { ok: true, records: n, brokenAt: null };
  }
  /** Counts attempts in a window. Returns false once the limit is passed. */
  allow(key: string, limit: number, windowMs: number): boolean {
    const now = Date.now(), k = sha256(key);
    this.run('INSERT INTO limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN resets_at <= ? THEN 1 ELSE count + 1 END, resets_at = CASE WHEN resets_at <= ? THEN ? ELSE resets_at END', k, now + windowMs, now, now, now + windowMs);
    return Number(this.one('SELECT count FROM limits WHERE key = ?', k)!['count']) <= limit;
  }
  note(incident: string, actor: string | null, kind: string, text = '') { this.run('INSERT INTO timeline (incident_id, at, actor, kind, note) VALUES (?, ?, ?, ?, ?)', incident, Date.now(), actor, kind, text); }
  alertUsers(ids: string[], incident: string, text: string) { for (const id of ids) this.run('INSERT INTO alerts (user_id, incident_id, at, text) VALUES (?, ?, ?, ?)', id, incident, Date.now(), text); }
  staff(org: string, roles: Role[]) { return this.all<{ id: string }>(`SELECT id FROM users WHERE active = 1 AND org_id = ? AND role IN (${roles.map(() => '?').join(',')})`, org, ...roles).map((r) => r.id); }

  override async alarm() { this.sweep(Date.now()); await this.ctx.storage.setAlarm(Date.now() + MIN); }

  /** Escalates overdue incidents and applies retention. Nothing here contacts anyone outside the platform. */
  sweep(now: number) {
    this.tx(() => {
      for (const i of this.all<{ id: string; ref: string; org_id: string; state: string; severity: Severity; escalation: number }>('SELECT id, ref, org_id, state, severity, escalation FROM incidents WHERE due_at IS NOT NULL AND due_at <= ? LIMIT 100', now)) {
        const level = i.escalation + 1, what = i.state === 'new' ? 'has not been checked' : 'has not been acknowledged';
        this.run('UPDATE incidents SET escalation = ?, due_at = ?, updated_at = ? WHERE id = ?', level, level >= 3 ? null : now + DUE[i.severity], now, i.id);
        this.note(i.id, null, 'escalated', `Level ${level}: ${what} in time.`);
        const admins = level >= 2 ? this.all<{ id: string }>("SELECT id FROM users WHERE active = 1 AND role = 'admin'").map((r) => r.id) : [];
        this.alertUsers([...this.staff(i.org_id, ['supervisor']), ...admins], i.id, `${i.ref} ${what} in time.`);
        this.audit(null, i.org_id, 'incident.escalate', i.id, { level });
      }
      const s = this.settings(), drop = (q: string, ...a: SqlStorageValue[]) => {
        for (const e of this.all<{ id: string; sha256: string; org_id: string; incident_id: string }>(`SELECT e.id, e.sha256, i.org_id, e.incident_id FROM evidence e JOIN incidents i ON i.id = e.incident_id WHERE i.legal_hold = 0 AND ${q} LIMIT 200`, ...a)) {
          this.run('DELETE FROM evidence WHERE id = ?', e.id); this.note(e.incident_id, null, 'evidence_expired', 'Evidence deleted at the end of its retention period.'); this.audit(null, e.org_id, 'evidence.expire', e.id, { sha256: e.sha256 });
        }
      };
      drop("i.state = 'dismissed' AND i.closed_at < ?", now - s['retention.dismissedDays'] * DAY);
      drop("i.state = 'resolved' AND i.closed_at < ?", now - s['retention.evidenceDays'] * DAY);
      for (const i of this.all<{ id: string; org_id: string; ref: string }>("SELECT id, org_id, ref FROM incidents WHERE legal_hold = 0 AND state IN ('resolved','dismissed') AND closed_at < ? LIMIT 100", now - s['retention.incidentDays'] * DAY)) { this.run('DELETE FROM incidents WHERE id = ?', i.id); this.audit(null, i.org_id, 'incident.expire', i.id, i.ref); }
      this.run('DELETE FROM sessions WHERE expires_at < ?', now); this.run('DELETE FROM limits WHERE resets_at < ?', now);
      this.run('UPDATE cameras SET frame = NULL, frame_at = NULL WHERE frame_at < ?', now - 10 * MIN);
      this.run('DELETE FROM alerts WHERE at < ?', now - 30 * DAY);
    });
  }
}
