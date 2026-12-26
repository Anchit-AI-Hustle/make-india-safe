import base64
import hashlib
import hmac
import json
import os
import time

from tests.helpers import ApiTest

from app.db import ahead, get_connection
from app.records import apply_retention

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


class Workflow(ApiTest):
    def decide(self, iid, decision="verify", status=200, who=None):
        return self.call("POST", f"/api/admin/incidents/{iid}/verify", who or self.chief, status, json={"decision": decision, "note": "Checked it"})

    def device(self, kind="camera", **more):
        body = {"kind": kind, "name": "Gate 1", "city": "Noida", "lat": 28.57, "lon": 77.32, "legal_auth_ref": "ORDER-2026-7", **more}
        r = self.call("POST", "/api/admin/devices", self.chief, 201, json=body).json()
        return r["id"], {"Authorization": f"Bearer {r['device_key']}"}

    def test_from_report_to_resolved(self):
        r = self.call("POST", "/api/citizen/reports", status=201, json={"report_type": "sos", "description": "Bus on fire", "city": "Noida", "lat": 28.5, "lon": 77.3}).json()
        self.assertIn("112", r["message"])
        inbox = self.call("GET", "/api/admin/reports", self.chief, 200).json()["reports"]
        self.assertEqual(next(x for x in inbox if x["id"] == r["id"])["description"], "Bus on fire")
        iid = self.call("POST", f"/api/admin/reports/{r['id']}/triage", self.chief, 200, json={"action": "raise_incident", "category_code": "fire_smoke"}).json()["incident_id"]
        self.call("POST", f"/api/admin/reports/{r['id']}/triage", self.chief, 409, json={"action": "raise_incident"})
        unit = {"incident_id": iid, "unit_type": "fire", "unit_callsign": "FIRE-1"}
        self.call("POST", "/api/admin/dispatch", self.chief, 409, json=unit)
        self.decide(iid)
        self.decide(iid, status=409)
        did = self.call("POST", "/api/admin/dispatch", self.chief, 201, json=unit).json()["id"]
        self.call("POST", f"/api/admin/incidents/{iid}/resolve", self.chief, 409, json={"note": "Finished"})
        for step in ("acknowledged", "arrived", "closed"):
            self.call("POST", f"/api/admin/dispatch/{did}/status", self.chief, 200, json={"status": step})
        self.call("POST", f"/api/admin/dispatch/{did}/status", self.chief, 409, json={"status": "arrived"})
        self.call("POST", f"/api/admin/incidents/{iid}/resolve", self.chief, 200, json={"note": "Fire is out"})
        got = self.call("GET", f"/api/admin/incidents/{iid}", self.chief, 200).json()
        self.assertEqual((got["status"], got["dispatches"][0]["status"]), ("resolved", "closed"))
        self.assertEqual([h["action"] for h in got["history"]], ["incident_raised", "incident_verified", "responder_assigned", "responder_acknowledged", "responder_arrived", "responder_closed", "incident_resolved"])
        self.assertEqual(self.call("GET", f"/api/citizen/reports/status?code={r['tracking_code']}", status=200).json()["status"], "incident_raised")

    def test_publishing_takes_verification_a_decision_and_an_open_layer(self):
        iid = self.incident()
        def shown():
            return [x for x in self.call("GET", "/api/citizen/map").json()["verified_public_incidents"] if x["id"] == iid]
        publish = lambda status: self.call("POST", f"/api/admin/incidents/{iid}/publish", self.chief, status, json={"public": True, "note": "Use another road"})
        publish(409)
        self.decide(iid)
        self.call("PUT", "/api/admin/public-controls/road_incidents", self.chief, 200, json={"enabled": True})
        self.assertEqual(shown(), [])
        publish(200)
        [x] = shown()
        self.assertEqual((x["lat"], x["lon"], x["note"]), (28.57, 77.321, "Use another road"))
        self.assertEqual(set(x), {"id", "category", "city", "severity", "note", "verified_at", "lat", "lon"})
        self.call("PUT", "/api/admin/public-controls/road_incidents", self.chief, 200, json={"enabled": False})
        self.assertEqual(shown(), [])

    def test_private_kinds_and_test_incidents_are_never_public(self):
        for more in ({"category_code": "physical_altercation"}, {"is_test": True}):
            self.call("POST", f"/api/admin/incidents/{self.verified(**more)}/publish", self.chief, 409, json={"public": True})
        self.call("PUT", "/api/admin/public-controls/raw_cctv", self.chief, 403, json={"enabled": True})

    def test_staff_see_and_touch_only_their_areas(self):
        agra = self.staff("police_ops", ("Agra",))
        iid = self.verified()
        did, _ = self.device()
        self.assertNotIn(iid, [i["id"] for i in self.call("GET", "/api/admin/incidents", agra, 200).json()["incidents"]])
        self.assertNotIn(did, [i["id"] for i in self.call("GET", "/api/admin/devices", agra, 200).json()["devices"]])
        self.call("GET", f"/api/admin/incidents/{iid}", agra, 403)
        self.call("POST", "/api/admin/dispatch", agra, 403, json={"incident_id": iid, "unit_type": "police", "unit_callsign": "P-1"})
        self.call("POST", "/api/admin/incidents", agra, 403, json={"category_code": "road_crash", "title": "Something", "city": "Noida", "observed_cue": "Something seen"})
        self.call("GET", f"/api/admin/devices/{did}/snapshot", agra, 403)
        for path in ("overview", "map", "dispatch", "evidence", "places", "road-safety", "analytics/response-times", "fines", "cases"):
            self.assertNotIn("Noida", self.call("GET", f"/api/admin/{path}", agra, 200).text)

    def test_repeat_requests_happen_once(self):
        a, b, key = self.citizen(), self.citizen(), {"Idempotency-Key": "same-key"}
        body = {"description": "A deep hole in the road", "city": "Noida"}
        first = self.call("POST", "/api/citizen/reports", a, 201, json=body, headers=key).json()
        self.assertEqual(self.call("POST", "/api/citizen/reports", a, 201, json=body, headers=key).json(), first)
        self.assertNotEqual(self.call("POST", "/api/citizen/reports", b, 201, json=body, headers=key).json()["id"], first["id"])
        self.call("POST", "/api/citizen/reports", a, 409, json={**body, "city": "Agra"}, headers=key)

    def test_notice_reaches_only_the_person_with_the_code(self):
        iid, a, b = self.verified(), self.citizen(), self.citizen()
        body = {"incident_id": iid, "official_ref": "UP-CH-001", "title": "Driving against traffic", "legal_sections": "MV Act 184", "office": "Noida Traffic", "amount_inr": 5000}
        made = self.call("POST", "/api/admin/fines", self.chief, 201, json=body).json()
        self.call("POST", "/api/admin/fines", self.chief, 409, json=body)
        self.assertNotIn("claim_hash", self.call("GET", "/api/admin/fines", self.chief).json()["fines"][0])
        self.call("POST", "/api/citizen/notices/claim", a, 200, json={"code": made["claim_code"]})
        self.call("POST", "/api/citizen/notices/claim", b, 404, json={"code": made["claim_code"]})
        self.assertEqual(self.call("GET", "/api/citizen/notices", b).json()["fines"], [])
        self.call("POST", f"/api/citizen/fines/{made['id']}/respond", b, 404, json={"action": "contest", "note": "Not mine"})
        self.call("POST", f"/api/citizen/fines/{made['id']}/respond", a, 422, json={"action": "pay", "note": "Paying"})
        self.call("POST", f"/api/citizen/fines/{made['id']}/respond", a, 200, json={"action": "contest", "note": "I was not driving"})

    def test_device_can_raise_only_its_own_kind_and_never_verifies(self):
        _, xray = self.device("xray")
        reading = {"category_code": "checkpoint_xray_cue", "observed": "Scanner alarm on belt 2", "reading_id": "reading-0001", "still_base64": base64.b64encode(PNG).decode()}
        first = self.call("POST", "/api/devices/readings", xray, 201, json=reading).json()
        self.assertEqual(self.call("POST", "/api/devices/readings", xray, 201, json=reading).json(), first)
        self.call("POST", "/api/devices/readings", xray, 422, json={**reading, "category_code": "fire_smoke", "reading_id": "reading-0002"})
        got = self.call("GET", f"/api/admin/incidents/{first['incident_id']}", self.chief).json()
        self.assertEqual((got["verification_status"], got["severity"], got["score"]), ("pending_human_verification", "critical", None))
        shot = self.call("GET", f"/api/admin/evidence/{got['evidence'][0]['id']}/content", self.chief, 200)
        self.assertEqual((shot.content, shot.headers["content-type"]), (PNG, "image/png"))
        self.call("GET", "/api/admin/overview", xray, 401)

    def test_camera_stream_address_and_pictures_stay_private(self):
        did, cam = self.device(stream_url="rtsp://user:pass@10.0.0.4/stream")
        self.call("GET", f"/api/admin/devices/{did}/snapshot", self.chief, 404)
        self.call("POST", "/api/devices/snapshot", cam, 204, content=PNG)
        r = self.call("GET", f"/api/admin/devices/{did}/snapshot", self.chief, 200)
        self.assertEqual(r.content, PNG)
        self.assertIn("x-taken-at", r.headers)
        self.assertNotIn("rtsp", self.call("GET", "/api/admin/devices", self.chief).text)
        self.assertEqual(self.call("GET", "/api/devices/me", cam, 200).json()["stream_url"], "rtsp://user:pass@10.0.0.4/stream")
        self.call("PUT", f"/api/admin/devices/{did}", self.chief, 200, json={"enabled": False})
        self.call("GET", "/api/devices/me", cam, 401)
        self.call("GET", f"/api/admin/devices/{did}/snapshot", self.chief, 404)

    def test_retention_deletes_finished_evidence_and_keeps_the_rest(self):
        _, xray = self.device("xray")
        ids = []
        for n in (1, 2):
            iid = self.call("POST", "/api/devices/readings", xray, 201, json={"category_code": "checkpoint_xray_cue", "observed": "Scanner alarm", "reading_id": f"retention-{n}", "still_base64": base64.b64encode(PNG).decode()}).json()["incident_id"]
            ids.append(iid)
        self.decide(ids[0], "dismiss")
        conn = get_connection()
        conn.execute("UPDATE evidence SET delete_after = ?", (ahead(days=-1),))
        conn.close()
        apply_retention()
        done, still_open = [self.call("GET", f"/api/admin/incidents/{i}", self.chief).json()["evidence"][0] for i in ids]
        self.assertIsNotNone(done["deleted_at"])
        self.assertIsNone(still_open["deleted_at"])
        self.call("GET", f"/api/admin/evidence/{done['id']}/content", self.chief, 410)

    def test_advisories_follow_their_layer(self):
        a = {"title": "Road closed", "body": "The bridge is closed today", "advisory_type": "road_closure", "city": "Noida"}
        aid = self.call("POST", "/api/admin/advisories", self.chief, 201, json=a).json()["id"]
        seen = lambda: [x["id"] for x in self.call("GET", "/api/citizen/feed?city=noida").json()["advisories"]]
        self.assertNotIn(aid, seen())
        self.call("PUT", "/api/admin/public-controls/road_closures", self.chief, 200, json={"enabled": True})
        self.assertIn(aid, seen())
        self.call("POST", f"/api/admin/advisories/{aid}/retract", self.chief, 200)
        self.assertNotIn(aid, seen())

    def test_deleting_an_account_removes_the_person(self):
        who = self.citizen()
        code = self.call("POST", "/api/citizen/reports", who, 201, json={"description": "Water on the road", "city": "Noida"}).json()["tracking_code"]
        self.call("DELETE", "/api/citizen/account", who, 200)
        self.call("GET", "/api/auth/me", who, 401)
        self.call("GET", f"/api/citizen/reports/status?code={code}", status=404)
        self.call("DELETE", "/api/citizen/account", self.chief, 403)

    def test_bad_input_is_refused(self):
        good = {"category_code": "road_crash", "title": "Some title", "city": "Noida", "observed_cue": "Something seen"}
        for bad in ({"severity": "extreme"}, {"lat": 91, "lon": 1}, {"category_code": "nope"}, {"is_public": True}, {"title": "  "}):
            self.call("POST", "/api/admin/incidents", self.chief, 422, json={**good, **bad})
        self.call("GET", "/api/nothing", status=404)


class Drishti(ApiTest):
    SECRET = "a-test-secret-of-some-length"

    def setUp(self):
        os.environ["DRISHTI_WEBHOOK_SECRET"] = self.SECRET
        self.addCleanup(os.environ.pop, "DRISHTI_WEBHOOK_SECRET")

    def send(self, delivery="d-1", at=None, header=None, sign=None, **data):
        body = json.dumps({"delivery_id": delivery, "event_type": "event.detected", "data": {"event_type": "physical_altercation_cue", "observed_event": "Two people pushing", "confidence": 0.8, "city": "Noida", **data}}).encode()
        stamp = str(at or time.time())
        mac = hmac.new((sign or self.SECRET).encode(), stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
        return self.client.post("/api/webhooks/drishti", content=body, headers={"X-Drishti-Timestamp": stamp, "X-Drishti-Delivery": header or delivery, "X-Drishti-Signature": f"sha256={mac}"})

    def test_signed_event_is_taken_once_and_waits_for_a_person(self):
        first, again = self.send(), self.send()
        self.assertEqual((first.status_code, again.json()["status"]), (200, "duplicate_ignored"))
        got = self.call("GET", f"/api/admin/incidents/{first.json()['incident_id']}", self.chief, 200).json()
        self.assertEqual((got["category_code"], got["verification_status"], got["lat"]), ("physical_altercation", "pending_human_verification", None))
        self.call("POST", "/api/admin/dispatch", self.chief, 409, json={"incident_id": got["id"], "unit_type": "police", "unit_callsign": "P-1"})

    def test_forged_old_or_altered_events_are_refused(self):
        self.assertEqual(self.send("d-2", sign="another-secret-altogether").status_code, 401)
        self.assertEqual(self.send("d-3", at=time.time() - 3600).status_code, 401)
        self.assertEqual(self.send("d-4", header="d-5").status_code, 401)
        self.assertEqual(self.send("d-6", confidence=7).status_code, 422)

    def test_unknown_kinds_and_synthetic_events_are_labelled(self):
        a = self.send("d-7", event_type="something_new", is_synthetic=True).json()["incident_id"]
        got = self.call("GET", f"/api/admin/incidents/{a}", self.chief).json()
        self.assertEqual((got["category_code"], got["is_test"]), ("other_incident", True))

    def test_test_scene_is_off_without_a_key(self):
        self.call("POST", "/api/admin/drishti/analyze", self.chief, 503, json={"city": "Noida"})
