"""Copies of fines and cases that were already issued in the official systems.

This program issues nothing. Staff copy the official reference here and hand the recipient a
one-time claim code, so that only the recipient sees the notice.
"""

import sqlite3
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from ..auth import CASE_ROLES, FINE_ROLES, in_area, must_cover, need
from ..crypto import digest, new_code
from ..db import audit, new_id, read, utc_now, write
from ..records import fetch, rows
from ..schemas import NoticeCreate, NoticeStatus

router = APIRouter(prefix="/api/admin", tags=["notices"])


def _list(kind: str, user: Dict):
    area, names = in_area(user)
    with read() as conn:
        found = rows(conn.execute(f"SELECT * FROM notices WHERE kind = ? AND {area} ORDER BY created_at DESC LIMIT 200", (kind, *names)))
    for n in found:
        n["claimed"] = n.pop("claimed_by") is not None
        n.pop("claim_hash")
    return found


def _record(kind: str, body: NoticeCreate, user: Dict):
    if (kind == "fine") != (body.amount_inr is not None):
        raise HTTPException(422, "A fine needs an amount, and a case has none")
    nid, now, code = new_id(kind), utc_now(), new_code(16)
    with write() as conn:
        incident = fetch(conn, "incidents", body.incident_id, "Incident")
        must_cover(user, incident["city"])
        if incident["verification_status"] != "verified" or incident["is_test"]:
            raise HTTPException(409, "The incident must be real and verified by a person first")
        try:
            conn.execute("INSERT INTO notices (id, kind, incident_id, official_ref, title, legal_sections, office, amount_inr, city, claim_hash, recorded_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                         (nid, kind, body.incident_id, body.official_ref, body.title, body.legal_sections, body.office, body.amount_inr, incident["city"], digest(code), user["id"], now, now))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "This official reference is already recorded")
        audit(conn, user, f"{kind}_recorded", "notice", nid, {"incident_id": body.incident_id})
    return {"id": nid, "official_ref": body.official_ref, "status": "recorded", "claim_code": code}


def _move(kind: str, notice_id: str, body: NoticeStatus, user: Dict):
    with write() as conn:
        n = fetch(conn, "notices", notice_id, "Notice")
        if n["kind"] != kind:
            raise HTTPException(404, "Notice not found")
        must_cover(user, n["city"])
        conn.execute("UPDATE notices SET status = ?, updated_at = ? WHERE id = ?", (body.status, utc_now(), notice_id))
        audit(conn, user, f"{kind}_{body.status}", "notice", notice_id)
    return {"id": notice_id, "status": body.status}


@router.get("/fines")
def fines(user: Dict = Depends(need(FINE_ROLES | {"auditor"}))):
    return {"fines": _list("fine", user)}


@router.post("/fines", status_code=201)
def record_fine(body: NoticeCreate, user: Dict = Depends(need(FINE_ROLES))):
    return _record("fine", body, user)


@router.put("/fines/{notice_id}")
def move_fine(notice_id: str, body: NoticeStatus, user: Dict = Depends(need(FINE_ROLES))):
    return _move("fine", notice_id, body, user)


@router.get("/cases")
def cases(user: Dict = Depends(need(CASE_ROLES | {"auditor"}))):
    return {"cases": _list("case", user)}


@router.post("/cases", status_code=201)
def record_case(body: NoticeCreate, user: Dict = Depends(need(CASE_ROLES))):
    return _record("case", body, user)


@router.put("/cases/{notice_id}")
def move_case(notice_id: str, body: NoticeStatus, user: Dict = Depends(need(CASE_ROLES))):
    return _move("case", notice_id, body, user)
