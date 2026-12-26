"""Staff accounts and the audit record."""

import json
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import AUDIT_READERS, COMMANDER, MANAGERS, need
from ..config import ALL_AREAS
from ..crypto import hash_password, new_code
from ..db import audit, read, verify_audit, write
from ..records import fetch, rows
from ..schemas import StaffCreate, StaffUpdate
from .auth import _add_user

router = APIRouter(prefix="/api/admin", tags=["staff"])
ABOVE_STATE = {COMMANDER, "state_admin", "auditor"}


def _view(u) -> Dict:
    return {"id": u["id"], "email": u["login"], "full_name": u["full_name"], "role": u["role"], "areas": json.loads(u["areas"]), "active": bool(u["active"]),
            "two_step": bool(u["totp_on"]), "must_change_password": bool(u["must_change_password"]), "created_at": u["created_at"]}


def _within(actor: Dict, role: str, areas) -> bool:
    """A state administrator manages field staff inside their own areas only."""
    if actor["role"] == COMMANDER:
        return True
    mine = {a.lower() for a in actor["areas"]}
    return role not in ABOVE_STATE and (ALL_AREAS.lower() in mine or {a.lower() for a in areas} <= mine)


@router.get("/staff")
def list_staff(user: Dict = Depends(need(MANAGERS))):
    with read() as conn:
        found = [_view(u) for u in conn.execute("SELECT * FROM users WHERE role != 'citizen' ORDER BY full_name")]
    return {"staff": [s for s in found if s["id"] == user["id"] or _within(user, s["role"], s["areas"])]}


@router.post("/staff", status_code=201)
def add_staff(body: StaffCreate, user: Dict = Depends(need(MANAGERS))):
    if not _within(user, body.role, body.areas):
        raise HTTPException(403, "You can only add field staff inside your own areas")
    temporary = new_code(16)
    hashed = hash_password(temporary)
    with write() as conn:
        made = _add_user(conn, login=body.email, full_name=body.full_name, password_hash=hashed, role=body.role, areas=json.dumps(body.areas),
                         must_change_password=1, created_by=user["id"])
        audit(conn, user, "staff_added", "user", made["id"], {"role": body.role, "areas": body.areas})
    return {**_view(made), "temporary_password": temporary}


@router.put("/staff/{user_id}")
def change_staff(user_id: str, body: StaffUpdate, user: Dict = Depends(need(MANAGERS))):
    temporary = new_code(16) if body.reset_password else None
    hashed = hash_password(temporary) if temporary else None
    with write() as conn:
        them = fetch(conn, "users", user_id, "Staff member")
        role, areas = body.role or them["role"], body.areas or json.loads(them["areas"])
        if them["role"] == "citizen":
            raise HTTPException(404, "Staff member not found")
        if user_id == user["id"]:
            raise HTTPException(409, "Ask another administrator to change your account")
        if not _within(user, them["role"], json.loads(them["areas"])) or not _within(user, role, areas):
            raise HTTPException(403, "You can only manage field staff inside your own areas")
        active = them["active"] if body.active is None else int(body.active)
        if them["role"] == COMMANDER and them["active"] and (not active or role != COMMANDER):
            if conn.execute("SELECT COUNT(*) FROM users WHERE role = ? AND active = 1", (COMMANDER,)).fetchone()[0] < 2:
                raise HTTPException(409, "At least one commander must stay active")
        conn.execute("UPDATE users SET role = ?, areas = ?, active = ? WHERE id = ?", (role, json.dumps(areas), active, user_id))
        if temporary:
            conn.execute("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?", (hashed, user_id))
        if body.reset_two_step:
            conn.execute("UPDATE users SET totp_on = 0, totp_sealed = NULL, totp_last_step = 0 WHERE id = ?", (user_id,))
        if temporary or not active or body.reset_two_step:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        audit(conn, user, "staff_changed", "user", user_id, {"role": role, "areas": areas, "active": bool(active), "password_reset": bool(temporary), "two_step_reset": body.reset_two_step})
        view = _view(fetch(conn, "users", user_id, "Staff member"))
    return {**view, "temporary_password": temporary}


@router.get("/audit")
def audit_log(before: int = Query(default=2**62), limit: int = Query(default=100, ge=1, le=500), user: Dict = Depends(need(AUDIT_READERS))):
    with read() as conn:
        return {"audit_logs": rows(conn.execute("SELECT * FROM audit WHERE seq < ? ORDER BY seq DESC LIMIT ?", (before, limit)))}


@router.get("/audit/verify")
def check_audit(user: Dict = Depends(need(AUDIT_READERS))):
    with read() as conn:
        return verify_audit(conn)
