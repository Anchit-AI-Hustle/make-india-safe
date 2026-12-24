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

    def test_crime_to_help_alert_fine_case_and_citizen_delivery(self):
        cmd_token = self._login("commander@make-india-safe.local", "MisAdmin#2026!")
        headers = {"Authorization": f"Bearer {cmd_token}"}

        # 1. Ingest observed crime cue
        inc = self.client.post(
            "/api/admin/incidents",
            headers=headers,
            json={
                "source_type": "camera_cv",
                "category_code": "physical_altercation",
                "title": "Street Snatching & Altercation at Sector 18",
                "city": "Noida",
                "lat": 28.5708,
                "lon": 77.3261,
                "observed_sensor_cue": "High-velocity grab and cluster motion detected on Cam-S18",
                "ai_triage_score": 0.93,
                "severity": "critical",
                "evidence_summary": "Live CCTV telemetry clip + frame hash",
            },
        )
        self.assertEqual(inc.status_code, 201, inc.text)
        iid = inc.json()["id"]

        # 2. Unverified fine and case MUST be blocked (409 Conflict)
        blocked_fine = self.client.post(
            "/api/admin/fines",
            headers=headers,
            json={
                "incident_id": iid,
                "offense_section": "MV Act Sec. 184",
                "offense_label": "Dangerous Driving & Escape",
                "amount_inr": 5000,
                "recipient_label": "Vehicle UP16-XX-4321 Owner",
            },
        )
        self.assertEqual(blocked_fine.status_code, 409)

        blocked_case = self.client.post(
            "/api/admin/cases",
            headers=headers,
            json={
                "incident_id": iid,
                "legal_sections": "BNS 2023 Sec. 304",
                "case_title": "Street Snatching at Sector 18 Metro",
                "police_station": "PS Sector 20 Noida",
                "investigating_officer": "SI Vikram Singh",
                "recipient_label": "Affected Citizen & Accused Notice",
            },
        )
        self.assertEqual(blocked_case.status_code, 409)

        # 3. Human officer verifies crime
        ver = self.client.post(
            f"/api/admin/incidents/{iid}/verify",
            headers=headers,
            json={"decision": "verify", "note": "Verified on Sector 18 CCTV", "approve_public": True},
        )
        self.assertEqual(ver.status_code, 200)

        # 4. Dispatch help, publish alert, issue fine, and file official case
        dsp = self.client.post(
            "/api/admin/dispatch",
            headers=headers,
            json={"incident_id": iid, "unit_type": "police_prv", "unit_callsign": "UP-112-PRV-18"},
        )
        self.assertEqual(dsp.status_code, 201, dsp.text)

        adv = self.client.post(
            "/api/admin/advisories",
            headers=headers,
            json={
                "title": "Sector 18 Safety Alert",
                "body": "Police PRV units deployed at Sector 18 market corridor.",
                "city": "Noida",
                "severity": "high",
                "radius_km": 3.0,
            },
        )
        self.assertEqual(adv.status_code, 201, adv.text)

        fine = self.client.post(
            "/api/admin/fines",
            headers=headers,
            json={
                "incident_id": iid,
                "offense_section": "MV Act Sec. 184",
                "offense_label": "Dangerous Driving & Escape",
                "amount_inr": 5000,
                "recipient_label": "Vehicle UP16-XX-4321 Owner",
                "recipient_phone": "9876543210",
            },
        )
        self.assertEqual(fine.status_code, 201, fine.text)
        fid = fine.json()["id"]

        lcase = self.client.post(
            "/api/admin/cases",
            headers=headers,
            json={
                "incident_id": iid,
                "legal_sections": "BNS 2023 Sec. 304",
                "case_title": "Street Snatching at Sector 18 Metro",
                "police_station": "PS Sector 20 Noida",
                "investigating_officer": "SI Vikram Singh",
                "recipient_label": "Affected Citizen & Accused Notice",
                "recipient_phone": "9876543210",
            },
        )
        self.assertEqual(lcase.status_code, 201, lcase.text)
        cid = lcase.json()["id"]
        self.assertEqual(len(lcase.json()["bsa_sec63_hash"]), 64)

        # 5. Citizen receives all 4 deliveries directly in /api/citizen/notices
        notices = self.client.get("/api/citizen/notices?city=Noida")
        self.assertEqual(notices.status_code, 200, notices.text)
        ndata = notices.json()
        notif_types = {n["notif_type"] for n in ndata["notifications"]}
        self.assertTrue({"help_dispatched", "public_alert", "fine_challan", "case_efir"}.issubset(notif_types))
        self.assertTrue(any(f["id"] == fid for f in ndata["fines"]))
        self.assertTrue(any(c["id"] == cid for c in ndata["cases"]))

        # 6. Citizen pays fine and acknowledges official case notice
        pay = self.client.post(f"/api/citizen/fines/{fid}/respond", json={"action": "pay", "note": "Paid via UPI ref demo"})
        self.assertEqual(pay.status_code, 200, pay.text)
        self.assertEqual(pay.json()["status"], "paid")

        ack = self.client.post(f"/api/citizen/cases/{cid}/acknowledge")
        self.assertEqual(ack.status_code, 200, ack.text)
        self.assertEqual(ack.json()["status"], "under_investigation")


if __name__ == "__main__":
    unittest.main()
