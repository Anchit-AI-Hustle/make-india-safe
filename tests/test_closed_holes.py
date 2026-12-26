"""Weaknesses found in the earlier version. Each test failed on that version and must keep passing."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
os.environ["MIS_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "holes.db")
os.environ.pop("DRISHTI_WEBHOOK_SECRET", None)

from fastapi.testclient import TestClient

from app.db import init_db
from app.main import app


class ClosedHoles(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ["MIS_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "holes.db")
        os.environ.pop("DRISHTI_WEBHOOK_SECRET", None)
        init_db()
        cls.client = TestClient(app, raise_server_exceptions=False)

    def test_public_sign_up_never_creates_staff(self):
        for role in ("national_commander", "state_ops_admin", "dispatcher"):
            r = self.client.post("/api/auth/phone-signup", json={"phone": "9812345678", "pin": "482913", "full_name": "A Person", "role": role, "consent": True})
            if r.status_code < 300:
                self.assertEqual(r.json()["user"]["role"], "citizen")
            r4 = self.client.post("/api/auth/phone-signup", json={"phone": "9812345679", "pin": "4829", "full_name": "A Person", "role": role})
            self.assertNotEqual(r4.status_code, 201)

    def test_no_accounts_exist_after_install(self):
        for name in ("commander", "state-dl", "traffic", "auditor", "citizen"):
            for word in ("Admin", "State", "Traffic", "Audit", "Citizen"):
                r = self.client.post("/api/auth/login", json={"email": f"{name}@make-india-safe.local", "password": f"Mis{word}#2026!"})
                self.assertNotEqual(r.status_code, 200)

    def test_personal_notices_need_sign_in(self):
        self.assertEqual(self.client.get("/api/citizen/notices").status_code, 401)
        self.assertEqual(self.client.post("/api/citizen/fines/any/respond", json={"action": "contest", "note": "not me"}).status_code, 401)
        self.assertEqual(self.client.post("/api/citizen/cases/any/acknowledge").status_code, 401)

    def test_webhook_is_closed_until_a_secret_is_set(self):
        r = self.client.post("/api/webhooks/drishti", content=b"{}", headers={"X-Drishti-Timestamp": "1", "X-Drishti-Delivery": "a", "X-Drishti-Signature": "sha256=00"})
        self.assertEqual(r.status_code, 503)

    def test_no_shared_secret_in_the_source(self):
        text = "".join(p.read_text() for p in (Path(__file__).resolve().parent.parent / "backend" / "app").rglob("*.py"))
        for word in ("integration_key_2026", "webhook_secret_2026", "#2026!"):
            self.assertNotIn(word, text)

    def test_nothing_is_public_by_default(self):
        feed, pins = self.client.get("/api/citizen/feed").json(), self.client.get("/api/citizen/map").json()
        self.assertEqual(feed["advisories"], [])
        self.assertFalse(any(feed["visible_layers"].values()))
        self.assertEqual((pins["verified_public_incidents"], pins["public_services"]), ([], []))

    def test_large_bodies_are_refused(self):
        r = self.client.post("/api/citizen/reports", content=json.dumps({"description": "x" * 2_000_000}).encode(), headers={"Content-Type": "application/json"})
        self.assertEqual(r.status_code, 413)


if __name__ == "__main__":
    unittest.main()
