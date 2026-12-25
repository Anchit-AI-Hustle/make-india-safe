# What it detects, and how well

The numbers come from `eval/results`. The same files feed the page shown in the control room under Accuracy. **Every alert is an observation for a person to check.** It is never a finding that an offence happened.

The status words mean: *completed and verified* has a passing test and a measurement on real pictures; *implemented but not fully validated* works in tests, without a measurement on real footage; *partially implemented* works, but not well enough to rely on.

## Measured

| What | Result on held-out pictures | Status |
| --- | --- | --- |
| People, vehicles, animals, bags | AP 0.386, AP50 0.561 on 600 COCO val2017 photos | Completed and verified |
| Fire | precision 0.877, recall 0.945 (900 pictures) | Completed and verified |
| Smoke | precision 0.815, recall 0.954 (900 pictures) | Completed and verified |
| Physical altercation | precision 0.934, recall 0.836 on mixed clips; recall 0.436 on bus footage and 0.359 on CCTV | Partially implemented |
| Collision | whole engine: found 19 of 25 crashes, and wrongly flagged 15 of 20 ordinary clips | Partially implemented. **Off unless a person turns it on, and always off for live cameras** |

Fire and smoke were measured on single pictures from the same collection they were trained on. Expect lower results on Indian street cameras until they are measured there.

## Works in tests, not yet measured on real footage

Wrong way, stationary vehicle, congestion, near miss, set speed, red light, three on a two-wheeler, person or animal on the carriageway, blocked emergency access, restricted area, unattended bag, crowd size, sudden crowd movement, possible fall, distress and glass-breaking sounds.

These are rules on top of the detector. Most need a person to mark the area first. Speed and near miss also need four measured ground points. Without them, the check does not run.

## Conditions not yet measured

Night, rain, fog, heavy occlusion and shaking cameras. There was no openly licensed Indian CCTV set to measure on. Before any use that matters, measure on footage from the cameras that will be used.

## Speed

The detector takes about 62 ms for each picture on the 4-core test machine. The whole engine ran slower than real time on that machine when analysing every sampled frame, so the live runner skips to the newest picture instead of falling behind. The time windows of the rules stretch to match. Below about two pictures a second short events are missed, and the runner writes a warning when it drops below one.
