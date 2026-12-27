"""Train and score the linear safety classifiers on frozen DINOv2-small features.

Usage: train_heads.py FEATURE_DIR OUT_HEADS_JSON OUT_REPORT_JSON
Features are [CLS, mean patch] vectors, one row per image, saved as npz with X, y and g (source id).
Held-out images never share a source clip or a near-duplicate with training images.
"""
import base64, json, sys
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import StandardScaler

D, OUT, REPORT = sys.argv[1:4]
def load(n):
    z = np.load(f"{D}/{n}_dino.npz"); return z["X"].astype(np.float32), z["y"], z["g"]
unit = lambda x: x / np.linalg.norm(x, axis=1, keepdims=True)
def split(y, g, seed=0):
    a, b = next(GroupShuffleSplit(1, test_size=.3, random_state=seed).split(y, y, g)); return a, b

coco, _, _ = load("coco"); coco_fit, coco_test = coco[::2], coco[1::2]
fx, fy, fg = load("fire"); vx, vy, vg = load("viol")
keep = ~np.isin(vy, ["Shooting", "Vandalism", "Weaponized"]); vx, vy, vg = vx[keep], vy[keep], vg[keep]
bx, by, bg = load("bus_train"); btx, bty, _ = load("bus_test")
ax, ay, _ = load("acc_train0")
# Crash features are crops of vehicles and of touching vehicle pairs, cut out the same way as at run time.
kx, ky, _ = load("acccrop_train0"); kvx, kvy, _ = load("acccrop_val"); ktx, kty, _ = load("acccrop_test"); cx, cy, cg = load("clipcrop"); ox, _, og = load("cococrop")
photo = np.unique(og); o_fit = np.isin(og, photo[::2]); o_test = ~o_fit
fa, fb = split(fy, fg); va, vb = split(vy, vg)
vpos = np.isin(vy, ["Violence", "Assault", "Fighting"]).astype(int)
# The crash set holds augmented copies: drop training frames that nearly duplicate a held-out frame.
near = (unit(kx) @ unit(ktx).T).max(1) > .9; nearv = (unit(kvx) @ unit(ktx).T).max(1) > .9
print("crash training crops dropped as near-duplicates:", int(near.sum() + nearv.sum()), "of", len(near) + len(nearv))
kx, ky, kvx, kvy = kx[~near], ky[~near], kvx[~nearv], kvy[~nearv]

def measure(y, p, t):
    hit = p >= t; tp = int((hit & (y == 1)).sum()); fp = int((hit & (y == 0)).sum()); fn = int((~hit & (y == 1)).sum()); tn = int((~hit & (y == 0)).sum())
    r = dict(n=len(y), positives=int(y.sum()), tp=tp, fp=fp, fn=fn, tn=tn, precision=round(tp / max(tp + fp, 1), 3), recall=round(tp / max(tp + fn, 1), 3), false_alarm_rate=round(fp / max(fp + tn, 1), 3))
    if 0 < y.sum() < len(y): r.update(auc=round(roc_auc_score(y, p), 3), ap=round(average_precision_score(y, p), 3), brier=round(brier_score_loss(y, p), 3))
    return r

zeros = lambda x: np.zeros(len(x), int)
plan = {
    "fire": dict(train=[(fx[fa], np.isin(fy[fa], ["fire", "both"]).astype(int)), (coco_fit, zeros(coco_fit)), (vx[va], zeros(va))],
                 test={"FASDD held out": (fx[fb], np.isin(fy[fb], ["fire", "both"]).astype(int))}),
    "smoke": dict(train=[(fx[fa], np.isin(fy[fa], ["smoke", "both"]).astype(int)), (coco_fit, zeros(coco_fit)), (vx[va], zeros(va))],
                  test={"FASDD held out": (fx[fb], np.isin(fy[fb], ["smoke", "both"]).astype(int))}),
    "crash_region": dict(train=[(kx, ky), (kvx, kvy), (ox[o_fit], zeros(ox[o_fit]))],
                         test={"Vehicle areas in CCTV crash frames, held out": (ktx, kty)}),
    "altercation": dict(train=[(vx[va], vpos[va]), (bx, by.astype(int)), (coco_fit, zeros(coco_fit)), (ax[ay == 0], zeros(ax[ay == 0]))],
                        test={"Mixed fight clips held out": (vx[vb], vpos[vb]), "Bus violence test split": (btx, bty.astype(int)),
                              "UCF CCTV only": tuple(z[np.array(["UCF" in s for s in vg[vb]])] for z in (vx[vb], vpos[vb]))}),
}
heads, report = [], {}
for name, job in plan.items():
    X = np.vstack([x for x, _ in job["train"]]); Y = np.concatenate([y for _, y in job["train"]])
    # The operating threshold comes from training data only: 5% false alarms in cross-fitting.
    fold = np.arange(len(Y)) % 5; oof = np.zeros(len(Y))
    fit = lambda x, y: (s := StandardScaler().fit(x), LogisticRegression(C=.003, max_iter=3000, class_weight="balanced").fit(s.transform(x), y))
    for k in range(5):
        s, m = fit(X[fold != k], Y[fold != k]); oof[fold == k] = m.predict_proba(s.transform(X[fold == k]))[:, 1]
    t = float(np.clip(np.quantile(oof[Y == 0], .95), .5, .9))
    s, m = fit(X, Y); w = (m.coef_[0] / s.scale_).astype(np.float32); b = float(m.intercept_[0] - (m.coef_[0] / s.scale_ * s.mean_).sum())
    prob = lambda x: 1 / (1 + np.exp(-(x @ w + b)))
    r = {"threshold": round(t, 3), "training_images": len(Y), "tests": {k: measure(y, prob(x), t) for k, (x, y) in job["test"].items()}}
    if name == "crash_region":
        pp = prob(ox[o_test]); per = [pp[og[o_test] == f].max() for f in np.unique(og[o_test])]
        r["ordinary_road_photos_false_alarm_rate"] = round(float((np.array(per) >= t).mean()), 3)
        p = prob(cx); clip, at = np.array([g.split("@")[0] for g in cg]), np.array([float(g.split("@")[1]) for g in cg]); clips = {}
        for c in np.unique(clip):
            m1 = clip == c; q = np.array([p[m1 & (at == u)].max() for u in np.unique(at[m1])]); two = np.convolve(q, np.ones(2) / 2, "valid") if len(q) > 1 else q
            clips[c] = (int(cy[m1][0] != "TrafficVideo"), float(two.max()))
        yy, pp = (np.array(z) for z in zip(*clips.values())); r["tests"]["Unseen CCTV clips, whole clip"] = measure(yy, pp, t)
    else: r["ordinary_road_photos_false_alarm_rate"] = round(float((prob(coco_test) >= t).mean()), 3)
    heads.append(dict(id=name, dim=len(w), threshold=round(t, 4), bias=b, weights=base64.b64encode(w.tobytes()).decode())); report[name] = r
json.dump(dict(version="1", backbone="dinov2-small-int8", heads=heads), open(OUT, "w")); json.dump(report, open(REPORT, "w"), indent=1); print(json.dumps(report, indent=1))
