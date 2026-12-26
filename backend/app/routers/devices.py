"""Cameras, scanners and sensors: registration by managers, and input from the devices themselves.

A device signs in with its own key. The program next to a camera (app.runner) reads the stream
there and sends only events and an occasional still, so the stream address never leaves this server.
"""

import base64
import binascii
import json
import secrets
from typing import Dict, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from ..auth import MANAGERS, OPERATORS, STAFF, in_area, must_cover, need
from ..crypto import digest, seal, unseal
from ..db import audit, new_id, read, utc_now, write
from ..records import category, fetch, keep_evidence, once, picture_type, raise_incident, rows
from ..schemas import DeviceCreate, DeviceReading, Toggle

router = APIRouter(tags=["devices"])

MAY_RAISE = {
    "camera": {"fire_smoke", "physical_altercation", "wrong_way", "medical_fall", "unattended_object", "crowd_surge"},
    "xray": {"checkpoint_xray_cue"},
    "thermal": {"fire_smoke"},
    "acoustic": {"acoustic_distress"},
    "trace": {"etd_trace_alert"},
}
COLUMNS = "id, kind, name, city, lat, lon, legal_auth_ref, traffic_direction, stream_sealed IS NOT NULL AS has_stream, last_seen_at, snapshot_at, active, created_at"


@router.get("/api/admin/devices")
def list_devices(user: Dict = Depends(need(STAFF))):
    area, names = in_area(user)
    with read() as conn:
        return {"devices": rows(conn.execute(f"SELECT {COLUMNS} FROM devices WHERE {area} ORDER BY city, name", names))}


@router.post("/api/admin/devices", status_code=201)
def add_device(body: DeviceCreate, user: Dict = Depends(need(MANAGERS))):
    must_cover(user, body.city)
    if body.kind != "camera" and (body.stream_url or body.traffic_direction):
        raise HTTPException(422, "Only a camera has a stream or a traffic direction")
    did, key = new_id("dev"), "misd_" + secrets.token_urlsafe(32)
    with write() as conn:
        conn.execute(
            "INSERT INTO devices (id, kind, name, city, lat, lon, legal_auth_ref, stream_sealed, traffic_direction, key_hash, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (did, body.kind, body.name, body.city, body.lat, body.lon, body.legal_auth_ref, seal(body.stream_url.encode(), f"stream:{did}") if body.stream_url else None,
             json.dumps(body.traffic_direction) if body.traffic_direction else None, digest(key), user["id"], utc_now()))
        audit(conn, user, "device_added", "device", did, {"kind": body.kind, "legal_auth_ref": body.legal_auth_ref})
    return {"id": did, "device_key": key}


@router.put("/api/admin/devices/{device_id}")
def switch_device(device_id: str, body: Toggle, user: Dict = Depends(need(MANAGERS))):
    with write() as conn:
        must_cover(user, fetch(conn, "devices", device_id, "Device")["city"])
        conn.execute("UPDATE devices SET active = ?, snapshot_sealed = NULL, snapshot_at = NULL WHERE id = ?", (int(body.enabled), device_id))
        audit(conn, user, "device_on" if body.enabled else "device_off", "device", device_id)
    return {"id": device_id, "active": body.enabled}


@router.post("/api/admin/devices/{device_id}/key")
def new_key(device_id: str, user: Dict = Depends(need(MANAGERS))):
    """Replaces the device's key. The old one stops working at once."""
    key = "misd_" + secrets.token_urlsafe(32)
    with write() as conn:
        must_cover(user, fetch(conn, "devices", device_id, "Device")["city"])
        conn.execute("UPDATE devices SET key_hash = ? WHERE id = ?", (digest(key), device_id))
        audit(conn, user, "device_key_replaced", "device", device_id)
    return {"id": device_id, "device_key": key}


@router.get("/api/admin/devices/{device_id}/snapshot")
def snapshot(device_id: str, user: Dict = Depends(need(OPERATORS))):
    """The last still the camera sent. The time it was taken is in the X-Taken-At header."""
    with write() as conn:
        d = fetch(conn, "devices", device_id, "Device")
        must_cover(user, d["city"])
        if not d["snapshot_sealed"]:
            raise HTTPException(404, "This camera has not sent a recent picture")
        audit(conn, user, "camera_viewed", "device", device_id)
    content = unseal(d["snapshot_sealed"], f"snapshot:{device_id}")
    return Response(content, media_type=picture_type(content), headers={"X-Taken-At": d["snapshot_at"]})


def device(authorization: Optional[str] = Header(default=None)) -> Dict:
    key = (authorization or "").removeprefix("Bearer ")
    with read() as conn:
        row = conn.execute("SELECT * FROM devices WHERE key_hash = ? AND active = 1", (digest(key),)).fetchone()
    if not key or not row:
        raise HTTPException(401, "Unknown device key")
    return dict(row)


@router.get("/api/devices/me")
def device_settings(d: Dict = Depends(device)):
    with write() as conn:
        conn.execute("UPDATE devices SET last_seen_at = ? WHERE id = ?", (utc_now(), d["id"]))
    return {"id": d["id"], "kind": d["kind"], "name": d["name"], "traffic_direction": json.loads(d["traffic_direction"]) if d["traffic_direction"] else None,
            "stream_url": unseal(d["stream_sealed"], f"stream:{d['id']}").decode() if d["stream_sealed"] else None}


@router.post("/api/devices/readings", status_code=201)
def reading(body: DeviceReading, d: Dict = Depends(device)):
    if body.category_code not in MAY_RAISE[d["kind"]]:
        raise HTTPException(422, f"A {d['kind']} device cannot raise this category")
    still = None
    if body.still_base64:
        try:
            still = base64.b64decode(body.still_base64, validate=True)
        except binascii.Error:
            raise HTTPException(422, "The still is not valid base64")
        if not picture_type(still):
            raise HTTPException(422, "The still must be a JPEG, PNG or WebP picture")
    actor = {"id": d["id"], "role": "device"}
    with write() as conn:
        def make():
            c = category(conn, body.category_code)
            iid = raise_incident(conn, actor, source_type=d["kind"], source_id=d["id"], category_code=c["code"], title=f"{c['label']}: {d['name']}", city=d["city"], lat=d["lat"], lon=d["lon"],
                                 observed_cue=body.observed, score=body.score, severity=body.severity or c["default_severity"], is_test=body.is_test)
            if still:
                keep_evidence(conn, actor, iid, "still", picture_type(still), still)
            return {"incident_id": iid, "verification_status": "pending_human_verification"}
        conn.execute("UPDATE devices SET last_seen_at = ? WHERE id = ?", (utc_now(), d["id"]))
        return once(conn, d["id"], body.reading_id, body.model_dump_json(), make)


@router.post("/api/devices/snapshot", status_code=204)
async def take_snapshot(request: Request, d: Dict = Depends(device)):
    if d["kind"] != "camera":
        raise HTTPException(422, "Only a camera sends pictures")
    data = await request.body()
    if not picture_type(data):
        raise HTTPException(422, "Send a JPEG, PNG or WebP picture")
    await run_in_threadpool(_keep_snapshot, d["id"], data)


def _keep_snapshot(device_id: str, data: bytes) -> None:
    now = utc_now()
    with write() as conn:
        conn.execute("UPDATE devices SET snapshot_sealed = ?, snapshot_at = ?, last_seen_at = ? WHERE id = ?", (seal(data, f"snapshot:{device_id}"), now, now, device_id))
