from typing import Dict, List, Optional, Tuple, Union
import cv2
import imagehash
import numpy as np
from PIL import Image

from app.config import settings


def compute_sharpness(image: np.ndarray) -> float:
    """Compute Laplacian variance of an image as a measure of focus and sharpness."""
    if image is None or image.size == 0:
        return 0.0
    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image
    try:
        return round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2)
    except Exception:
        return 0.0


def compute_brightness(image: np.ndarray) -> float:
    """Compute mean brightness across pixel intensities in [0, 255]."""
    if image is None or image.size == 0:
        return 0.0
    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image
    return round(float(np.mean(gray)), 2)


def compute_contrast(image: np.ndarray) -> float:
    """Compute standard deviation of pixel intensities as a measure of contrast."""
    if image is None or image.size == 0:
        return 0.0
    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image
    return round(float(np.std(gray)), 2)


def compute_perceptual_hash(image: Union[np.ndarray, Image.Image]) -> Optional[imagehash.ImageHash]:
    """Compute pHash for near-duplicate frame detection."""
    try:
        if isinstance(image, np.ndarray):
            if len(image.shape) == 3:
                rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
                pil_img = Image.fromarray(rgb)
            else:
                pil_img = Image.fromarray(image)
        elif isinstance(image, Image.Image):
            pil_img = image
        else:
            return None
        return imagehash.phash(pil_img)
    except Exception:
        return None


def are_frames_duplicate(
    hash1: Optional[imagehash.ImageHash],
    hash2: Optional[imagehash.ImageHash],
    threshold: int = 6,
) -> bool:
    """Check if two hashes represent near-identical frames (Hamming distance <= threshold)."""
    if hash1 is None or hash2 is None:
        return False
    return (hash1 - hash2) <= threshold


def assess_frame_quality(
    image: np.ndarray,
    min_sharpness: Optional[float] = None,
) -> Dict[str, Union[float, bool, List[str]]]:
    """Evaluate image quality metrics: sharpness, brightness, contrast, blur, and composite score.

    Returns quality dictionary with warnings. Never discards blurred frames outright,
    allowing downstream pipelines to preserve short-lived event evidence with warnings.
    """
    threshold = min_sharpness if min_sharpness is not None else settings.video_blur_laplacian_threshold
    if image is None or image.size == 0:
        return {
            "sharpness": 0.0,
            "brightness": 0.0,
            "contrast": 0.0,
            "quality_score": 0.0,
            "is_blur": True,
            "warnings": ["Empty or unreadable frame image"],
        }

    h, w = image.shape[:2]
    sharpness = compute_sharpness(image)
    brightness = compute_brightness(image)
    contrast = compute_contrast(image)
    warnings: List[str] = []

    # Blur evaluation
    is_blur = sharpness < threshold
    if is_blur:
        warnings.append(f"Low sharpness / motion blur detected (Laplacian: {sharpness:.1f} < {threshold:.1f})")

    # Exposure evaluation
    if brightness < 30.0:
        warnings.append("Low lighting / underexposed frame")
    elif brightness > 230.0:
        warnings.append("Overexposed / washed out frame")

    # Contrast evaluation
    if contrast < 15.0:
        warnings.append("Low contrast frame")

    # Resolution check
    if min(h, w) < 240:
        warnings.append(f"Low resolution frame ({w}x{h})")

    # Composite quality score: normalized between 0.0 and 1.0
    # Sharpness factor: sigmoid-like scaling capped at 1.0
    sharpness_factor = min(1.0, max(0.0, sharpness / 150.0))
    # Lighting factor: peak at middle brightness (128)
    lighting_factor = 1.0 - min(1.0, abs(brightness - 128.0) / 128.0)
    # Contrast factor: ideal std dev ~ 50-80
    contrast_factor = min(1.0, max(0.0, contrast / 60.0))

    composite_score = round(
        float(0.50 * sharpness_factor + 0.30 * lighting_factor + 0.20 * contrast_factor), 4
    )

    return {
        "sharpness": sharpness,
        "brightness": brightness,
        "contrast": contrast,
        "quality_score": composite_score,
        "is_blur": is_blur,
        "warnings": warnings,
    }
