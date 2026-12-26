# What it detects, and how well

Every alert is an observation for a person to check. It is never a finding that an offence happened. The numbers come from `eval/results`, made by `eval/measure.py` running the same code as the server.

## Measured

| What | Result | Status |
| --- | --- | --- |
| People, vehicles, bags | AP 0.347, AP50 0.531 on 600 COCO val2017 photos | COMPLETED AND VERIFIED |
| Fire | precision 0.886, recall 0.954 on 900 held-out pictures | COMPLETED AND VERIFIED |
| Smoke | precision 0.815, recall 0.950 on 900 held-out pictures | COMPLETED AND VERIFIED |
| Physical altercation | precision 0.934, recall 0.836 on mixed clips; recall 0.436 on bus footage and 0.359 on CCTV | PARTIALLY IMPLEMENTED |
| Crash | wrongly flagged 15 of 20 ordinary clips in an earlier measurement, so it is off | PARTIALLY IMPLEMENTED |

Fire and smoke were measured on single pictures from the collection they were trained on. On 45 real CCTV clips, 1 of 20 ordinary clips raised an alert (fire), and 3 crash clips also raised fire. Expect lower results on street cameras in India until they are measured there.

## Works in tests with scripted movement, not measured on real footage

Wrong way, possible fall, unattended bag and crowd size. IMPLEMENTED BUT NOT FULLY VALIDATED.

## Not available

Speed, red lights, helmets, seat belts, weapons, robbery or theft, number plates, identities, X-ray contents, speech and lip-reading. X-ray, thermal, sound and trace devices can send in their own alarms. This software does not judge their readings.

## Not measured

Night, rain, fog, heavy occlusion and shaking cameras. Measure on the cameras you will use before relying on this.

## Speed

About 0.8 seconds of work for each second of video on a 4-core machine, at 4 pictures a second. That is roughly one camera per 4 cores.
