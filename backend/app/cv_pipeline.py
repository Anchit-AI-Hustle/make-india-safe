"""Real CPU-executable OpenCV video/frame cue detector for Make India Safe.

Separates observed physical cues from AI triage scores. Never outputs legal guilt,
criminal intent, or demographic risk scores.
"""

import time
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np


def analyze_frame_pair(
    prev_bgr: np.ndarray,
    curr_bgr: np.ndarray,
    background_bgr: Optional[np.ndarray] = None,
    expected_flow_dir: Tuple[float, float] = (1.0, 0.0),
) -> Dict[str, object]:
    """Run real OpenCV signal analysis on a pair of RGB/BGR frames."""
    t0 = time.perf_counter()

    prev_gray = cv2.cvtColor(prev_bgr, cv2.COLOR_BGR2GRAY)
    curr_gray = cv2.cvtColor(curr_bgr, cv2.COLOR_BGR2GRAY)

    # 1. Motion energy (crash / crowd surge proxy cue)
    diff = cv2.absdiff(prev_gray, curr_gray)
    _, motion_mask = cv2.threshold(diff, 25, 255, cv2.THRESH_BINARY)
    motion_ratio = float(np.count_nonzero(motion_mask)) / float(motion_mask.size)

    # 2. Fire hue cue (HSV orange-red high-value region)
    hsv = cv2.cvtColor(curr_bgr, cv2.COLOR_BGR2HSV)
    lower_fire = np.array([5, 140, 180], dtype=np.uint8)
    upper_fire = np.array([35, 255, 255], dtype=np.uint8)
    fire_mask = cv2.inRange(hsv, lower_fire, upper_fire)
    fire_ratio = float(np.count_nonzero(fire_mask)) / float(fire_mask.size)

    # 3. Wrong-way flow cue using dense Farneback optical flow on downscaled frame
    small_prev = cv2.resize(prev_gray, (160, 120))
    small_curr = cv2.resize(curr_gray, (160, 120))
    flow = cv2.calcOpticalFlowFarneback(
        small_prev, small_curr, None, 0.5, 2, 9, 2, 5, 1.1, 0
    )
    mag, _ = cv2.cartToPolar(flow[..., 0], flow[..., 1])
    active = mag > 1.2
    opposing_ratio = 0.0
    if np.any(active):
        fx = float(np.mean(flow[..., 0][active]))
        fy = float(np.mean(flow[..., 1][active]))
        ex, ey = expected_flow_dir
        norm = max((fx * fx + fy * fy) ** 0.5, 1e-6)
        enorm = max((ex * ex + ey * ey) ** 0.5, 1e-6)
        dot = (fx * ex + fy * ey) / (norm * enorm)
        if dot < -0.5:
            opposing_ratio = abs(dot)

    # 4. Unattended static object cue vs clean background reference
    static_object_ratio = 0.0
    if background_bgr is not None:
        bg_gray = cv2.cvtColor(background_bgr, cv2.COLOR_BGR2GRAY)
        bg_diff = cv2.absdiff(bg_gray, curr_gray)
        _, fg_mask = cv2.threshold(bg_diff, 30, 255, cv2.THRESH_BINARY)
        static_only = cv2.bitwise_and(fg_mask, cv2.bitwise_not(motion_mask))
        static_object_ratio = float(np.count_nonzero(static_only)) / float(static_only.size)

    cues: List[Dict[str, object]] = []
    if fire_ratio >= 0.015:
        score = min(0.99, 0.45 + fire_ratio * 6.0)
        cues.append({
            "category_code": "fire_smoke",
            "observed_sensor_cue": f"HSV flame-band pixel ratio reached {fire_ratio:.3f}",
            "ai_triage_score": round(score, 3),
        })
    if motion_ratio >= 0.14:
        score = min(0.96, 0.40 + motion_ratio * 1.5)
        cues.append({
            "category_code": "crowd_surge",
            "observed_sensor_cue": f"Frame-diff motion surge ratio {motion_ratio:.3f}",
            "ai_triage_score": round(score, 3),
        })
    if opposing_ratio >= 0.5:
        score = min(0.95, 0.40 + opposing_ratio * 0.5)
        cues.append({
            "category_code": "wrong_way",
            "observed_sensor_cue": f"Optical flow opposing calibrated direction (score {opposing_ratio:.2f})",
            "ai_triage_score": round(score, 3),
        })
    if static_object_ratio >= 0.012:
        score = min(0.92, 0.35 + static_object_ratio * 8.0)
        cues.append({
            "category_code": "unattended_object",
            "observed_sensor_cue": f"Static foreground blob ratio {static_object_ratio:.3f} vs background",
            "ai_triage_score": round(score, 3),
        })

    latency_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "latency_ms": round(latency_ms, 2),
        "motion_ratio": round(motion_ratio, 4),
        "fire_ratio": round(fire_ratio, 4),
        "opposing_ratio": round(opposing_ratio, 4),
        "static_object_ratio": round(static_object_ratio, 4),
        "cues": cues,
        "requires_human_verification": True,
    }
