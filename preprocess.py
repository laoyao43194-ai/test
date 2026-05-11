#!/usr/bin/env python3
"""
Image preprocessing module for recognition scenarios with strong glare and shadows.

This module provides functions to enhance image contrast, reduce specular
reflections, and normalize uneven illumination before passing images to
a recognition pipeline.
"""

import cv2
import numpy as np
from typing import Optional, Tuple


# ---------------------------------------------------------------------------
# Low-level helpers
# ---------------------------------------------------------------------------

def to_gray(image: np.ndarray) -> np.ndarray:
    """Convert BGR or BGRA image to single-channel grayscale."""
    if image.ndim == 2:
        return image
    if image.shape[2] == 4:
        image = cv2.cvtColor(image, cv2.COLOR_BGRA2BGR)
    return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)


def ensure_bgr(image: np.ndarray) -> np.ndarray:
    """Guarantee the image has 3 BGR channels."""
    if image.ndim == 2:
        return cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    if image.shape[2] == 4:
        return cv2.cvtColor(image, cv2.COLOR_BGRA2BGR)
    return image


# ---------------------------------------------------------------------------
# Glare / specular-highlight suppression
# ---------------------------------------------------------------------------

def suppress_glare(
    image: np.ndarray,
    glare_threshold: int = 230,
    inpaint_radius: int = 7,
) -> np.ndarray:
    """
    Detect and inpaint over-exposed (glare) regions.

    Pixels whose luminance exceeds `glare_threshold` are masked and
    reconstructed from their neighbourhood using Navier-Stokes inpainting.

    Parameters
    ----------
    image : np.ndarray
        BGR (or grayscale) input image.
    glare_threshold : int
        Luminance value (0-255) above which a pixel is considered glare.
        Lower values are more aggressive; default 230 handles strong highlights.
    inpaint_radius : int
        Neighbourhood radius used by cv2.inpaint.

    Returns
    -------
    np.ndarray
        BGR image with glare regions inpainted.
    """
    bgr = ensure_bgr(image)
    gray = to_gray(bgr)

    # Binary mask: 255 where the pixel is blown out
    _, glare_mask = cv2.threshold(gray, glare_threshold, 255, cv2.THRESH_BINARY)

    # Slightly dilate the mask to cover the hard edge around highlights
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    glare_mask = cv2.dilate(glare_mask, kernel, iterations=1)

    result = cv2.inpaint(bgr, glare_mask, inpaintRadius=inpaint_radius,
                         flags=cv2.INPAINT_NS)
    return result


# ---------------------------------------------------------------------------
# Shadow / uneven illumination correction
# ---------------------------------------------------------------------------

def correct_illumination(
    image: np.ndarray,
    blur_kernel_fraction: float = 0.1,
) -> np.ndarray:
    """
    Normalise uneven illumination caused by shadows or directional lighting.

    A large-kernel Gaussian blur is used to estimate the low-frequency
    illumination field; each channel is then divided by it to flatten the
    background brightness.

    Parameters
    ----------
    image : np.ndarray
        BGR (or grayscale) input image.
    blur_kernel_fraction : float
        Fraction of the shorter image dimension used as the Gaussian kernel
        radius.  Larger values correct broader shadows; default 0.1 works well
        for most scenes.

    Returns
    -------
    np.ndarray
        Illumination-corrected BGR image.
    """
    bgr = ensure_bgr(image).astype(np.float32)
    h, w = bgr.shape[:2]

    # Kernel size must be odd and large enough to span the shadow gradient
    ksize = int(min(h, w) * blur_kernel_fraction)
    ksize = max(ksize, 15)
    if ksize % 2 == 0:
        ksize += 1

    illumination = cv2.GaussianBlur(bgr, (ksize, ksize), 0)

    # Divide out the illumination and restore the average brightness
    mean_illumination = illumination.mean() + 1e-6
    corrected = (bgr / (illumination + 1e-6)) * mean_illumination
    corrected = np.clip(corrected, 0, 255).astype(np.uint8)
    return corrected


# ---------------------------------------------------------------------------
# Contrast enhancement
# ---------------------------------------------------------------------------

def enhance_contrast_clahe(
    image: np.ndarray,
    clip_limit: float = 3.0,
    tile_grid_size: Tuple[int, int] = (8, 8),
) -> np.ndarray:
    """
    Enhance local contrast using CLAHE (Contrast Limited Adaptive Histogram
    Equalisation).

    CLAHE operates on the L channel of the Lab colour space so hue and
    saturation are unaffected.

    Parameters
    ----------
    image : np.ndarray
        BGR input image.
    clip_limit : float
        Threshold for contrast limiting.  Higher values boost contrast more
        aggressively but may amplify noise.
    tile_grid_size : tuple
        Grid of tiles over which histograms are computed.  Smaller tiles
        produce more local adaptation.

    Returns
    -------
    np.ndarray
        Contrast-enhanced BGR image.
    """
    bgr = ensure_bgr(image)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2Lab)
    l_channel, a_channel, b_channel = cv2.split(lab)

    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=tile_grid_size)
    l_enhanced = clahe.apply(l_channel)

    lab_enhanced = cv2.merge([l_enhanced, a_channel, b_channel])
    return cv2.cvtColor(lab_enhanced, cv2.COLOR_Lab2BGR)


def enhance_contrast_gamma(
    image: np.ndarray,
    gamma: float = 1.5,
) -> np.ndarray:
    """
    Apply gamma correction to brighten dark (shadow) regions.

    A gamma > 1 raises dark pixel values more than bright ones, effectively
    lifting shadows without over-exposing highlights.

    Parameters
    ----------
    image : np.ndarray
        BGR or grayscale input image.
    gamma : float
        Gamma exponent.  Values > 1 brighten; values < 1 darken.

    Returns
    -------
    np.ndarray
        Gamma-corrected image of the same dtype/shape.
    """
    inv_gamma = 1.0 / gamma
    table = np.array(
        [((i / 255.0) ** inv_gamma) * 255 for i in range(256)],
        dtype=np.uint8,
    )
    return cv2.LUT(image, table)


# ---------------------------------------------------------------------------
# Denoising (optional post-step to remove noise amplified by contrast boost)
# ---------------------------------------------------------------------------

def denoise(
    image: np.ndarray,
    h: float = 10.0,
    template_window: int = 7,
    search_window: int = 21,
) -> np.ndarray:
    """
    Apply Non-local Means denoising to reduce noise introduced by strong
    contrast enhancement.

    Parameters
    ----------
    image : np.ndarray
        BGR or grayscale input image.
    h : float
        Filter strength.  Higher values remove more noise but may blur detail.
    template_window : int
        Odd size of the patch used to compute weights.
    search_window : int
        Odd size of the window used to search for similar patches.

    Returns
    -------
    np.ndarray
        Denoised image.
    """
    if image.ndim == 2:
        return cv2.fastNlMeansDenoising(image, None, h, template_window,
                                        search_window)
    bgr = ensure_bgr(image)
    return cv2.fastNlMeansDenoisingColored(bgr, None, h, h, template_window,
                                           search_window)


# ---------------------------------------------------------------------------
# All-in-one pipeline
# ---------------------------------------------------------------------------

def preprocess(
    image: np.ndarray,
    suppress_glare_flag: bool = True,
    glare_threshold: int = 230,
    inpaint_radius: int = 7,
    correct_illumination_flag: bool = True,
    blur_kernel_fraction: float = 0.1,
    clahe_clip_limit: float = 3.0,
    clahe_tile_grid: Tuple[int, int] = (8, 8),
    gamma: Optional[float] = None,
    denoise_flag: bool = False,
    denoise_h: float = 10.0,
) -> np.ndarray:
    """
    Full preprocessing pipeline for recognition scenes with glare and shadows.

    Steps (each independently toggleable):
      1. Glare suppression   – inpaint blown-out highlights
      2. Illumination correction – flatten shadows / directional lighting
      3. CLAHE contrast enhancement – boost local contrast in Lab space
      4. Gamma correction (optional) – additionally lift dark regions
      5. Denoising (optional) – remove noise amplified by contrast steps

    Parameters
    ----------
    image : np.ndarray
        BGR (H×W×3) or grayscale (H×W) uint8 input image.
    suppress_glare_flag : bool
        Enable glare inpainting step.
    glare_threshold : int
        Luminance threshold for glare detection (0-255).
    inpaint_radius : int
        Radius for inpaint neighbourhood.
    correct_illumination_flag : bool
        Enable illumination normalisation step.
    blur_kernel_fraction : float
        Fraction of image short-side used as illumination kernel.
    clahe_clip_limit : float
        CLAHE clip limit.
    clahe_tile_grid : tuple
        CLAHE tile grid size.
    gamma : float or None
        If not None, apply gamma correction after CLAHE.
    denoise_flag : bool
        Enable NL-means denoising as a final step.
    denoise_h : float
        Denoising filter strength.

    Returns
    -------
    np.ndarray
        Preprocessed BGR image ready for the recognition pipeline.

    Examples
    --------
    >>> import cv2
    >>> from preprocess import preprocess
    >>> img = cv2.imread("scene.jpg")
    >>> enhanced = preprocess(img)
    >>> cv2.imwrite("scene_enhanced.jpg", enhanced)
    """
    result = ensure_bgr(image)

    if suppress_glare_flag:
        result = suppress_glare(result, glare_threshold, inpaint_radius)

    if correct_illumination_flag:
        result = correct_illumination(result, blur_kernel_fraction)

    result = enhance_contrast_clahe(result, clahe_clip_limit, clahe_tile_grid)

    if gamma is not None:
        result = enhance_contrast_gamma(result, gamma)

    if denoise_flag:
        result = denoise(result, denoise_h)

    return result


# ---------------------------------------------------------------------------
# Convenience: load → preprocess → save
# ---------------------------------------------------------------------------

def process_file(
    input_path: str,
    output_path: str,
    **kwargs,
) -> None:
    """
    Read an image from disk, run the full preprocessing pipeline, and save.

    Parameters
    ----------
    input_path : str
        Path to the source image file.
    output_path : str
        Destination path for the processed image.
    **kwargs
        Forwarded verbatim to :func:`preprocess`.
    """
    img = cv2.imread(input_path)
    if img is None:
        raise FileNotFoundError(f"Cannot read image: {input_path}")
    result = preprocess(img, **kwargs)
    cv2.imwrite(output_path, result)


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Preprocess images for recognition under glare and shadows."
    )
    parser.add_argument("input", help="Input image path")
    parser.add_argument("output", help="Output image path")
    parser.add_argument(
        "--no-glare", action="store_true",
        help="Disable glare suppression step",
    )
    parser.add_argument(
        "--glare-threshold", type=int, default=230,
        help="Luminance threshold above which a pixel is treated as glare (default: 230)",
    )
    parser.add_argument(
        "--no-illumination", action="store_true",
        help="Disable illumination correction step",
    )
    parser.add_argument(
        "--clahe-clip", type=float, default=3.0,
        help="CLAHE clip limit (default: 3.0)",
    )
    parser.add_argument(
        "--gamma", type=float, default=None,
        help="Optional gamma correction exponent (e.g. 1.5 to lift shadows)",
    )
    parser.add_argument(
        "--denoise", action="store_true",
        help="Enable NL-means denoising as the final step",
    )
    parser.add_argument(
        "--denoise-h", type=float, default=10.0,
        help="Denoising filter strength (default: 10.0)",
    )

    args = parser.parse_args()

    process_file(
        args.input,
        args.output,
        suppress_glare_flag=not args.no_glare,
        glare_threshold=args.glare_threshold,
        correct_illumination_flag=not args.no_illumination,
        clahe_clip_limit=args.clahe_clip,
        gamma=args.gamma,
        denoise_flag=args.denoise,
        denoise_h=args.denoise_h,
    )
    print(f"Saved preprocessed image to: {args.output}")
