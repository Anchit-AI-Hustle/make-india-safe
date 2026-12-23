"""Real CPU OpenCV synthetic evaluation benchmark for Make India Safe."""

import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.cv_pipeline import analyze_frame_pair


class TestCvBenchmark(unittest.TestCase):
    def test_synthetic_benchmark_metrics(self):
        h, w = 240, 320
        bg = np.full((h, w, 3), 60, dtype=np.uint8)

        # Synthetic positive cases (fire hue, motion surge, unattended static object)
        fire_frame = bg.copy()
        cv2.rectangle(fire_frame, (120, 90), (200, 170), (20, 160, 255), -1)  # BGR orange-yellow flame cue

        motion_prev = bg.copy()
        motion_curr = bg.copy()
        cv2.rectangle(motion_curr, (0, 0), (200, 200), (240, 240, 240), -1)

        bag_frame = bg.copy()
        cv2.rectangle(bag_frame, (140, 140), (190, 190), (220, 220, 220), -1)

        # Negative cases (clean identical frames)
        cases = [
            ("fire_pos", bg, fire_frame, bg, "fire_smoke", True),
            ("motion_pos", motion_prev, motion_curr, bg, "crowd_surge", True),
            ("bag_pos", bag_frame, bag_frame, bg, "unattended_object", True),
            ("clean_neg_1", bg, bg, bg, "fire_smoke", False),
            ("clean_neg_2", bg, bg, bg, "crowd_surge", False),
            ("clean_neg_3", bg, bg, bg, "unattended_object", False),
        ]

        latencies = []
        tp = fp = fn = tn = 0
        for name, prev, curr, ref_bg, target_cat, expected in cases:
            out = analyze_frame_pair(prev, curr, background_bgr=ref_bg)
            latencies.append(out["latency_ms"])
            detected = any(c["category_code"] == target_cat for c in out["cues"])
            if expected and detected:
                tp += 1
            elif expected and not detected:
                fn += 1
            elif not expected and detected:
                fp += 1
            else:
                tn += 1

        avg_ms = sum(latencies) / len(latencies)
        fps = 1000.0 / max(avg_ms, 0.01)
        precision = tp / max(tp + fp, 1)
        recall = tp / max(tp + fn, 1)
        fpr = fp / max(fp + tn, 1)
        print(
            f"[MIS_CV_BENCHMARK] cases={len(cases)} avg_latency_ms={avg_ms:.2f} fps={fps:.1f} "
            f"precision={precision:.2f} recall={recall:.2f} fpr={fpr:.2f} tp={tp} fp={fp} fn={fn} tn={tn}"
        )
        self.assertGreaterEqual(recall, 0.99)
        self.assertEqual(fp, 0)


if __name__ == "__main__":
    unittest.main()
