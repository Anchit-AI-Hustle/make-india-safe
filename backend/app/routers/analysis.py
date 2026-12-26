"""Upload a picture or a short clip and have it analysed here."""

import threading
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from starlette.concurrency import run_in_threadpool

from .. import analysis as engine
from ..auth import OPERATORS, must_cover, need
from ..config import MAX_PICTURE
from ..crypto import digest
from ..db import audit, write
from ..records import keep_evidence, picture_type, raise_incident

router = APIRouter(prefix="/api/admin", tags=["analysis"])
_busy = threading.Lock()


def _work(data: bytes, video: bool, direction, user: Dict, city: str, lat, lon, permission: str, synthetic: bool) -> Dict:
    if not _busy.acquire(blocking=False):
        raise HTTPException(503, "Another file is being analysed. Try again in a moment.", headers={"Retry-After": "10"})
    try:
        summary, events = engine.analyse(data, video, direction)
    except engine.UnreadableMedia as e:
        raise HTTPException(422, str(e))
    finally:
        _busy.release()
    sha, made = digest(data), []
    with write() as conn:
        for e in events:
            category, label, severity = engine.EVENTS[e.kind]
            iid = raise_incident(conn, user, source_type="upload", source_id=sha[:16], category_code=category, title=f"{label} in uploaded {'clip' if video else 'picture'}", city=city, lat=lat, lon=lon,
                                 observed_cue=e.explanation, score=round(e.score, 3), severity=severity, is_test=synthetic)
            keep_evidence(conn, user, iid, "still", "image/jpeg", engine.jpeg(e.still))
            made.append(iid)
        audit(conn, user, "file_analysed", "file", sha, {"permission": permission, "synthetic": synthetic, "incidents": made, "version": engine.VERSION})
    return {**summary, "file_sha256": sha, "incidents_created": made, "synthetic": synthetic}


@router.post("/analyse")
async def analyse_upload(
    request: Request,
    city: str = Query(min_length=2, max_length=80),
    permission: str = Query(min_length=4, max_length=160, description="The reference that allows this footage to be used"),
    material: Literal["real", "synthetic"] = Query(),
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
    dx: Optional[float] = Query(default=None, ge=-1, le=1),
    dy: Optional[float] = Query(default=None, ge=-1, le=1),
    user: Dict = Depends(need(OPERATORS)),
):
    must_cover(user, city)
    video = request.headers.get("content-type", "").startswith("video/")
    data = await request.body()
    if not data:
        raise HTTPException(422, "Choose a file")
    if not video and not picture_type(data):
        raise HTTPException(415, "Send a JPEG, PNG or WebP picture, or a video")
    if not video and len(data) > MAX_PICTURE:
        raise HTTPException(413, "This picture is too large")
    direction = [dx, dy] if dx is not None and dy is not None and (dx or dy) else None
    return await run_in_threadpool(_work, data, video, direction, user, city.strip(), lat, lon, permission, material == "synthetic")
