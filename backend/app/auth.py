"""Sessions, roles and areas. The database is asked on every request, so removing access takes effect at once."""

import json
import secrets
import sqlite3
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import ALL_AREAS, CITIZEN_SESSION_DAYS, STAFF_SESSION_HOURS, trusted_proxies
from .crypto import digest
from .db import ahead, read, utc_now

bearer = HTTPBearer(auto_error=False)

COMMANDER = "national_commander"
MANAGERS = {COMMANDER, "state_admin"}
FIELD = {"traffic_ops", "police_ops", "fire_ems", "border_customs", "civil_defense"}
OPERATORS = MANAGERS | FIELD
STAFF = OPERATORS | {"auditor"}
PUBLISHERS = MANAGERS | {"civil_defense"}
FINE_ROLES = MANAGERS | {"traffic_ops", "police_ops"}
CASE_ROLES = MANAGERS | {"police_ops"}
AUDIT_READERS = {COMMANDER, "auditor"}


def client_ip(request: Request) -> str:
    hops = trusted_proxies()
    seen = [x.strip() for x in request.headers.get("x-forwarded-for", "").split(",") if x.strip()]
    if hops and len(seen) >= hops:
        return seen[-hops]
    return request.client.host if request.client else "unknown"


def open_session(conn: sqlite3.Connection, user: sqlite3.Row) -> str:
    token = secrets.token_urlsafe(32)
    ends = ahead(days=CITIZEN_SESSION_DAYS) if user["role"] == "citizen" else ahead(hours=STAFF_SESSION_HOURS)
    conn.execute("INSERT INTO sessions VALUES (?,?,?,?)", (digest(token), user["id"], utc_now(), ends))
    return token


def _user_for(token: str) -> Optional[Dict[str, Any]]:
    with read() as conn:
        row = conn.execute(
            "SELECT u.*, s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1",
            (digest(token), utc_now()),
        ).fetchone()
    if not row:
        return None
    user = dict(row)
    user["areas"] = json.loads(user["areas"])
    return user


def signed_in(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> Dict[str, Any]:
    user = _user_for(cred.credentials) if cred else None
    if not user:
        raise HTTPException(401, "Please sign in")
    return user


def maybe_signed_in(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> Optional[Dict[str, Any]]:
    return _user_for(cred.credentials) if cred else None


def need(roles):
    allowed = set(roles)

    def check(user: Dict[str, Any] = Depends(signed_in)) -> Dict[str, Any]:
        if user["role"] not in allowed:
            raise HTTPException(403, "Your role does not allow this")
        if user["must_change_password"]:
            raise HTTPException(403, "Change your temporary password first")
        return user

    return check


def covers(user: Dict[str, Any], city: str) -> bool:
    """Whether a staff member covers a city. A record with no city is shown to all staff, so nothing is missed."""
    return ALL_AREAS in user["areas"] or not city or city.strip().lower() in {a.lower() for a in user["areas"]}


def in_area(user: Dict[str, Any], column: str = "city"):
    """The same rule as `covers`, as an SQL condition and its values."""
    if ALL_AREAS in user["areas"]:
        return "1=1", []
    names = [a.lower() for a in user["areas"]]
    return f"({column} = '' OR lower({column}) IN ({','.join('?' * len(names)) or 'NULL'}))", names


def must_cover(user: Dict[str, Any], city: str) -> None:
    if not covers(user, city):
        raise HTTPException(403, "This city is outside the areas you cover")
