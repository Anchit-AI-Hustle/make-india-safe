"""The public side: only what staff chose to publish, plus a citizen's own reports and notices."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request

from ..auth import client_ip, maybe_signed_in, signed_in
from ..crypto import digest, new_code, seal, unseal
from ..db import audit, new_id, read, utc_now, write
from ..records import fetch, once, rows
from ..schemas import Claim, Contest, Report, Settings

router = APIRouter(prefix="/api/citizen", tags=["public"])

HELPLINES = [
    {"number": "112", "label": "All emergencies"},
    {"number": "100", "label": "Police"},
    {"number": "101", "label": "Fire"},
    {"number": "108", "label": "Ambulance"},
    {"number": "1098", "label": "Child helpline"},
    {"number": "181", "label": "Women helpline"},
    {"number": "1930", "label": "Cyber crime"},
]
GUIDES = [
    {"id": "guide_fire", "title": "Fire or smoke", "steps": ["Stay low, under the smoke.", "Use the stairs, never the lift.", "Once you are outside, call 101 or 112."]},
    {"id": "guide_crash", "title": "Road crash", "steps": ["Move to a safe place away from traffic if you can.", "Call 112 or 108.", "Do not move someone who is badly hurt unless there is fire or another immediate danger."]},
    {"id": "guide_flood", "title": "Flooded road", "steps": ["Do not walk or drive through moving water.", "Go to higher ground and follow official advice."]},
]
NOT_AN_EMERGENCY_CALL = "This report is not an emergency call. If anyone is in danger, call 112 now."
GATED = {"road_closure": "road_closures", "weather": "weather"}


def _layers(conn) -> Dict[str, bool]:
    return {r["layer_key"]: bool(r["enabled"]) for r in conn.execute("SELECT layer_key, enabled FROM public_layers WHERE locked_private = 0")}


def _advisories(conn, on: Dict[str, bool], city: Optional[str]):
    found = rows(conn.execute("SELECT id, title, body, advisory_type, severity, city, created_at FROM advisories WHERE retracted_at IS NULL AND (? IS NULL OR lower(city) = lower(?)) ORDER BY created_at DESC LIMIT 100", (city, city)))
    return [a for a in found if a["advisory_type"] not in GATED or on[GATED[a["advisory_type"]]]]


@router.get("/feed")
def feed(city: Optional[str] = Query(default=None, max_length=80)):
    with read() as conn:
        on = _layers(conn)
        advisories = _advisories(conn, on, city)
    worst = {a["severity"] for a in advisories}
    return {"banner_status": "emergency" if "critical" in worst else "advisory" if worst & {"advisory", "high"} else "normal", "advisories": advisories, "visible_layers": on, "helplines": HELPLINES}


@router.get("/map")
def public_map(city: Optional[str] = Query(default=None, max_length=80)):
    with read() as conn:
        on = _layers(conn)
        shown = [r for r in conn.execute(
            "SELECT i.*, c.label, c.public_layer FROM incidents i JOIN categories c ON c.code = i.category_code"
            " WHERE i.is_public = 1 AND i.verification_status = 'verified' AND i.is_test = 0 AND i.status IN ('open','dispatched') AND (? IS NULL OR lower(i.city) = lower(?)) ORDER BY i.verified_at DESC LIMIT 300", (city, city))
            if on.get(r["public_layer"])]
        places = rows(conn.execute("SELECT id, name, place_type, city, lat, lon, status FROM places WHERE place_type IN ('hospital','shelter') AND (? IS NULL OR lower(city) = lower(?))", (city, city))) if on["public_places"] else []
    return {
        "verified_public_incidents": [{
            "id": r["id"], "category": r["label"], "city": r["city"], "severity": r["severity"], "note": r["public_note"], "verified_at": r["verified_at"],
            "lat": None if r["lat"] is None else round(r["lat"], 3), "lon": None if r["lon"] is None else round(r["lon"], 3),
        } for r in shown],
        "public_services": places,
    }


@router.get("/alerts")
def alerts():
    with read() as conn:
        return {"alerts": _advisories(conn, _layers(conn), None), "helplines": HELPLINES, "offline_guides": GUIDES}


@router.post("/reports", status_code=201)
def send_report(body: Report, request: Request, idempotency_key: Optional[str] = Header(default=None), user: Optional[Dict] = Depends(maybe_signed_in)):
    if (body.lat is None) != (body.lon is None):
        raise HTTPException(422, "Send both latitude and longitude, or neither")
    sos = body.report_type == "sos"
    actor = user or {"id": "anonymous", "role": "public"}
    caller = user["id"] if user else "ip:" + digest(client_ip(request))
    with write() as conn:
        def make() -> Dict[str, Any]:
            rid, now, code = new_id("rep"), utc_now(), new_code(12)
            conn.execute("INSERT INTO reports (id, reporter_id, tracking_hash, report_type, is_sos, description_sealed, city, lat, lon, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                         (rid, user["id"] if user else None, digest(code), body.report_type, int(sos), seal(body.description.encode(), "report"), body.city, body.lat, body.lon, now))
            audit(conn, actor, "sos_received" if sos else "report_received", "report", rid)
            return {"id": rid, "status": "received", "is_sos": sos, "tracking_code": code, "message": NOT_AN_EMERGENCY_CALL, "emergency_helpline": "112", "created_at": now}
        return once(conn, caller, idempotency_key, "report:" + body.model_dump_json(), make)


@router.get("/reports/status")
def report_status(code: str = Query(min_length=8, max_length=24)):
    with read() as conn:
        r = conn.execute("SELECT report_type, status, created_at, handled_at FROM reports WHERE tracking_hash = ?", (digest(code.strip().upper()),)).fetchone()
    if not r:
        raise HTTPException(404, "No report has this code")
    return dict(r)


@router.get("/reports/my")
def my_reports(user: Dict = Depends(signed_in)):
    with read() as conn:
        found = conn.execute("SELECT * FROM reports WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 100", (user["id"],)).fetchall()
    return {"reports": [{**{k: r[k] for k in ("id", "report_type", "city", "status", "created_at", "handled_at")}, "is_sos": bool(r["is_sos"]), "description": unseal(r["description_sealed"], "report").decode()} for r in found]}


@router.put("/settings")
def settings(body: Settings, user: Dict = Depends(signed_in)):
    changes = body.model_dump(exclude_none=True)
    if changes:
        with write() as conn:
            conn.execute(f"UPDATE users SET {', '.join(f'{k} = ?' for k in changes)} WHERE id = ?", (*changes.values(), user["id"]))
    return {"updated": True}


NOTICE = "id, kind, official_ref, title, legal_sections, office, amount_inr, city, status, citizen_note, acknowledged_at, created_at, updated_at"


@router.get("/notices")
def my_notices(user: Dict = Depends(signed_in)):
    with read() as conn:
        found = rows(conn.execute(f"SELECT {NOTICE} FROM notices WHERE claimed_by = ? ORDER BY created_at DESC", (user["id"],)))
    return {"fines": [n for n in found if n["kind"] == "fine"], "cases": [n for n in found if n["kind"] == "case"]}


@router.post("/notices/claim")
def claim(body: Claim, user: Dict = Depends(signed_in)):
    """The code is a long random value that staff hand to the recipient, and it works once."""
    if user["role"] != "citizen":
        raise HTTPException(403, "Sign in with a citizen account")
    with write() as conn:
        n = conn.execute("SELECT id FROM notices WHERE claim_hash = ?", (digest(body.code.upper()),)).fetchone()
        if not n:
            raise HTTPException(404, "This code is not valid or was already used")
        conn.execute("UPDATE notices SET claimed_by = ?, claim_hash = NULL, updated_at = ? WHERE id = ?", (user["id"], utc_now(), n["id"]))
        audit(conn, user, "notice_claimed", "notice", n["id"])
    return {"id": n["id"]}


def _mine(conn, user: Dict, notice_id: str, kind: str):
    n = fetch(conn, "notices", notice_id, "Notice")
    if n["claimed_by"] != user["id"] or n["kind"] != kind:
        raise HTTPException(404, "Notice not found")
    return n


@router.post("/fines/{notice_id}/respond")
def contest(notice_id: str, body: Contest, user: Dict = Depends(signed_in)):
    """Records an objection for staff to read. Payment happens only on the official portal."""
    with write() as conn:
        if _mine(conn, user, notice_id, "fine")["status"] != "recorded":
            raise HTTPException(409, "This fine can no longer be contested here")
        conn.execute("UPDATE notices SET status = 'contested', citizen_note = ?, updated_at = ? WHERE id = ?", (body.note, utc_now(), notice_id))
        audit(conn, user, "fine_contested", "notice", notice_id)
    return {"id": notice_id, "status": "contested"}


@router.post("/cases/{notice_id}/acknowledge")
def acknowledge(notice_id: str, user: Dict = Depends(signed_in)):
    with write() as conn:
        _mine(conn, user, notice_id, "case")
        now = utc_now()
        conn.execute("UPDATE notices SET acknowledged_at = COALESCE(acknowledged_at, ?), updated_at = ? WHERE id = ?", (now, now, notice_id))
        audit(conn, user, "case_acknowledged", "notice", notice_id)
    return {"id": notice_id, "acknowledged": True}


@router.delete("/account")
def delete_account(user: Dict = Depends(signed_in)):
    if user["role"] != "citizen":
        raise HTTPException(403, "Ask an administrator to close a staff account")
    with write() as conn:
        audit(conn, user, "account_deleted", "user", user["id"])
        conn.execute("DELETE FROM idempotency WHERE caller = ?", (user["id"],))
        # Reports already raised as incidents stay, without the link to this person. The rest go.
        conn.execute("DELETE FROM reports WHERE reporter_id = ? AND incident_id IS NULL", (user["id"],))
        conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    return {"deleted": True}
