# Third-party models, data and licences

| File | Source | Licence |
| --- | --- | --- |
| `backend/models/dfine-nano.onnx` | D-FINE nano, `ustc-community/dfine-nano-coco` | Apache-2.0 |
| `backend/models/dinov2-small-int8.onnx` | DINOv2 small, `facebook/dinov2-small`, converted and quantised | Apache-2.0 |
| `backend/models/heads.json` | Linear classifiers trained for this project on the data below | See below |
| `web/assets/vendor/leaflet` | Leaflet | BSD-2-Clause |
| `tests/fixtures/street.jpg` | COCO val2017 image 567197 | No known copyright restrictions |

No training footage is in this repository.

| Data | Used for | Stated licence |
| --- | --- | --- |
| FASDD, `seawsurf/fire_smoke_dataset_fasdd_cv` | Fire and smoke | CC BY 4.0 |
| `farazv2/violence-detection-violence-class` | Altercation | MIT, as stated by its publisher |
| `pkar443/bus-violence` | Altercation | Apache-2.0, as stated by its publisher |
| `justjuu/traffic-accident-cctv-object-detection` | Crash areas (not used at run time) | CC0 1.0 |
| COCO 2017 | Ordinary scenes, detector measurement | Annotations CC BY 4.0, photos under their Flickr licences |
| `pavitemple/Accident-Videos` | Measurement only | None stated |

The violence collection repackages older research sets, including UCF-Crime. The original terms may be narrower than the publisher states. Have this checked, or retrain on your own authorised footage, before commercial or government use.

Map data and place search are from OpenStreetMap contributors, ODbL. The public tile and search servers are for light use. Run your own before a large launch.
