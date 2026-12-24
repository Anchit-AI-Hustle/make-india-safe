"""Integration tests verifying Drishti AI <-> Make India Safe signed webhooks, idempotency, and human verification gate."""

import hashlib
import hmac
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))


class TestDrishtiIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_dir = tempfile.TemporaryDirectory()
        os.environ["MIS_DB_PATH"] = str(Path(cls.tmp_dir.name) / "test_mis_drishti.db")
        os.environ["DRISHTI_WEBHOOK_SECRET"] = "test_shared_hmac_secret_2026"
        from app.db import init_db
        from app.main import app

        init_db()
        cls.client = TestClient(app)

        login = cls.client.post(
            "/api/auth/login",
            json={"email": "commander@make-india-safe.local", "password": os.environ.get("MIS_ADMIN_PASSWORD", "MisAdmin#2026!")},
        )
        assert login.status_code == 200, login.text
        cls.admin_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    @classmethod
    def tearDownClass(cls):
        cls.tmp_dir.cleanup()

    def _sign(self, timestamp: str, raw_body: str) -> str:
        mac = hmac.new(
            b"test_shared_hmac_secret_2026",
            f"{timestamp}.{raw_body}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return f"sha256={mac}"

    def test_01_rejects_unsigned_or_tampered_drishti_webhook(self):
        payload = json.dumps({"event_type": "event.detected", "data": {"id": "ev_bad", "event_type": "fire_plume_developing"}})
        r = self.client.post(
            "/api/webhooks/drishti",
            content=payload.encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "X-Drishti-Timestamp": "2026-12-24T21:00:00Z",
                "X-Drishti-Delivery": "whd_bad_001",
                "X-Drishti-Signature": "sha256=deadbeef",
            },
        )
        self.assertEqual(r.status_code, 401)

    def test_02_accepts_signed_webhook_deduplicates_and_blocks_auto_dispatch(self):
        ts = "2026-12-24T21:05:00Z"
        body = json.dumps(
            {
                "delivery_id": "whd_valid_001",
                "event_type": "precursor.risk",
                "api_version": "v1",
                "timestamp": ts,
                "source_service": "drishti-ai",
                "data": {
                    "id": "ev_drishti_001",
                    "event_category": "proactive_prevention",
                    "event_type": "collision_course_precursor_risk",
                    "observed_event": "Two vehicle tracks converging with TTC=6 frames",
                    "ai_interpretation": "Proactive risk assessment: potential near-miss or collision course.",
                    "confidence": 0.88,
                    "severity": "high",
                    "is_precursor_risk": True,
                    "city": "Noida",
                    "lat": 28.5701,
                    "lon": 77.3112,
                },
            },
            sort_keys=True,
            separators=(",", ":"),
        )
        sig = self._sign(ts, body)
        headers = {
            "Content-Type": "application/json",
            "X-Drishti-Timestamp": ts,
            "X-Drishti-Delivery": "whd_valid_001",
            "X-Drishti-Event": "precursor.risk",
            "X-Drishti-Signature": sig,
        }
        r1 = self.client.post("/api/webhooks/drishti", content=body.encode("utf-8"), headers=headers)
        self.assertEqual(r1.status_code, 200, r1.text)
        res1 = r1.json()
        self.assertEqual(res1["status"], "accepted_pending_human_verification")
        self.assertFalse(res1["auto_dispatched"])
        inc_id = res1["incident_id"]

        # Replay with same X-Drishti-Delivery must deduplicate
        r2 = self.client.post("/api/webhooks/drishti", content=body.encode("utf-8"), headers=headers)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.json()["status"], "duplicate_ignored")
        self.assertEqual(r2.json()["incident_id"], inc_id)

        # Attempting to dispatch before human verification must return 409 Conflict
        dsp = self.client.post(
            "/api/admin/dispatch",
            headers=self.admin_headers,
            json={"incident_id": inc_id, "unit_type": "traffic_police", "unit_callsign": "PCR-NOIDA-09"},
        )
        self.assertEqual(dsp.status_code, 409)

    def test_03_drishti_health_and_response_analytics_endpoints(self):
        h = self.client.get("/api/admin/drishti/health", headers=self.admin_headers)
        self.assertEqual(h.status_code, 200, h.text)
        self.assertFalse(h.json()["auto_dispatch_enabled"])
        self.assertGreaterEqual(h.json()["verified_webhooks_received"], 1)

        a = self.client.get("/api/admin/analytics/response-times", headers=self.admin_headers)
        self.assertEqual(a.status_code, 200, a.text)
        self.assertIn("incidents_by_category", a.json())


if __name__ == "__main__":
    unittest.main()
