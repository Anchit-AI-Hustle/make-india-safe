/** Ordered, append-only migrations. Never edit one that has shipped. */
export const MIGRATIONS: string[] = [
  `
CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, area TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE users (id TEXT PRIMARY KEY, org_id TEXT REFERENCES organisations(id), email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','supervisor','operator','responder','auditor')), verifier TEXT, totp_secret TEXT, totp_on INTEGER NOT NULL DEFAULT 0, totp_last INTEGER NOT NULL DEFAULT 0,
  invite_hash TEXT, invite_expires INTEGER, on_duty INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_login INTEGER,
  CHECK (role = 'admin' OR org_id IS NOT NULL));
CREATE INDEX users_org ON users(org_id, role);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, resets_at INTEGER NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE cameras (id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organisations(id), name TEXT NOT NULL, place TEXT NOT NULL DEFAULT '', lat REAL NOT NULL, lon REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('upload','edge')), owner TEXT NOT NULL, lawful_basis TEXT NOT NULL, authorised_by TEXT NOT NULL REFERENCES users(id), authorised_at INTEGER NOT NULL,
  audio_allowed INTEGER NOT NULL DEFAULT 0, scene TEXT NOT NULL DEFAULT '{"zones":[]}', key_hash TEXT UNIQUE, last_seen INTEGER, frame BLOB, frame_at INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE INDEX cameras_org ON cameras(org_id);
CREATE TABLE categories (id TEXT PRIMARY KEY, label TEXT NOT NULL, grp TEXT NOT NULL, severity TEXT NOT NULL, builtin INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE incidents (id TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE, org_id TEXT NOT NULL REFERENCES organisations(id), category TEXT NOT NULL REFERENCES categories(id),
  severity TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical')), state TEXT NOT NULL CHECK (state IN ('new','verified','dismissed','assigned','acknowledged','on_scene','resolved')),
  origin TEXT NOT NULL CHECK (origin IN ('analysis','camera','public','manual')), camera_id TEXT REFERENCES cameras(id), lat REAL, lon REAL, place TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL,
  confidence REAL, detection TEXT, synthetic INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 1, occurred_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  verified_by TEXT REFERENCES users(id), verified_at INTEGER, assigned_to TEXT REFERENCES users(id), escalation INTEGER NOT NULL DEFAULT 0, due_at INTEGER, closed_at INTEGER, outcome TEXT, legal_hold INTEGER NOT NULL DEFAULT 0);
CREATE INDEX incidents_list ON incidents(org_id, state, created_at DESC);
CREATE INDEX incidents_dupe ON incidents(camera_id, category, occurred_at);
CREATE INDEX incidents_due ON incidents(due_at) WHERE due_at IS NOT NULL;
CREATE INDEX incidents_assigned ON incidents(assigned_to, state);
CREATE TABLE timeline (id INTEGER PRIMARY KEY AUTOINCREMENT, incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE, at INTEGER NOT NULL, actor TEXT, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX timeline_incident ON timeline(incident_id, id);
CREATE TABLE evidence (id TEXT PRIMARY KEY, incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE, type TEXT NOT NULL, bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', data BLOB NOT NULL, created_by TEXT, created_at INTEGER NOT NULL);
CREATE INDEX evidence_incident ON evidence(incident_id);
CREATE TABLE alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, incident_id TEXT REFERENCES incidents(id) ON DELETE CASCADE, at INTEGER NOT NULL, text TEXT NOT NULL, read_at INTEGER);
CREATE INDEX alerts_user ON alerts(user_id, read_at);
CREATE TABLE advisories (id TEXT PRIMARY KEY, org_id TEXT REFERENCES organisations(id), incident_id TEXT UNIQUE REFERENCES incidents(id) ON DELETE SET NULL, title TEXT NOT NULL, message TEXT NOT NULL, level TEXT NOT NULL CHECK (level IN ('info','caution','danger')),
  area TEXT NOT NULL DEFAULT '', lat REAL, lon REAL, published INTEGER NOT NULL DEFAULT 0, published_by TEXT REFERENCES users(id), published_at INTEGER, expires_at INTEGER, updated_at INTEGER NOT NULL);
CREATE INDEX advisories_public ON advisories(published, expires_at);
CREATE TABLE public_reports (code_hash TEXT PRIMARY KEY, incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE, contact TEXT, created_at INTEGER NOT NULL);
CREATE TABLE audit (seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT, org_id TEXT, action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', prev TEXT NOT NULL, hash TEXT NOT NULL);
CREATE INDEX audit_target ON audit(target);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit records cannot be changed'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit records cannot be deleted'); END;
`,
];
