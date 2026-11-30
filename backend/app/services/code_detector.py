import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageOps
import zxingcpp


logger = logging.getLogger("delivery_verification.code_detector")


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _load_bgr(image_path: Path) -> Optional[np.ndarray]:
    """Load an image file as a contiguous BGR numpy array with PIL fallback.

    Handles EXIF orientation and alpha transparency by compositing onto a
    solid white background to protect the required quiet zone.
    """
    if not isinstance(image_path, Path):
        image_path = Path(image_path)

    if not image_path.is_file():
        return None

    try:
        if image_path.stat().st_size == 0:
            return None
    except Exception:
        return None

    # Fast path: cv2.imread
    try:
        image = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
        if image is not None and image.size > 0:
            return np.ascontiguousarray(image)
    except Exception:
        pass

    # Robust fallback: PIL with EXIF transpose and alpha compositing
    try:
        pil_img = Image.open(image_path)
        pil_img = ImageOps.exif_transpose(pil_img)

        # In PNGs or transparent labels, compositing over black destroys quiet zones.
        # Composite over solid white instead.
        if pil_img.mode in ("RGBA", "LA", "PA") or ("transparency" in pil_img.info):
            bg = Image.new("RGB", pil_img.size, (255, 255, 255))
            converted = pil_img.convert("RGBA")
            bg.paste(converted, mask=converted.split()[3])
            pil_img = bg
        elif pil_img.mode != "RGB":
            pil_img = pil_img.convert("RGB")

        rgb_arr = np.array(pil_img, dtype=np.uint8)
        bgr = cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2BGR)
        return np.ascontiguousarray(bgr)
    except Exception as exc:
        logger.debug("Failed to load image %s via PIL: %s", image_path.name, exc)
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


def _extract_opencv_position(pts: np.ndarray, orig_w: int, orig_h: int) -> Optional[Dict[str, Any]]:
    """Safely extract bounding box position from an OpenCV QRCodeDetector result."""
    if pts is None:
        return None
    try:
        p = pts.reshape(-1, 2)
        if len(p) < 4:
            return None
        return {
            "top_left":     {"x": max(0, min(orig_w, int(round(p[0][0])))), "y": max(0, min(orig_h, int(round(p[0][1]))))},
            "top_right":    {"x": max(0, min(orig_w, int(round(p[1][0])))), "y": max(0, min(orig_h, int(round(p[1][1]))))},
            "bottom_right": {"x": max(0, min(orig_w, int(round(p[2][0])))), "y": max(0, min(orig_h, int(round(p[2][1]))))},
            "bottom_left":  {"x": max(0, min(orig_w, int(round(p[3][0])))), "y": max(0, min(orig_h, int(round(p[3][1]))))},
        }
    except Exception:
        return None


def _remap_position(
    pos_dict: Optional[Dict[str, Any]],
    scale: float,
    pad: int,
    orig_w: int,
    orig_h: int,
) -> Optional[Dict[str, Any]]:
    """Transform bounding box coordinates from a scaled and padded image back to original image space."""
    if not pos_dict:
        return None
    if scale == 1.0 and pad == 0:
        return pos_dict

    remapped = {}
    for corner in ("top_left", "top_right", "bottom_right", "bottom_left"):
        if corner in pos_dict:
            vx = pos_dict[corner]["x"]
            vy = pos_dict[corner]["y"]
            ox = int(round((vx - pad) / scale))
            oy = int(round((vy - pad) / scale))
            remapped[corner] = {
                "x": max(0, min(orig_w, ox)),
                "y": max(0, min(orig_h, oy)),
            }
    return remapped


def _safe_read_barcodes(image: np.ndarray, **kwargs) -> list:
    """Safely invoke zxingcpp.read_barcodes with kwargs.

    Gracefully handles mocks in unit tests that might only take a single positional parameter.
    """
    try:
        return zxingcpp.read_barcodes(image, **kwargs)
    except TypeError:
        try:
            return zxingcpp.read_barcodes(image)
        except Exception:
            return []
    except Exception as exc:
        logger.debug("zxingcpp scan exception: %s", exc)
        return []


def _scan_image_variant(
    image: np.ndarray,
    scale: float,
    pad: int,
    orig_w: int,
    orig_h: int,
    binarizers: Optional[List[Any]] = None,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """Scan an image variant using one or more ZXing binarizers, returning decoded items and the successful binarizer name."""
    if binarizers is None:
        binarizers = [zxingcpp.Binarizer.LocalAverage]

    results: List[Dict[str, Any]] = []
    successful_binarizer: Optional[str] = None

    for binarizer in binarizers:
        raw_codes = _safe_read_barcodes(
            image,
            binarizer=binarizer,
            try_rotate=True,
            try_downscale=True,
            try_invert=True,
        )

        for barcode in raw_codes:
            text = barcode.text.strip() if barcode.text else ""
            if not text:
                continue

            item: Dict[str, Any] = {
                "type": str(barcode.format),
                "text": text,
            }
            pos = _extract_position(barcode)
            if pos:
                item["position"] = _remap_position(pos, scale, pad, orig_w, orig_h)

            results.append(item)

        if results:
            successful_binarizer = getattr(binarizer, "name", str(binarizer))
            break

    return results, successful_binarizer


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def detect_codes(image_path: Path) -> List[Dict[str, Any]]:
    """Detect and decode QR codes and barcodes using a multi-pass adaptive pipeline.

    Multi-pass execution order:
    1. Pass 1: Original BGR (Fastest path).
    2. Pass 2: Grayscale with white quiet-zone padding (rescues tightly cropped shipping labels).
    3. Pass 3: Multi-scale adaptive processing (upscale low-res/small labels; downscale massive photos).
    4. Pass 4: Contrast enhancement (CLAHE with tile sizes (8,8) and (16,16)).
    5. Pass 5: Thresholding variants (Adaptive Gaussian, Otsu, Inverted Otsu).
    6. Pass 6: Noise suppression and morphological closing (thermal speckle/scratch repair).
    7. Pass 7: Secondary engine fallback (OpenCV QRCodeDetector).

    Exits early on the first pass that discovers barcodes/QR codes, avoiding unnecessary
    expensive transformations. All bounding boxes are accurately remapped to the original image.
    """
    bgr = _load_bgr(image_path)
    if bgr is None or bgr.size == 0:
        logger.debug("Skipping invalid or empty image: %s", image_path)
        return []

    orig_h, orig_w = bgr.shape[:2]
    channels = bgr.shape[2] if len(bgr.shape) > 2 else 1
    logger.info("Scanning image '%s': %dx%d (channels: %d)", image_path.name, orig_w, orig_h, channels)

    seen: Dict[Tuple[str, str], Dict[str, Any]] = {}
    variants_attempted = 0

    def _collect(items: List[Dict[str, Any]], pass_desc: str) -> None:
        for item in items:
            key = (item["type"], item["text"])
            if key not in seen:
                seen[key] = item
                logger.info(
                    "Detected %s on %s (text length: %d)",
                    item["type"],
                    pass_desc,
                    len(item["text"]),
                )

    # -----------------------------------------------------------------------
    # Pass 1: Original BGR (Fast path)
    # -----------------------------------------------------------------------
    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        bgr,
        scale=1.0,
        pad=0,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[zxingcpp.Binarizer.LocalAverage],
    )
    if codes:
        _collect(codes, f"Pass 1 (Original BGR, binarizer={b_name})")
        logger.info(
            "Detection successful on Pass 1 after %d variant(s): found %d code(s)",
            variants_attempted,
            len(seen),
        )
        return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 2: Grayscale + Quiet Zone Restoration
    # Tight crops frequently truncate the 4-module quiet zone, causing standard
    # finder detectors to fail. Adding a solid white border restores this zone.
    # -----------------------------------------------------------------------
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    pad_size = max(30, min(100, int(min(orig_h, orig_w) * 0.08)))
    gray_padded = cv2.copyMakeBorder(
        gray, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
    )

    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        gray_padded,
        scale=1.0,
        pad=pad_size,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[
            zxingcpp.Binarizer.LocalAverage,
            zxingcpp.Binarizer.GlobalHistogram,
            zxingcpp.Binarizer.FixedThreshold,
        ],
    )
    if codes:
        _collect(codes, f"Pass 2 (Padded Grayscale, binarizer={b_name})")
        logger.info(
            "Detection successful on Pass 2 after %d variant(s): found %d code(s)",
            variants_attempted,
            len(seen),
        )
        return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 3: Multi-Scale Adaptation
    # Upscale small images / low-res thermal labels (< 1200px max dimension)
    # Downscale overly large high-resolution camera photos (> 2200px)
    # -----------------------------------------------------------------------
    max_dim = max(orig_h, orig_w)
    if max_dim < 1200:
        scale = min(3.0, 1200.0 / max_dim)
        new_w, new_h = int(orig_w * scale), int(orig_h * scale)
        scaled_gray = cv2.resize(gray, (new_w, new_h), interpolation=cv2.INTER_CUBIC)
        scaled_padded = cv2.copyMakeBorder(
            scaled_gray, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
        )
        variants_attempted += 1
        codes, b_name = _scan_image_variant(
            scaled_padded,
            scale=scale,
            pad=pad_size,
            orig_w=orig_w,
            orig_h=orig_h,
            binarizers=[zxingcpp.Binarizer.LocalAverage, zxingcpp.Binarizer.GlobalHistogram],
        )
        if codes:
            _collect(codes, f"Pass 3 (Upscaled {scale:.1f}x, binarizer={b_name})")
            logger.info("Detection successful on Pass 3 (Upscaling): found %d code(s)", len(seen))
            return list(seen.values())

    elif max_dim > 2200:
        scale = 1600.0 / max_dim
        new_w, new_h = int(orig_w * scale), int(orig_h * scale)
        scaled_gray = cv2.resize(gray, (new_w, new_h), interpolation=cv2.INTER_AREA)
        scaled_padded = cv2.copyMakeBorder(
            scaled_gray, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
        )
        variants_attempted += 1
        codes, b_name = _scan_image_variant(
            scaled_padded,
            scale=scale,
            pad=pad_size,
            orig_w=orig_w,
            orig_h=orig_h,
            binarizers=[zxingcpp.Binarizer.LocalAverage, zxingcpp.Binarizer.GlobalHistogram],
        )
        if codes:
            _collect(codes, f"Pass 3 (Downscaled {scale:.2f}x, binarizer={b_name})")
            logger.info("Detection successful on Pass 3 (Downscaling): found %d code(s)", len(seen))
            return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 4: Contrast Enhancement (CLAHE & Normalization)
    # Compensates for thermal label fading, uneven exposure, or shadow gradients
    # -----------------------------------------------------------------------
    for clip_lim, grid_sz in [(2.0, (8, 8)), (4.0, (16, 16))]:
        clahe = cv2.createCLAHE(clipLimit=clip_lim, tileGridSize=grid_sz)
        enhanced_gray = clahe.apply(gray)
        enhanced_padded = cv2.copyMakeBorder(
            enhanced_gray, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
        )
        variants_attempted += 1
        codes, b_name = _scan_image_variant(
            enhanced_padded,
            scale=1.0,
            pad=pad_size,
            orig_w=orig_w,
            orig_h=orig_h,
            binarizers=[
                zxingcpp.Binarizer.LocalAverage,
                zxingcpp.Binarizer.GlobalHistogram,
                zxingcpp.Binarizer.FixedThreshold,
            ],
        )
        if codes:
            _collect(codes, f"Pass 4 (CLAHE clip={clip_lim}, binarizer={b_name})")
            logger.info("Detection successful on Pass 4 (CLAHE): found %d code(s)", len(seen))
            return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 5: Thresholding Variants (Adaptive & Otsu)
    # Handles harsh shadows, low contrast, or inverted dark labels
    # -----------------------------------------------------------------------
    # 5.1 Adaptive Gaussian threshold
    thresh_gauss = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2
    )
    thresh_gauss_padded = cv2.copyMakeBorder(
        thresh_gauss, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
    )
    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        thresh_gauss_padded,
        scale=1.0,
        pad=pad_size,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[zxingcpp.Binarizer.FixedThreshold, zxingcpp.Binarizer.LocalAverage],
    )
    if codes:
        _collect(codes, f"Pass 5 (Adaptive Gaussian, binarizer={b_name})")
        logger.info("Detection successful on Pass 5 (Adaptive Gaussian): found %d code(s)", len(seen))
        return list(seen.values())

    # 5.2 Otsu global threshold
    _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    otsu_padded = cv2.copyMakeBorder(
        otsu, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
    )
    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        otsu_padded,
        scale=1.0,
        pad=pad_size,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[zxingcpp.Binarizer.FixedThreshold, zxingcpp.Binarizer.LocalAverage],
    )
    if codes:
        _collect(codes, f"Pass 5 (Otsu, binarizer={b_name})")
        logger.info("Detection successful on Pass 5 (Otsu): found %d code(s)", len(seen))
        return list(seen.values())

    # 5.3 Inverted Otsu (for light-on-dark labels or inverted prints)
    inverted_otsu = cv2.bitwise_not(otsu)
    inverted_padded = cv2.copyMakeBorder(
        inverted_otsu, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=0
    )
    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        inverted_padded,
        scale=1.0,
        pad=pad_size,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[zxingcpp.Binarizer.FixedThreshold, zxingcpp.Binarizer.LocalAverage],
    )
    if codes:
        _collect(codes, f"Pass 5 (Inverted Otsu, binarizer={b_name})")
        logger.info("Detection successful on Pass 5 (Inverted Otsu): found %d code(s)", len(seen))
        return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 6: Noise Suppression & Morphological Filtering
    # Bridges micro-scratches and thermal dot gaps in degraded barcodes
    # -----------------------------------------------------------------------
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    morph_closed = cv2.morphologyEx(otsu, cv2.MORPH_CLOSE, kernel)
    morph_padded = cv2.copyMakeBorder(
        morph_closed, pad_size, pad_size, pad_size, pad_size, cv2.BORDER_CONSTANT, value=255
    )
    variants_attempted += 1
    codes, b_name = _scan_image_variant(
        morph_padded,
        scale=1.0,
        pad=pad_size,
        orig_w=orig_w,
        orig_h=orig_h,
        binarizers=[zxingcpp.Binarizer.FixedThreshold, zxingcpp.Binarizer.LocalAverage],
    )
    if codes:
        _collect(codes, f"Pass 6 (Morphological Closing, binarizer={b_name})")
        logger.info("Detection successful on Pass 6 (Morphology): found %d code(s)", len(seen))
        return list(seen.values())

    # -----------------------------------------------------------------------
    # Pass 7: Secondary Decoder Fallback (OpenCV QRCodeDetector)
    # In rare edge cases where ZXing fails, OpenCV's built-in detector can succeed.
    # -----------------------------------------------------------------------
    try:
        det = cv2.QRCodeDetector()
        for candidate_img, pad in [(bgr, 0), (gray_padded, pad_size)]:
            variants_attempted += 1
            val, pts, _ = det.detectAndDecode(candidate_img)
            text = val.strip() if val else ""
            if text:
                item: Dict[str, Any] = {
                    "type": "QR Code",
                    "text": text,
                }
                pos = _extract_opencv_position(
                        pts, candidate_img.shape[1], candidate_img.shape[0]
                    )
                if pos and pad > 0:
                    pos = _remap_position(pos, 1.0, pad, orig_w, orig_h)
                if pos:
                    item["position"] = pos
                _collect([item], "Pass 7 (OpenCV QRCodeDetector fallback)")
                if seen:
                    logger.info("Detection successful on Pass 7 (OpenCV fallback): found %d code(s)", len(seen))
                    return list(seen.values())
    except Exception as exc:
        logger.debug("OpenCV QRCodeDetector fallback error: %s", exc)

    logger.info(
        "No barcodes or QR codes detected in '%s' after %d preprocessing variant(s)",
        image_path.name,
        variants_attempted,
    )
    return list(seen.values())
