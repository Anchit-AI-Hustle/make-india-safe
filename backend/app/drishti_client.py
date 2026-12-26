"""Optional link to a separate Drishti AI service. It stays off until its secrets are set on the server."""

import hashlib
import hmac
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx


def settings() -> Optional[Dict[str, str]]:
    url, key = os.environ.get("DRISHTI_API_BASE_URL", "").rstrip("/"), os.environ.get("DRISHTI_API_KEY", "")
    return {"url": url, "key": key} if url and key else None


def webhook_secret() -> Optional[str]:
    secret = os.environ.get("DRISHTI_WEBHOOK_SECRET", "")
    return secret if len(secret) >= 16 else None


def signature_ok(secret: str, timestamp: str, body: bytes, signature: str) -> bool:
    expected = "sha256=" + hmac.new(secret.encode(), timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), signature.strip().encode())


def _iso(text: str) -> float:
    at = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).timestamp()


def recent(timestamp: str, within: float = 300) -> bool:
    """Accepts an ISO time or seconds since 1970, no more than five minutes away from now."""
    try:
        at = float(timestamp) if timestamp.replace(".", "", 1).isdigit() else _iso(timestamp)
    except ValueError:
        return False
    return abs(time.time() - at) <= within


def health() -> Dict[str, Any]:
    s = settings()
    if not s:
        return {"configured": False, "connected": False}
    try:
        r = httpx.get(f"{s['url']}/api/v1/health", timeout=3, headers={"X-Drishti-API-Version": "v1"})
        return {"configured": True, "connected": r.status_code == 200}
    except httpx.HTTPError:
        return {"configured": True, "connected": False}


def analyse_synthetic(scenario: str, condition: str, city: str) -> Dict[str, Any]:
    s = settings()
    r = httpx.post(f"{s['url']}/api/v1/analyze/video/synthetic", timeout=20,
                   json={"scenario": scenario, "condition": condition, "num_frames": 6, "city": city, "dispatch_webhooks": False},
                   headers={"X-Drishti-API-Key": s["key"], "X-Drishti-API-Version": "v1", "Idempotency-Key": f"mis-{uuid.uuid4().hex}"})
    r.raise_for_status()
    return r.json()
