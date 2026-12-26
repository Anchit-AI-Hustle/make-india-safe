"""What the public sees, plus the lists that staff keep: advisories, places, road fixes and categories."""

from typing import Dict

from fastapi import APIRouter, Depends, HTTPException

from ..auth import COMMANDER, MANAGERS, OPERATORS, PUBLISHERS, STAFF, in_area, must_cover, need
from ..db import audit, new_id, read, utc_now, write
from ..records import fetch, rows
from ..schemas import Advisory, CategoryUpdate, Place, RoadFix, RoadFixStatus, Toggle

router = APIRouter(prefix="/api/admin", tags=["publishing"])
reader = need(STAFF)


@router.get("/public-controls")
def controls(user: Dict = Depends(reader)):
    with read() as conn:
        return {"controls": rows(conn.execute("SELECT * FROM public_layers ORDER BY locked_private, label")),
                "advisories": rows(conn.execute("SELECT * FROM advisories ORDER BY created_at DESC LIMIT 100"))}


@router.put("/public-controls/{layer_key}")
def switch_layer(layer_key: str, body: Toggle, user: Dict = Depends(need({COMMANDER}))):
    """One switch covers the whole country, so only the commander may use it."""
    with write() as conn:
        row = conn.execute("SELECT * FROM public_layers WHERE layer_key = ?", (layer_key,)).fetchone()
        if not row:
            raise HTTPException(404, "Layer not found")
        if row["locked_private"] and body.enabled:
            raise HTTPException(403, "This layer can never be made public")
        conn.execute("UPDATE public_layers SET enabled = ?, updated_by = ?, updated_at = ? WHERE layer_key = ?", (int(body.enabled), user["id"], utc_now(), layer_key))
        audit(conn, user, "public_layer_on" if body.enabled else "public_layer_off", "public_layer", layer_key)
    return {"layer_key": layer_key, "enabled": body.enabled, "locked_private": bool(row["locked_private"])}


@router.post("/advisories", status_code=201)
def publish_advisory(body: Advisory, user: Dict = Depends(need(PUBLISHERS))):
    must_cover(user, body.city)
    aid, now = new_id("adv"), utc_now()
    with write() as conn:
        conn.execute("INSERT INTO advisories VALUES (?,?,?,?,?,?,?,?,NULL)", (aid, body.title, body.body, body.advisory_type, body.severity, body.city, user["id"], now))
        audit(conn, user, "advisory_published", "advisory", aid, {"type": body.advisory_type, "severity": body.severity})
    return {"id": aid, "published": True, "created_at": now}


@router.post("/advisories/{advisory_id}/retract")
def retract(advisory_id: str, user: Dict = Depends(need(PUBLISHERS))):
    with write() as conn:
        row = fetch(conn, "advisories", advisory_id, "Advisory")
        must_cover(user, row["city"])
        if row["retracted_at"]:
            raise HTTPException(409, "This advisory was already withdrawn")
        conn.execute("UPDATE advisories SET retracted_at = ? WHERE id = ?", (utc_now(), advisory_id))
        audit(conn, user, "advisory_withdrawn", "advisory", advisory_id)
    return {"id": advisory_id, "published": False}


@router.get("/taxonomy")
def categories(user: Dict = Depends(reader)):
    with read() as conn:
        return {"categories": rows(conn.execute("SELECT * FROM categories ORDER BY domain, label"))}


@router.put("/taxonomy/{code}")
def change_category(code: str, body: CategoryUpdate, user: Dict = Depends(need({COMMANDER}))):
    changes = body.model_dump(exclude_none=True)
    if not changes:
        raise HTTPException(422, "Nothing to change")
    with write() as conn:
        done = conn.execute(f"UPDATE categories SET {', '.join(f'{k} = ?' for k in changes)}, updated_at = ? WHERE code = ?", (*changes.values(), utc_now(), code)).rowcount
        if not done:
            raise HTTPException(404, "Category not found")
        audit(conn, user, "category_changed", "category", code, {"fields": sorted(changes)})
    return {"code": code, **changes}


@router.get("/places")
def places(user: Dict = Depends(reader)):
    area, names = in_area(user)
    with read() as conn:
        return {"places": rows(conn.execute(f"SELECT * FROM places WHERE {area} ORDER BY city, name", names))}


@router.post("/places", status_code=201)
def add_place(body: Place, user: Dict = Depends(need(PUBLISHERS))):
    must_cover(user, body.city)
    pid = new_id("plc")
    with write() as conn:
        conn.execute("INSERT INTO places VALUES (?,?,?,?,?,?,?,?,?,?)", (pid, body.name, body.place_type, body.city, body.lat, body.lon, body.status, body.source_note, user["id"], utc_now()))
        audit(conn, user, "place_added", "place", pid)
    return {"id": pid, **body.model_dump()}


@router.delete("/places/{place_id}")
def remove_place(place_id: str, user: Dict = Depends(need(PUBLISHERS))):
    with write() as conn:
        must_cover(user, fetch(conn, "places", place_id, "Place")["city"])
        conn.execute("DELETE FROM places WHERE id = ?", (place_id,))
        audit(conn, user, "place_removed", "place", place_id)
    return {"deleted": True}


@router.get("/road-safety")
def road_safety(user: Dict = Depends(reader)):
    area, names = in_area(user)
    with read() as conn:
        return {
            "road_fixes": rows(conn.execute(f"SELECT * FROM road_fixes WHERE {area} ORDER BY updated_at DESC", names)),
            "hotspots": rows(conn.execute(
                "SELECT ROUND(lat, 2) AS lat, ROUND(lon, 2) AS lon, city, COUNT(*) AS incidents FROM incidents WHERE verification_status = 'verified' AND is_test = 0 AND lat IS NOT NULL"
                f" AND category_code IN ('road_crash','wrong_way','road_hazard') AND {area} GROUP BY 1, 2, 3 HAVING COUNT(*) > 1 ORDER BY incidents DESC LIMIT 50", names)),
        }


@router.post("/road-fixes", status_code=201)
def add_fix(body: RoadFix, user: Dict = Depends(need(MANAGERS | {"traffic_ops"}))):
    must_cover(user, body.city)
    fid = new_id("fix")
    with write() as conn:
        conn.execute("INSERT INTO road_fixes VALUES (?,?,?,?,?,?,?,?,?,?)", (fid, body.corridor_name, body.city, body.lat, body.lon, body.issue, body.intervention, body.status, user["id"], utc_now()))
        audit(conn, user, "road_fix_added", "road_fix", fid)
    return {"id": fid, **body.model_dump()}


@router.put("/road-fixes/{fix_id}")
def move_fix(fix_id: str, body: RoadFixStatus, user: Dict = Depends(need(MANAGERS | {"traffic_ops"}))):
    with write() as conn:
        must_cover(user, fetch(conn, "road_fixes", fix_id, "Road fix")["city"])
        conn.execute("UPDATE road_fixes SET status = ?, updated_at = ? WHERE id = ?", (body.status, utc_now(), fix_id))
        audit(conn, user, "road_fix_changed", "road_fix", fix_id, {"status": body.status})
    return {"id": fix_id, "status": body.status}
