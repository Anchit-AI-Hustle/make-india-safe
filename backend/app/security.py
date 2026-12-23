"""Security utilities: SHA-256 evidence hashing and public-visibility lock enforcement."""

import hashlib
import json
from typing import Any, Dict

# These layer keys can NEVER be enabled for public citizen apps.
HARD_LOCKED_PRIVATE_LAYERS = {
    "raw_cctv",
    "tactical_ops",
    "suspect_ids",
    "unverified_sensors",
}


def compute_sha256(payload: Any) -> str:
    if isinstance(payload, bytes):
        raw = payload
    elif isinstance(payload, str):
        raw = payload.encode("utf-8")
    else:
        raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def sanitize_incident_for_public(row: Dict[str, Any]) -> Dict[str, Any]:
    """Strip internal sensor cues, raw evidence, AI scores, and operator metadata."""
    return {
        "id": row["id"],
        "category_code": row["category_code"],
        "title": row["title"],
        "city": row["city"],
        "lat": row["lat"],
        "lon": row["lon"],
        "severity": row["severity"],
        "status": row["status"],
        "verified_at": row["verified_at"],
    }
