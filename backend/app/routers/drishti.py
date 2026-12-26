"""Signed events from the Drishti AI service, and its synthetic test scenes."""

from typing import Any, Dict

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from .. import drishti_client as client
from ..auth import OPERATORS, STAFF, must_cover, need
from ..db import read, utc_now, write
from ..records import raise_incident, rows
from ..schemas import DrishtiDelivery, DrishtiEvent, DrishtiRequest

router = APIRouter(tags=["drishti"])
SERVICE = {"id": "drishti", "role": "service"}
MAX_WEBHOOK = 256_000

CATEGORY = {
    "vehicle_collision_cue": "road_crash",
    "collision_course_precursor_risk": "road_crash",
    "wrong_side_driving_cue": "wrong_way",
    "fire_plume_developing": "fire_smoke",
    "fire_smoke_cue": "fire_smoke",
    "suspected_fire_or_flame": "fire_smoke",
    "crowd_or_motion_surge": "crowd_surge",
    "unattended_object_dwell": "unattended_object",
    "physical_altercation_cue": "physical_altercation",
}


def _take_in(conn, e: DrishtiEvent, actor: Dict[str, Any], is_test: bool) -> str:
    name = e.event_type.replace("_", " ")
    return raise_incident(conn, actor, source_type="drishti", source_id=e.id, category_code=CATEGORY.get(e.event_type, "other_incident"),
                          title=f"Drishti {'early risk' if e.is_precursor_risk else 'event'}: {name}", city=e.city, lat=e.lat, lon=e.lon,
                          observed_cue=e.observed_event, score=e.confidence, severity=e.severity, is_test=is_test)


@router.get("/api/admin/drishti/health")
def drishti_health(user: Dict = Depends(need(STAFF))):
    link = client.health()
    with read() as conn:
        return {
            "drishti_connection": link, "webhook_ready": client.webhook_secret() is not None, "auto_dispatch_enabled": False,
            "verified_webhooks_received": conn.execute("SELECT COUNT(*) FROM webhook_inbox").fetchone()[0],
            "recent_webhooks": rows(conn.execute("SELECT * FROM webhook_inbox ORDER BY received_at DESC LIMIT 15")),
        }


@router.post("/api/admin/drishti/analyze")
def drishti_test_scene(body: DrishtiRequest, user: Dict = Depends(need(OPERATORS))):
    """Runs one of Drishti's generated scenes. Everything it returns is marked as a test."""
    must_cover(user, body.city)
    if not client.settings():
        raise HTTPException(503, "Drishti is not connected: set DRISHTI_API_BASE_URL and DRISHTI_API_KEY on the server")
    try:
        events = [DrishtiEvent(**{**e, "city": body.city}) for e in client.analyse_synthetic(body.scenario, body.condition, body.city).get("events", [])]
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        raise HTTPException(502, "Drishti did not give a usable answer")
    with write() as conn:
        made = [_take_in(conn, e, user, True) for e in events]
    return {"events_received": len(events), "incidents_created": made, "is_test": True}


def _receive(delivery: DrishtiDelivery) -> Dict[str, Any]:
    with write() as conn:
        seen = conn.execute("SELECT incident_id FROM webhook_inbox WHERE delivery_id = ?", (delivery.delivery_id,)).fetchone()
        if seen:
            return {"status": "duplicate_ignored", "delivery_id": delivery.delivery_id, "incident_id": seen["incident_id"]}
        iid = _take_in(conn, delivery.data, SERVICE, delivery.data.is_synthetic)
        conn.execute("INSERT INTO webhook_inbox VALUES (?,?,?,?)", (delivery.delivery_id, delivery.event_type, iid, utc_now()))
    return {"status": "accepted_pending_human_verification", "delivery_id": delivery.delivery_id, "incident_id": iid, "auto_dispatched": False}


@router.post("/api/webhooks/drishti")
async def drishti_webhook(request: Request, x_drishti_signature: str = Header(default=""), x_drishti_timestamp: str = Header(default=""), x_drishti_delivery: str = Header(default="")):
    secret = client.webhook_secret()
    if not secret:
        raise HTTPException(503, "Drishti events are off: set DRISHTI_WEBHOOK_SECRET on the server")
    if int(request.headers.get("content-length") or 0) > MAX_WEBHOOK:
        raise HTTPException(413, "This event is too large")
    body = await request.body()
    if not client.signature_ok(secret, x_drishti_timestamp, body, x_drishti_signature):
        raise HTTPException(401, "The signature is not correct")
    if not client.recent(x_drishti_timestamp):
        raise HTTPException(401, "The timestamp is too old")
    try:
        delivery = DrishtiDelivery.model_validate_json(body)
    except ValidationError:
        raise HTTPException(422, "The event is not in the expected form")
    if delivery.delivery_id != x_drishti_delivery:  # only the body is signed, so the header must agree with it
        raise HTTPException(401, "The delivery id does not match the signed event")
    return await run_in_threadpool(_receive, delivery)
