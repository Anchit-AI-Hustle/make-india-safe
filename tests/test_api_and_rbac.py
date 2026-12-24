"""Automated API, RBAC, mandatory human verification, and public-lock tests for Make India Safe."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

_TMP = tempfile.TemporaryDirectory()
os.environ["MIS_DB_PATH"] = os.path.join(_TMP.name, "test_mis.db")

from fastapi.testclient import TestClient
from app.db import init_db
from app.main import app


class TestMakeIndiaSafe(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    def _login(self, email: str, password: str) -> str:
        res = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()["access_token"]

    def test_health(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["adapter_status"], "awaiting_authorized_credentials")

    def test_rbac_blocks_citizen_from_admin(self):
        cit_token = self._login("citizen@make-india-safe.local", "MisCitizen#2026!")
        res = self.client.get("/api/admin/overview", headers={"Authorization": f"Bearer {cit_token}"})
        self.assertEqual(res.status_code, 403)

    def test_mandatory_human_verification_before_dispatch(self):
        cmd_token = self._login("commander@make-india-safe.local", "MisAdmin#2026!")
        headers = {"Authorization": f"Bearer {cmd_token}"}

        inc = self.client.post(
            "/api/admin/incidents",
            headers=headers,
            json={
                "source_type": "camera_cv",
                "category_code": "road_crash",
                "title": "Synthetic test collision cue",
                "city": "Noida",
                "lat": 28.589,
                "lon": 77.317,
                "observed_sensor_cue": "Rapid deceleration cue in synthetic clip",
                "ai_triage_score": 0.84,
                "severity": "high",
                "evidence_summary": "Synthetic benchmark packet",
            },
        )
        self.assertEqual(inc.status_code, 201, inc.text)
        iid = inc.json()["id"]
        self.assertEqual(len(inc.json()["evidence_sha256"]), 64)

        # Unverified dispatch MUST return 409 Conflict
        blocked = self.client.post(
            "/api/admin/dispatch",
            headers=headers,
            json={"incident_id": iid, "unit_type": "ambulance", "unit_callsign": "EMS-01"},
        )
        self.assertEqual(blocked.status_code, 409)

        # Citizen map MUST NOT expose unverified incident
        cmap = self.client.get("/api/citizen/map").json()
        self.assertFalse(any(x["id"] == iid for x in cmap["verified_public_incidents"]))
        self.assertFalse(cmap["raw_cctv_exposed"])

        # Human verifies and approves for public view
        ver = self.client.post(
            f"/api/admin/incidents/{iid}/verify",
            headers=headers,
            json={"decision": "verify", "note": "Confirmed by operator", "approve_public": True},
        )
        self.assertEqual(ver.status_code, 200)

        # Dispatch now succeeds
        dsp = self.client.post(
            "/api/admin/dispatch",
            headers=headers,
            json={"incident_id": iid, "unit_type": "ambulance", "unit_callsign": "EMS-01"},
        )
        self.assertEqual(dsp.status_code, 201)

        # Sanitized public incident now visible WITHOUT internal cue or AI score
        cmap2 = self.client.get("/api/citizen/map").json()
        found = [x for x in cmap2["verified_public_incidents"] if x["id"] == iid]
        self.assertEqual(len(found), 1)
        self.assertNotIn("observed_sensor_cue", found[0])
        self.assertNotIn("ai_triage_score", found[0])

    def test_hard_locked_private_layers_cannot_be_exposed(self):
        cmd_token = self._login("commander@make-india-safe.local", "MisAdmin#2026!")
        headers = {"Authorization": f"Bearer {cmd_token}"}
        for key in ["raw_cctv", "tactical_ops", "suspect_ids", "unverified_sensors"]:
            res = self.client.put(f"/api/admin/public-controls/{key}", headers=headers, json={"enabled": True})
            self.assertEqual(res.status_code, 403)

    def test_citizen_sos_idempotency(self):
        payload = {
            "report_type": "sos",
            "is_sos": True,
            "description": "Test SOS idempotency",
            "city": "Noida",
            "lat": 28.5355,
            "lon": 77.3910,
        }
        r1 = self.client.post("/api/citizen/reports", headers={"Idempotency-Key": "idem-sos-1"}, json=payload)
        r2 = self.client.post("/api/citizen/reports", headers={"Idempotency-Key": "idem-sos-1"}, json=payload)
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)
        self.assertEqual(r1.json()["id"], r2.json()["id"])

    def test_etd_sensor_ingest_awaits_verification(self):
        cmd_token = self._login("commander@make-india-safe.local", "MisAdmin#2026!")
        headers = {"Authorization": f"Bearer {cmd_token}"}
        res = self.client.post(
            "/api/admin/sensors/ingest",
            headers=headers,
            json={
                "node_id": "sen_etd_01",
                "sensor_type": "etd_trace",
                "observed_signal": "Synthetic ETD threshold test",
                "ai_triage_score": 0.91,
                "severity": "critical",
                "lat": 28.6429,
                "lon": 77.2191,
                "city": "New Delhi",
            },
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["verification_status"], "pending_human_verification")


    def test_phone_pin_not_found_then_signup_and_login(self):
        nf = self.client.post("/api/auth/phone-login", json={"phone": "9876543210", "pin": "2468"})
        self.assertEqual(nf.status_code, 404)
        self.assertEqual(nf.json()["detail"], "USER_NOT_FOUND")

        su = self.client.post(
            "/api/auth/phone-signup",
            json={"phone": "+91 9876543210", "pin": "2468", "full_name": "Aarav Sharma", "role": "citizen"},
        )
        self.assertEqual(su.status_code, 201, su.text)
        self.assertEqual(su.json()["user"]["phone"], "9876543210")

        ok = self.client.post("/api/auth/phone-login", json={"phone": "9876543210", "pin": "2468"})
        self.assertEqual(ok.status_code, 200)

        bad = self.client.post("/api/auth/phone-login", json={"phone": "9876543210", "pin": "1111"})
        self.assertEqual(bad.status_code, 401)


if __name__ == "__main__":
    unittest.main()
