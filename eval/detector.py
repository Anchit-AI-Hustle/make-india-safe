"""Score the detector on COCO val2017. Usage: detector.py MODEL.onnx IMAGE_DIR instances_val2017.json IDS_JSON OUT.json"""
import contextlib, io, json, sys, time
import cv2, numpy as np, onnxruntime as ort
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval
model, images, truth, ids, out = sys.argv[1:6]
USED = ["person", "bicycle", "car", "motorcycle", "bus", "truck", "dog", "cow", "backpack", "handbag", "suitcase"]
opts = ort.SessionOptions(); opts.intra_op_num_threads = 4
net = ort.InferenceSession(model, opts); ids = json.load(open(ids)); found, ms = [], []
with contextlib.redirect_stdout(io.StringIO()): gt = COCO(truth)
cats = sorted(gt.getCatIds())
for i in ids:
    im = cv2.imread(f"{images}/{gt.imgs[i]['file_name']}")[:, :, ::-1]; h, w = im.shape[:2]
    x = cv2.resize(im, (640, 640)).astype(np.float32).transpose(2, 0, 1)[None] / 255
    t = time.perf_counter(); logits, boxes = net.run(None, {net.get_inputs()[0].name: x}); ms.append((time.perf_counter() - t) * 1000)
    p = 1 / (1 + np.exp(-logits[0]))
    for j in np.argsort(-p.ravel())[:200]:
        q, c = divmod(int(j), p.shape[1]); cx, cy, bw, bh = boxes[0][q]
        found.append(dict(image_id=i, category_id=cats[c], bbox=[float((cx - bw / 2) * w), float((cy - bh / 2) * h), float(bw * w), float(bh * h)], score=float(p[q, c])))
with contextlib.redirect_stdout(io.StringIO()):
    e = COCOeval(gt, gt.loadRes(found), "bbox"); e.params.imgIds = ids; e.params.catIds = [c for c in cats if gt.cats[c]["name"] in USED]; e.evaluate(); e.accumulate(); e.summarize()
r = dict(dataset="COCO val2017", images=len(ids), classes=USED, ap=round(float(e.stats[0]), 3), ap50=round(float(e.stats[1]), 3), median_ms=round(float(np.median(ms))), threads=4)
json.dump(r, open(out, "w"), indent=1); print(r)
