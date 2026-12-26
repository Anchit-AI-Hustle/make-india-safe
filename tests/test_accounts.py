import base64
import json
import os
import time

from tests.helpers import PASSWORD, ApiTest, read

from app.crypto import totp
from app.db import verify_audit


class Accounts(ApiTest):
    def test_setup_works_once_and_needs_the_code(self):
        body = {"code": "test-setup-code-only", "email": "second@example.org", "full_name": "Second Chief", "password": PASSWORD}
        self.assertFalse(self.call("GET", "/api/auth/setup").json()["needed"])
        self.call("POST", "/api/auth/setup", status=409, json=body)
        self.call("POST", "/api/auth/setup", status=401, json={**body, "code": "wrong"})

    def test_temporary_password_must_be_changed_first(self):
        r = self.call("POST", "/api/admin/staff", self.chief, 201, json={"email": "new@example.org", "full_name": "New Person", "role": "traffic_ops", "areas": ["Noida"]}).json()
        who = self.bearer(self.call("POST", "/api/auth/login", status=200, json={"email": "new@example.org", "password": r["temporary_password"]}))
        self.call("GET", "/api/admin/overview", who, 403)
        self.call("POST", "/api/auth/password", who, 200, json={"current": r["temporary_password"], "new": PASSWORD})
        self.call("GET", "/api/admin/overview", who, 200)

    def test_switching_staff_off_ends_their_session_at_once(self):
        who = self.staff("fire_ems")
        self.call("GET", "/api/admin/overview", who, 200)
        self.call("PUT", f"/api/admin/staff/{self.last_staff['id']}", self.chief, 200, json={"active": False})
        self.call("GET", "/api/admin/overview", who, 401)
        self.call("POST", "/api/auth/login", status=401, json={"email": self.last_staff["email"], "password": PASSWORD})

    def test_state_administrator_cannot_reach_above_or_outside(self):
        state = self.staff("state_admin", ("Noida", "Agra"))
        new = {"email": "x@example.org", "full_name": "Some One", "role": "police_ops", "areas": ["Agra"]}
        self.call("POST", "/api/admin/staff", state, 201, json=new)
        for change in ({"role": "national_commander"}, {"role": "state_admin"}, {"role": "auditor"}, {"areas": ["Mumbai"]}, {"areas": ["IN-ALL"]}):
            self.call("POST", "/api/admin/staff", state, 403, json={**new, "email": "y@example.org", **change})
        chief_id = self.call("GET", "/api/auth/me", self.chief).json()["id"]
        self.call("PUT", f"/api/admin/staff/{chief_id}", state, 403, json={"reset_password": True})
        self.call("GET", "/api/admin/audit", state, 403)

    def test_guessing_is_stopped_even_with_the_right_password(self):
        self.staff("border_customs")
        for _ in range(5):
            self.call("POST", "/api/auth/login", status=401, json={"email": self.last_staff["email"], "password": "wrong"})
        self.call("POST", "/api/auth/login", status=429, json={"email": self.last_staff["email"], "password": PASSWORD})

    def test_two_step_sign_in_and_no_reuse_of_a_code(self):
        who = self.staff("civil_defense")
        login = {"email": self.last_staff["email"], "password": PASSWORD}
        secret = self.call("POST", "/api/auth/two-step/start", who, 200, json={"password": PASSWORD}).json()["secret"]
        step = int(time.time()) // 30
        self.call("POST", "/api/auth/two-step/confirm", who, 200, json={"code": totp(secret, step)})
        r = self.call("POST", "/api/auth/login", status=401, json=login)
        self.assertEqual(r.headers["x-two-step"], "required")
        self.call("POST", "/api/auth/login", status=401, json={**login, "otp": totp(secret, step)})
        self.call("POST", "/api/auth/login", status=200, json={**login, "otp": totp(secret, step + 1)})

    def test_codes_match_the_published_standard(self):
        secret = base64.b32encode(b"12345678901234567890").decode()
        self.assertEqual([totp(secret, t // 30) for t in (59, 1111111109, 2000000000)], ["287082", "081804", "279037"])

    def test_sign_out(self):
        who = self.citizen()
        self.call("POST", "/api/auth/logout", who, 200)
        self.call("GET", "/api/auth/me", who, 401)

    def test_citizens_reach_no_staff_route(self):
        who = self.citizen()
        from app.main import app
        tried = 0
        for path, methods in app.openapi()["paths"].items():
            if path.startswith("/api/admin"):
                for method in methods:
                    url = path.replace("{", "").replace("}", "")
                    for caller, status in ((None, 401), (who, 403)):
                        r = self.call(method.upper(), url, caller, json={})
                        self.assertEqual(r.status_code, status, f"{method} {path}")
                    tried += 1
        self.assertGreater(tried, 40)

    def test_auditor_reads_but_changes_nothing(self):
        who = self.staff("auditor", ("IN-ALL",))
        from app.main import app
        self.call("GET", "/api/admin/audit", who, 200)
        for path, methods in app.openapi()["paths"].items():
            if path.startswith("/api/admin"):
                for method in set(methods) - {"get"}:
                    self.assertEqual(self.call(method.upper(), path.replace("{", "").replace("}", ""), who, json={}).status_code, 403, f"{method} {path}")

    def test_phone_numbers_and_tokens_are_not_stored_in_the_clear(self):
        who = self.citizen()
        self.call("POST", "/api/citizen/reports", who, 201, json={"description": "a very secret description", "city": "Noida"})
        raw = b""
        for tail in ("", "-wal"):
            path = os.environ["MIS_DB_PATH"] + tail
            if os.path.exists(path):
                raw += open(path, "rb").read()
        for text in (str(self.phone), who["Authorization"][7:], "a very secret description"):
            self.assertNotIn(text.encode(), raw)

    def test_audit_record_is_chained_and_cannot_be_edited(self):
        import sqlite3
        from app.db import get_connection
        self.incident()
        self.assertTrue(self.call("GET", "/api/admin/audit/verify", self.chief, 200).json()["intact"])
        conn = get_connection()
        for sql in ("UPDATE audit SET action = 'x'", "DELETE FROM audit"):
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute(sql)
        conn.execute("BEGIN")
        conn.execute("DROP TRIGGER audit_no_update")
        conn.execute("UPDATE audit SET detail_json = ? WHERE seq = 2", (json.dumps({"changed": True}),))
        self.assertEqual(verify_audit(conn)["first_bad_entry"], 2)
        conn.execute("ROLLBACK")
        conn.close()


class EarlierDatabase(ApiTest):
    def test_old_database_is_moved_aside_and_its_accounts_do_not_work(self):
        import sqlite3
        import tempfile
        from pathlib import Path
        from app.db import init_db
        before = os.environ["MIS_DB_PATH"]
        folder = Path(tempfile.mkdtemp())
        os.environ["MIS_DB_PATH"] = str(folder / "old.db")
        try:
            conn = sqlite3.connect(folder / "old.db")
            conn.execute("CREATE TABLE users (id TEXT, email TEXT)")
            conn.execute("INSERT INTO users VALUES ('1', 'commander@old')")
            conn.commit()
            conn.close()
            init_db()
            init_db()
            kept = list(folder.glob("old.earlier-version-*.db"))
            self.assertEqual(len(kept), 1)
            self.assertEqual(sqlite3.connect(kept[0]).execute("SELECT email FROM users").fetchone()[0], "commander@old")
            with read() as conn:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 0)
        finally:
            os.environ["MIS_DB_PATH"] = before
