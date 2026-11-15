from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union
import numpy as np
from PIL import Image
import cv2

from app.config import settings
from app.services.model_adapters import (
    ModelUnavailable,
    _MODEL_LOCK,
    _configure_cache,
    _ensure_weights,
    _load_clip,
    _local_checkpoint,
    model_metadata,
    resolve_device,
)

# Standard Category Ensembles for Delivery Evidence Retrieval
CATEGORY_PROMPTS: Dict[str, List[str]] = {
    "SHIPPING_LABEL": [
        "a shipping label with barcode and address",
        "a white courier tracking label on a parcel",
        "a printed delivery label with barcode and postal details",
        "close up of a shipping sticker with barcode",
    ],
    "PACKAGE_CONDITION": [
        "a sealed cardboard delivery box with packaging tape",
        "a torn delivery package or crushed shipping box",
        "an opened delivery parcel showing packaging material",
        "a delivery parcel exterior condition",
    ],
    "UNBOXING_CONTINUITY": [
        "hands cutting tape to open a delivery box",
        "unboxing a parcel and opening package flaps",
        "removing a delivered product from its shipping box",
        "a continuous unboxing process showing package and hands",
    ],
    "PRODUCT_IDENTITY": [
        "the delivered retail product inside or beside package",
        "product packaging and branding of the delivered item",
        "retail merchandise displayed on table",
        "the main ordered product",
    ],
    "QUANTITY": [
        "multiple units of the delivered product together",
        "two or more identical products in the same frame",
        "several retail items unpacked side by side",
        "all delivered items arranged for counting",
    ],
    "PRODUCT_CONDITION": [
        "a damaged, cracked, or broken product",
        "surface scratches, dents, or defects on merchandise",
        "a brand new intact product in perfect condition",
        "close-up inspection of product physical condition",
    ],
}


def _to_pil(img: Union[Path, str, np.ndarray, Image.Image]) -> Optional[Image.Image]:
    """Convert input into an RGB PIL Image."""
    if isinstance(img, Image.Image):
        return img.convert("RGB")
    if isinstance(img, np.ndarray):
        if img.size == 0:
            return None
        if len(img.shape) == 2:
            return Image.fromarray(img).convert("RGB")
        if len(img.shape) == 3:
            rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            return Image.fromarray(rgb)
    if isinstance(img, (str, Path)):
        p = Path(img)
        if p.exists():
            try:
                return Image.open(str(p)).convert("RGB")
            except Exception:
                return None
    return None


class ClipSimilarityService:
    """Production OpenCLIP adapter for zero-shot text-to-image relevance and reference matching.

    Uses torch.inference_mode(), normalized embeddings, and cached models.
    Cosines are uncalibrated decision scores, not calibrated probabilities.
    """

    def __init__(self):
        self._text_embedding_cache: Dict[str, Any] = {}

    def is_available(self) -> bool:
        """Check if OpenCLIP is enabled and its weights exist locally or can be loaded."""
        if not settings.enable_openclip and not settings.enable_condition_model:
            # Check if condition model weights are present (which use OpenCLIP)
            path = _local_checkpoint(settings.condition_checkpoint)
            if not path.is_file():
                return False
        return True

    def get_model(self):
        """Lazy load OpenCLIP model, transform, and tokenizer once using existing model cache."""
        try:
            with _MODEL_LOCK:
                path = _local_checkpoint(settings.condition_checkpoint)
                _ensure_weights(path, "condition")
                _configure_cache()
                device = resolve_device()
                model, transform, tokenizer = _load_clip(
                    settings.condition_model_name, str(path), device
                )
                return model, transform, tokenizer, device
        except Exception as exc:
            raise ModelUnavailable(f"OpenCLIP model unavailable: {exc}") from exc

    def encode_text_prompts(self, prompts: List[str]) -> Optional[Any]:
        """Encode and normalize a list of text prompts into an ensemble embedding."""
        cache_key = "||".join(prompts)
        if cache_key in self._text_embedding_cache:
            return self._text_embedding_cache[cache_key]

        try:
            import torch
            model, _, tokenizer, device = self.get_model()
            with torch.inference_mode():
                tokens = tokenizer(prompts).to(device)
                text_embs = model.encode_text(tokens)
                text_embs = text_embs / text_embs.norm(dim=-1, keepdim=True)
                # Average ensemble vector and re-normalize
                ensemble = text_embs.mean(dim=0, keepdim=True)
                ensemble = ensemble / ensemble.norm(dim=-1, keepdim=True)
                self._text_embedding_cache[cache_key] = ensemble
                return ensemble
        except Exception:
            return None

    def encode_image(self, image: Union[Path, str, np.ndarray, Image.Image]) -> Optional[Any]:
        """Encode and normalize a single image into an embedding vector."""
        pil_img = _to_pil(image)
        if pil_img is None:
            return None

        try:
            import torch
            model, transform, _, device = self.get_model()
            tensor = transform(pil_img).unsqueeze(0).to(device)
            with torch.inference_mode():
                emb = model.encode_image(tensor)
                emb = emb / emb.norm(dim=-1, keepdim=True)
                return emb
        except Exception:
            return None

    def compute_category_scores(
        self,
        image: Union[Path, str, np.ndarray, Image.Image],
        custom_product_prompts: Optional[List[str]] = None,
    ) -> Dict[str, float]:
        """Compute cosine similarity scores across standard evidence categories and product description."""
        img_emb = self.encode_image(image)
        if img_emb is None:
            return {cat: 0.0 for cat in CATEGORY_PROMPTS}

        category_scores: Dict[str, float] = {}
        try:
            import torch
            # Merge custom product prompt into PRODUCT_IDENTITY ensemble if provided
            categories = dict(CATEGORY_PROMPTS)
            if custom_product_prompts:
                categories["PRODUCT_IDENTITY"] = (
                    custom_product_prompts + categories["PRODUCT_IDENTITY"]
                )

            for category, prompts in categories.items():
                text_emb = self.encode_text_prompts(prompts)
                if text_emb is not None:
                    # Cosine similarity between normalized visual and text vectors
                    cosine = (img_emb @ text_emb.T).item()
                    # Map cosine from [-1.0, 1.0] to a calibrated decision score [0.0, 1.0]
                    score = max(0.0, min(1.0, (cosine + 0.2) / 1.2))
                    category_scores[category] = round(float(score), 4)
                else:
                    category_scores[category] = 0.0
        except Exception:
            return {cat: 0.0 for cat in CATEGORY_PROMPTS}

        return category_scores

    def compute_reference_similarity(
        self,
        frame_or_crop: Union[Path, str, np.ndarray, Image.Image],
        reference_images: List[Union[Path, str, np.ndarray, Image.Image]],
    ) -> Optional[float]:
        """Compare frame/crop against reference images using OpenCLIP image-to-image cosine similarity.

        Returns maximum normalized similarity score in [0.0, 1.0], or None if unavailable.
        """
        if not reference_images:
            return None

        emb1 = self.encode_image(frame_or_crop)
        if emb1 is None:
            return None

        best_score = 0.0
        try:
            for ref in reference_images:
                emb2 = self.encode_image(ref)
                if emb2 is not None:
                    cosine = (emb1 @ emb2.T).item()
                    # Normalizing cosine similarity: standard range for same/similar objects is ~0.60-0.95
                    norm_score = max(0.0, min(1.0, (cosine + 1.0) / 2.0))
                    if norm_score > best_score:
                        best_score = norm_score
            return round(float(best_score), 4)
        except Exception:
            return None

    def evaluate_product_prompts(
        self,
        image: Union[Path, str, np.ndarray, Image.Image],
        expected_product_name: str,
        expected_colour: Optional[str] = None,
    ) -> float:
        """Evaluate how closely an image matches expected product text."""
        prompts = [
            f"a photo of {expected_product_name}",
            f"{expected_product_name} packaging and product",
        ]
        if expected_colour:
            prompts.append(f"{expected_colour} {expected_product_name}")

        img_emb = self.encode_image(image)
        if img_emb is None:
            return 0.0

        text_emb = self.encode_text_prompts(prompts)
        if text_emb is None:
            return 0.0

        try:
            cosine = (img_emb @ text_emb.T).item()
            return round(float(max(0.0, min(1.0, (cosine + 0.2) / 1.2))), 4)
        except Exception:
            return 0.0


# Global singleton instance
clip_service = ClipSimilarityService()
