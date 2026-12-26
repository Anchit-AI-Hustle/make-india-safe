"""Real picture and video analysis on the CPU.

A detector finds people, vehicles and bags; a tracker follows them; three trained classifiers look
for flames, smoke and physical struggle; and a few plain rules turn all of that into observations.
Every result is something for a person to check. docs/ACCURACY.md has the measured results.
"""

import base64
import json
import os
import tempfile
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import cv2
import numpy as np

MODEL_DIR = Path(__file__).resolve().parent.parent / "models"
VERSION = "python-1"
SAMPLE_FPS = 4
MAX_SECONDS = 60

CLASSES = {0: "person", 1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck", 24: "backpack", 26: "handbag", 28: "suitcase"}
VEHICLES = {"car", "motorcycle", "bus", "truck"}
BAGS = {"backpack", "handbag", "suitcase"}
CROWD_LIMIT = 25
UNATTENDED_SECONDS = 20

EVENTS = {
    "fire": ("fire_smoke", "Possible fire", "critical"),
    "smoke": ("fire_smoke", "Possible smoke", "high"),
    "altercation": ("physical_altercation", "Possible physical altercation", "high"),
    "wrong_way": ("wrong_way", "Vehicle against the permitted direction", "high"),
    "fall": ("medical_fall", "Possible fall", "high"),
    "unattended": ("unattended_object", "Unattended bag", "medium"),
    "crowd": ("crowd_surge", "Crowd above the set size", "medium"),
}
SCENE_TEXT = {
    "fire": "Flames appear to be visible.",
    "smoke": "Smoke appears to be visible.",
    "altercation": "People appear to be in a physical struggle.",
}


class UnreadableMedia(ValueError):
    pass


@dataclass
class Event:
    kind: str
    score: float
    start_s: float
    end_s: float
    explanation: str
    box: Optional[List[float]]
    still: np.ndarray

    def view(self) -> Dict[str, object]:
        category, label, severity = EVENTS[self.kind]
        return {"kind": self.kind, "category_code": category, "label": label, "severity": severity, "score": round(self.score, 3),
                "start_s": round(self.start_s, 2), "end_s": round(self.end_s, 2), "explanation": self.explanation,
                "box": [round(float(v), 4) for v in self.box] if self.box is not None else None}


class Models:
    """Loads once, on first use, and runs one picture at a time."""

    def __init__(self) -> None:
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = int(os.environ.get("MIS_ANALYSIS_THREADS", "0"))
        self.detector = ort.InferenceSession(str(MODEL_DIR / "dfine-nano.onnx"), options, providers=["CPUExecutionProvider"])
        self.backbone = ort.InferenceSession(str(MODEL_DIR / "dinov2-small-int8.onnx"), options, providers=["CPUExecutionProvider"])
        heads = json.loads((MODEL_DIR / "heads.json").read_text())["heads"]
        # The crash classifier wrongly flagged 15 of 20 ordinary traffic clips, so it is not used.
        self.heads = {h["id"]: (np.frombuffer(base64.b64decode(h["weights"]), np.float32), h["bias"], h["threshold"]) for h in heads if h["id"] in SCENE_TEXT}

    def detect(self, bgr: np.ndarray, low: float = 0.25) -> List[Tuple[str, float, np.ndarray]]:
        x = cv2.cvtColor(cv2.resize(bgr, (640, 640), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32).transpose(2, 0, 1)[None] / 255
        out = dict(zip([o.name for o in self.detector.get_outputs()], self.detector.run(None, {self.detector.get_inputs()[0].name: x})))
        logits, boxes = out["logits"][0], out["pred_boxes"][0]
        best = logits.argmax(1)
        score = 1 / (1 + np.exp(-logits[np.arange(len(best)), best]))
        found = []
        for q in np.argsort(-score):
            if score[q] < low:
                break
            if int(best[q]) in CLASSES:
                cx, cy, w, h = boxes[q]
                found.append((CLASSES[int(best[q])], float(score[q]), np.clip([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], 0, 1)))
        return found

    def scene(self, bgr: np.ndarray) -> Dict[str, float]:
        rgb = cv2.cvtColor(cv2.resize(bgr, (224, 224), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
        x = ((rgb - np.float32([0.485, 0.456, 0.406])) / np.float32([0.229, 0.224, 0.225])).transpose(2, 0, 1)[None]
        h = self.backbone.run(None, {self.backbone.get_inputs()[0].name: x})[0][0]
        f = np.concatenate([h[0], h[1:].mean(0)])
        return {name: float(1 / (1 + np.exp(-(w @ f + bias)))) for name, (w, bias, _) in self.heads.items()}


_models: Optional[Models] = None
_load = threading.Lock()


def models() -> Models:
    global _models
    with _load:
        if _models is None:
            _models = Models()
        return _models


def _iou(a, b) -> float:
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    return w * h / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h)


def _grown(b, pad):
    w, h = (b[2] - b[0]) * pad, (b[3] - b[1]) * pad
    return [b[0] - w, b[1] - h, b[2] + w, b[3] + h]


def _centre(b):
    return np.array([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])


@dataclass
class Track:
    cls: str
    points: List[Tuple[float, np.ndarray, float]] = field(default_factory=list)
    alone_since: Optional[float] = None

    @property
    def box(self):
        return self.points[-1][1]


class Watcher:
    """Follows one camera or clip. Feed pictures in time order; `finish` returns the events."""

    def __init__(self, direction: Optional[List[float]] = None, single: bool = False) -> None:
        self.m, self.direction, self.single = models(), direction, single
        self.tracks: List[Track] = []
        self.open: Dict[str, Event] = {}
        self.done: List[Event] = []
        self.fresh: List[Event] = []
        self.recent: Dict[str, List[float]] = {}
        self.next_scene = 0.0
        self.most = {"people": 0, "vehicles": 0}

    def _raise(self, kind: str, t: float, score: float, text: str, box, frame, key: str = "", since: Optional[float] = None) -> None:
        now = self.open.get(kind + key)
        if now and t - now.end_s <= 6:
            now.end_s = t
            if score > now.score:
                now.score, now.explanation, now.box, now.still = score, text, box, frame
            return
        if now:
            self.done.append(now)
        event = Event(kind, score, t if since is None else since, t, text, box, frame)
        self.open[kind + key] = event
        self.fresh.append(event)

    def _follow(self, t: float, found) -> List[Track]:
        pairs = []
        for i, k in enumerate(self.tracks):
            places = [k.box]
            if len(k.points) > 1:  # also where it would be if it kept moving
                (t0, b0, _), (t1, b1, _) = k.points[-2:]
                places.append(b1 + np.tile(_centre(b1) - _centre(b0), 2) / max(t1 - t0, 1e-3) * (t - t1))
            for j, (cls, score, b) in enumerate(found):
                if (cls == k.cls or (cls in VEHICLES and k.cls in VEHICLES)):
                    overlap = max(_iou(_grown(p, 0.3), _grown(b, 0.3)) for p in places)
                    if overlap > 0.1:  # low, because a falling person changes shape between two pictures
                        pairs.append((overlap, i, j))
        used_i, used_j, live = set(), set(), []
        for _, i, j in sorted(pairs, reverse=True, key=lambda p: p[0]):
            if i not in used_i and j not in used_j:
                used_i.add(i)
                used_j.add(j)
                self.tracks[i].points.append((t, found[j][2], found[j][1]))
                live.append(self.tracks[i])
        for j, (cls, score, b) in enumerate(found):
            if j not in used_j and score >= 0.45:
                self.tracks.append(Track(cls, [(t, b, score)]))
        self.tracks = [k for k in self.tracks if t - k.points[-1][0] <= 1.5]
        for k in self.tracks:
            k.points = [p for p in k.points if t - p[0] <= 60]
        return live

    def step(self, t: float, frame: np.ndarray) -> List[Event]:
        """Returns the events that began with this picture."""
        self.fresh = []
        aspect = frame.shape[1] / frame.shape[0]
        found = self.m.detect(frame)
        people = [b for c, s, b in found if c == "person" and s >= 0.4]
        self.most["people"] = max(self.most["people"], len(people))
        self.most["vehicles"] = max(self.most["vehicles"], sum(c in VEHICLES and s >= 0.4 for c, s, _ in found))
        live = [k for k in self._follow(t, found) if len(k.points) >= 3]

        if t >= self.next_scene:
            self.next_scene = t + 1
            for name, p in self.m.scene(frame).items():
                seen = self.recent.setdefault(name, [])
                seen.append(p)
                del seen[:-3]
                if (len(seen) >= 2 or self.single) and np.mean(seen) >= self.m.heads[name][2] and (name != "altercation" or len(people) >= 2):
                    self._raise(name, t, float(np.mean(seen)), SCENE_TEXT[name], None, frame)

        if len(people) > CROWD_LIMIT:
            self._raise("crowd", t, min(1.0, len(people) / (CROWD_LIMIT * 1.5)), f"{len(people)} people counted; the limit is {CROWD_LIMIT}.", None, frame)

        for k in live:
            score = float(np.median([p[2] for p in k.points[-5:]]))
            key = str(id(k))
            if k.cls in VEHICLES and self.direction:
                window = [p for p in k.points if p[0] >= t - 2]
                moved = (_centre(window[-1][1]) - _centre(window[0][1])) * [aspect, 1]
                allowed = np.array(self.direction) * [aspect, 1]
                length = float(np.linalg.norm(moved))
                if len(window) >= 4 and length > 0.6 * (k.box[3] - k.box[1]):
                    cos = float(moved @ allowed / (length * np.linalg.norm(allowed) + 1e-9))
                    if cos < -0.7:
                        self._raise("wrong_way", t, score * -cos, f"A {k.cls} moved against the permitted direction.", k.box, frame, key)
            if k.cls == "person":
                shape = [(p[0], (p[1][3] - p[1][1]) / max((p[1][2] - p[1][0]) * aspect, 1e-3), p[1][1]) for p in k.points]
                low = [s for s in shape if s[0] >= t - 1.2]
                before = [s for s in shape if low and low[0][0] - 2.5 <= s[0] < low[0][0]]
                if len(low) >= 3 and low[-1][0] - low[0][0] >= 0.7 and all(s[1] < 0.85 for s in low) and len(before) >= 2 \
                        and all(s[1] > 1.3 for s in before[:max(2, len(before) // 2)]) and low[-1][2] > before[0][2]:
                    self._raise("fall", t, score, "A person went from upright to lying within about two seconds and stayed down.", k.box, frame, key)
            if k.cls in BAGS:
                size = k.box[3] - k.box[1]
                near = any(np.linalg.norm((np.array([(p[0] + p[2]) / 2, p[3]]) - [(k.box[0] + k.box[2]) / 2, k.box[3]]) * [aspect, 1]) < max(size * 2.5, (p[3] - p[1]) * 0.8) for p in people)
                still = all(np.linalg.norm((_centre(p[1]) - _centre(k.box)) * [aspect, 1]) <= size * 0.33 for p in k.points if k.alone_since is not None and p[0] >= k.alone_since)
                if near or not still:
                    k.alone_since = None
                elif k.alone_since is None:
                    k.alone_since = t
                elif t - k.alone_since >= UNATTENDED_SECONDS:
                    self._raise("unattended", t, score, f"A {k.cls} has been still with nobody near it for {round(t - k.alone_since)} seconds.", k.box, frame, key, k.alone_since)
        return self.fresh

    def finish(self) -> List[Event]:
        return sorted(self.done + list(self.open.values()), key=lambda e: e.start_s)


def _frames(path: str) -> Iterator[Tuple[float, np.ndarray]]:
    cap = cv2.VideoCapture(path)
    try:
        fps = cap.get(cv2.CAP_PROP_FPS)
        fps = fps if 1 <= fps <= 240 else 25.0
        index, wanted = 0, 0.0
        while cap.grab():
            t = index / fps
            index += 1
            if t > MAX_SECONDS:
                break
            if t + 1e-6 < wanted:
                continue
            ok, frame = cap.retrieve()
            if ok:
                wanted += 1 / SAMPLE_FPS
                yield t, _small(frame)
    finally:
        cap.release()


def _small(frame: np.ndarray, side: int = 1280) -> np.ndarray:
    scale = side / max(frame.shape[:2])
    return cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else frame


def jpeg(frame: np.ndarray, quality: int = 85) -> bytes:
    return cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()


def analyse(data: bytes, video: bool, direction: Optional[List[float]] = None) -> Tuple[Dict[str, object], List[Event]]:
    """Analyses one picture or clip and returns a summary and its events."""
    started, seen, size, last = time.perf_counter(), 0, (0, 0), 0.0
    watcher = Watcher(direction, single=not video)
    if video:
        with tempfile.NamedTemporaryFile(suffix=".video") as f:
            f.write(data)
            f.flush()
            for t, frame in _frames(f.name):
                watcher.step(t, frame)
                seen, size, last = seen + 1, frame.shape[1::-1], t
    else:
        frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if frame is not None:
            frame = _small(frame)
            watcher.step(0.0, frame)
            seen, size = 1, frame.shape[1::-1]
    if not seen:
        raise UnreadableMedia("No picture could be read from this file")
    took = time.perf_counter() - started
    events = watcher.finish()
    return {
        "analysis_version": VERSION, "pictures_analysed": seen, "seconds_analysed": round(last, 2), "width": size[0], "height": size[1],
        "took_seconds": round(took, 2), "most_people_at_once": watcher.most["people"], "most_vehicles_at_once": watcher.most["vehicles"],
        "events": [e.view() for e in events],
    }, events
