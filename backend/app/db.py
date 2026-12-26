"""SQLite storage: schema, transactions and the tamper-evident audit record."""

import hashlib
import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterator, Optional

from .config import db_path

SCHEMA_VERSION = 2


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def ahead(**delta) -> str:
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat(timespec="milliseconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def get_connection() -> sqlite3.Connection:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=30.0, check_same_thread=False, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")
    return conn


@contextmanager
def read() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def write() -> Iterator[sqlite3.Connection]:
    """One writer at a time, so a check and the change that depends on it cannot be split by another request."""
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        if conn.in_transaction:
            conn.execute("COMMIT")
    except BaseException:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


SCHEMA = """
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    login TEXT UNIQUE NOT NULL,               -- staff: email. citizen: keyed fingerprint of the phone number, or email
    phone_sealed BLOB,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    areas TEXT NOT NULL DEFAULT '[]',         -- staff only: cities they cover, or IN-ALL
    language TEXT NOT NULL DEFAULT 'en',
    city TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    totp_sealed BLOB,
    totp_on INTEGER NOT NULL DEFAULT 0,
    totp_last_step INTEGER NOT NULL DEFAULT 0,
    consented_at TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE sign_in_failures (key TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX failures_key ON sign_in_failures(key, at);

CREATE TABLE categories (
    code TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    domain TEXT NOT NULL,
    observable_cues TEXT NOT NULL,
    default_severity TEXT NOT NULL CHECK (default_severity IN ('low','medium','high','critical')),
    public_layer TEXT,                        -- NULL means incidents of this kind are never shown to the public
    updated_at TEXT NOT NULL
);
CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('camera','xray','thermal','acoustic','trace')),
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    legal_auth_ref TEXT NOT NULL,
    stream_sealed BLOB,
    traffic_direction TEXT,                   -- cameras only: [dx, dy] in the picture
    key_hash TEXT UNIQUE,
    last_seen_at TEXT,
    snapshot_sealed BLOB,
    snapshot_at TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE incidents (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL,
    source_id TEXT,
    category_code TEXT NOT NULL REFERENCES categories(code),
    title TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL,
    lon REAL,
    observed_cue TEXT NOT NULL,
    score REAL,                               -- NULL when a person, not a model, raised it
    severity TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical')),
    is_test INTEGER NOT NULL DEFAULT 0,
    verification_status TEXT NOT NULL DEFAULT 'pending_human_verification'
        CHECK (verification_status IN ('pending_human_verification','verified','dismissed_false_positive')),
    verified_by TEXT, verified_at TEXT, verification_note TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','dispatched','resolved','closed')),
    is_public INTEGER NOT NULL DEFAULT 0,
    public_note TEXT NOT NULL DEFAULT '',
    resolved_by TEXT, resolved_at TEXT, resolution_note TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (is_public = 0 OR (verification_status = 'verified' AND is_test = 0)),
    CHECK (status NOT IN ('dispatched','resolved') OR verification_status = 'verified')
);
CREATE INDEX incidents_queue ON incidents(status, verification_status, created_at);
CREATE INDEX incidents_public ON incidents(is_public, city);
CREATE TABLE evidence (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id),
    kind TEXT NOT NULL,
    media_type TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    size INTEGER NOT NULL,
    content_sealed BLOB,                      -- NULL once the retention period has passed
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    delete_after TEXT NOT NULL,
    deleted_at TEXT
);
CREATE INDEX evidence_incident ON evidence(incident_id);
CREATE TABLE dispatches (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id),
    unit_type TEXT NOT NULL,
    unit_callsign TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'dispatched' CHECK (status IN ('dispatched','acknowledged','arrived','closed')),
    assigned_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    acknowledged_at TEXT, arrived_at TEXT, closed_at TEXT
);
CREATE INDEX dispatches_incident ON dispatches(incident_id);
CREATE TABLE reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    tracking_hash TEXT UNIQUE NOT NULL,
    report_type TEXT NOT NULL,
    is_sos INTEGER NOT NULL DEFAULT 0,
    description_sealed BLOB NOT NULL,
    city TEXT NOT NULL,
    lat REAL,
    lon REAL,
    status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','seen','incident_raised','closed')),
    incident_id TEXT REFERENCES incidents(id),
    handled_by TEXT, handled_at TEXT, handling_note TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX reports_open ON reports(status, is_sos, created_at);
CREATE TABLE public_layers (
    layer_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    locked_private INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT,
    updated_at TEXT NOT NULL,
    CHECK (NOT (enabled = 1 AND locked_private = 1))
);
CREATE TABLE advisories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    advisory_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    city TEXT NOT NULL,
    published_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    retracted_at TEXT
);
CREATE TABLE places (                          -- hospitals, shelters and other points, entered by staff
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    place_type TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    status TEXT NOT NULL,
    source_note TEXT NOT NULL,
    created_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE road_fixes (
    id TEXT PRIMARY KEY,
    corridor_name TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL, lon REAL,
    issue TEXT NOT NULL,
    intervention TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('proposed','approved','in_progress','completed')),
    created_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE notices (                         -- copies of notices already issued in the official systems
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('fine','case')),
    incident_id TEXT NOT NULL REFERENCES incidents(id),
    official_ref TEXT NOT NULL,
    title TEXT NOT NULL,
    legal_sections TEXT NOT NULL,
    office TEXT NOT NULL,
    amount_inr INTEGER,
    city TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'recorded',
    claim_hash TEXT UNIQUE,
    claimed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    citizen_note TEXT NOT NULL DEFAULT '',
    acknowledged_at TEXT,
    recorded_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (kind, official_ref)
);
CREATE TABLE idempotency (
    caller TEXT NOT NULL,
    key TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    response_sealed BLOB NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (caller, key)
);
CREATE TABLE webhook_inbox (
    delivery_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    incident_id TEXT NOT NULL,
    received_at TEXT NOT NULL
);
CREATE TABLE audit (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'the audit record cannot be changed'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'the audit record cannot be changed'); END;
"""

CATEGORIES = [
    ("road_crash", "Road crash", "road_safety", "Vehicles in contact and stopped, or an obstructed carriageway", "high", "road_incidents"),
    ("wrong_way", "Wrong-way driving", "road_safety", "A vehicle moving against the permitted direction", "high", "road_incidents"),
    ("road_hazard", "Road hazard", "road_safety", "Obstruction, damage or water on the road", "medium", "road_incidents"),
    ("fire_smoke", "Fire or smoke", "hazard", "Visible flames or smoke, or a thermal alarm", "critical", "hazards"),
    ("flood", "Flooding", "hazard", "Standing or moving water where people or vehicles pass", "high", "hazards"),
    ("crowd_surge", "Crowd risk", "public_safety", "More people than the set limit, or sudden crowd movement", "high", "hazards"),
    ("physical_altercation", "Possible physical altercation", "public_safety", "People who appear to be in a physical struggle", "high", None),
    ("medical_fall", "Possible fall or collapse", "public_safety", "A person who went from upright to lying and stayed down", "high", None),
    ("unattended_object", "Unattended bag", "public_safety", "A bag that stays still with nobody near it", "medium", None),
    ("perimeter_trespass", "Person in a restricted area", "public_safety", "A person inside an area marked as restricted", "medium", None),
    ("checkpoint_xray_cue", "X-ray scanner alarm", "checkpoint", "An alarm from a real scanner, for an officer to inspect", "critical", None),
    ("etd_trace_alert", "Explosive trace alarm", "checkpoint", "An alarm from a real trace detector, for a trained officer to check", "critical", None),
    ("acoustic_distress", "Distress or impulse sound", "public_safety", "An alarm from an authorised acoustic sensor", "high", None),
    ("other_incident", "Other safety incident", "public_safety", "Anything observable that fits no other category", "medium", None),
]
LAYERS = [
    ("road_incidents", "Road incidents", "Verified crashes, wrong-way driving and road hazards that someone chose to publish.", 0),
    ("hazards", "Fire, flood and crowd hazards", "Verified hazards that someone chose to publish.", 0),
    ("road_closures", "Road closures", "Advisories of the road closure type.", 0),
    ("weather", "Weather and air quality", "Advisories of the weather type.", 0),
    ("public_places", "Hospitals and shelters", "Hospitals and shelters entered by staff.", 0),
    ("raw_cctv", "Camera pictures", "Never public.", 1),
    ("tactical_ops", "Responder positions", "Never public.", 1),
    ("suspect_ids", "Identities and number plates", "Never public.", 1),
    ("unverified_sensors", "Unverified alerts", "Never public.", 1),
]


def init_db() -> None:
    """Creates the database. A database from the earlier version is moved aside, never deleted.

    The earlier version shipped accounts with published passwords and let anyone sign up as
    staff, so none of its accounts can be trusted and none is carried over.
    """
    path = db_path()
    if path.exists():
        with read() as conn:
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            used = conn.execute("SELECT COUNT(*) FROM sqlite_master").fetchone()[0]
            if used and version == 0:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        if version == SCHEMA_VERSION:
            return
        if version > SCHEMA_VERSION:
            raise RuntimeError(f"The database is newer (version {version}) than this program")
        if used:
            path.rename(path.with_name(f"{path.stem}.earlier-version-{datetime.now():%Y%m%d%H%M%S}{path.suffix}"))
            for tail in ("-wal", "-shm"):
                path.with_name(path.name + tail).unlink(missing_ok=True)
    conn = get_connection()
    try:
        now = utc_now()
        conn.executescript("BEGIN IMMEDIATE;" + SCHEMA)
        conn.executemany("INSERT INTO categories VALUES (?,?,?,?,?,?,?)", [(*c, now) for c in CATEGORIES])
        conn.executemany("INSERT INTO public_layers (layer_key, label, description, locked_private, updated_at) VALUES (?,?,?,?,?)", [(*x, now) for x in LAYERS])
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        conn.execute("COMMIT")
    finally:
        conn.close()


_FIELDS = ("actor_id", "actor_role", "action", "target_type", "target_id", "detail_json", "prev_hash", "created_at")


def _entry_hash(row: Dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps([row[k] for k in _FIELDS]).encode()).hexdigest()


def audit(conn: sqlite3.Connection, actor: Dict[str, Any], action: str, target_type: str, target_id: str, detail: Optional[Dict[str, Any]] = None) -> None:
    """Adds one entry inside the caller's write transaction. Never put personal details in `detail`."""
    last = conn.execute("SELECT entry_hash FROM audit ORDER BY seq DESC LIMIT 1").fetchone()
    row = {
        "actor_id": actor["id"], "actor_role": actor["role"], "action": action, "target_type": target_type, "target_id": target_id,
        "detail_json": json.dumps(detail or {}, sort_keys=True), "prev_hash": last["entry_hash"] if last else "0" * 64, "created_at": utc_now(),
    }
    conn.execute(f"INSERT INTO audit ({','.join(_FIELDS)}, entry_hash) VALUES ({','.join('?' * len(_FIELDS))}, ?)", (*(row[k] for k in _FIELDS), _entry_hash(row)))


def verify_audit(conn: sqlite3.Connection) -> Dict[str, Any]:
    """Recomputes the whole chain and reports the first entry that does not fit."""
    prev, count = "0" * 64, 0
    for r in conn.execute("SELECT * FROM audit ORDER BY seq"):
        if r["prev_hash"] != prev or _entry_hash(dict(r)) != r["entry_hash"]:
            return {"intact": False, "entries": count, "first_bad_entry": r["seq"]}
        prev, count = r["entry_hash"], count + 1
    return {"intact": True, "entries": count, "last_hash": prev}
