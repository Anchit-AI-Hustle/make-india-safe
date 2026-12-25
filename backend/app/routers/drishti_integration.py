"""Drishti AI integration, signed webhook receiver, and response analytics routes for Make India Safe."""

import json
import uuid
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field

from ..auth import ADMIN_ROLES, DISPATCH_ROLES, require_roles
from ..db import append_audit, get_connection, utc_now
from ..drishti_client import (
    check_drishti_health,
    request_drishti_video_analysis,
    verify_drishti_signature,
)
from ..security import compute_sha256

router = APIRouter(tags=["drishti-integration"])
admin_reader = require_roles(sorted(ADMIN_ROLES))
admin_operator = require_roles(sorted(DISPATCH_ROLES))


EVENT_TO_MIS_CATEGORY = {
    "vehicle_collision_cue": "road_crash",
    "collision_course_precursor_risk": "road_crash",
    "wrong_side_driving_cue": "wrong_way",
    "fire_plume_developing": "fire_smoke",
    "fire_smoke_cue": "fire_smoke",
    "suspected_fire_or_flame": "fire_smoke",
    "crowd_or_motion_surge": "crowd_surge",
    "unattended_object_dwell": "unattended_object",
    "physical_altercation_cue": "assault_fight",
}


class DrishtiAnalyzeRequest(BaseModel):
    scenario: str = Field(
        default="collision_course",
        pattern="^(collision_course|fire_plume|wrong_way|crowd_surge|unattended_object|normal_benign)$",
    )
    condition: str = Field(
        default="daylight_clear",
        pattern="^(daylight_clear|low_light_night|fog_low_contrast|crowded_scene)$",
    )
    city: str = Field(default="Noida", max_length=80)
    lat: float = Field(default=28.5701, ge=-90.0, le=90.0)
    lon: float = Field(default=77.3112, ge=-180.0, le=180.0)
    camera_id: Optional[str] = None


def _ensure_category_exists(conn, code: str) -> str:
    row = conn.execute("SELECT code FROM taxonomy_categories WHERE code = ?", (code,)).fetchone()
    if row:
        return code
    fallback = conn.execute("SELECT code FROM taxonomy_categories LIMIT 1").fetchone()
    return fallback["code"] if fallback else code


def _ingest_drishti_event_into_incidents(conn, ev: Dict[str, Any], actor_id: str, actor_role: str) -> str:
    raw_type = ev.get("event_type", "road_crash")
    mapped = EVENT_TO_MIS_CATEGORY.get(raw_type, "road_crash")
    cat_code = _ensure_category_exists(conn, mapped)
    inc_id = f"inc_{uuid.uuid4().hex[:10]}"
    now = utc_now()
    ev_sha = ev.get("evidence_sha256") or compute_sha256(ev)
    is_precursor = bool(ev.get("is_precursor_risk"))
    title_prefix = "[Precursor Risk]" if is_precursor else "[Drishti AI Cue]"
    title = f"{title_prefix} {raw_type.replace('_', ' ').title()}"
    observed = ev.get("observed_event", "Observable visual cue from Drishti AI")
    interpretation = ev.get("ai_interpretation", "Requires human officer verification.")
    summary = f"Observed: {observed} | AI Interpretation: {interpretation} | Violation Status: visually_suspected"

    conn.execute(
        """
        INSERT INTO incidents
            (id, source_type, source_id, category_code, title, city, lat, lon, observed_sensor_cue,
             ai_triage_score, severity, verification_status, evidence_sha256, evidence_summary,
             is_public_approved, status, created_at, updated_at)
        VALUES (?, 'drishti_ai', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_human_verification', ?, ?, 0, 'open', ?, ?)
        """,
        (
            inc_id,
            ev.get("id") or ev.get("camera_id"),
            cat_code,
            title,
            ev.get("city") or "Noida",
            float(ev.get("lat") if ev.get("lat") is not None else 28.5701),
            float(ev.get("lon") if ev.get("lon") is not None else 77.3112),
            observed,
            float(ev.get("confidence", 0.75)),
            ev.get("severity", "high"),
            ev_sha,
            summary,
            now,
            now,
        ),
    )
    conn.execute(
        """
        INSERT INTO evidence_vault (id, incident_id, artifact_type, sha256_hash, retention_days, custody_state, created_by, created_at)
        VALUES (?, ?, 'drishti_ai_event_packet', ?, 180, 'sealed', ?, ?)
        """,
        (f"ev_{uuid.uuid4().hex[:10]}", inc_id, ev_sha, actor_id, now),
    )
    append_audit(
        conn,
        actor_id,
        actor_role,
        "ingest_drishti_event",
        "incident",
        inc_id,
        {"drishti_event_id": ev.get("id"), "category_code": cat_code, "verification_status": "pending_human_verification"},
    )
    return inc_id


@router.get("/api/admin/drishti/health")
def drishti_integration_health(user: Dict = Depends(admin_reader)):
    health = check_drishti_health()
    conn = get_connection()
    try:
        ingested = conn.execute("SELECT COUNT(*) AS c FROM incidents WHERE source_type = 'drishti_ai'").fetchone()["c"]
        webhooks_ok = conn.execute("SELECT COUNT(*) AS c FROM drishti_webhook_inbox WHERE verified = 1").fetchone()["c"]
        recent_hooks = [
            dict(r)
            for r in conn.execute(
                "SELECT delivery_id, event_type, verified, incident_id, received_at FROM drishti_webhook_inbox ORDER BY received_at DESC LIMIT 15"
            ).fetchall()
        ]
        return {
            "drishti_connection": health,
            "incidents_ingested_from_drishti": ingested,
            "verified_webhooks_received": webhooks_ok,
            "recent_webhooks": recent_hooks,
            "auto_dispatch_enabled": False,
            "human_verification_gate": "enforced_409_conflict_on_unverified",
        }
    finally:
        conn.close()


@router.post("/api/admin/drishti/analyze")
def delegate_analysis_to_drishti(
    body: DrishtiAnalyzeRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: Dict = Depends(admin_operator),
):
    res = request_drishti_video_analysis(
        scenario=body.scenario,
        condition=body.condition,
        city=body.city,
        lat=body.lat,
        lon=body.lon,
        camera_id=body.camera_id,
        idempotency_key=idempotency_key,
    )
    if res["engine_used"] != "drishti_ai_remote":
        return {
            "status": "drishti_unreachable",
            "engine_used": res["engine_used"],
            "error": res.get("error"),
            "incidents_created": [],
        }

    drishti_data = res["result"]
    created_ids = []
    conn = get_connection()
    try:
        for ev in drishti_data.get("events", []):
            created_ids.append(_ingest_drishti_event_into_incidents(conn, ev, user["sub"], user["role"]))
        conn.commit()
    finally:
        conn.close()

    return {
        "status": "ok",
        "engine_used": "drishti_ai_remote",
        "drishti_job_id": drishti_data.get("job_id"),
        "events_received": len(drishti_data.get("events", [])),
        "incidents_created": created_ids,
        "requires_human_verification": True,
        "video_summary": drishti_data.get("analysis", {}).get("video_summary"),
    }


@router.post("/api/webhooks/drishti")
async def receive_drishti_webhook(
    request: Request,
    x_drishti_signature: Optional[str] = Header(default=None, alias="X-Drishti-Signature"),
    x_drishti_timestamp: Optional[str] = Header(default=None, alias="X-Drishti-Timestamp"),
    x_drishti_delivery: Optional[str] = Header(default=None, alias="X-Drishti-Delivery"),
    x_drishti_event: Optional[str] = Header(default="event.detected", alias="X-Drishti-Event"),
):
    """Receive and verify HMAC-SHA256 signed webhooks from Drishti AI with idempotency deduplication."""
    raw_body = await request.body()
    delivery_id = x_drishti_delivery or f"whd_{uuid.uuid4().hex[:10]}"

    if not verify_drishti_signature(x_drishti_timestamp or "", raw_body, x_drishti_signature or ""):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Drishti webhook HMAC signature")

    envelope = json.loads(raw_body.decode("utf-8"))
    event_data = envelope.get("data", {})

    conn = get_connection()
    try:
        existing = conn.execute(
            "SELECT incident_id FROM drishti_webhook_inbox WHERE delivery_id = ?",
            (delivery_id,),
        ).fetchone()
        if existing:
            return {"status": "duplicate_ignored", "delivery_id": delivery_id, "incident_id": existing["incident_id"]}

        inc_id = _ingest_drishti_event_into_incidents(conn, event_data, "svc_drishti_webhook", "drishti_service")
        conn.execute(
            """
            INSERT INTO drishti_webhook_inbox (delivery_id, event_type, verified, incident_id, payload_json, received_at)
            VALUES (?, ?, 1, ?, ?, ?)
            """,
            (delivery_id, x_drishti_event or "event.detected", inc_id, raw_body.decode("utf-8"), utc_now()),
        )
        conn.commit()
        return {
            "status": "accepted_pending_human_verification",
            "delivery_id": delivery_id,
            "incident_id": inc_id,
            "auto_dispatched": False,
        }
    finally:
        conn.close()


@router.get("/api/admin/analytics/response-times")
def response_time_analytics(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        by_category = [
            dict(r)
            for r in conn.execute(
                "SELECT category_code, COUNT(*) AS total, SUM(CASE WHEN verification_status = 'verified' THEN 1 ELSE 0 END) AS verified FROM incidents GROUP BY category_code ORDER BY total DESC"
            ).fetchall()
        ]
        by_severity = [
            dict(r)
            for r in conn.execute(
                "SELECT severity, COUNT(*) AS total FROM incidents GROUP BY severity"
            ).fetchall()
        ]
        dispatch_counts = [
            dict(r)
            for r in conn.execute(
                "SELECT status, COUNT(*) AS total FROM dispatches GROUP BY status"
            ).fetchall()
        ]
        return {
            "incidents_by_category": by_category,
            "incidents_by_severity": by_severity,
            "dispatch_status_breakdown": dispatch_counts,
        }
    finally:
        conn.close()
