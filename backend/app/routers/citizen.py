"""Citizen Safety public API routes for Make India Safe.

Exposes ONLY government-approved public advisories, verified public incidents,
and official emergency helplines. Raw CCTV, tactical ops, suspect IDs, and
unverified sensor hits can never appear in any citizen endpoint.
"""

import uuid
from typing import Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query

from ..auth import get_current_user, get_optional_user
from ..db import append_audit, get_connection, utc_now
from ..schemas import CitizenReportRequest, CitizenSettingsUpdateRequest, FineCitizenRespondRequest
from ..security import compute_sha256, sanitize_incident_for_public

router = APIRouter(prefix="/api/citizen", tags=["citizen"])

INDIA_HELPLINES = [
    {"number": "112", "label": "National Emergency Response (Unified)"},
    {"number": "100", "label": "Police"},
    {"number": "101", "label": "Fire & Rescue"},
    {"number": "102", "label": "Ambulance / Maternal"},
    {"number": "108", "label": "Emergency Medical / Disaster"},
    {"number": "1098", "label": "Childline India"},
    {"number": "1930", "label": "Cyber Crime Helpline"},
]


@router.get("/feed")
def public_feed(city: Optional[str] = Query(default=None)):
    conn = get_connection()
    try:
        controls = {
            r["layer_key"]: bool(r["enabled"]) and not bool(r["locked_private"])
            for r in conn.execute("SELECT layer_key, enabled, locked_private FROM public_visibility_controls").fetchall()
        }
        if city:
            adv_rows = conn.execute(
                "SELECT id, title, body, advisory_type, severity, city, lat, lon, radius_km, created_at FROM public_advisories WHERE published = 1 AND lower(city) = lower(?) ORDER BY created_at DESC",
                (city,),
            ).fetchall()
        else:
            adv_rows = conn.execute(
                "SELECT id, title, body, advisory_type, severity, city, lat, lon, radius_km, created_at FROM public_advisories WHERE published = 1 ORDER BY created_at DESC"
            ).fetchall()

        advisories = [dict(r) for r in adv_rows]
        banner_status = "emergency" if any(a["severity"] == "critical" for a in advisories) else (
            "advisory" if any(a["severity"] in ("advisory", "high") for a in advisories) else "normal"
        )
        return {
            "banner_status": banner_status,
            "advisories": advisories,
            "visible_layers": {k: v for k, v in controls.items() if k not in ("raw_cctv", "tactical_ops", "suspect_ids", "unverified_sensors")},
            "helplines": INDIA_HELPLINES,
        }
    finally:
        conn.close()


@router.get("/map")
def public_safe_map(city: Optional[str] = Query(default=None)):
    conn = get_connection()
    try:
        controls = {
            r["layer_key"]: bool(r["enabled"]) and not bool(r["locked_private"])
            for r in conn.execute("SELECT layer_key, enabled, locked_private FROM public_visibility_controls").fetchall()
        }
        public_incidents = []
        if controls.get("verified_crashes") or controls.get("hazard_zones") or controls.get("road_closures"):
            if city:
                rows = conn.execute(
                    "SELECT * FROM incidents WHERE verification_status = 'verified' AND is_public_approved = 1 AND lower(city) = lower(?) ORDER BY verified_at DESC",
                    (city,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM incidents WHERE verification_status = 'verified' AND is_public_approved = 1 ORDER BY verified_at DESC"
                ).fetchall()
            public_incidents = [sanitize_incident_for_public(dict(r)) for r in rows]

        shelters = [
            dict(r)
            for r in conn.execute(
                "SELECT id, name, asset_type, city, lat, lon, status FROM civil_defense_assets WHERE asset_type IN ('hospital', 'shelter')"
            ).fetchall()
        ]
        return {
            "verified_public_incidents": public_incidents,
            "public_services": shelters,
            "raw_cctv_exposed": False,
        }
    finally:
        conn.close()


@router.get("/alerts")
def public_alerts():
    conn = get_connection()
    try:
        advisories = [
            dict(r)
            for r in conn.execute(
                "SELECT id, title, body, advisory_type, severity, city, lat, lon, radius_km, created_at FROM public_advisories WHERE published = 1 ORDER BY created_at DESC"
            ).fetchall()
        ]
        return {
            "alerts": advisories,
            "helplines": INDIA_HELPLINES,
            "offline_guides": [
                {"id": "guide_fire", "title": "Fire / Smoke Evacuation", "steps": ["Stay low beneath smoke.", "Use stairs, never lifts.", "Call 101 or 112 once outside."]},
                {"id": "guide_crash", "title": "Road Crash First Aid", "steps": ["Move to a safe shoulder if able.", "Call 112 / 108 immediately.", "Do not move seriously injured people unless fire threatens."]},
                {"id": "guide_flood", "title": "Waterlogging / Flash Flood", "steps": ["Avoid driving or walking through moving water.", "Move to higher ground and follow official advisories."]},
            ],
        }
    finally:
        conn.close()


@router.post("/reports", status_code=201)
def submit_report(
    body: CitizenReportRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: Optional[Dict] = Depends(get_optional_user),
):
    conn = get_connection()
    try:
        if idempotency_key:
            cached = conn.execute(
                "SELECT response_json FROM idempotency_keys WHERE idem_key = ? AND endpoint = '/api/citizen/reports'",
                (idempotency_key,),
            ).fetchone()
            if cached:
                import json
                return json.loads(cached["response_json"])

        rid = f"rep_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        digest = compute_sha256({"description": body.description, "lat": body.lat, "lon": body.lon, "created_at": now})
        reporter_id = user["sub"] if user else None
        conn.execute(
            """
            INSERT INTO citizen_reports
                (id, reporter_user_id, report_type, is_sos, description, city, lat, lon, evidence_sha256, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?)
            """,
            (rid, reporter_id, body.report_type, 1 if body.is_sos else 0, body.description, body.city, body.lat, body.lon, digest, now),
        )
        append_audit(
            conn,
            reporter_id or "anonymous_citizen",
            user["role"] if user else "citizen",
            "citizen_sos" if body.is_sos else "citizen_report",
            "citizen_report",
            rid,
            {"city": body.city, "is_sos": body.is_sos},
        )
        result = {
            "id": rid,
            "is_sos": body.is_sos,
            "status": "received",
            "evidence_sha256": digest,
            "emergency_helpline": "112",
            "created_at": now,
        }
        if idempotency_key:
            import json
            conn.execute(
                "INSERT INTO idempotency_keys (idem_key, endpoint, response_json, created_at) VALUES (?, '/api/citizen/reports', ?, ?)",
                (idempotency_key, json.dumps(result), now),
            )
        conn.commit()
        return result
    finally:
        conn.close()


@router.get("/reports/my")
def my_reports(user: Dict = Depends(get_current_user)):
    conn = get_connection()
    try:
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT id, report_type, is_sos, description, city, status, created_at FROM citizen_reports WHERE reporter_user_id = ? ORDER BY created_at DESC",
                (user["sub"],),
            ).fetchall()
        ]
        return {"reports": rows}
    finally:
        conn.close()


@router.put("/settings")
def update_settings(body: CitizenSettingsUpdateRequest, user: Dict = Depends(get_current_user)):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user["sub"],)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        conn.execute(
            "UPDATE users SET language = ?, location_radius_km = ?, alerts_enabled = ?, jurisdiction = ? WHERE id = ?",
            (
                body.language if body.language is not None else row["language"],
                body.location_radius_km if body.location_radius_km is not None else row["location_radius_km"],
                (1 if body.alerts_enabled else 0) if body.alerts_enabled is not None else row["alerts_enabled"],
                body.jurisdiction if body.jurisdiction is not None else row["jurisdiction"],
                user["sub"],
            ),
        )
        conn.commit()
        return {"updated": True}
    finally:
        conn.close()


@router.get("/notices")
def citizen_notices(city: Optional[str] = Query(default=None)):
    """Returns direct deliveries to people: help dispatched, alerts, e-Challan fines, and e-FIR case notices."""
    conn = get_connection()
    try:
        if city:
            notifs = [dict(r) for r in conn.execute("SELECT id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at FROM citizen_notifications WHERE lower(city) = lower(?) ORDER BY created_at DESC LIMIT 50", (city,)).fetchall()]
            fines = [dict(r) for r in conn.execute("SELECT id, incident_id, challan_number, offense_section, offense_label, amount_inr, recipient_label, city, delivery_channel, status, citizen_note, evidence_sha256, created_at, updated_at FROM enforcement_fines WHERE lower(city) = lower(?) ORDER BY created_at DESC LIMIT 50", (city,)).fetchall()]
            cases = [dict(r) for r in conn.execute("SELECT id, incident_id, case_number, legal_sections, case_title, police_station, investigating_officer, recipient_label, city, bsa_sec63_hash, status, acknowledged_at, created_at, updated_at FROM legal_cases WHERE lower(city) = lower(?) ORDER BY created_at DESC LIMIT 50", (city,)).fetchall()]
        else:
            notifs = [dict(r) for r in conn.execute("SELECT id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at FROM citizen_notifications ORDER BY created_at DESC LIMIT 50").fetchall()]
            fines = [dict(r) for r in conn.execute("SELECT id, incident_id, challan_number, offense_section, offense_label, amount_inr, recipient_label, city, delivery_channel, status, citizen_note, evidence_sha256, created_at, updated_at FROM enforcement_fines ORDER BY created_at DESC LIMIT 50").fetchall()]
            cases = [dict(r) for r in conn.execute("SELECT id, incident_id, case_number, legal_sections, case_title, police_station, investigating_officer, recipient_label, city, bsa_sec63_hash, status, acknowledged_at, created_at, updated_at FROM legal_cases ORDER BY created_at DESC LIMIT 50").fetchall()]
        return {"notifications": notifs, "fines": fines, "cases": cases}
    finally:
        conn.close()


@router.post("/fines/{fine_id}/respond")
def respond_to_fine(fine_id: str, body: FineCitizenRespondRequest, user: Optional[Dict] = Depends(get_optional_user)):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM enforcement_fines WHERE id = ?", (fine_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Fine / e-Challan not found")
        now = utc_now()
        new_status = "paid" if body.action == "pay" else "contested"
        conn.execute(
            "UPDATE enforcement_fines SET status = ?, citizen_note = ?, updated_at = ? WHERE id = ?",
            (new_status, body.note, now, fine_id),
        )
        append_audit(conn, user["sub"] if user else "citizen_portal", user["role"] if user else "citizen", f"fine_{new_status}", "fine", fine_id, {"challan_number": row["challan_number"], "note": body.note})
        conn.commit()
        return {"id": fine_id, "challan_number": row["challan_number"], "status": new_status, "updated_at": now}
    finally:
        conn.close()


@router.post("/cases/{case_id}/acknowledge")
def acknowledge_case(case_id: str, user: Optional[Dict] = Depends(get_optional_user)):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM legal_cases WHERE id = ?", (case_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Case / e-FIR not found")
        now = utc_now()
        conn.execute(
            "UPDATE legal_cases SET status = 'under_investigation', acknowledged_at = ?, updated_at = ? WHERE id = ?",
            (now, now, case_id),
        )
        append_audit(conn, user["sub"] if user else "citizen_portal", user["role"] if user else "citizen", "case_acknowledged", "legal_case", case_id, {"case_number": row["case_number"]})
        conn.commit()
        return {"id": case_id, "case_number": row["case_number"], "status": "under_investigation", "acknowledged_at": now}
    finally:
        conn.close()


@router.delete("/account")
def delete_my_account(user: Dict = Depends(get_current_user)):
    if user.get("role") != "citizen":
        raise HTTPException(status_code=403, detail="Only citizen accounts can self-delete via this endpoint")
    conn = get_connection()
    try:
        conn.execute("DELETE FROM citizen_reports WHERE reporter_user_id = ?", (user["sub"],))
        conn.execute("DELETE FROM users WHERE id = ?", (user["sub"],))
        append_audit(conn, user["sub"], "citizen", "delete_account", "user", user["sub"], {})
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()
