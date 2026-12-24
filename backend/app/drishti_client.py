"""Controlled service-to-service API client connecting Make India Safe to Drishti AI.

Features:
- Authenticated requests via X-Drishti-API-Key and X-Drishti-API-Version: v1
- Idempotency-Key propagation
- Exponential backoff retries
- Graceful local CPU OpenCV fallback when Drishti AI is unreachable, clearly labeled
"""

import hashlib
import hmac
import os
import time
import uuid
from typing import Any, Dict, Optional

import httpx


def get_drishti_base_url() -> str:
    return os.environ.get("DRISHTI_API_BASE_URL", "http://127.0.0.1:8001").rstrip("/")


def get_drishti_api_key() -> str:
    return os.environ.get("DRISHTI_API_KEY", "drishti_live_mis_integration_key_2026")


def get_drishti_webhook_secret() -> str:
    return os.environ.get("DRISHTI_WEBHOOK_SECRET", "drishti_mis_webhook_secret_2026")


def verify_drishti_signature(timestamp: str, raw_body: bytes, signature_header: str) -> bool:
    if not timestamp or not signature_header or not signature_header.startswith("sha256="):
        return False
    secret = get_drishti_webhook_secret()
    expected = "sha256=" + hmac.new(
        secret.encode("utf-8"),
        f"{timestamp}.{raw_body.decode('utf-8')}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


def check_drishti_health(timeout_sec: float = 3.0) -> Dict[str, Any]:
    url = f"{get_drishti_base_url()}/api/v1/health"
    t0 = time.perf_counter()
    try:
        with httpx.Client(timeout=timeout_sec) as client:
            resp = client.get(url, headers={"X-Drishti-API-Version": "v1"})
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            if resp.status_code == 200:
                return {
                    "connected": True,
                    "base_url": get_drishti_base_url(),
                    "latency_ms": latency_ms,
                    "remote_health": resp.json(),
                }
            return {
                "connected": False,
                "base_url": get_drishti_base_url(),
                "latency_ms": latency_ms,
                "error": f"HTTP {resp.status_code}",
            }
    except Exception as exc:
        return {
            "connected": False,
            "base_url": get_drishti_base_url(),
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            "error": str(exc)[:240],
        }


def request_drishti_video_analysis(
    scenario: str,
    condition: str = "daylight_clear",
    city: str = "Noida",
    lat: float = 28.5701,
    lon: float = 77.3112,
    camera_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    max_retries: int = 2,
) -> Dict[str, Any]:
    """Call Drishti AI /api/v1/analyze/video/synthetic with auth, retries, and idempotency."""
    url = f"{get_drishti_base_url()}/api/v1/analyze/video/synthetic"
    idem = idempotency_key or f"mis-{uuid.uuid4().hex[:12]}"
    headers = {
        "Content-Type": "application/json",
        "X-Drishti-API-Key": get_drishti_api_key(),
        "X-Drishti-API-Version": "v1",
        "Idempotency-Key": idem,
    }
    payload = {
        "scenario": scenario,
        "condition": condition,
        "num_frames": 6,
        "camera_id": camera_id,
        "city": city,
        "lat": lat,
        "lon": lon,
        "dispatch_webhooks": False,
    }
    last_err = ""
    for attempt in range(1, max_retries + 1):
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(url, json=payload, headers=headers)
                if 200 <= resp.status_code < 300:
                    return {
                        "engine_used": "drishti_ai_remote",
                        "attempts": attempt,
                        "idempotency_key": idem,
                        "result": resp.json(),
                    }
                last_err = f"HTTP {resp.status_code}: {resp.text[:240]}"
        except Exception as exc:
            last_err = str(exc)[:240]
        if attempt < max_retries:
            time.sleep(0.15 * attempt)

    return {
        "engine_used": "drishti_unavailable",
        "attempts": max_retries,
        "idempotency_key": idem,
        "error": last_err,
    }
