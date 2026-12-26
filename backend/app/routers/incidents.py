"""Overview, map, incidents, responders, evidence and the inbox of public reports."""

from datetime import datetime, timezone
from typing import Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response

from ..auth import MANAGERS, OPERATORS, PUBLISHERS, STAFF, in_area, must_cover, need
from ..crypto import digest, unseal
from ..db import audit, new_id, read, utc_now, write
from ..records import REVIEW_SECONDS, category, fetch, once, raise_incident, rows
from ..schemas import Decision, Dispatch, DispatchProgress, IncidentCreate, Publish, ReasonOnly, ReportAction

router = APIRouter(prefix="/api/admin", tags=["incidents"])
reader, operator = need(STAFF), need(OPERATORS)


def _view(row) -> Dict:
    out = dict(row)
    out["is_test"], out["is_public"] = bool(row["is_test"]), bool(row["is_public"])
    waited = (datetime.now(timezone.utc) - datetime.fromisoformat(row["created_at"])).total_seconds()
    out["overdue"] = row["verification_status"] == "pending_human_verification" and waited > REVIEW_SECONDS[row["severity"]]
    return out


def _incident(conn, user: Dict, incident_id: str):
    row = fetch(conn, "incidents", incident_id, "Incident")
    must_cover(user, row["city"])
    return row


@router.get("/overview")
def overview(user: Dict = Depends(reader)):
    area, names = in_area(user)
    with read() as conn:
        def count(table, where):
            return conn.execute(f"SELECT COUNT(*) FROM {table} WHERE {where} AND {area}", names).fetchone()[0]

        queue = conn.execute(
            f"SELECT * FROM incidents WHERE status IN ('open','dispatched') AND {area} ORDER BY verification_status != 'pending_human_verification',"
            " CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, created_at LIMIT 10", names).fetchall()
        return {
            "kpis": {
                "active_incidents": count("incidents", "status IN ('open','dispatched')"),
                "pending_human_verification": count("incidents", "status = 'open' AND verification_status = 'pending_human_verification'"),
                "dispatched_units": conn.execute(f"SELECT COUNT(*) FROM dispatches d JOIN incidents i ON i.id = d.incident_id WHERE d.status != 'closed' AND {area.replace('city', 'i.city')}", names).fetchone()[0],
                "open_citizen_sos": count("reports", "is_sos = 1 AND status IN ('received','seen')"),
                "open_reports": count("reports", "status IN ('received','seen')"),
                "devices_registered": count("devices", "active = 1"),
            },
            "priority_triage_queue": [_view(r) for r in queue],
            "review_targets_seconds": REVIEW_SECONDS,
        }


@router.get("/map")
def staff_map(user: Dict = Depends(reader)):
    area, names = in_area(user)
    with read() as conn:
        return {
            "incidents": [_view(r) for r in conn.execute(f"SELECT * FROM incidents WHERE status IN ('open','dispatched') AND lat IS NOT NULL AND {area} ORDER BY created_at DESC LIMIT 500", names)],
            "devices": rows(conn.execute(f"SELECT id, kind, name, city, lat, lon, last_seen_at FROM devices WHERE active = 1 AND {area}", names)),
            "places": rows(conn.execute(f"SELECT * FROM places WHERE {area}", names)),
            "road_fixes": rows(conn.execute(f"SELECT * FROM road_fixes WHERE lat IS NOT NULL AND {area}", names)),
        }


@router.get("/incidents")
def list_incidents(status: Optional[str] = Query(default=None, max_length=20), limit: int = Query(default=200, ge=1, le=500), offset: int = Query(default=0, ge=0), user: Dict = Depends(reader)):
    area, values = in_area(user)
    if status:
        area, values = f"{area} AND status = ?", [*values, status]
    with read() as conn:
        return {"incidents": [_view(r) for r in conn.execute(f"SELECT * FROM incidents WHERE {area} ORDER BY created_at DESC LIMIT ? OFFSET ?", (*values, limit, offset))]}


@router.get("/incidents/{incident_id}")
def one_incident(incident_id: str, user: Dict = Depends(reader)):
    with read() as conn:
        row = _incident(conn, user, incident_id)
        return {
            **_view(row),
            "evidence": rows(conn.execute("SELECT id, kind, media_type, sha256, size, created_at, delete_after, deleted_at FROM evidence WHERE incident_id = ?", (incident_id,))),
            "dispatches": rows(conn.execute("SELECT * FROM dispatches WHERE incident_id = ? ORDER BY created_at", (incident_id,))),
            "history": rows(conn.execute("SELECT action, actor_role, created_at FROM audit WHERE target_type = 'incident' AND target_id = ? ORDER BY seq", (incident_id,))),
        }


@router.post("/incidents", status_code=201)
def add_incident(body: IncidentCreate, idempotency_key: Optional[str] = Header(default=None), user: Dict = Depends(operator)):
    must_cover(user, body.city)
    with write() as conn:
        def make():
            iid = raise_incident(conn, user, source_type="staff", **body.model_dump())
            return {"id": iid, "verification_status": "pending_human_verification", "status": "open"}
        return once(conn, user["id"], idempotency_key, "incident:" + body.model_dump_json(), make)


@router.post("/incidents/{incident_id}/verify")
def decide(incident_id: str, body: Decision, user: Dict = Depends(operator)):
    with write() as conn:
        row = _incident(conn, user, incident_id)
        if row["verification_status"] != "pending_human_verification" or row["status"] != "open":
            raise HTTPException(409, "This incident has already been decided")
        now, verified = utc_now(), body.decision == "verify"
        conn.execute("UPDATE incidents SET verification_status = ?, verified_by = ?, verified_at = ?, verification_note = ?, status = ?, updated_at = ? WHERE id = ?",
                     ("verified" if verified else "dismissed_false_positive", user["id"], now, body.note, "open" if verified else "closed", now, incident_id))
        audit(conn, user, "incident_verified" if verified else "incident_dismissed", "incident", incident_id)
        return _view(fetch(conn, "incidents", incident_id, "Incident"))


@router.post("/incidents/{incident_id}/publish")
def publish(incident_id: str, body: Publish, user: Dict = Depends(need(PUBLISHERS))):
    """Showing an incident to the public is always its own decision, separate from verifying it."""
    with write() as conn:
        row = _incident(conn, user, incident_id)
        if body.public:
            if row["verification_status"] != "verified" or row["is_test"] or row["status"] == "closed":
                raise HTTPException(409, "Only a verified, real incident can be published")
            if not category(conn, row["category_code"])["public_layer"]:
                raise HTTPException(409, "Incidents of this kind are never shown to the public")
        conn.execute("UPDATE incidents SET is_public = ?, public_note = ?, updated_at = ? WHERE id = ?", (int(body.public), body.note if body.public else "", utc_now(), incident_id))
        audit(conn, user, "incident_published" if body.public else "incident_unpublished", "incident", incident_id)
        return _view(fetch(conn, "incidents", incident_id, "Incident"))


@router.post("/incidents/{incident_id}/resolve")
def resolve(incident_id: str, body: ReasonOnly, user: Dict = Depends(operator)):
    with write() as conn:
        row = _incident(conn, user, incident_id)
        if row["verification_status"] != "verified" or row["status"] not in ("open", "dispatched"):
            raise HTTPException(409, "Only a verified, unfinished incident can be resolved")
        if conn.execute("SELECT 1 FROM dispatches WHERE incident_id = ? AND status != 'closed'", (incident_id,)).fetchone():
            raise HTTPException(409, "Close every responder's assignment first")
        now = utc_now()
        conn.execute("UPDATE incidents SET status = 'resolved', is_public = 0, resolved_by = ?, resolved_at = ?, resolution_note = ?, updated_at = ? WHERE id = ?", (user["id"], now, body.note, now, incident_id))
        audit(conn, user, "incident_resolved", "incident", incident_id)
        return _view(fetch(conn, "incidents", incident_id, "Incident"))


@router.post("/incidents/{incident_id}/reopen")
def reopen(incident_id: str, body: ReasonOnly, user: Dict = Depends(need(MANAGERS))):
    with write() as conn:
        row = _incident(conn, user, incident_id)
        if row["status"] not in ("resolved", "closed"):
            raise HTTPException(409, "This incident is not finished")
        conn.execute("UPDATE incidents SET status = 'open', verification_status = 'pending_human_verification', is_public = 0, updated_at = ? WHERE id = ?", (utc_now(), incident_id))
        audit(conn, user, "incident_reopened", "incident", incident_id, {"reason": body.note})
        return _view(fetch(conn, "incidents", incident_id, "Incident"))


@router.get("/dispatch")
def list_dispatches(user: Dict = Depends(reader)):
    area, names = in_area(user, "i.city")
    with read() as conn:
        return {"dispatches": rows(conn.execute(f"SELECT d.*, i.title AS incident_title, i.city, i.is_test FROM dispatches d JOIN incidents i ON i.id = d.incident_id WHERE {area} ORDER BY d.created_at DESC LIMIT 200", names))}


@router.post("/dispatch", status_code=201)
def assign(body: Dispatch, idempotency_key: Optional[str] = Header(default=None), user: Dict = Depends(operator)):
    """Records who was assigned. It does not contact them; call them by radio or phone."""
    with write() as conn:
        row = _incident(conn, user, body.incident_id)

        def make():
            if row["verification_status"] != "verified" or row["status"] not in ("open", "dispatched"):
                raise HTTPException(409, "A person must verify the incident before a responder is assigned")
            did, now = new_id("dsp"), utc_now()
            conn.execute("INSERT INTO dispatches (id, incident_id, unit_type, unit_callsign, notes, assigned_by, created_at) VALUES (?,?,?,?,?,?,?)",
                         (did, body.incident_id, body.unit_type, body.unit_callsign, body.notes, user["id"], now))
            conn.execute("UPDATE incidents SET status = 'dispatched', updated_at = ? WHERE id = ?", (now, body.incident_id))
            audit(conn, user, "responder_assigned", "incident", body.incident_id, {"dispatch_id": did, "unit_type": body.unit_type})
            return {"id": did, "incident_id": body.incident_id, "status": "dispatched", "contacted": False}
        return once(conn, user["id"], idempotency_key, "dispatch:" + body.model_dump_json(), make)


@router.post("/dispatch/{dispatch_id}/status")
def progress(dispatch_id: str, body: DispatchProgress, user: Dict = Depends(operator)):
    steps = ["dispatched", "acknowledged", "arrived", "closed"]
    with write() as conn:
        d = fetch(conn, "dispatches", dispatch_id, "Assignment")
        _incident(conn, user, d["incident_id"])
        if steps.index(body.status) <= steps.index(d["status"]):
            raise HTTPException(409, f"This assignment is already {d['status']}")
        conn.execute(f"UPDATE dispatches SET status = ?, {body.status}_at = ? WHERE id = ?", (body.status, utc_now(), dispatch_id))
        audit(conn, user, f"responder_{body.status}", "incident", d["incident_id"], {"dispatch_id": dispatch_id})
        return dict(fetch(conn, "dispatches", dispatch_id, "Assignment"))


@router.get("/evidence")
def list_evidence(user: Dict = Depends(reader)):
    area, names = in_area(user, "i.city")
    with read() as conn:
        return {"evidence": rows(conn.execute(
            "SELECT e.id, e.incident_id, e.kind, e.media_type, e.sha256, e.size, e.created_at, e.delete_after, e.deleted_at, i.title AS incident_title, i.is_test"
            f" FROM evidence e JOIN incidents i ON i.id = e.incident_id WHERE {area} ORDER BY e.created_at DESC LIMIT 200", names))}


@router.get("/evidence/{evidence_id}/content")
def open_evidence(evidence_id: str, user: Dict = Depends(operator)):
    with write() as conn:
        e = fetch(conn, "evidence", evidence_id, "Evidence")
        _incident(conn, user, e["incident_id"])
        if e["content_sealed"] is None:
            raise HTTPException(410, "This evidence passed its retention period and was deleted")
        content = unseal(e["content_sealed"], f"evidence:{evidence_id}")
        if digest(content) != e["sha256"]:
            raise HTTPException(500, "This evidence does not match its recorded fingerprint")
        audit(conn, user, "evidence_opened", "evidence", evidence_id, {"incident_id": e["incident_id"]})
    return Response(content, media_type=e["media_type"], headers={"Content-Disposition": "inline", "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.get("/reports")
def inbox(include_closed: bool = False, user: Dict = Depends(operator)):
    area, names = in_area(user)
    where = area if include_closed else f"status IN ('received','seen') AND {area}"
    with read() as conn:
        found = conn.execute(f"SELECT * FROM reports WHERE {where} ORDER BY is_sos DESC, created_at LIMIT 300", names).fetchall()
    keep = ("id", "report_type", "city", "lat", "lon", "status", "incident_id", "handling_note", "handled_at", "created_at")
    return {"reports": [{**{k: r[k] for k in keep}, "is_sos": bool(r["is_sos"]), "description": unseal(r["description_sealed"], "report").decode(), "signed_in_reporter": r["reporter_id"] is not None} for r in found]}


@router.post("/reports/{report_id}/triage")
def triage(report_id: str, body: ReportAction, user: Dict = Depends(operator)):
    with write() as conn:
        r = fetch(conn, "reports", report_id, "Report")
        must_cover(user, r["city"])
        if r["status"] == "closed" or (r["incident_id"] and body.action != "close"):
            raise HTTPException(409, "This report has already been handled")
        iid, status = r["incident_id"], {"seen": "seen", "raise_incident": "incident_raised", "close": "closed"}[body.action]
        if body.action == "raise_incident":
            code = body.category_code or {"road_hazard": "road_hazard", "waterlogging": "flood"}.get(r["report_type"], "other_incident")
            label = category(conn, code)["label"]
            iid = raise_incident(conn, user, source_type="public_report", source_id=report_id, category_code=code, title=f"Reported by the public: {label}", city=r["city"],
                                 observed_cue=unseal(r["description_sealed"], "report").decode(), severity="critical" if r["is_sos"] else body.severity, lat=r["lat"], lon=r["lon"])
        conn.execute("UPDATE reports SET status = ?, incident_id = ?, handled_by = ?, handled_at = ?, handling_note = ? WHERE id = ?", (status, iid, user["id"], utc_now(), body.note, report_id))
        audit(conn, user, f"report_{status}", "report", report_id, {"incident_id": iid})
        return {"id": report_id, "status": status, "incident_id": iid}


@router.get("/analytics/response-times")
def analytics(user: Dict = Depends(reader)):
    area, names = in_area(user, "i.city")
    real = f"i.is_test = 0 AND {area}"

    def median(conn, start, end, source, where="1=1"):
        gaps = [r[0] for r in conn.execute(f"SELECT (julianday({end}) - julianday({start})) * 86400 FROM {source} WHERE {end} IS NOT NULL AND {real} AND {where} ORDER BY 1", names)]
        return {"count": len(gaps), "median_seconds": round(gaps[len(gaps) // 2]) if gaps else None}

    both = "dispatches d JOIN incidents i ON i.id = d.incident_id"
    with read() as conn:
        return {
            "incidents_by_category": rows(conn.execute(
                "SELECT c.label, i.category_code, COUNT(*) AS total, SUM(i.verification_status = 'verified') AS verified, SUM(i.verification_status = 'dismissed_false_positive') AS dismissed"
                f" FROM incidents i JOIN categories c ON c.code = i.category_code WHERE {real} GROUP BY i.category_code ORDER BY total DESC", names)),
            "incidents_by_severity": rows(conn.execute(f"SELECT i.severity, COUNT(*) AS total FROM incidents i WHERE {real} GROUP BY i.severity", names)),
            "raised_to_decided": median(conn, "i.created_at", "i.verified_at", "incidents i"),
            "assigned_to_arrived": median(conn, "d.created_at", "d.arrived_at", both),
            "raised_to_resolved": median(conn, "i.created_at", "i.resolved_at", "incidents i"),
            "note": "Test incidents are left out.",
        }
