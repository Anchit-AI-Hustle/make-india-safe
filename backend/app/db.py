"""SQLite WAL database layer, migrations, and immutable audit logging for Make India Safe."""

import hashlib
import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "data" / "make_india_safe.db"

_DB_LOCK = threading.Lock()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db_path() -> str:
    return os.environ.get("MIS_DB_PATH", str(DEFAULT_DB_PATH))


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    jurisdiction TEXT NOT NULL DEFAULT 'IN-DL-NCR',
    language TEXT NOT NULL DEFAULT 'en',
    location_radius_km REAL NOT NULL DEFAULT 10.0,
    alerts_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cameras (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    rtsp_endpoint TEXT NOT NULL,
    legal_auth_ref TEXT NOT NULL,
    sensor_type TEXT NOT NULL DEFAULT 'rgb_cctv',
    privacy_mask_zones TEXT NOT NULL DEFAULT '[]',
    adapter_status TEXT NOT NULL DEFAULT 'awaiting_authorized_credentials',
    health_status TEXT NOT NULL DEFAULT 'offline_awaiting_credentials',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sensor_nodes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sensor_type TEXT NOT NULL,
    checkpoint_name TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    adapter_status TEXT NOT NULL DEFAULT 'awaiting_authorized_credentials',
    last_heartbeat TEXT,
    last_signal_summary TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS taxonomy_categories (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    label TEXT NOT NULL,
    domain TEXT NOT NULL,
    observable_cues TEXT NOT NULL,
    default_severity TEXT NOT NULL,
    requires_human_verification INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL,
    source_id TEXT,
    category_code TEXT NOT NULL,
    title TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    observed_sensor_cue TEXT NOT NULL,
    ai_triage_score REAL NOT NULL,
    severity TEXT NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'pending_human_verification',
    verified_by TEXT,
    verified_at TEXT,
    verification_note TEXT,
    evidence_sha256 TEXT NOT NULL,
    evidence_summary TEXT NOT NULL,
    is_public_approved INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (category_code) REFERENCES taxonomy_categories(code)
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status, verification_status);
CREATE INDEX IF NOT EXISTS idx_incidents_city ON incidents(city, is_public_approved);

CREATE TABLE IF NOT EXISTS dispatches (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    unit_type TEXT NOT NULL,
    unit_callsign TEXT NOT NULL,
    assigned_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'dispatched',
    acknowledged_at TEXT,
    arrived_at TEXT,
    closed_at TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public_visibility_controls (
    layer_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    locked_private INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_advisories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    advisory_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL,
    lon REAL,
    radius_km REAL NOT NULL DEFAULT 5.0,
    published INTEGER NOT NULL DEFAULT 1,
    published_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    retracted_at TEXT
);

CREATE TABLE IF NOT EXISTS citizen_reports (
    id TEXT PRIMARY KEY,
    reporter_user_id TEXT,
    report_type TEXT NOT NULL,
    is_sos INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    evidence_sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'received',
    linked_incident_id TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS civil_defense_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    asset_type TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'operational',
    capacity_note TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS road_engineering_fixes (
    id TEXT PRIMARY KEY,
    corridor_name TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    issue_type TEXT NOT NULL,
    intervention TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'proposed',
    baseline_note TEXT NOT NULL,
    post_fix_note TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence_vault (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    artifact_type TEXT NOT NULL,
    sha256_hash TEXT NOT NULL,
    retention_days INTEGER NOT NULL DEFAULT 180,
    custody_state TEXT NOT NULL DEFAULT 'sealed',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    idem_key TEXT PRIMARY KEY,
    endpoint TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    detail_json TEXT NOT NULL,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS enforcement_fines (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    challan_number TEXT UNIQUE NOT NULL,
    offense_section TEXT NOT NULL,
    offense_label TEXT NOT NULL,
    amount_inr INTEGER NOT NULL,
    recipient_label TEXT NOT NULL,
    recipient_phone TEXT,
    city TEXT NOT NULL,
    delivery_channel TEXT NOT NULL DEFAULT 'sms_and_citizen_portal',
    status TEXT NOT NULL DEFAULT 'issued',
    citizen_note TEXT,
    evidence_sha256 TEXT NOT NULL,
    issued_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS legal_cases (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    case_number TEXT UNIQUE NOT NULL,
    legal_sections TEXT NOT NULL,
    case_title TEXT NOT NULL,
    police_station TEXT NOT NULL,
    investigating_officer TEXT NOT NULL,
    recipient_label TEXT NOT NULL,
    recipient_phone TEXT,
    city TEXT NOT NULL,
    bsa_sec63_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'filed',
    acknowledged_at TEXT,
    filed_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS citizen_notifications (
    id TEXT PRIMARY KEY,
    incident_id TEXT,
    notif_type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    city TEXT NOT NULL,
    recipient_label TEXT NOT NULL DEFAULT 'Nearby Citizens',
    delivery_channel TEXT NOT NULL DEFAULT 'sms_push_portal',
    reference_id TEXT,
    status TEXT NOT NULL DEFAULT 'delivered',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_created ON citizen_notifications(created_at DESC);

CREATE TABLE IF NOT EXISTS drishti_webhook_inbox (
    delivery_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    incident_id TEXT,
    payload_json TEXT NOT NULL,
    received_at TEXT NOT NULL
);
"""


def append_audit(
    conn: sqlite3.Connection,
    actor_id: str,
    actor_role: str,
    action: str,
    target_type: str,
    target_id: Optional[str],
    detail: Dict[str, Any],
) -> str:
    row = conn.execute(
        "SELECT entry_hash FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 1"
    ).fetchone()
    prev_hash = row["entry_hash"] if row else "0" * 64
    created_at = utc_now()
    entry_id = f"aud_{uuid.uuid4().hex[:12]}"
    detail_json = json.dumps(detail, sort_keys=True)
    payload = f"{prev_hash}|{entry_id}|{actor_id}|{actor_role}|{action}|{target_type}|{target_id or ''}|{detail_json}|{created_at}"
    entry_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    conn.execute(
        """
        INSERT INTO audit_logs
            (id, actor_id, actor_role, action, target_type, target_id, detail_json, prev_hash, entry_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            entry_id,
            actor_id,
            actor_role,
            action,
            target_type,
            target_id,
            detail_json,
            prev_hash,
            entry_hash,
            created_at,
        ),
    )
    return entry_id


def init_db() -> None:
    from .auth import hash_password

    with _DB_LOCK:
        conn = get_connection()
        try:
            conn.executescript(SCHEMA_SQL)
            now = utc_now()

            # Seed taxonomy categories if empty
            count_tax = conn.execute("SELECT COUNT(*) AS c FROM taxonomy_categories").fetchone()["c"]
            if count_tax == 0:
                taxonomy_seed = [
                    ("tax_crash", "road_crash", "Road Crash / Collision", "road_safety", "Sudden vehicle deceleration, trajectory intersection, stationary obstruction", "high"),
                    ("tax_wrongway", "wrong_way", "Wrong-Way Driving", "road_safety", "Sustained vehicle centroid motion opposing calibrated lane vector", "high"),
                    ("tax_crowd", "crowd_surge", "Crowd Surge / Bottleneck", "public_safety", "Rapid optical-flow density spike and multi-directional compression", "high"),
                    ("tax_fire", "fire_smoke", "Fire / Smoke Anomaly", "hazard", "Thermal/HSV flame hue rise paired with expanding low-contrast plume", "critical"),
                    ("tax_bag", "unattended_object", "Unattended Object", "counter_terror", "Static foreground blob persisted beyond dwell threshold without owner proximity", "medium"),
                    ("tax_fight", "physical_altercation", "Physical Altercation", "public_safety", "Clustered high-velocity limb/motion bursts in public zone", "high"),
                    ("tax_trespass", "perimeter_trespass", "Perimeter Trespassing", "infrastructure", "Motion crossing restricted zone boundary mask", "medium"),
                    ("tax_xray", "checkpoint_xray_cue", "Checkpoint X-Ray / MMW Cue", "counter_terror", "Dual-energy scanner silhouette cue requiring officer bag inspection", "critical"),
                    ("tax_etd", "etd_trace_alert", "Explosive Trace (ETD) Hit", "counter_terror", "Physical swab ETD analyzer reading above threshold; bomb squad escalation", "critical"),
                    ("tax_acoustic", "acoustic_distress", "Acoustic Gunshot / Distress", "public_safety", "Authorized acoustic sensor impulse signature matching distress profile", "high"),
                    ("tax_fall", "medical_fall", "Medical Collapse / Fall", "ems", "Rapid vertical bounding-box collapse followed by prolonged immobility", "high"),
                ]
                for tid, code, label, domain, cues, sev in taxonomy_seed:
                    conn.execute(
                        """
                        INSERT INTO taxonomy_categories
                            (id, code, label, domain, observable_cues, default_severity, requires_human_verification, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                        """,
                        (tid, code, label, domain, cues, sev, now),
                    )

            # Seed public visibility controls with hard-locked private layers
            count_vis = conn.execute("SELECT COUNT(*) AS c FROM public_visibility_controls").fetchone()["c"]
            if count_vis == 0:
                layers = [
                    ("road_closures", "Road Closures & Diversions", 1, 0, "Verified road closures and safe detour corridors."),
                    ("verified_crashes", "Verified Crash Zones", 1, 0, "Human-verified traffic crash locations only."),
                    ("hazard_zones", "Flood / Fire / Weather Hazards", 1, 0, "Official environmental and civil hazard exclusion polygons."),
                    ("aqi_weather", "Air Quality & Weather Advisories", 1, 0, "Public city-level weather and AQI guidance."),
                    ("raw_cctv", "Raw CCTV Streams", 0, 1, "Hard-locked: raw camera feeds can never be exposed to public clients."),
                    ("tactical_ops", "Tactical Police & Defense Units", 0, 1, "Hard-locked: active tactical positions remain strictly private."),
                    ("suspect_ids", "Unverified Identities / Plates", 0, 1, "Hard-locked: personal identifiers can never leak to public apps."),
                    ("unverified_sensors", "Unverified AI / ETD Sensor Hits", 0, 1, "Hard-locked: requires mandatory human verification first."),
                ]
                for key, label, enabled, locked, desc in layers:
                    conn.execute(
                        """
                        INSERT INTO public_visibility_controls
                            (layer_key, label, enabled, locked_private, description, updated_by, updated_at)
                        VALUES (?, ?, ?, ?, ?, 'system_seed', ?)
                        """,
                        (key, label, enabled, locked, desc, now),
                    )

            # Seed demo users (clearly labeled demo/sandbox credentials in README)
            count_users = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
            if count_users == 0:
                demo_users = [
                    ("usr_nat_cmd", "commander@make-india-safe.local", "National Command Desk", "MisAdmin#2026!", "national_commander", "IN-ALL"),
                    ("usr_state_dl", "state-dl@make-india-safe.local", "Delhi-NCR State Ops", "MisState#2026!", "state_admin", "IN-DL-NCR"),
                    ("usr_traffic", "traffic@make-india-safe.local", "Traffic Operations", "MisTraffic#2026!", "traffic_ops", "IN-DL-NCR"),
                    ("usr_auditor", "auditor@make-india-safe.local", "Compliance Auditor", "MisAudit#2026!", "auditor", "IN-ALL"),
                    ("usr_citizen", "citizen@make-india-safe.local", "Citizen Test Account", "MisCitizen#2026!", "citizen", "Noida"),
                ]
                for uid, email, name, pwd, role, jur in demo_users:
                    conn.execute(
                        """
                        INSERT INTO users (id, email, full_name, password_hash, role, jurisdiction, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (uid, email, name, hash_password(pwd), role, jur, now),
                    )

            # Seed realistic adapter stubs explicitly marked awaiting_authorized_credentials
            count_cams = conn.execute("SELECT COUNT(*) AS c FROM cameras").fetchone()["c"]
            if count_cams == 0:
                cams = [
                    ("cam_dnd_01", "DND Flyway Toll Plaza Bay 2", "Noida", 28.5892, 77.3168, "rtsp://placeholder.nhai.local/dnd-bay-2", "AUTH-PENDING-NHAI-2026-01", "rgb_cctv"),
                    ("cam_nh24_04", "NH-24 Sector 62 Junction", "Noida", 28.6279, 77.3649, "rtsp://placeholder.smartcity.local/noida-s62", "AUTH-PENDING-NOIDA-2026-04", "rgb_cctv"),
                    ("cam_igi_t3", "IGI Terminal 3 Curbside West", "New Delhi", 28.5562, 77.1000, "rtsp://placeholder.airport.local/igi-t3-w", "AUTH-PENDING-CISF-2026-07", "rgb_cctv"),
                ]
                for cid, name, city, lat, lon, rtsp, ref, stype in cams:
                    conn.execute(
                        """
                        INSERT INTO cameras
                            (id, name, city, lat, lon, rtsp_endpoint, legal_auth_ref, sensor_type, privacy_mask_zones, adapter_status, health_status, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, '["residential_balconies"]', 'awaiting_authorized_credentials', 'offline_awaiting_credentials', ?)
                        """,
                        (cid, name, city, lat, lon, rtsp, ref, stype, now),
                    )

            count_nodes = conn.execute("SELECT COUNT(*) AS c FROM sensor_nodes").fetchone()["c"]
            if count_nodes == 0:
                nodes = [
                    ("sen_xray_01", "Secondary Toll Bay X-Ray Portal", "xray_mmw", "Yamuna Expressway Entry", "Noida", 28.5355, 77.3910),
                    ("sen_lwir_01", "Substation Perimeter LWIR Thermal", "thermal_lwir", "Sector 63 Grid Hub", "Noida", 28.6208, 77.3812),
                    ("sen_acou_01", "Transit Concourse Acoustic Array", "acoustic_distress", "Rajiv Chowk Metro Gate", "New Delhi", 28.6328, 77.2197),
                    ("sen_etd_01", "Rail Parcel Bay ETD Swab Station", "etd_trace", "New Delhi Railway Station", "New Delhi", 28.6429, 77.2191),
                ]
                for sid, name, stype, cp, city, lat, lon in nodes:
                    conn.execute(
                        """
                        INSERT INTO sensor_nodes
                            (id, name, sensor_type, checkpoint_name, city, lat, lon, adapter_status, last_heartbeat, last_signal_summary, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 'awaiting_authorized_credentials', NULL, 'Adapter ready; awaiting authorized hardware credentials', ?)
                        """,
                        (sid, name, stype, cp, city, lat, lon, now),
                    )

            count_cd = conn.execute("SELECT COUNT(*) AS c FROM civil_defense_assets").fetchone()["c"]
            if count_cd == 0:
                assets = [
                    ("cd_hosp_01", "District Trauma Hospital Noida", "hospital", "Noida", 28.5961, 77.3422, "operational", "Placeholder capacity metadata; connect hospital registry"),
                    ("cd_shlt_01", "Community Relief Shelter Sec-21", "shelter", "Noida", 28.5920, 77.3350, "standby", "Designated civil-defense assembly point"),
                    ("cd_pwr_01", "Sector 63 Power Substation", "power_grid", "Noida", 28.6212, 77.3820, "operational", "Critical infrastructure watch perimeter"),
                    ("cd_brg_01", "Kalindi Kunj Bridge Corridor", "transit_bridge", "New Delhi", 28.5450, 77.3130, "operational", "Evacuation route corridor reference"),
                ]
                for aid, name, atype, city, lat, lon, status, note in assets:
                    conn.execute(
                        """
                        INSERT INTO civil_defense_assets
                            (id, name, asset_type, city, lat, lon, status, capacity_note, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (aid, name, atype, city, lat, lon, status, note, now),
                    )

            count_fixes = conn.execute("SELECT COUNT(*) AS c FROM road_engineering_fixes").fetchone()["c"]
            if count_fixes == 0:
                conn.execute(
                    """
                    INSERT INTO road_engineering_fixes
                        (id, corridor_name, city, lat, lon, issue_type, intervention, status, baseline_note, post_fix_note, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        "fix_noida_01",
                        "Sector 62 Service Lane Merge",
                        "Noida",
                        28.6279,
                        77.3649,
                        "near_miss_greyspot",
                        "Channelizer islands + reflective wrong-way signage + pedestrian refuge",
                        "proposed",
                        "Baseline awaiting authorized traffic telemetry feed",
                        None,
                        now,
                    ),
                )

            count_adv = conn.execute("SELECT COUNT(*) AS c FROM public_advisories").fetchone()["c"]
            if count_adv == 0:
                conn.execute(
                    """
                    INSERT INTO public_advisories
                        (id, title, body, advisory_type, severity, city, lat, lon, radius_km, published, published_by, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'usr_state_dl', ?)
                    """,
                    (
                        "adv_demo_01",
                        "Platform Notice: Sandbox Deployment",
                        "This instance runs with local ingestion adapters awaiting authorized government camera, sensor, and dispatch credentials. Emergency helplines remain active on 112.",
                        "official_advisory",
                        "info",
                        "Noida",
                        28.5355,
                        77.3910,
                        15.0,
                        now,
                    ),
                )

            conn.commit()
        finally:
            conn.close()
