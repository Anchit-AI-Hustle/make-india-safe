"""Government Command Admin Panel routes for Make India Safe."""

import json
import uuid
from typing import Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..adapters import get_adapter_specs
from ..auth import ADMIN_ROLES, DISPATCH_ROLES, require_roles
from ..db import append_audit, get_connection, utc_now
from ..schemas import (
    AdvisoryCreateRequest,
    CameraCreateRequest,
    DispatchRequest,
    FineIssueRequest,
    IncidentCreateRequest,
    IncidentVerifyRequest,
    LegalCaseCreateRequest,
    PublicToggleRequest,
    SensorIngestRequest,
    TaxonomyUpdateRequest,
)
from ..security import HARD_LOCKED_PRIVATE_LAYERS, compute_sha256

router = APIRouter(prefix="/api/admin", tags=["admin"])

admin_reader = require_roles(sorted(ADMIN_ROLES))
admin_operator = require_roles(sorted(DISPATCH_ROLES))


@router.get("/overview")
def overview(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        active_incidents = conn.execute(
            "SELECT COUNT(*) AS c FROM incidents WHERE status IN ('open', 'dispatched')"
        ).fetchone()["c"]
        pending_verification = conn.execute(
            "SELECT COUNT(*) AS c FROM incidents WHERE verification_status = 'pending_human_verification'"
        ).fetchone()["c"]
        dispatched_units = conn.execute(
            "SELECT COUNT(*) AS c FROM dispatches WHERE status IN ('dispatched', 'acknowledged', 'arrived')"
        ).fetchone()["c"]
        cameras_total = conn.execute("SELECT COUNT(*) AS c FROM cameras").fetchone()["c"]
        sensors_total = conn.execute("SELECT COUNT(*) AS c FROM sensor_nodes").fetchone()["c"]
        citizen_sos_open = conn.execute(
            "SELECT COUNT(*) AS c FROM citizen_reports WHERE is_sos = 1 AND status != 'closed'"
        ).fetchone()["c"]
        recent_incidents = [
            dict(r)
            for r in conn.execute(
                "SELECT id, title, category_code, city, severity, ai_triage_score, verification_status, status, created_at FROM incidents ORDER BY created_at DESC LIMIT 10"
            ).fetchall()
        ]
        return {
            "kpis": {
                "active_incidents": active_incidents,
                "pending_human_verification": pending_verification,
                "dispatched_units": dispatched_units,
                "open_citizen_sos": citizen_sos_open,
                "cameras_registered": cameras_total,
                "sensors_registered": sensors_total,
                "adapter_connection_mode": "awaiting_authorized_credentials",
            },
            "priority_triage_queue": recent_incidents,
            "sla_targets_seconds": {
                "critical_human_review": 60,
                "high_human_review": 180,
                "medium_human_review": 300,
            },
        }
    finally:
        conn.close()


@router.get("/map")
def tactical_map(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        return {
            "cameras": [dict(r) for r in conn.execute("SELECT * FROM cameras").fetchall()],
            "sensors": [dict(r) for r in conn.execute("SELECT * FROM sensor_nodes").fetchall()],
            "incidents": [dict(r) for r in conn.execute("SELECT * FROM incidents ORDER BY created_at DESC").fetchall()],
            "civil_defense_assets": [dict(r) for r in conn.execute("SELECT * FROM civil_defense_assets").fetchall()],
            "road_engineering_fixes": [dict(r) for r in conn.execute("SELECT * FROM road_engineering_fixes").fetchall()],
        }
    finally:
        conn.close()


@router.get("/cameras")
def list_cameras(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM cameras ORDER BY created_at DESC").fetchall()]
        for r in rows:
            r["privacy_mask_zones"] = json.loads(r.get("privacy_mask_zones") or "[]")
        return {"cameras": rows}
    finally:
        conn.close()


@router.post("/cameras", status_code=201)
def register_camera(body: CameraCreateRequest, user: Dict = Depends(admin_operator)):
    conn = get_connection()
    try:
        cid = f"cam_{uuid.uuid4().hex[:8]}"
        now = utc_now()
        conn.execute(
            """
            INSERT INTO cameras
                (id, name, city, lat, lon, rtsp_endpoint, legal_auth_ref, sensor_type, privacy_mask_zones, adapter_status, health_status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_authorized_credentials', 'offline_awaiting_credentials', ?)
            """,
            (
                cid,
                body.name,
                body.city,
                body.lat,
                body.lon,
                body.rtsp_endpoint,
                body.legal_auth_ref,
                body.sensor_type,
                json.dumps(body.privacy_mask_zones),
                now,
            ),
        )
        append_audit(conn, user["sub"], user["role"], "register_camera", "camera", cid, {"legal_auth_ref": body.legal_auth_ref})
        conn.commit()
        return {"id": cid, "adapter_status": "awaiting_authorized_credentials", "legal_auth_ref": body.legal_auth_ref}
    finally:
        conn.close()


@router.get("/incidents")
def list_incidents(
    verification_status: Optional[str] = Query(default=None),
    user: Dict = Depends(admin_reader),
):
    conn = get_connection()
    try:
        if verification_status:
            rows = conn.execute(
                "SELECT * FROM incidents WHERE verification_status = ? ORDER BY created_at DESC",
                (verification_status,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM incidents ORDER BY created_at DESC").fetchall()
        return {"incidents": [dict(r) for r in rows]}
    finally:
        conn.close()


@router.post("/incidents", status_code=201)
def ingest_incident(body: IncidentCreateRequest, user: Dict = Depends(admin_operator)):
    conn = get_connection()
    try:
        tax = conn.execute("SELECT code FROM taxonomy_categories WHERE code = ?", (body.category_code,)).fetchone()
        if not tax:
            raise HTTPException(status_code=400, detail=f"Unknown taxonomy category_code: {body.category_code}")
        iid = f"inc_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        digest = compute_sha256({
            "source_type": body.source_type,
            "category_code": body.category_code,
            "observed_sensor_cue": body.observed_sensor_cue,
            "evidence_summary": body.evidence_summary,
            "lat": body.lat,
            "lon": body.lon,
            "created_at": now,
        })
        conn.execute(
            """
            INSERT INTO incidents
                (id, source_type, source_id, category_code, title, city, lat, lon,
                 observed_sensor_cue, ai_triage_score, severity, verification_status,
                 evidence_sha256, evidence_summary, is_public_approved, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_human_verification', ?, ?, 0, 'open', ?, ?)
            """,
            (
                iid,
                body.source_type,
                body.source_id,
                body.category_code,
                body.title,
                body.city,
                body.lat,
                body.lon,
                body.observed_sensor_cue,
                body.ai_triage_score,
                body.severity,
                digest,
                body.evidence_summary,
                now,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO evidence_vault (id, incident_id, artifact_type, sha256_hash, retention_days, custody_state, created_by, created_at)
            VALUES (?, ?, 'sensor_cue_packet', ?, 180, 'sealed', ?, ?)
            """,
            (f"ev_{uuid.uuid4().hex[:10]}", iid, digest, user["sub"], now),
        )
        append_audit(conn, user["sub"], user["role"], "ingest_incident", "incident", iid, {"sha256": digest, "category": body.category_code})
        conn.commit()
        return {
            "id": iid,
            "verification_status": "pending_human_verification",
            "evidence_sha256": digest,
            "is_public_approved": False,
        }
    finally:
        conn.close()


@router.post("/incidents/{incident_id}/verify")
def verify_incident(incident_id: str, body: IncidentVerifyRequest, user: Dict = Depends(admin_operator)):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Incident not found")
        now = utc_now()
        new_ver = "verified" if body.decision == "verify" else "dismissed_false_positive"
        new_status = row["status"] if body.decision == "verify" else "closed"
        is_pub = 1 if (body.decision == "verify" and body.approve_public) else 0
        conn.execute(
            """
            UPDATE incidents
            SET verification_status = ?, verified_by = ?, verified_at = ?, verification_note = ?,
                is_public_approved = ?, status = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_ver, user["sub"], now, body.note, is_pub, new_status, now, incident_id),
        )
        append_audit(
            conn,
            user["sub"],
            user["role"],
            f"incident_{body.decision}",
            "incident",
            incident_id,
            {"approve_public": bool(is_pub), "note": body.note},
        )
        conn.commit()
        return {
            "id": incident_id,
            "verification_status": new_ver,
            "is_public_approved": bool(is_pub),
            "verified_by": user["sub"],
            "verified_at": now,
        }
    finally:
        conn.close()


@router.post("/dispatch", status_code=201)
def create_dispatch(body: DispatchRequest, user: Dict = Depends(admin_operator)):
    """Enforces mandatory human verification before any emergency dispatch."""
    conn = get_connection()
    try:
        inc = conn.execute("SELECT * FROM incidents WHERE id = ?", (body.incident_id,)).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")
        if inc["verification_status"] != "verified":
            append_audit(
                conn,
                user["sub"],
                user["role"],
                "dispatch_blocked_unverified",
                "incident",
                body.incident_id,
                {"verification_status": inc["verification_status"]},
            )
            conn.commit()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Human verification is mandatory before dispatching responder units",
            )
        did = f"dsp_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        conn.execute(
            """
            INSERT INTO dispatches (id, incident_id, unit_type, unit_callsign, assigned_by, status, notes, created_at)
            VALUES (?, ?, ?, ?, ?, 'dispatched', ?, ?)
            """,
            (did, body.incident_id, body.unit_type, body.unit_callsign, user["sub"], body.notes, now),
        )
        conn.execute("UPDATE incidents SET status = 'dispatched', updated_at = ? WHERE id = ?", (now, body.incident_id))
        nid = f"ntf_{uuid.uuid4().hex[:10]}"
        conn.execute(
            """
            INSERT INTO citizen_notifications
                (id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at)
            VALUES (?, ?, 'help_dispatched', ?, ?, ?, 'Affected Citizens & Reporter', 'sms_push_portal', ?, 'delivered', ?)
            """,
            (
                nid,
                body.incident_id,
                f"Help Dispatched: {body.unit_callsign} ({body.unit_type})",
                f"Verified emergency response unit {body.unit_callsign} is en route to {inc['title']} in {inc['city']}.",
                inc["city"],
                did,
                now,
            ),
        )
        append_audit(
            conn,
            user["sub"],
            user["role"],
            "dispatch_unit",
            "dispatch",
            did,
            {"incident_id": body.incident_id, "unit_type": body.unit_type, "callsign": body.unit_callsign, "notification_id": nid},
        )
        conn.commit()
        return {"id": did, "incident_id": body.incident_id, "status": "dispatched", "unit_callsign": body.unit_callsign, "notification_id": nid}
    finally:
        conn.close()


@router.get("/dispatch")
def list_dispatches(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM dispatches ORDER BY created_at DESC").fetchall()]
        return {"dispatches": rows}
    finally:
        conn.close()


@router.get("/public-controls")
def get_public_controls(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        controls = [dict(r) for r in conn.execute("SELECT * FROM public_visibility_controls ORDER BY locked_private ASC, layer_key ASC").fetchall()]
        advisories = [dict(r) for r in conn.execute("SELECT * FROM public_advisories ORDER BY created_at DESC").fetchall()]
        return {"controls": controls, "advisories": advisories}
    finally:
        conn.close()


@router.put("/public-controls/{layer_key}")
def update_public_control(layer_key: str, body: PublicToggleRequest, user: Dict = Depends(admin_operator)):
    if layer_key in HARD_LOCKED_PRIVATE_LAYERS and body.enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Layer '{layer_key}' is hard-locked private and can never be exposed to citizens",
        )
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM public_visibility_controls WHERE layer_key = ?", (layer_key,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Visibility control not found")
        if row["locked_private"] and body.enabled:
            raise HTTPException(status_code=403, detail="Locked private layer cannot be enabled")
        now = utc_now()
        conn.execute(
            "UPDATE public_visibility_controls SET enabled = ?, updated_by = ?, updated_at = ? WHERE layer_key = ?",
            (1 if body.enabled else 0, user["sub"], now, layer_key),
        )
        append_audit(conn, user["sub"], user["role"], "toggle_public_layer", "public_control", layer_key, {"enabled": body.enabled})
        conn.commit()
        return {"layer_key": layer_key, "enabled": body.enabled, "locked_private": bool(row["locked_private"])}
    finally:
        conn.close()


@router.post("/advisories", status_code=201)
def publish_advisory(body: AdvisoryCreateRequest, user: Dict = Depends(admin_operator)):
    conn = get_connection()
    try:
        aid = f"adv_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        conn.execute(
            """
            INSERT INTO public_advisories
                (id, title, body, advisory_type, severity, city, lat, lon, radius_km, published, published_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (aid, body.title, body.body, body.advisory_type, body.severity, body.city, body.lat, body.lon, body.radius_km, user["sub"], now),
        )
        nid = f"ntf_{uuid.uuid4().hex[:10]}"
        conn.execute(
            """
            INSERT INTO citizen_notifications
                (id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at)
            VALUES (?, NULL, 'public_alert', ?, ?, ?, ?, 'cell_broadcast_and_portal', ?, 'delivered', ?)
            """,
            (nid, body.title, body.body, body.city, f"Citizens in {body.city} ({body.radius_km} km)", aid, now),
        )
        append_audit(conn, user["sub"], user["role"], "publish_advisory", "advisory", aid, {"city": body.city, "severity": body.severity, "notification_id": nid})
        conn.commit()
        return {"id": aid, "published": True, "notification_id": nid, "created_at": now}
    finally:
        conn.close()


@router.post("/advisories/{advisory_id}/retract")
def retract_advisory(advisory_id: str, user: Dict = Depends(admin_operator)):
    conn = get_connection()
    try:
        now = utc_now()
        cur = conn.execute(
            "UPDATE public_advisories SET published = 0, retracted_at = ? WHERE id = ?",
            (now, advisory_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Advisory not found")
        append_audit(conn, user["sub"], user["role"], "retract_advisory", "advisory", advisory_id, {})
        conn.commit()
        return {"id": advisory_id, "published": False, "retracted_at": now}
    finally:
        conn.close()


@router.get("/sensors")
def list_sensors(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        nodes = [dict(r) for r in conn.execute("SELECT * FROM sensor_nodes ORDER BY sensor_type, name").fetchall()]
        return {"adapters": get_adapter_specs(), "nodes": nodes}
    finally:
        conn.close()


@router.post("/sensors/ingest", status_code=201)
def ingest_sensor_signal(body: SensorIngestRequest, user: Dict = Depends(admin_operator)):
    """Ingest packet from physical X-ray/MMW, LWIR thermal, acoustic, or ETD hardware."""
    category_map = {
        "xray_mmw": "checkpoint_xray_cue",
        "thermal_lwir": "fire_smoke",
        "acoustic_distress": "acoustic_distress",
        "etd_trace": "etd_trace_alert",
    }
    category = category_map.get(body.sensor_type)
    if not category:
        raise HTTPException(status_code=400, detail=f"Unsupported sensor_type: {body.sensor_type}")

    conn = get_connection()
    try:
        now = utc_now()
        iid = f"inc_{uuid.uuid4().hex[:10]}"
        digest = body.payload_digest or compute_sha256(body.model_dump())
        conn.execute(
            "UPDATE sensor_nodes SET last_heartbeat = ?, last_signal_summary = ? WHERE id = ?",
            (now, body.observed_signal, body.node_id),
        )
        conn.execute(
            """
            INSERT INTO incidents
                (id, source_type, source_id, category_code, title, city, lat, lon,
                 observed_sensor_cue, ai_triage_score, severity, verification_status,
                 evidence_sha256, evidence_summary, is_public_approved, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_human_verification', ?, ?, 0, 'open', ?, ?)
            """,
            (
                iid,
                body.sensor_type,
                body.node_id,
                category,
                f"{body.sensor_type.upper()} cue awaiting operator review",
                body.city,
                body.lat,
                body.lon,
                body.observed_signal,
                body.ai_triage_score,
                body.severity,
                digest,
                f"Multi-sensor packet from {body.node_id}",
                now,
                now,
            ),
        )
        append_audit(conn, user["sub"], user["role"], "ingest_sensor_signal", "sensor_node", body.node_id, {"incident_id": iid, "sha256": digest})
        conn.commit()
        return {"incident_id": iid, "verification_status": "pending_human_verification", "evidence_sha256": digest}
    finally:
        conn.close()


@router.get("/road-safety")
def road_safety_analytics(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        fixes = [dict(r) for r in conn.execute("SELECT * FROM road_engineering_fixes").fetchall()]
        crash_counts = conn.execute(
            "SELECT category_code, COUNT(*) AS count FROM incidents WHERE category_code IN ('road_crash', 'wrong_way') GROUP BY category_code"
        ).fetchall()
        return {
            "engineering_fixes": fixes,
            "incident_counts_by_type": {r["category_code"]: r["count"] for r in crash_counts},
            "data_source_note": "Live calibrated camera metrics await authorized NHAI/Smart City RTSP feeds.",
        }
    finally:
        conn.close()


@router.get("/taxonomy")
def get_taxonomy(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        return {"categories": [dict(r) for r in conn.execute("SELECT * FROM taxonomy_categories ORDER BY domain, code").fetchall()]}
    finally:
        conn.close()


@router.put("/taxonomy/{code}")
def update_taxonomy(code: str, body: TaxonomyUpdateRequest, user: Dict = Depends(require_roles(["national_commander", "state_admin"]))):
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM taxonomy_categories WHERE code = ?", (code,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Taxonomy category not found")
        now = utc_now()
        conn.execute(
            "UPDATE taxonomy_categories SET label = ?, observable_cues = ?, default_severity = ?, updated_at = ? WHERE code = ?",
            (
                body.label or row["label"],
                body.observable_cues or row["observable_cues"],
                body.default_severity or row["default_severity"],
                now,
                code,
            ),
        )
        append_audit(conn, user["sub"], user["role"], "update_taxonomy", "taxonomy", code, body.model_dump(exclude_none=True))
        conn.commit()
        return {"code": code, "updated_at": now}
    finally:
        conn.close()


@router.get("/civil-defense")
def civil_defense(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        assets = [dict(r) for r in conn.execute("SELECT * FROM civil_defense_assets ORDER BY asset_type, name").fetchall()]
        broadcasts = [dict(r) for r in conn.execute("SELECT * FROM public_advisories WHERE advisory_type = 'civil_defense' ORDER BY created_at DESC").fetchall()]
        return {
            "assets": assets,
            "broadcasts": broadcasts,
            "mesh_sms_fallback_status": "awaiting_authorized_credentials",
        }
    finally:
        conn.close()


@router.get("/evidence")
def list_evidence(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM evidence_vault ORDER BY created_at DESC").fetchall()]
        return {"evidence": rows}
    finally:
        conn.close()


@router.get("/fines")
def list_fines(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM enforcement_fines ORDER BY created_at DESC").fetchall()]
        return {"fines": rows}
    finally:
        conn.close()


@router.post("/fines", status_code=201)
def issue_fine(body: FineIssueRequest, user: Dict = Depends(admin_operator)):
    """Issues an official e-Challan fine directly to the citizen after mandatory human verification."""
    conn = get_connection()
    try:
        inc = conn.execute("SELECT * FROM incidents WHERE id = ?", (body.incident_id,)).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")
        if inc["verification_status"] != "verified":
            append_audit(conn, user["sub"], user["role"], "fine_blocked_unverified", "incident", body.incident_id, {"verification_status": inc["verification_status"]})
            conn.commit()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Human verification is mandatory before issuing an e-Challan fine")
        fid = f"fin_{uuid.uuid4().hex[:10]}"
        challan_no = f"ECH-2026-{uuid.uuid4().hex[:6].upper()}"
        now = utc_now()
        digest = compute_sha256({
            "incident_id": body.incident_id,
            "challan_number": challan_no,
            "offense_section": body.offense_section,
            "amount_inr": body.amount_inr,
            "incident_hash": inc["evidence_sha256"],
            "issued_at": now,
        })
        conn.execute(
            """
            INSERT INTO enforcement_fines
                (id, incident_id, challan_number, offense_section, offense_label, amount_inr, recipient_label, recipient_phone, city, delivery_channel, status, evidence_sha256, issued_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?)
            """,
            (fid, body.incident_id, challan_no, body.offense_section, body.offense_label, body.amount_inr, body.recipient_label, body.recipient_phone, inc["city"], body.delivery_channel, digest, user["sub"], now, now),
        )
        nid = f"ntf_{uuid.uuid4().hex[:10]}"
        conn.execute(
            """
            INSERT INTO citizen_notifications
                (id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at)
            VALUES (?, ?, 'fine_challan', ?, ?, ?, ?, ?, ?, 'delivered', ?)
            """,
            (
                nid,
                body.incident_id,
                f"e-Challan {challan_no}: INR {body.amount_inr} ({body.offense_section})",
                f"Official fine notice issued for {body.offense_label} in {inc['city']}. Pay or contest directly in the Citizen Portal.",
                inc["city"],
                body.recipient_label,
                body.delivery_channel,
                fid,
                now,
            ),
        )
        append_audit(conn, user["sub"], user["role"], "issue_fine", "fine", fid, {"challan_number": challan_no, "amount_inr": body.amount_inr, "incident_id": body.incident_id})
        conn.commit()
        return {"id": fid, "challan_number": challan_no, "incident_id": body.incident_id, "amount_inr": body.amount_inr, "status": "issued", "evidence_sha256": digest, "notification_id": nid}
    finally:
        conn.close()


@router.get("/cases")
def list_cases(user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM legal_cases ORDER BY created_at DESC").fetchall()]
        return {"cases": rows}
    finally:
        conn.close()


@router.post("/cases", status_code=201)
def file_legal_case(body: LegalCaseCreateRequest, user: Dict = Depends(admin_operator)):
    """Files an official e-FIR / legal case with BSA 2023 Sec. 63 hash and delivers notice directly to people."""
    conn = get_connection()
    try:
        inc = conn.execute("SELECT * FROM incidents WHERE id = ?", (body.incident_id,)).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")
        if inc["verification_status"] != "verified":
            append_audit(conn, user["sub"], user["role"], "case_blocked_unverified", "incident", body.incident_id, {"verification_status": inc["verification_status"]})
            conn.commit()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Human verification is mandatory before filing an official case / e-FIR")
        cid = f"cas_{uuid.uuid4().hex[:10]}"
        case_no = f"EFIR-2026-{uuid.uuid4().hex[:6].upper()}"
        now = utc_now()
        bsa_hash = compute_sha256({
            "incident_id": body.incident_id,
            "case_number": case_no,
            "legal_sections": body.legal_sections,
            "police_station": body.police_station,
            "incident_evidence_sha256": inc["evidence_sha256"],
            "filed_at": now,
        })
        conn.execute(
            """
            INSERT INTO legal_cases
                (id, incident_id, case_number, legal_sections, case_title, police_station, investigating_officer, recipient_label, recipient_phone, city, bsa_sec63_hash, status, filed_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'served_to_citizen', ?, ?, ?)
            """,
            (cid, body.incident_id, case_no, body.legal_sections, body.case_title, body.police_station, body.investigating_officer, body.recipient_label, body.recipient_phone, inc["city"], bsa_hash, user["sub"], now, now),
        )
        conn.execute(
            """
            INSERT INTO evidence_vault (id, incident_id, artifact_type, sha256_hash, retention_days, custody_state, created_by, created_at)
            VALUES (?, ?, 'bsa_sec63_case_packet', ?, 3650, 'sealed', ?, ?)
            """,
            (f"ev_{uuid.uuid4().hex[:10]}", body.incident_id, bsa_hash, user["sub"], now),
        )
        nid = f"ntf_{uuid.uuid4().hex[:10]}"
        conn.execute(
            """
            INSERT INTO citizen_notifications
                (id, incident_id, notif_type, title, message, city, recipient_label, delivery_channel, reference_id, status, created_at)
            VALUES (?, ?, 'case_efir', ?, ?, ?, ?, 'sms_email_and_citizen_portal', ?, 'delivered', ?)
            """,
            (
                nid,
                body.incident_id,
                f"Official Case {case_no} Filed ({body.legal_sections})",
                f"Case '{body.case_title}' registered at {body.police_station} (IO: {body.investigating_officer}). BSA 2023 Sec. 63 evidence sealed and served.",
                inc["city"],
                body.recipient_label,
                cid,
                now,
            ),
        )
        append_audit(conn, user["sub"], user["role"], "file_legal_case", "legal_case", cid, {"case_number": case_no, "legal_sections": body.legal_sections, "bsa_sec63_hash": bsa_hash})
        conn.commit()
        return {"id": cid, "case_number": case_no, "incident_id": body.incident_id, "status": "served_to_citizen", "bsa_sec63_hash": bsa_hash, "notification_id": nid}
    finally:
        conn.close()


@router.get("/notifications")
def list_citizen_notifications(limit: int = Query(default=50, ge=1, le=200), user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM citizen_notifications ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()]
        return {"notifications": rows}
    finally:
        conn.close()


@router.get("/audit")
def list_audit_logs(limit: int = Query(default=50, ge=1, le=200), user: Dict = Depends(admin_reader)):
    conn = get_connection()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()]
        return {"audit_logs": rows}
    finally:
        conn.close()
