"""Encryption at rest (AES-256-GCM), keyed lookups, password hashing and time-based codes."""

import base64
import hashlib
import hmac
import os
import secrets
import struct
import time
from typing import Optional

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import data_key

ROUNDS = 600_000


def seal(plain: bytes, purpose: str) -> bytes:
    nonce = os.urandom(12)
    return nonce + AESGCM(data_key()).encrypt(nonce, plain, purpose.encode())


def unseal(sealed: bytes, purpose: str) -> bytes:
    return AESGCM(data_key()).decrypt(sealed[:12], sealed[12:], purpose.encode())


def lookup(value: str, purpose: str) -> str:
    """A keyed fingerprint, so a value can be found without being stored in the clear."""
    return hmac.new(data_key(), f"{purpose}:{value}".encode(), hashlib.sha256).hexdigest()


def digest(value) -> str:
    return hashlib.sha256(value if isinstance(value, bytes) else str(value).encode()).hexdigest()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{ROUNDS}${salt.hex()}${hashlib.pbkdf2_hmac('sha256', password.encode(), salt, ROUNDS).hex()}"


_NOBODY = f"{ROUNDS}${'00' * 16}${'00' * 32}"


def verify_password(password: str, stored: Optional[str]) -> bool:
    """Takes the same time whether or not the account exists."""
    rounds, salt, expected = (stored or _NOBODY).split("$")
    got = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(rounds)).hex()
    return hmac.compare_digest(got, expected) and stored is not None


def new_code(length: int = 10) -> str:
    """A code a person can read out: no letters or digits that look alike."""
    return "".join(secrets.choice("ABCDEFGHJKMNPQRSTUVWXYZ23456789") for _ in range(length))


def totp(secret: str, step: int) -> str:
    mac = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    at = mac[-1] & 15
    return f"{(struct.unpack('>I', mac[at:at + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def totp_step(secret: str, code: str, after: int) -> Optional[int]:
    """The time step a code belongs to, or None. Steps up to `after` were already used."""
    now = int(time.time()) // 30
    for step in (now - 1, now, now + 1):
        if step > after and hmac.compare_digest(totp(secret, step), code):
            return step
    return None
