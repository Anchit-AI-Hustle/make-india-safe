"""Runs next to a camera: reads its stream, analyses it there, and sends events and stills.

    MIS_SERVER=https://... MIS_DEVICE_KEY=misd_... python -m app.runner

The stream address comes from the server's device record, or from MIS_STREAM. Video is not stored.
"""

import base64
import logging
import os
import threading
import time
import uuid
from typing import Iterator, Tuple

import cv2
import httpx
import numpy as np

from .analysis import EVENTS, SAMPLE_FPS, Watcher, _small, jpeg

log = logging.getLogger("runner")
SNAPSHOT_SECONDS = 10


def _send(call) -> None:
    """A lost connection must not stop the analysis. Each reading has an id, so sending it again is safe."""
    for wait in (0, 1, 4):
        time.sleep(wait)
        try:
            r = call()
            if r.status_code < 500:
                if r.status_code >= 400:
                    log.error("The server refused a message: %s %s", r.status_code, r.text[:200])
                return
        except httpx.HTTPError as e:
            log.warning("Could not reach the server: %s", type(e).__name__)
    log.error("Gave up on one message")


def _from_file(stream: str) -> Iterator[Tuple[float, np.ndarray]]:
    cap = cv2.VideoCapture(stream)
    fps, index = cap.get(cv2.CAP_PROP_FPS) or 25, 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                return
            yield index / fps, frame
            index += 1
    finally:
        cap.release()


def _live(stream: str) -> Iterator[Tuple[float, np.ndarray]]:
    """Always yields the newest picture, so a slow machine skips pictures instead of falling behind."""
    cap, lock, box = cv2.VideoCapture(stream), threading.Condition(), {"frame": None, "at": 0.0, "open": True}
    started = time.monotonic()

    def pull() -> None:
        while box["open"]:
            ok, frame = cap.read()
            with lock:
                box["open"] = box["open"] and ok
                if ok:
                    box["frame"], box["at"] = frame, time.monotonic() - started
                lock.notify()
        cap.release()

    threading.Thread(target=pull, daemon=True).start()
    try:
        while True:
            with lock:
                if not lock.wait_for(lambda: box["frame"] is not None or not box["open"], timeout=30) or box["frame"] is None:
                    return
                frame, at, box["frame"] = box["frame"], box["at"], None
            yield at, frame
    finally:
        box["open"] = False


def watch(client: httpx.Client, stream: str, direction, is_test: bool = False) -> int:
    """Analyses one connection to the stream. Returns the number of pictures analysed."""
    watcher, next_at, next_still, seen = Watcher(direction), 0.0, 0.0, 0
    for t, frame in _from_file(stream) if os.path.exists(stream) else _live(stream):
        if t < next_at:
            continue
        next_at = max(next_at + 1 / SAMPLE_FPS, t)
        frame, seen = _small(frame), seen + 1
        for e in watcher.step(t, frame):
            category, _, severity = EVENTS[e.kind]
            body = {"category_code": category, "observed": e.explanation, "score": round(min(1.0, e.score), 3), "severity": severity, "reading_id": uuid.uuid4().hex,
                    "still_base64": base64.b64encode(jpeg(e.still)).decode(), "is_test": is_test}
            _send(lambda: client.post("/api/devices/readings", json=body))
        if t >= next_still:
            next_still = t + SNAPSHOT_SECONDS
            _send(lambda: client.post("/api/devices/snapshot", content=jpeg(frame, 70), headers={"Content-Type": "image/jpeg"}))
    return seen


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")
    server, key = os.environ["MIS_SERVER"].rstrip("/"), os.environ["MIS_DEVICE_KEY"]
    if not server.startswith("https://") and "://localhost" not in server and "://127.0.0.1" not in server:
        raise SystemExit("MIS_SERVER must start with https://")
    with httpx.Client(base_url=server, headers={"Authorization": f"Bearer {key}"}, timeout=20) as client:
        while True:
            try:
                r = client.get("/api/devices/me")
                if r.status_code == 401:
                    raise SystemExit("The server does not accept this device key")
                r.raise_for_status()
                me = r.json()
                stream = os.environ.get("MIS_STREAM") or me["stream_url"]
                if not stream:
                    raise SystemExit("This camera has no stream address")
                log.info("%s: watching", me["name"])
                log.info("%s: stream ended after %d pictures", me["name"], watch(client, stream, me["traffic_direction"]))
            except httpx.HTTPError as e:
                log.warning("Could not reach the server: %s", type(e).__name__)
            time.sleep(10)


if __name__ == "__main__":
    main()
