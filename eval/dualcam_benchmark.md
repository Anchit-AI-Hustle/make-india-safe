# Dual-Camera Multi-Agent Evaluation & Domain-Shift Protocol (India Only)

This document defines the honest, dataset-backed evaluation protocol for the six independent data-science agents and the multi-agent fusion coordinator (`Suraksha Samanvayak`) in `packages/engine/src/dualcam.ts`.

## 1. Hardware & Scope Disclosures
- **Rig Mode:** `dual_cam_paired` (`cam_user_facing` + `cam_front_facing`).
- **Blind-Spot Flag:** `blind_spot_flag: true` (two directional lenses only; NOT 360-degree surveillance).
- **Geography:** India only (`region: "IN"`), targeting Indian urban/highway corridors, monsoon/dust/glare lighting, mixed heterogeneous traffic (two-wheelers, auto-rickshaws, heavy vehicles, pedestrians), and Indian emergency helplines (`112`, `108`, `101`, `1033`, `181`, `14416`).
- **Honesty Policy:** Metrics below explicitly separate **Measured Local Baselines** (from `eval/results/`), **Synthetic Harness Verification** (`eval/results/dualcam_synthetic_eval.json`), and **Planned Public Dataset Benchmark Protocol** (not yet trained/executed on raw external corpora in CI).

## 2. Dataset-Backed Benchmark Matrix

| Internal Agent | Indian Display Name | Target Public Datasets | Primary Metrics | Domain-Shift Stress Tests (India) | Status |
| --- | --- | --- | --- | --- | --- |
| `body_gesture_agent` | Mudra Mitra | NTU RGB+D, Drive&Act / DMD, UCF-Crime | Top-1 F1, Fall Recall, Slump FPR, Calibration ECE | Low cabin lux (< 15 lux), Indian attire occlusion, vibrating cabin frames | Planned external benchmark; deterministic kinematics & quality-gate verified in `dualcam_eval.ts` |
| `hand_object_agent` | Haath Nazar | Drive&Act / DMD, VIRAT | mAP@0.5, Unattended-Bag Recall, Handheld Distraction FPR | Partial steering occlusion, dark cabin lighting, crowded transit bags | Planned external benchmark; persistence & track_conf gates verified in `dualcam_eval.ts` |
| `vehicle_compliance_agent` | Sadak Sathi | BDD100K, IDD (Indian Driving Dataset) | Lane-Drift Precision/Recall, Wrong-Way FPR, Homography Error (m) | Unmarked Indian lanes, monsoon glare, dense mixed two-wheeler/auto-rickshaw traffic | Planned external benchmark; homography `degraded` gate verified in `dualcam_eval.ts` |
| `perimeter_threat_agent` | Seema Prahari | UCF-Crime, ShanghaiTech, VIRAT | Frame-level AUC, Crowd Surge Recall, Abandoned-Object FPR | High baseline Indian transit crowd density (> 3 pax/m2), dusk/night CCTV noise | Planned external benchmark; dwell-time survival & surge divergence verified in `dualcam_eval.ts` |
| `vitals_proxy_agent` | Swasthya Sanket | UBFC-rPPG / Thermal ROI subsets | MAE (BPM), SNR Gate Rejection Rate | Vehicle road vibration, motion artifacts > 0.35, distance > 1.8m | Hard SNR gate (>= 12 dB) verified in `dualcam_eval.ts`; non-medical proxy only |
| `speech_lip_anomaly_agent` | Vaani Sanket | XD-Violence (audio-visual), Indian multilingual distress sets | Corroboration Precision, Standalone Escalation Rate (must be 0%) | Indian road horn/engine noise (SNR < 8 dB), 30+ Indian/global languages | Strictly non-evidentiary corroboration; standalone escalation blocked in `dualcam_eval.ts` |

## 3. Existing Measured Engine Baselines (Already Verified in This Repo)
- **D-FINE nano object detector (COCO val2017, 600 images):** AP 38.6%, AP50 56.1%, median 62 ms on 4 CPU threads.
- **Fire classifier head (FASDD held-out n=900, threshold 0.50):** Precision 87.7%, Recall 94.5%, AUC 0.986, ordinary road FPR 1.7%.
- **Smoke classifier head (FASDD held-out n=900, threshold 0.50):** Precision 81.5%, Recall 95.4%, AUC 0.981, ordinary road FPR 0.0%.
- **Collision head (45 unseen CCTV clips, threshold 0.66):** Recall 76.0%, Precision 55.9%, clip FPR 75.0% (explicitly marked experimental; requires human review).
- **Altercation head (threshold 0.677):** Mixed clips Precision 93.4% / Recall 83.6%; UCF CCTV-only Precision 87.5% / Recall 35.9%; bus violence split Precision 72.6% / Recall 43.6%.

## 4. Domain-Shift & False-Positive Acceptance Criteria (Before Field Deployment in India)
1. **Zero Standalone Non-Evidentiary Escalation:** `speech_lip_anomaly_agent` alone must NEVER produce `ELEVATED` or `CRITICAL` triage severity (0% standalone escalation rate).
2. **Hard Vitals SNR Gate:** `vitals_proxy_agent` must output `quality_gate: "unsupported"` and `score: 0` on 100% of frames with `roi_snr_db < 12`, `distance_m > 1.8`, or `motion_artifact > 0.35`.
3. **Homography Calibration Gate:** `vehicle_compliance_agent` must output `quality_gate: "degraded"` and `calibration_ok: false` on 100% of uncalibrated frames.
4. **Human SPOC Gate:** 100% of triaged events must carry `requires_spoc_approval: true`, `auto_dispatch: false`, `blind_spot_flag: true`, and `region: "IN"`.

## 5. Running the Synthetic Verification Harness
```bash
npx tsx eval/dualcam_eval.ts
```
This runs the deterministic dual-camera multi-agent pipeline over labeled positive, negative, degraded, and domain-shift synthetic test cases and writes a reproducible JSON report to `eval/results/dualcam_synthetic_eval.json`.
