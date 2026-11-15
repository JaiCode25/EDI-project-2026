from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union
import numpy as np
from PIL import Image
import cv2

from app.config import settings
from app.schemas.video_evidence import DetectionBox
from app.services.clip_similarity_service import clip_service
from app.services.model_adapters import (
    ModelUnavailable,
    _MODEL_LOCK,
    _configure_cache,
    _ensure_weights,
    _load_detector,
    _local_checkpoint,
    resolve_device,
)


def _crop_box(image: np.ndarray, box: List[float], min_size: int = 20) -> Optional[np.ndarray]:
    """Safely crop bounding box from image with boundary checks."""
    if image is None or image.size == 0 or len(box) < 4:
        return None
    h, w = image.shape[:2]
    x1 = max(0, min(w - 1, int(box[0])))
    y1 = max(0, min(h - 1, int(box[1])))
    x2 = max(0, min(w, int(box[2])))
    y2 = max(0, min(h, int(box[3])))
    if (x2 - x1) < min_size or (y2 - y1) < min_size:
        return None
    return image[y1:y2, x1:x2].copy()


class ProductDetectionService:
    """Detect objects in video frames using YOLOv8 or optional Grounding DINO, and compare crops with reference images."""

    def __init__(self):
        self._grounding_dino_warned = False

    def is_yolo_available(self) -> bool:
        """Check if YOLO checkpoint exists in model cache."""
        try:
            path = _local_checkpoint(settings.quantity_checkpoint)
            return path.is_file()
        except Exception:
            return False

    def detect_yolo(
        self,
        image: np.ndarray,
        classes: Optional[List[str]] = None,
        conf_threshold: float = 0.25,
    ) -> List[DetectionBox]:
        """Detect objects using cached YOLOv8 nano model."""
        if not settings.enable_yolo_detection and not settings.enable_quantity_model:
            return []

        try:
            with _MODEL_LOCK:
                path = _local_checkpoint(settings.quantity_checkpoint)
                _ensure_weights(path, "quantity")
                _configure_cache()
                device = resolve_device()
                model = _load_detector(str(path), device)

                # Filter by specific classes if requested, otherwise detect all
                class_ids = None
                if classes:
                    class_ids = [
                        k for k, v in model.names.items()
                        if any(c.lower() in v.lower() for c in classes)
                    ]

                prediction = model.predict(
                    image,
                    device=device,
                    classes=class_ids,
                    conf=conf_threshold,
                    imgsz=640,
                    max_det=30,
                    verbose=False,
                    save=False,
                )[0]

                detections: List[DetectionBox] = []
                for box in prediction.boxes:
                    coords = [round(float(v), 2) for v in box.xyxy[0].tolist()]
                    cls_name = model.names[int(box.cls.item())]
                    score = round(float(box.conf.item()), 4)
                    detections.append(
                        DetectionBox(
                            label=cls_name,
                            score=score,
                            bounding_box=coords,
                        )
                    )
                return detections
        except Exception:
            return []

    def detect_grounding_dino(
        self,
        image: np.ndarray,
        text_queries: List[str],
        conf_threshold: float = 0.35,
    ) -> List[DetectionBox]:
        """Optional Grounding DINO open-vocabulary detector fallback.

        Kept behind enable_grounding_dino configuration flag. Gracefully returns empty list
        if uninstalled or unavailable, without breaking default system.
        """
        if not settings.enable_grounding_dino:
            return []

        try:
            # Check if groundingdino package is present
            import groundingdino  # type: ignore
            # Pluggable placeholder for custom Grounding DINO integration
            return []
        except ImportError:
            if not self._grounding_dino_warned:
                self._grounding_dino_warned = True
            return []
        except Exception:
            return []

    def detect_and_compare(
        self,
        image: np.ndarray,
        reference_images: Optional[List[Union[Path, str, np.ndarray, Image.Image]]] = None,
        target_classes: Optional[List[str]] = None,
        conf_threshold: float = 0.25,
    ) -> List[DetectionBox]:
        """Detect objects in a frame, crop detected regions, and compare each crop against reference images."""
        detections = self.detect_yolo(image, classes=target_classes, conf_threshold=conf_threshold)

        if not detections:
            return []

        # If reference images provided and clip_service available, compute similarity for each crop
        if reference_images and clip_service.is_available():
            for det in detections:
                crop = _crop_box(image, det.bounding_box)
                if crop is not None:
                    sim = clip_service.compute_reference_similarity(crop, reference_images)
                    det.reference_similarity = sim

        return detections


product_detector = ProductDetectionService()
