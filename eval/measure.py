"""Measures backend/app/analysis.py itself, the code that runs in production.

    measure.py scene    IMAGE_ROOT HELD_OUT_JSON OUT_JSON      fire and smoke on held-out pictures
    measure.py detector IMAGE_DIR instances_val2017.json IDS_JSON OUT_JSON
    measure.py clips    CLIP_ROOT OUT_JSON                     what is raised on real CCTV clips, and speed

Data: FASDD (fire and smoke), COCO val2017, and the Accident-Videos CCTV set. None of it is in this repository.
"""

import contextlib
import io
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
from app import analysis

m = analysis.models()


def scene(root, held_out, out):
    items = json.load(open(held_out))
    got = [(set(kinds), m.scene(cv2.imread(f"{root}/{name}"))) for name, kinds in items]
    result = {}
    for head in ("fire", "smoke"):
        t = m.heads[head][2]
        tp = sum(head in k and p[head] >= t for k, p in got)
        fp = sum(head not in k and p[head] >= t for k, p in got)
        fn = sum(head in k and p[head] < t for k, p in got)
        result[head] = {"pictures": len(got), "found": tp, "false_alarms": fp, "missed": fn, "precision": round(tp / (tp + fp), 3), "recall": round(tp / (tp + fn), 3)}
    json.dump(result, open(out, "w"), indent=1)
    print(result)


def detector(images, truth, ids, out):
    from pycocotools.coco import COCO
    from pycocotools.cocoeval import COCOeval

    with contextlib.redirect_stdout(io.StringIO()):
        gt = COCO(truth)
    by_name = {c["name"]: c["id"] for c in gt.dataset["categories"]}
    ids, found, ms = json.load(open(ids)), [], []
    for i in ids:
        im = cv2.imread(f"{images}/{gt.imgs[i]['file_name']}")
        h, w = im.shape[:2]
        t = time.perf_counter()
        seen = m.detect(im, 0.02)
        ms.append((time.perf_counter() - t) * 1000)
        found += [{"image_id": i, "category_id": by_name[c], "bbox": [float(b[0] * w), float(b[1] * h), float((b[2] - b[0]) * w), float((b[3] - b[1]) * h)], "score": s} for c, s, b in seen]
    with contextlib.redirect_stdout(io.StringIO()):
        e = COCOeval(gt, gt.loadRes(found), "bbox")
        e.params.imgIds, e.params.catIds = ids, [by_name[c] for c in analysis.CLASSES.values()]
        e.evaluate()
        e.accumulate()
        e.summarize()
    result = {"photos": len(ids), "classes": list(analysis.CLASSES.values()), "ap": round(float(e.stats[0]), 3), "ap50": round(float(e.stats[1]), 3), "median_ms": round(float(np.median(ms)))}
    json.dump(result, open(out, "w"), indent=1)
    print(result)


def clips(root, out):
    rows = []
    for f in sorted(Path(root).glob("*/*.mov")):
        summary, _ = analysis.analyse(f.read_bytes(), True)
        rows.append({"kind": f.parent.name, "seconds": summary["seconds_analysed"], "took": summary["took_seconds"], "pictures": summary["pictures_analysed"], "raised": [e["kind"] for e in summary["events"]]})
    ordinary = [r for r in rows if r["kind"] == "TrafficVideo"]
    result = {
        "clips": len(rows), "ordinary_clips": len(ordinary), "ordinary_clips_with_any_alert": sum(bool(r["raised"]) for r in ordinary),
        "seconds_of_work_per_second_of_video": round(sum(r["took"] for r in rows) / sum(r["seconds"] for r in rows), 2), "rows": rows,
    }
    json.dump(result, open(out, "w"), indent=1)
    print({k: v for k, v in result.items() if k != "rows"})


{"scene": scene, "detector": detector, "clips": clips}[sys.argv[1]](*sys.argv[2:])
