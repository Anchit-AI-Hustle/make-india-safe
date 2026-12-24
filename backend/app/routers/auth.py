"""Auth routes for Make India Safe."""

import re
import time
import uuid
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, status

from ..auth import create_access_token, get_current_user, hash_password, verify_password
from ..db import append_audit, get_connection, utc_now
from ..schemas import LoginRequest, PhonePinLoginRequest, PhonePinSignupRequest, RegisterCitizenRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Simple in-memory brute-force protection for 4-digit PIN attempts (5 failures -> 60s cooldown)
_FAILED_PIN_ATTEMPTS: Dict[str, List[float]] = {}
_PIN_MAX_ATTEMPTS = 5
_PIN_WINDOW_SEC = 60.0


def _check_pin_rate_limit(phone: str) -> None:
    now = time.time()
    recent = [t for t in _FAILED_PIN_ATTEMPTS.get(phone, []) if now - t < _PIN_WINDOW_SEC]
    _FAILED_PIN_ATTEMPTS[phone] = recent
    if len(recent) >= _PIN_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect PIN attempts. Please wait 60 seconds and try again.",
        )


def _record_pin_failure(phone: str) -> None:
    _FAILED_PIN_ATTEMPTS.setdefault(phone, []).append(time.time())


def _clear_pin_failures(phone: str) -> None:
    _FAILED_PIN_ATTEMPTS.pop(phone, None)


def _normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid 10-digit mobile number",
        )
    return digits


@router.post("/phone-signup", status_code=201)
def phone_signup(body: PhonePinSignupRequest):
    phone = _normalize_phone(body.phone)
    synth_email = f"phone_{phone}@phone.local"
    conn = get_connection()
    try:
        existing = conn.execute("SELECT id FROM users WHERE lower(email) = lower(?)", (synth_email,)).fetchone()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="This mobile number is already registered. Please sign in with your 4-digit PIN.",
            )
        uid = f"usr_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        full_name = body.full_name.strip() or f"User {phone[-4:]}"
        conn.execute(
            """
            INSERT INTO users (id, email, full_name, password_hash, role, jurisdiction, language, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (uid, synth_email, full_name, hash_password(body.pin), body.role, body.jurisdiction, body.language, now),
        )
        append_audit(conn, uid, body.role, "phone_signup", "user", uid, {"phone_last4": phone[-4:], "role": body.role})
        conn.commit()
        token = create_access_token(uid, synth_email, body.role, body.jurisdiction)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": uid,
                "phone": phone,
                "email": synth_email,
                "full_name": full_name,
                "role": body.role,
                "jurisdiction": body.jurisdiction,
                "language": body.language,
            },
        }
    finally:
        conn.close()


@router.post("/phone-login")
def phone_login(body: PhonePinLoginRequest):
    phone = _normalize_phone(body.phone)
    _check_pin_rate_limit(phone)
    synth_email = f"phone_{phone}@phone.local"
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, email, full_name, password_hash, role, jurisdiction, language, location_radius_km, alerts_enabled FROM users WHERE lower(email) = lower(?)",
            (synth_email,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="USER_NOT_FOUND")
        if not verify_password(body.pin, row["password_hash"]):
            _record_pin_failure(phone)
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect 4-digit PIN for this mobile number.")
        _clear_pin_failures(phone)
        token = create_access_token(row["id"], row["email"], row["role"], row["jurisdiction"])
        append_audit(conn, row["id"], row["role"], "phone_login", "user", row["id"], {"phone_last4": phone[-4:]})
        conn.commit()
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": row["id"],
                "phone": phone,
                "email": row["email"],
                "full_name": row["full_name"],
                "role": row["role"],
                "jurisdiction": row["jurisdiction"],
                "language": row["language"],
                "location_radius_km": row["location_radius_km"],
                "alerts_enabled": bool(row["alerts_enabled"]),
            },
        }
    finally:
        conn.close()


@router.post("/login")
def login(body: LoginRequest):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, email, full_name, password_hash, role, jurisdiction, language, location_radius_km, alerts_enabled FROM users WHERE lower(email) = lower(?)",
            (body.email.strip(),),
        ).fetchone()
        if not row or not verify_password(body.password, row["password_hash"]):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
        token = create_access_token(row["id"], row["email"], row["role"], row["jurisdiction"])
        append_audit(conn, row["id"], row["role"], "login", "user", row["id"], {"email": row["email"]})
        conn.commit()
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": row["id"],
                "email": row["email"],
                "full_name": row["full_name"],
                "role": row["role"],
                "jurisdiction": row["jurisdiction"],
                "language": row["language"],
                "location_radius_km": row["location_radius_km"],
                "alerts_enabled": bool(row["alerts_enabled"]),
            },
        }
    finally:
        conn.close()


@router.post("/register-citizen", status_code=201)
def register_citizen(body: RegisterCitizenRequest):
    conn = get_connection()
    try:
        existing = conn.execute("SELECT id FROM users WHERE lower(email) = lower(?)", (body.email.strip(),)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Account with this email already exists")
        uid = f"usr_{uuid.uuid4().hex[:10]}"
        now = utc_now()
        conn.execute(
            """
            INSERT INTO users (id, email, full_name, password_hash, role, jurisdiction, language, created_at)
            VALUES (?, ?, ?, ?, 'citizen', ?, ?, ?)
            """,
            (uid, body.email.strip().lower(), body.full_name.strip(), hash_password(body.password), body.jurisdiction, body.language, now),
        )
        append_audit(conn, uid, "citizen", "register_citizen", "user", uid, {"jurisdiction": body.jurisdiction})
        conn.commit()
        token = create_access_token(uid, body.email.strip().lower(), "citizen", body.jurisdiction)
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": uid,
                "email": body.email.strip().lower(),
                "full_name": body.full_name.strip(),
                "role": "citizen",
                "jurisdiction": body.jurisdiction,
                "language": body.language,
            },
        }
    finally:
        conn.close()


@router.get("/me")
def me(user=Depends(get_current_user)):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT id, email, full_name, role, jurisdiction, language, location_radius_km, alerts_enabled FROM users WHERE id = ?",
            (user["sub"],),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="User not found")
        return {
            "id": row["id"],
            "email": row["email"],
            "full_name": row["full_name"],
            "role": row["role"],
            "jurisdiction": row["jurisdiction"],
            "language": row["language"],
            "location_radius_km": row["location_radius_km"],
            "alerts_enabled": bool(row["alerts_enabled"]),
        }
    finally:
        conn.close()
