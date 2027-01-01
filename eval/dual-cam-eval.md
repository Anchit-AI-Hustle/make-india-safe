# Dual-camera multi-agent evaluation plan

Status: architecture and deterministic fusion are implemented and unit tested.
No accuracy number is claimed for the new agents until the dataset runs below
are executed and recorded in eval/results/. Honest gates beat invented scores.

## Agents, datasets, domain shift

| Agent | Benchmark datasets | Domain-shift slices to report |
| --- | --- | --- |
| body_gesture_agent | NTU RGB+D, UCF-Crime, XD-Violence, Drive&Act | night, rain, seated vs standing, Indian street clothing, camera height |
| hand_object_agent | VIRAT, UCF-Crime, Drive&Act | occlusion, small objects, crowded platforms, gloves |
| vehicle_compliance_agent | BDD100K, DMD | unmarked lanes, mixed two-wheeler traffic, signal glare, monsoon |
| perimeter_threat_agent | ShanghaiTech, VIRAT, UCF-Crime | festival density, queues vs surges, shadows and reflections |
| vitals_proxy_agent | Drive&Act | motion artefact, low light, distance beyond 3 m must hard-gate off |
| speech_lip_anomaly_agent | XD-Violence | traffic noise, multiple speakers, muted audio must report unsupported |

## Metrics per agent

- Precision, recall and false positives per camera-hour at the shipped threshold.
- Calibration curve and expected calibration error for score vs human-verified outcome.
- Quality-gate coverage: share of frames ok, degraded and unsupported, by slice.
- Fusion: consensus vs single-agent precision, conflict-score usefulness, SPOC overturn rate.
- Latency on edge hardware and frames analysed per second at the shipped sample rate.

## Rules

- A dataset result never becomes a product claim without a held-out domain-shift slice.
- Non-evidentiary agents (vitals proxy, speech and lip cues) are evaluated only as
  corroboration. They never raise severity alone and never label a person impaired.
- Every published number names dataset, split, threshold, date and code version.
