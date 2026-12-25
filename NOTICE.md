# Third-party models, data and licences

## Models in this repository

| File | Source | Licence |
| --- | --- | --- |
| `dfine-nano.onnx` | D-FINE nano, `ustc-community/dfine-nano-coco` | Apache-2.0 |
| `dinov2-small-int8.onnx` | DINOv2 small, `facebook/dinov2-small`, converted and quantised | Apache-2.0 |
| `yamnet.onnx` | YAMNet, `google/yamnet/1`, converted | Apache-2.0 |
| `heads.json` | Linear classifiers trained here with `eval/train_heads.py` | See below |

## Data used to train or measure

No training footage is in this repository.

| Data | Used for | Stated licence |
| --- | --- | --- |
| FASDD, `seawsurf/fire_smoke_dataset_fasdd_cv` | Fire and smoke | CC BY 4.0 |
| `justjuu/traffic-accident-cctv-object-detection` | Crash areas | CC0 1.0 |
| `farazv2/violence-detection-violence-class` | Altercation | MIT, as stated by its publisher |
| `pkar443/bus-violence` | Altercation | Apache-2.0, as stated by its publisher |
| COCO 2017 | Ordinary scenes, detector measurement | Annotations CC BY 4.0, photos under their Flickr licences |
| `pavitemple/Accident-Videos` | Measurement only | None stated |

The violence collection repackages older research sets, including UCF-Crime. The original terms may be narrower than the publisher states. Have this checked, or retrain on your own authorised footage, before commercial or government use.

## Test picture

`e2e/fixtures/cattle-still.webm` is one still photo repeated: COCO val2017 image 124636, http://farm7.staticflickr.com/6179/6186207005_4c1eca67e8_z.jpg, CC BY 2.0. Changed: resized and turned into a six-second clip.

Map data in the app is from OpenStreetMap contributors, ODbL.
