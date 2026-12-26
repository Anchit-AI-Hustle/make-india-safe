"""A fresh database, a commander, and short ways to make other accounts."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
os.environ["MIS_RATE_LIMIT_PER_MIN"] = "100000"
os.environ["MIS_SETUP_CODE"] = "test-setup-code-only"

from fastapi.testclient import TestClient

from app.db import init_db, read
from app.main import app

PASSWORD = "a long test password"


class ApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ["MIS_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")
        init_db()
        cls.client = TestClient(app)
        r = cls.client.post("/api/auth/setup", json={"code": "test-setup-code-only", "email": "chief@example.org", "full_name": "The Chief", "password": PASSWORD})
        assert r.status_code == 201, r.text
        cls.chief = cls.bearer(r)
        cls.phone = 9800000000

    @staticmethod
    def bearer(response):
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    def call(self, method, path, who=None, status=None, **kw):
        headers = {**(who or {}), **kw.pop("headers", {})}
        r = self.client.request(method, path, headers=headers, **kw)
        if status:
            self.assertEqual(r.status_code, status, f"{method} {path}: {r.text[:300]}")
        return r

    def staff(self, role, areas=("Noida",), name=None):
        email = f"{name or role}.{len(areas)}{areas[0].lower()}@example.org"
        r = self.call("POST", "/api/admin/staff", self.chief, 201, json={"email": email, "full_name": "Staff Member", "role": role, "areas": list(areas)})
        first = self.bearer(self.call("POST", "/api/auth/login", status=200, json={"email": email, "password": r.json()["temporary_password"]}))
        self.call("POST", "/api/auth/password", first, 200, json={"current": r.json()["temporary_password"], "new": PASSWORD})
        self.last_staff = {"id": r.json()["id"], "email": email}
        return first

    def citizen(self):
        type(self).phone += 1
        return self.bearer(self.call("POST", "/api/auth/phone-signup", status=201, json={"phone": str(self.phone), "pin": "482913", "full_name": "A Person", "consent": True}))

    def incident(self, who=None, **more):
        body = {"category_code": "road_crash", "title": "Two cars stopped", "city": "Noida", "lat": 28.57012, "lon": 77.32123, "observed_cue": "Two cars in contact", "severity": "high", **more}
        return self.call("POST", "/api/admin/incidents", who or self.chief, 201, json=body).json()["id"]

    def verified(self, **more):
        iid = self.incident(**more)
        self.call("POST", f"/api/admin/incidents/{iid}/verify", self.chief, 200, json={"decision": "verify", "note": "Seen on camera"})
        return iid
