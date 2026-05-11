# LobsterVision — AI Compliance Scanner · 龙虾智能合规检测

Replaces physical calipers with an AI vision system that measures lobster
carapace length and automatically checks catch-compliance rules.

## Features

| Feature | Detail |
|---|---|
| **Eye-socket detection** | Locates the dark semi-circular groove (眼窝) at the lobster's head |
| **Carapace measurement** | Eye-socket → carapace-end distance in mm |
| **Egg detection** | Identifies 黑子/黄子 (berried females) in the pleopod region |
| **V-notch detection** | Detects V型缺口 in the tail fan (protected broodstock) |
| **Compliance verdict** | Grade-A keeper / Too small / Oversize / Illegal – with sound cue |
| **Scale calibration** | Reference-object calibration for accurate mm readings |
| **Mobile-ready UI** | Works from a phone/tablet camera in the field |

## Compliance Logic

```
if has_eggs or has_v_notch  →  ILLEGAL_RELEASE  (🚨 ALARM)
elif length < 82.5 mm       →  TOO_SMALL        (🔴 release)
elif length > 127.0 mm      →  OVERSIZE         (🟠 check rules)
else                        →  KEEP GRADE A     (✅ green border)
```

Thresholds follow Maine DMR regulations (minimum 3¼ in / 82.55 mm,
maximum 5 in / 127.0 mm).

## Quick Start

```bash
pip install -r requirements.txt
python3 app.py          # starts on http://0.0.0.0:5000
```

Open `http://localhost:5000` in a browser. Grant camera permission and
press **SCAN** to analyse a lobster.

## API

### `POST /api/scan`

Upload a JPEG/PNG image (multipart `file` field) or send `{"image_b64": "..."}` JSON.

**Response**
```json
{
  "status": "KEEP_GRADE_A",
  "sound_cue": "GREEN_BORDER",
  "length_mm": 95.3,
  "has_eggs": false,
  "has_v_notch": false,
  "overall_confidence": 0.72,
  "border_colour_hex": "#00C800",
  "message_en": "LEGAL KEEPER — Grade A. Carapace length 95.3 mm.",
  "message_zh": "合规 — A级留存。甲壳长 95.3 mm。",
  "annotated_image_b64": "<base64 JPEG>"
}
```

### `POST /api/calibrate`

```json
{ "session_id": "abc", "ref_px": 250, "ref_mm": 100 }
```

### `GET /api/health`

Returns `{"status": "ok"}`.

## Package Structure

```
lobster_vision/
├── __init__.py       Public API exports
├── detector.py       OpenCV-based landmark detection (eye socket, carapace,
│                     eggs, V-notch)
├── measurement.py    Pixel→mm conversion and scale calibration
├── compliance.py     Regulatory decision engine
└── visualizer.py     Result overlay / annotated-image renderer

app.py                Flask web application
templates/index.html  Mobile-first UI
static/css/main.css   Dark-mode stylesheet
static/js/app.js      Camera capture, upload, API calls
tests/                pytest test suite (48 tests)
```

## Running Tests

```bash
python3 -m pytest tests/ -v
```

## Extending with ML Models

The `LobsterDetector` class is designed for easy model replacement. Override
any of the `_detect_*` private methods (e.g. with a YOLOv8 or ONNX inference
call) while keeping the `DetectionResult` return contract.

```python
from lobster_vision.detector import LobsterDetector, DetectionResult

class YOLOLobsterDetector(LobsterDetector):
    def _detect_eye_socket(self, image, mask, bbox):
        # Call your trained model here
        ...
```
