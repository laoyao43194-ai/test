# Image Preprocessing for Recognition

A Python preprocessing module designed for recognition pipelines operating in scenes with strong glare (specular highlights) and uneven shadows. It improves contrast and normalises illumination so that downstream detectors or classifiers receive a cleaner, more consistent input image.

## Features

| Step | What it does |
|------|-------------|
| **Glare suppression** | Detects blown-out pixels above a configurable luminance threshold and reconstructs them via Navier-Stokes inpainting |
| **Illumination correction** | Estimates the low-frequency lighting gradient with a large Gaussian blur and divides it out, flattening shadows and directional lighting |
| **CLAHE contrast enhancement** | Applies Contrast Limited Adaptive Histogram Equalisation in Lab colour space so local contrast is boosted without shifting hue |
| **Gamma correction** *(optional)* | Lifts dark (shadow) regions non-linearly without further clipping highlights |
| **NL-Means denoising** *(optional)* | Removes sensor/compression noise that contrast enhancement can amplify |

## Requirements

```
pip install -r requirements.txt
```

Requires Python 3.8+ and OpenCV 4.8+.

## Quick start

### As a library

```python
import cv2
from preprocess import preprocess

img = cv2.imread("scene.jpg")
enhanced = preprocess(img)
cv2.imwrite("scene_enhanced.jpg", enhanced)
```

### As a command-line tool

```bash
# Default pipeline (glare + illumination + CLAHE)
python preprocess.py input.jpg output.jpg

# Also apply gamma lifting (1.5) and final denoising
python preprocess.py input.jpg output.jpg --gamma 1.5 --denoise

# Aggressive glare threshold (lower = more aggressive)
python preprocess.py input.jpg output.jpg --glare-threshold 210

# CLAHE only (skip glare and illumination steps)
python preprocess.py input.jpg output.jpg --no-glare --no-illumination
```

Run `python preprocess.py --help` for all options.

## API reference

### `preprocess(image, ...)` — full pipeline

```python
result = preprocess(
    image,                       # BGR or grayscale uint8 ndarray
    suppress_glare_flag=True,    # enable glare inpainting
    glare_threshold=230,         # luminance cutoff for glare (0-255)
    inpaint_radius=7,            # neighbourhood radius for inpainting
    correct_illumination_flag=True,
    blur_kernel_fraction=0.1,    # fraction of short-side used as blur kernel
    clahe_clip_limit=3.0,        # CLAHE clip limit
    clahe_tile_grid=(8, 8),      # CLAHE tile grid
    gamma=None,                  # e.g. 1.5 to lift shadows
    denoise_flag=False,
    denoise_h=10.0,              # NL-means filter strength
)
```

### Individual functions

| Function | Description |
|----------|-------------|
| `suppress_glare(image, glare_threshold, inpaint_radius)` | Inpaint over bright specular highlights |
| `correct_illumination(image, blur_kernel_fraction)` | Flatten uneven illumination / shadow gradient |
| `enhance_contrast_clahe(image, clip_limit, tile_grid_size)` | CLAHE contrast boost in Lab space |
| `enhance_contrast_gamma(image, gamma)` | Gamma correction |
| `denoise(image, h, ...)` | Non-local Means denoising |
| `process_file(input_path, output_path, **kwargs)` | Read → process → save helper |

## Tuning guide

- **Heavy glare**: lower `glare_threshold` (e.g. 210) and increase `inpaint_radius` (e.g. 11).
- **Wide shadows**: increase `blur_kernel_fraction` (e.g. 0.15–0.2).
- **Low-contrast scene**: raise `clahe_clip_limit` (e.g. 4.0) or add `gamma=1.5`.
- **Noisy sensor**: enable `denoise_flag=True`; raise `denoise_h` for stronger smoothing.
