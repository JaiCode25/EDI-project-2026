from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from PIL import Image, ImageEnhance, ImageOps
import zxingcpp


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _load_bgr(image_path: Path) -> Optional[np.ndarray]:
    """Load an image file as a BGR numpy array, with PIL fallback for tricky formats."""
    image = cv2.imread(str(image_path))
    if image is not None:
        return image
    try:
        pil_img = Image.open(image_path)
        pil_img = ImageOps.exif_transpose(pil_img)
        if pil_img.mode in ("1", "L", "LA"):
            pil_img = pil_img.convert("RGB")
        elif pil_img.mode in ("RGBA", "P"):
            pil_img = pil_img.convert("RGB")
        rgb_arr = np.array(pil_img, dtype=np.uint8)
        return cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2BGR)
    except Exception:
        return None


def _extract_position(barcode) -> Optional[Dict[str, Any]]:
    """Safely extract bounding box position from a ZXing barcode result."""
    if not (hasattr(barcode, "position") and barcode.position):
        return None
    try:
        pos = barcode.position
        return {
            "top_left":     {"x": int(pos.top_left.x),     "y": int(pos.top_left.y)},
            "top_right":    {"x": int(pos.top_right.x),    "y": int(pos.top_right.y)},
            "bottom_right": {"x": int(pos.bottom_right.x), "y": int(pos.bottom_right.y)},
            "bottom_left":  {"x": int(pos.bottom_left.x),  "y": int(pos.bottom_left.y)},
        }
    except Exception:
        return None


def _scan_image(image: np.ndarray) -> List[Dict[str, Any]]:
    """Run ZXing on a single numpy array and return non-empty results."""
    results: List[Dict[str, Any]] = []
    try:
        for barcode in zxingcpp.read_barcodes(image):
            text = barcode.text.strip() if barcode.text else ""
            if not text:
                continue
            item: Dict[str, Any] = {
                "type": str(barcode.format),
                "text": text,
            }
            pos = _extract_position(barcode)
            if pos:
                item["position"] = pos
            results.append(item)
    except Exception:
        pass
    return results


def _build_preprocessed_variants(bgr: np.ndarray) -> List[np.ndarray]:
    """Return a series of progressively-transformed image variants for QR/barcode detection."""
    variants: List[np.ndarray] = []

    h, w = bgr.shape[:2]

    # 1. Grayscale only
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    variants.append(gray)

    # 2. Upscaled grayscale — double size if the image is small (helps tiny QR modules)
    if max(h, w) < 1200:
        scale = min(3.0, 1200.0 / max(h, w))
        upscaled = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
        variants.append(upscaled)

    # 3. CLAHE-enhanced grayscale (local contrast boost)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    variants.append(enhanced)

    # 4. Adaptive threshold (Gaussian) — good for uneven lighting
    thresh_gauss = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2
    )
    variants.append(thresh_gauss)

    # 5. Adaptive threshold (Mean)
    thresh_mean = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 11, 2
    )
    variants.append(thresh_mean)

    # 6. Otsu global threshold
    _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    variants.append(otsu)

    # 7. Inverted Otsu (dark background, bright QR)
    variants.append(cv2.bitwise_not(otsu))

    # 8. PIL contrast enhancement × 2 on grayscale
    try:
        pil_gray = Image.fromarray(gray)
        contrast_img = ImageEnhance.Contrast(pil_gray).enhance(2.0)
        variants.append(np.array(contrast_img))
    except Exception:
        pass

    return variants


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def detect_codes(image_path: Path) -> List[Dict[str, Any]]:
    """Detect and decode QR codes and barcodes using ZXing-C++ with multi-strategy preprocessing.

    Strategy:
    1. Try the original BGR image first (fastest path).
    2. On failure, attempt a series of preprocessed variants:
       grayscale, upscaled, CLAHE, adaptive threshold (Gaussian & Mean),
       Otsu, inverted-Otsu, contrast-enhanced.
    3. Deduplicate across variants by (format, text) key; position from the first
       successful variant is used.
    4. Decoded content is returned verbatim — values are never fabricated.
    """
    bgr = _load_bgr(image_path)
    if bgr is None:
        return []

    seen: Dict[tuple, Dict[str, Any]] = {}

    def _collect(image_variant: np.ndarray) -> None:
        for item in _scan_image(image_variant):
            key = (item["type"], item["text"])
            if key not in seen:
                seen[key] = item

    # Strategy 1: original BGR
    _collect(bgr)

    # If nothing found, try preprocessed variants
    if not seen:
        for variant in _build_preprocessed_variants(bgr):
            _collect(variant)
            if seen:
                # Try remaining variants to pick up additional codes in multi-code images
                break

    # Even if we found something in strategy 1, scan upscaled variant for small QR codes
    if not seen or max(bgr.shape[:2]) < 600:
        h, w = bgr.shape[:2]
        if max(h, w) < 1200:
            scale = min(3.0, 1200.0 / max(h, w))
            upscaled_bgr = cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
            _collect(upscaled_bgr)

    return list(seen.values())
