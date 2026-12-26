"""Rules are tested with scripted boxes, and the models with a real run on a picture and a clip."""

import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import cv2
import numpy as np

from tests.helpers import ROOT, ApiTest

from app import analysis, runner

FRAME = np.zeros((720, 1280, 3), np.uint8)
STREET = ROOT / "tests" / "fixtures" / "street.jpg"


class Scripted:
    """Stands in for the models: returns the boxes and scores a test gives it."""
    heads = analysis.models().heads

    def __init__(self):
        self.boxes, self.scores = [], {}

    def detect(self, _):
        return [(c, 0.9, np.array(b, float)) for c, b in self.boxes]

    def scene(self, _):
        return {"fire": 0.01, "smoke": 0.01, "altercation": 0.01, **self.scores}


class Rules(unittest.TestCase):
    def play(self, seconds, boxes, scores=None, direction=None):
        fake = Scripted()
        fake.scores = scores or {}
        with mock.patch.object(analysis, "models", lambda: fake):
            w = analysis.Watcher(direction)
        for i in range(int(seconds * 4)):
            fake.boxes = boxes(i / 4)
            w.step(i / 4, FRAME)
        return [e.kind for e in w.finish()]

    def test_wrong_way_needs_a_set_direction_and_real_movement(self):
        car = lambda t: [("car", [0.8 - 0.05 * t, 0.5, 0.9 - 0.05 * t, 0.6])]
        self.assertEqual(self.play(5, car, direction=[1, 0]), ["wrong_way"])
        self.assertEqual(self.play(5, car, direction=[-1, 0]), [])
        self.assertEqual(self.play(5, car), [])
        self.assertEqual(self.play(5, lambda t: [("car", [0.8, 0.5, 0.9, 0.6])], direction=[1, 0]), [])

    def test_fall_needs_upright_first_and_staying_down(self):
        up, down = ("person", [0.5, 0.4, 0.54, 0.7]), ("person", [0.44, 0.62, 0.6, 0.7])
        self.assertEqual(self.play(6, lambda t: [up if t < 2 else down]), ["fall"])
        self.assertEqual(self.play(6, lambda t: [down]), [])
        self.assertEqual(self.play(6, lambda t: [down if 2 <= t < 2.5 else up]), [])

    def test_bag_counts_only_when_left_alone_long_enough(self):
        bag, owner = ("suitcase", [0.5, 0.6, 0.53, 0.7]), ("person", [0.52, 0.45, 0.56, 0.7])
        self.assertEqual(self.play(30, lambda t: [bag] + ([owner] if t < 3 else [])), ["unattended"])
        self.assertEqual(self.play(30, lambda t: [bag, owner]), [])
        self.assertEqual(self.play(15, lambda t: [bag]), [])

    def test_crowd_and_scene_scores(self):
        crowd = [("person", [x / 10, y / 4, x / 10 + 0.03, y / 4 + 0.2]) for x in range(9) for y in range(3)]
        self.assertEqual(self.play(2, lambda t: crowd), ["crowd"])
        two = [("person", [0.4, 0.4, 0.45, 0.7]), ("person", [0.46, 0.4, 0.5, 0.7])]
        self.assertEqual(self.play(4, lambda t: two, {"altercation": 0.95}), ["altercation"])
        self.assertEqual(self.play(4, lambda t: two[:1], {"altercation": 0.95}), [])
        self.assertEqual(self.play(4, lambda t: [], {"fire": 0.95}), ["fire"])
        self.assertEqual(self.play(1, lambda t: [], {"fire": 0.95}), [])


def clip(path, seconds=3):
    street = cv2.resize(cv2.imread(str(STREET)), (640, 360))
    out = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 10, (640, 360))
    for i in range(seconds * 10):
        out.write(np.roll(street, i, axis=1))
    out.release()
    return Path(path).read_bytes()


class Uploads(ApiTest):
    URL = "/api/admin/analyse?city=Noida&permission=ORDER-1&material=synthetic"

    def test_real_models_see_vehicles_in_a_picture_and_a_clip(self):
        r = self.call("POST", self.URL, self.chief, 200, content=STREET.read_bytes(), headers={"Content-Type": "image/jpeg"}).json()
        self.assertGreater(r["most_vehicles_at_once"], 1)
        r = self.call("POST", self.URL, self.chief, 200, content=clip(tempfile.mkdtemp() + "/c.mp4"), headers={"Content-Type": "video/mp4"}).json()
        self.assertEqual(r["pictures_analysed"], 12)
        self.assertGreater(r["most_vehicles_at_once"], 1)

    def test_event_becomes_a_pending_test_incident_with_evidence(self):
        fake = Scripted()
        fake.scores = {"fire": 0.97}
        with mock.patch.object(analysis, "models", lambda: fake):
            r = self.call("POST", self.URL, self.chief, 200, content=STREET.read_bytes(), headers={"Content-Type": "image/jpeg"}).json()
        got = self.call("GET", f"/api/admin/incidents/{r['incidents_created'][0]}", self.chief, 200).json()
        self.assertEqual((got["category_code"], got["verification_status"], got["is_test"], got["score"]), ("fire_smoke", "pending_human_verification", True, 0.97))
        self.assertEqual(self.call("GET", f"/api/admin/evidence/{got['evidence'][0]['id']}/content", self.chief, 200).content[:3], b"\xff\xd8\xff")

    def test_bad_uploads_are_refused(self):
        self.call("POST", self.URL, self.chief, 415, content=b"hello", headers={"Content-Type": "image/png"})
        self.call("POST", self.URL, self.chief, 422, content=b"\x89PNG\r\n\x1a\nbroken", headers={"Content-Type": "image/png"})
        self.call("POST", self.URL, self.chief, 422, content=b"not a video", headers={"Content-Type": "video/mp4"})
        self.call("POST", "/api/admin/analyse?city=Noida&material=real", self.chief, 422, content=b"x")
        self.call("POST", self.URL, self.staff("police_ops", ("Agra",)), 403, content=b"x")

    def test_live_reader_skips_to_the_newest_picture(self):
        path = tempfile.mkdtemp() + "/c.mp4"
        clip(path)
        got = []
        for _, frame in runner._live(path):  # a file arrives far faster than it is handled here
            got.append(frame)
            time.sleep(0.2)
        self.assertLess(len(got), 10)
        self.assertGreater(len(got), 0)

    def test_runner_sends_events_and_stills(self):
        d = self.call("POST", "/api/admin/devices", self.chief, 201, json={"kind": "camera", "name": "Gate 1", "city": "Noida", "lat": 28.5, "lon": 77.3, "legal_auth_ref": "ORDER-1"}).json()
        path = tempfile.mkdtemp() + "/c.mp4"
        clip(path)
        fake = Scripted()
        fake.scores = {"smoke": 0.9}
        self.client.headers["Authorization"] = f"Bearer {d['device_key']}"
        try:
            with mock.patch.object(analysis, "models", lambda: fake):
                self.assertEqual(runner.watch(self.client, path, None, is_test=True), 12)
        finally:
            del self.client.headers["Authorization"]
        found = [i for i in self.call("GET", "/api/admin/incidents", self.chief).json()["incidents"] if i["source_id"] == d["id"]]
        self.assertEqual([(i["category_code"], i["is_test"]) for i in found], [("fire_smoke", True)])
        self.call("GET", f"/api/admin/devices/{d['id']}/snapshot", self.chief, 200)
