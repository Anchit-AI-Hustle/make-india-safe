"""Sign-up, sign-in and account security."""

import base64
import hmac
import json
import os
import re
import secrets
import sqlite3
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from ..auth import COMMANDER, STAFF, client_ip, open_session, signed_in
from ..config import ALL_AREAS
from ..crypto import digest, hash_password, lookup, seal, totp_step, unseal, verify_password
from ..db import ahead, audit, new_id, read, utc_now, write
from ..schemas import Login, Otp, PasswordChange, PasswordOnly, PhoneLogin, PhoneSignup, Setup

router = APIRouter(prefix="/api/auth", tags=["sign-in"])

WRONG = "The sign-in details are not correct"
PER_ACCOUNT_AND_ADDRESS, PER_ACCOUNT, PER_ADDRESS = 5, 30, 60  # failures in 15 minutes


def _view(user) -> Dict[str, Any]:
    areas = user["areas"] if isinstance(user["areas"], list) else json.loads(user["areas"])
    return {
        "id": user["id"], "full_name": user["full_name"], "role": user["role"], "areas": areas, "city": user["city"], "language": user["language"],
        "two_step": bool(user["totp_on"]), "must_change_password": bool(user["must_change_password"]),
        "email": user["login"] if user["role"] in STAFF else None,
    }


def _keys(login: str, ip: str):
    who = digest(login)
    return [(f"both:{who}:{ip}", PER_ACCOUNT_AND_ADDRESS), (f"who:{who}", PER_ACCOUNT), (f"ip:{ip}", PER_ADDRESS)]


def _refuse_if_guessing(login: str, ip: str) -> None:
    since = ahead(minutes=-15)
    with read() as conn:
        for key, limit in _keys(login, ip):
            if conn.execute("SELECT COUNT(*) FROM sign_in_failures WHERE key = ? AND at > ?", (key, since)).fetchone()[0] >= limit:
                raise HTTPException(429, "Too many attempts. Wait 15 minutes and try again.")


def _failed(login: str, ip: str) -> None:
    with write() as conn:
        conn.executemany("INSERT INTO sign_in_failures VALUES (?,?)", [(k, utc_now()) for k, _ in _keys(login, ip)])


def _sign_in(login: str, secret: str, otp: Optional[str], ip: str) -> Dict[str, Any]:
    _refuse_if_guessing(login, ip)
    with read() as conn:
        user = conn.execute("SELECT * FROM users WHERE login = ?", (login,)).fetchone()
    if not verify_password(secret, user["password_hash"] if user else None) or not user["active"]:
        _failed(login, ip)
        raise HTTPException(401, WRONG)
    if user["totp_on"] and not otp:
        raise HTTPException(401, "Enter the code from your authenticator app", headers={"X-Two-Step": "required"})
    bad_code = False
    with write() as conn:
        if user["totp_on"]:
            fresh = conn.execute("SELECT totp_sealed, totp_last_step FROM users WHERE id = ?", (user["id"],)).fetchone()
            step = totp_step(unseal(fresh["totp_sealed"], "totp").decode(), otp, fresh["totp_last_step"])
            bad_code = step is None
            if not bad_code:
                conn.execute("UPDATE users SET totp_last_step = ? WHERE id = ?", (step, user["id"]))
        if not bad_code:
            conn.execute("DELETE FROM sign_in_failures WHERE key IN (?,?)", [k for k, _ in _keys(login, ip)[:2]])
            token = open_session(conn, user)
            audit(conn, user, "signed_in", "user", user["id"])
    if bad_code:
        _failed(login, ip)
        raise HTTPException(401, WRONG)
    return {"access_token": token, "token_type": "bearer", "user": _view(user)}


def _phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise HTTPException(422, "Enter a valid 10-digit Indian mobile number")
    return digits


def _add_user(conn, **values) -> sqlite3.Row:
    uid = new_id("usr")
    values = {"id": uid, "created_at": utc_now(), **values}
    try:
        conn.execute(f"INSERT INTO users ({','.join(values)}) VALUES ({','.join('?' * len(values))})", tuple(values.values()))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "An account with these details already exists")
    return conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()


def _setup_done(conn) -> bool:
    return conn.execute("SELECT COUNT(*) FROM users WHERE role = ?", (COMMANDER,)).fetchone()[0] > 0


@router.get("/setup")
def setup_state():
    with read() as conn:
        return {"needed": not _setup_done(conn)}


@router.post("/setup", status_code=201)
def set_up(body: Setup, request: Request):
    """Creates the first commander, once, with the one-time code the installer put in MIS_SETUP_CODE."""
    expected, ip = os.environ.get("MIS_SETUP_CODE", ""), client_ip(request)
    if len(expected) < 16:
        raise HTTPException(503, "Set MIS_SETUP_CODE (at least 16 characters) on the server first")
    _refuse_if_guessing("setup", ip)
    if not hmac.compare_digest(body.code.encode(), expected.encode()):
        _failed("setup", ip)
        raise HTTPException(401, "The setup code is not correct")
    hashed = hash_password(body.password)
    with write() as conn:
        if _setup_done(conn):
            raise HTTPException(409, "Setup has already been completed")
        user = _add_user(conn, login=body.email, full_name=body.full_name, password_hash=hashed, role=COMMANDER, areas=json.dumps([ALL_AREAS]))
        audit(conn, user, "first_commander_created", "user", user["id"])
        return {"access_token": open_session(conn, user), "token_type": "bearer", "user": _view(user)}


@router.post("/phone-signup", status_code=201)
def phone_signup(body: PhoneSignup):
    """Always creates a citizen. The number is not checked by SMS, so nothing personal is ever matched to it."""
    phone = _phone(body.phone)
    hashed = hash_password(body.pin)
    with write() as conn:
        user = _add_user(conn, login=lookup(phone, "phone"), phone_sealed=seal(phone.encode(), "phone"), full_name=body.full_name, password_hash=hashed,
                         role="citizen", city=body.city, language=body.language, consented_at=utc_now())
        audit(conn, user, "citizen_signed_up", "user", user["id"])
        return {"access_token": open_session(conn, user), "token_type": "bearer", "user": _view(user)}


@router.post("/phone-login")
def phone_login(body: PhoneLogin, request: Request):
    return _sign_in(lookup(_phone(body.phone), "phone"), body.pin, None, client_ip(request))


@router.post("/login")
def login(body: Login, request: Request):
    return _sign_in(body.email, body.password, body.otp, client_ip(request))


@router.get("/me")
def me(user: Dict = Depends(signed_in)):
    return _view(user)


@router.post("/logout")
def logout(everywhere: bool = False, user: Dict = Depends(signed_in)):
    with write() as conn:
        if everywhere:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        else:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (user["token_hash"],))
        audit(conn, user, "signed_out", "user", user["id"], {"everywhere": everywhere})
    return {"signed_out": True}


def _confirm(user: Dict, password: str, request: Request) -> None:
    ip = client_ip(request)
    _refuse_if_guessing(user["login"], ip)
    if not verify_password(password, user["password_hash"]):
        _failed(user["login"], ip)
        raise HTTPException(403, "The current password is not correct")


@router.post("/password")
def change_password(body: PasswordChange, request: Request, user: Dict = Depends(signed_in)):
    if user["role"] not in STAFF:
        raise HTTPException(403, "This is for staff accounts")
    _confirm(user, body.current, request)
    if body.new == body.current:
        raise HTTPException(422, "Choose a different password")
    hashed = hash_password(body.new)
    with write() as conn:
        conn.execute("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", (hashed, user["id"]))
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user["id"], user["token_hash"]))
        audit(conn, user, "password_changed", "user", user["id"])
    return {"changed": True}


@router.post("/two-step/start")
def two_step_start(body: PasswordOnly, request: Request, user: Dict = Depends(signed_in)):
    if user["role"] not in STAFF:
        raise HTTPException(403, "This is for staff accounts")
    _confirm(user, body.password, request)
    if user["totp_on"]:
        raise HTTPException(409, "Two-step sign-in is already on")
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    with write() as conn:
        conn.execute("UPDATE users SET totp_sealed = ? WHERE id = ?", (seal(secret.encode(), "totp"), user["id"]))
    return {"secret": secret, "uri": f"otpauth://totp/Make%20India%20Safe:{user['login']}?secret={secret}&issuer=Make%20India%20Safe"}


@router.post("/two-step/confirm")
def two_step_confirm(body: Otp, request: Request, user: Dict = Depends(signed_in)):
    if user["totp_on"] or not user["totp_sealed"]:
        raise HTTPException(409, "Start two-step sign-in first")
    ip = client_ip(request)
    _refuse_if_guessing(user["login"], ip)
    step = totp_step(unseal(user["totp_sealed"], "totp").decode(), body.code, 0)
    if step is None:
        _failed(user["login"], ip)
        raise HTTPException(422, "That code is not correct")
    with write() as conn:
        conn.execute("UPDATE users SET totp_on = 1, totp_last_step = ? WHERE id = ?", (step, user["id"]))
        audit(conn, user, "two_step_on", "user", user["id"])
    return {"two_step": True}
