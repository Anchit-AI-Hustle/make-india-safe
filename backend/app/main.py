"""Make India Safe API."""

import asyncio
import contextlib
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Deque, Dict

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .auth import client_ip
from .config import BASE_DIR, MAX_BODY, MAX_PICTURE, MAX_VIDEO, data_key, production
from .db import init_db, read
from .records import apply_retention
from .routers import analysis, auth, citizen, devices, drishti, incidents, notices, publishing, staff

log = logging.getLogger("make-india-safe")


async def _hourly() -> None:
    while True:
        try:
            await asyncio.to_thread(apply_retention)
        except Exception:
            log.exception("The retention job failed and will run again in an hour")
        await asyncio.sleep(3600)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    data_key()  # stop at once if the encryption key is missing or wrong
    init_db()
    job = asyncio.create_task(_hourly())
    yield
    job.cancel()


_docs = not production()
app = FastAPI(title="Make India Safe API", version="2.0.0", lifespan=lifespan, docs_url="/docs" if _docs else None, redoc_url=None, openapi_url="/openapi.json" if _docs else None)

_hits: Dict[str, Deque[float]] = defaultdict(deque)
_LIMIT = int(os.environ.get("MIS_RATE_LIMIT_PER_MIN", "180"))


def _too_many(ip: str) -> bool:
    now = time.monotonic()
    if len(_hits) > 10_000:
        for key in [k for k, v in _hits.items() if not v or now - v[-1] > 60]:
            del _hits[key]
    seen = _hits[ip]
    while seen and now - seen[0] > 60:
        seen.popleft()
    if len(seen) >= _LIMIT:
        return True
    seen.append(now)
    return False


def _body_limit(path: str) -> int:
    if path == "/api/admin/analyse":
        return MAX_VIDEO
    return MAX_PICTURE if path.startswith("/api/devices/") else MAX_BODY


@app.middleware("http")
async def guard(request: Request, call_next):
    path = request.url.path
    length = request.headers.get("content-length")
    if length is None and "transfer-encoding" in request.headers:
        response = JSONResponse({"detail": "Send a Content-Length header"}, 411)
    elif length and (not length.isdigit() or int(length) > _body_limit(path)):
        response = JSONResponse({"detail": "This request is too large"}, 413)
    elif path.startswith("/api/") and path != "/api/health" and _too_many(client_ip(request)):
        response = JSONResponse({"detail": "Too many requests. Wait a minute and try again."}, 429)
    else:
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()"
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif not path.startswith("/docs"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; "
            "connect-src 'self' https://nominatim.openstreetmap.org; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    if production():
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


_origins = [o.strip() for o in os.environ.get("MIS_CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Authorization", "Content-Type", "Idempotency-Key"], expose_headers=["X-Two-Step", "X-Taken-At"])


@app.get("/health")
@app.get("/api/health")
def health():
    with read() as conn:
        conn.execute("SELECT 1 FROM categories LIMIT 1").fetchone()
    return {"status": "ok", "service": "make-india-safe", "version": app.version}


for part in (auth, staff, incidents, publishing, notices, devices, analysis, drishti, citizen):
    app.include_router(part.router)


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "DELETE"], include_in_schema=False)
def unknown(rest: str):
    return JSONResponse({"detail": "Not found"}, 404)


for _web in (BASE_DIR / "web", BASE_DIR.parent / "web"):
    if _web.exists():
        app.mount("/", StaticFiles(directory=str(_web), html=True), name="web")
        break
