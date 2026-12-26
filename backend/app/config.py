"""Settings. Every secret comes from the environment; none has a usable default."""

import base64
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ALL_AREAS = "IN-ALL"

STAFF_SESSION_HOURS = 8
CITIZEN_SESSION_DAYS = 30
EVIDENCE_DAYS = 180
REPORT_DAYS = 90
MAX_BODY = 1_000_000
MAX_PICTURE = 8_000_000
MAX_VIDEO = 60_000_000


def production() -> bool:
    return os.environ.get("MIS_ENV", "development") == "production"


def db_path() -> Path:
    return Path(os.environ.get("MIS_DB_PATH") or BASE_DIR / "data" / "make_india_safe.db")


def data_key() -> bytes:
    """The 32-byte key that encrypts evidence, stream addresses, phone numbers and sign-in secrets."""
    given = os.environ.get("MIS_DATA_KEY")
    if given:
        key = base64.b64decode(given)
        if len(key) != 32:
            raise RuntimeError("MIS_DATA_KEY must be 32 bytes in base64")
        return key
    if production():
        raise RuntimeError("MIS_DATA_KEY is required when MIS_ENV is production")
    path = db_path().with_suffix(".key")
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(secrets.token_bytes(32))
    return path.read_bytes()


def trusted_proxies() -> int:
    """How many proxies in front of the app add to X-Forwarded-For. 0 means the header is ignored."""
    return int(os.environ.get("MIS_TRUSTED_PROXIES", "0"))
