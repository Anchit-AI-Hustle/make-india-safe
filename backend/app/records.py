"""Shared steps: raising incidents, keeping evidence, repeat-safe requests and retention."""

import json
import sqlite3
from typing import Any, Callable, Dict, List, Optional

from fastapi import HTTPException

from .config import EVIDENCE_DAYS, REPORT_DAYS
from .crypto import digest, seal, unseal
from .db import ahead, audit, new_id, utc_now, write

REVIEW_SECONDS = {"critical": 60, "high": 180, "medium": 300, "low": 900}


def fetch(conn: sqlite3.Connection, table: str, row_id: str, what: str) -> sqlite3.Row:
    row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (row_id,)).fetchone()
    if not row:
        raise HTTPException(404, f"{what} not found")
    return row


def category(conn: sqlite3.Connection, code: str) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM categories WHERE code = ?", (code,)).fetchone()
    if not row:
        raise HTTPException(422, "Unknown incident category")
    return row


def raise_incident(conn, actor, *, source_type: str, category_code: str, title: str, city: str, observed_cue: str, severity: str,
                   lat: Optional[float] = None, lon: Optional[float] = None, score: Optional[float] = None,
                   source_id: Optional[str] = None, is_test: bool = False) -> str:
    """Every incident starts unverified, whatever raised it."""
    category(conn, category_code)
    iid, now = new_id("inc"), utc_now()
    if (lat is None) != (lon is None):
        lat = lon = None
    conn.execute(
        "INSERT INTO incidents (id, source_type, source_id, category_code, title, city, lat, lon, observed_cue, score, severity, is_test, created_by, created_at, updated_at)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (iid, source_type, source_id, category_code, title, city, lat, lon, observed_cue, score, severity, int(is_test), actor["id"], now, now),
    )
    audit(conn, actor, "incident_raised", "incident", iid, {"source": source_type, "category": category_code, "is_test": is_test})
    return iid


def keep_evidence(conn, actor, incident_id: str, kind: str, media_type: str, content: bytes) -> str:
    eid, sha = new_id("ev"), digest(content)
    conn.execute(
        "INSERT INTO evidence (id, incident_id, kind, media_type, sha256, size, content_sealed, created_by, created_at, delete_after) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (eid, incident_id, kind, media_type, sha, len(content), seal(content, f"evidence:{eid}"), actor["id"], utc_now(), ahead(days=EVIDENCE_DAYS)),
    )
    audit(conn, actor, "evidence_added", "evidence", eid, {"incident_id": incident_id, "sha256": sha, "kind": kind})
    return eid


def picture_type(data: bytes) -> Optional[str]:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def once(conn, caller: str, key: Optional[str], request: str, make: Callable[[], Dict[str, Any]]) -> Dict[str, Any]:
    """Returns the first answer when the same caller repeats a request with the same key."""
    if not key:
        return make()
    if len(key) > 120:
        raise HTTPException(422, "The Idempotency-Key is too long")
    seen = conn.execute("SELECT * FROM idempotency WHERE caller = ? AND key = ?", (caller, key)).fetchone()
    if seen:
        if seen["request_hash"] != digest(request):
            raise HTTPException(409, "This Idempotency-Key was already used for a different request")
        return json.loads(unseal(seen["response_sealed"], "idempotency"))
    answer = make()
    conn.execute("INSERT INTO idempotency VALUES (?,?,?,?,?)", (caller, key, digest(request), seal(json.dumps(answer).encode(), "idempotency"), utc_now()))
    return answer


def rows(cursor) -> List[Dict[str, Any]]:
    return [dict(r) for r in cursor.fetchall()]


def apply_retention() -> Dict[str, int]:
    """Deletes what has passed its retention period. Evidence for an unfinished incident or a recorded notice is kept."""
    now = utc_now()
    with write() as conn:
        gone = conn.execute(
            "SELECT id, incident_id, sha256 FROM evidence e WHERE deleted_at IS NULL AND delete_after < ?"
            " AND NOT EXISTS (SELECT 1 FROM incidents i WHERE i.id = e.incident_id AND i.status IN ('open','dispatched'))"
            " AND NOT EXISTS (SELECT 1 FROM notices n WHERE n.incident_id = e.incident_id AND n.status NOT IN ('paid','cancelled','closed'))", (now,)).fetchall()
        for e in gone:
            conn.execute("UPDATE evidence SET content_sealed = NULL, deleted_at = ? WHERE id = ?", (now, e["id"]))
            audit(conn, SYSTEM, "evidence_deleted", "evidence", e["id"], {"sha256": e["sha256"], "reason": "retention period ended"})
        old = conn.execute("DELETE FROM reports WHERE status = 'closed' AND handled_at < ?", (ahead(days=-REPORT_DAYS),)).rowcount
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        conn.execute("DELETE FROM sign_in_failures WHERE at < ?", (ahead(days=-1),))
        conn.execute("DELETE FROM idempotency WHERE created_at < ?", (ahead(days=-1),))
        # A camera that stopped sending should not leave an old street picture behind.
        conn.execute("UPDATE devices SET snapshot_sealed = NULL, snapshot_at = NULL WHERE snapshot_at < ?", (ahead(hours=-1),))
        if old:
            audit(conn, SYSTEM, "reports_deleted", "report", "", {"count": old, "reason": "retention period ended"})
    return {"evidence": len(gone), "reports": old}


SYSTEM = {"id": "system", "role": "system"}
