"""
Regression tests for shipping-label verification logic in video_evidence_service.py.

Covers:
  1. Expected barcode correctly detected → MATCH.
  2. Unrelated product QR detected when expected_barcode is provided → not MISMATCH.
  3. QR detected when no expected_barcode is provided → not MATCH.
  4. Shipping label identified through OCR only (no readable QR) → LIKELY_MATCH.
  5. Multiple codes across multiple frames → all accumulated, no duplicates.
  6. No barcode and no shipping-label evidence → INSUFFICIENT_EVIDENCE.
"""
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch

import cv2
import numpy as np
import pytest

from app.schemas.video_evidence import VideoVerificationResultStatus
from app.services.video_evidence_service import analyze_video_evidence


# ---------------------------------------------------------------------------
# Shared synthetic-video helper
# ---------------------------------------------------------------------------

def _synthetic_video(tmp_path: Path, num_frames: int = 30, fps: float = 25.0) -> Path:
    """Write a minimal synthetic video to disk and return its path."""
    video_path = tmp_path / "test_video.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(video_path), fourcc, fps, (320, 240))
    for _ in range(num_frames):
        frame = np.full((240, 320, 3), 200, dtype=np.uint8)
        writer.write(frame)
    writer.release()
    return video_path


# ---------------------------------------------------------------------------
# Shared mock factories
# ---------------------------------------------------------------------------

def _make_code(text: str, fmt: str = "QR Code") -> Dict[str, Any]:
    return {"type": fmt, "text": text}


def _mock_detect_codes_sequence(code_lists: List[List[Dict[str, Any]]]):
    """Return a side_effect callable that cycles through `code_lists` per call."""
    call_iter = iter(code_lists)

    def _side_effect(_path):
        try:
            return next(call_iter)
        except StopIteration:
            return []

    return _side_effect


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

EXPECTED_BARCODE = "BLK20260502123456"
UNRELATED_QR     = "UNRELATED-PRODUCT-QR-XYZ"
BLINKIT_IMAGE    = Path(__file__).resolve().parent.parent / "correct_blinkit_qr.png"


class TestLabelVerificationLogic:
    """Unit-level tests that mock detect_codes and OCR to target label-verification logic."""

    # --- 1. Expected barcode correctly detected → MATCH ------------------
    def test_expected_barcode_match(self, tmp_path):
        """When the expected barcode is found in a frame with credible shipping-label evidence, label_verification == MATCH."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes",
                  return_value=[_make_code(EXPECTED_BARCODE)]),
            patch("app.services.video_evidence_service.extract_text",
                  return_value=[{"text": "Blinkit Express Delivery"}]),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.80, "PRODUCT_IDENTITY": 0.20,
                                "PRODUCT_CONDITION": 0.10, "QUANTITY": 0.10,
                                "UNBOXING": 0.10, "PACKAGING": 0.10}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=EXPECTED_BARCODE,
            )

        assert result.verification.label_verification == VideoVerificationResultStatus.MATCH
        assert result.verification.label_verification_confidence >= 0.90

    # --- 1b. Conflicting QR and shipping-label evidence in the same frame → MISMATCH -----
    def test_conflicting_qr_in_shipping_label_frame_is_mismatch(self, tmp_path):
        """When a conflicting barcode is found in a frame that satisfies credible shipping-label evidence, label_verification == MISMATCH."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes",
                  return_value=[_make_code("CONFLICTING-CODE-999")]),
            patch("app.services.video_evidence_service.extract_text",
                  return_value=[{"text": "Blinkit Express Shipping Label"}]),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.80, "PRODUCT_IDENTITY": 0.20,
                                "PRODUCT_CONDITION": 0.10, "QUANTITY": 0.10,
                                "UNBOXING": 0.10, "PACKAGING": 0.10}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=EXPECTED_BARCODE,
            )

        assert result.verification.label_verification == VideoVerificationResultStatus.MISMATCH
        assert result.verification.label_verification_confidence == 0.80

    # --- 1c. Expected QR on packaging in one frame and shipping-label OCR in another → NOT MATCH -----
    def test_expected_qr_on_packaging_and_label_ocr_in_separate_frames_not_match(self, tmp_path):
        """Expected barcode decoded in a packaging frame (low SHIPPING_LABEL) while shipping label OCR is in another frame must NOT produce MATCH."""
        video_path = _synthetic_video(tmp_path, num_frames=50)

        # Detect codes only on frame 0
        def mock_detect(path):
            if "frame_0000" in str(path):
                return [_make_code(EXPECTED_BARCODE)]
            return []

        # OCR text on frame 1
        def mock_ocr(path):
            if "frame_0001" in str(path):
                return [{"text": "Blinkit Shipping Address"}]
            return []

        # Category scores keyed by frame filename in path
        def mock_clip(img, prompts):
            mock_clip.count += 1
            if mock_clip.count % 2 == 0:
                # Even calls correspond to frame 1
                return {"SHIPPING_LABEL": 0.85, "PRODUCT_IDENTITY": 0.10,
                        "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                        "UNBOXING": 0.05, "PACKAGING": 0.05}
            return {"SHIPPING_LABEL": 0.10, "PRODUCT_IDENTITY": 0.80,
                    "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                    "UNBOXING": 0.05, "PACKAGING": 0.05}
        mock_clip.count = 0

        with (
            patch("app.services.video_evidence_service.detect_codes", side_effect=mock_detect),
            patch("app.services.video_evidence_service.extract_text", side_effect=mock_ocr),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores", side_effect=mock_clip),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity", return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=EXPECTED_BARCODE,
            )

        lv = result.verification.label_verification
        # Frame 0 had barcode but wasn't credible label; Frame 1 was credible label but had no barcode.
        # Therefore, expected barcode was NOT confirmed on a shipping label frame.
        assert lv != VideoVerificationResultStatus.MATCH, f"Expected not MATCH, got {lv}"
        assert lv == VideoVerificationResultStatus.LIKELY_MATCH

    # --- 1d. Unrelated QR on packaging in one frame and shipping-label OCR in another → NOT MISMATCH -----
    def test_unrelated_qr_on_packaging_and_label_ocr_in_separate_frames_not_mismatch(self, tmp_path):
        """Unrelated barcode decoded in a packaging frame while shipping label OCR is in another frame must NOT produce MISMATCH."""
        video_path = _synthetic_video(tmp_path, num_frames=50)

        def mock_detect(path):
            if "frame_0000" in str(path):
                return [_make_code("UNRELATED-PKG-QR")]
            return []

        def mock_ocr(path):
            if "frame_0001" in str(path):
                return [{"text": "Blinkit Shipping Address"}]
            return []

        def mock_clip(img, prompts):
            mock_clip.count += 1
            if mock_clip.count % 2 == 0:
                return {"SHIPPING_LABEL": 0.85, "PRODUCT_IDENTITY": 0.10,
                        "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                        "UNBOXING": 0.05, "PACKAGING": 0.05}
            return {"SHIPPING_LABEL": 0.10, "PRODUCT_IDENTITY": 0.80,
                    "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                    "UNBOXING": 0.05, "PACKAGING": 0.05}
        mock_clip.count = 0

        with (
            patch("app.services.video_evidence_service.detect_codes", side_effect=mock_detect),
            patch("app.services.video_evidence_service.extract_text", side_effect=mock_ocr),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores", side_effect=mock_clip),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity", return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=EXPECTED_BARCODE,
            )

        lv = result.verification.label_verification
        assert lv != VideoVerificationResultStatus.MISMATCH, f"Expected not MISMATCH, got {lv}"
        assert lv == VideoVerificationResultStatus.LIKELY_MATCH

    # --- 2. Unrelated product QR when expected_barcode provided → NOT MISMATCH ----------
    def test_unrelated_qr_does_not_cause_mismatch(self, tmp_path):
        """An unrelated QR (e.g. from product packaging) must not be classified as MISMATCH
        when there is no corroborating shipping-label evidence (CLIP/OCR)."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes",
                  return_value=[_make_code(UNRELATED_QR)]),
            patch("app.services.video_evidence_service.extract_text", return_value=[]),
            # Low SHIPPING_LABEL score → no shipping-label frames in evidence
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.10, "PRODUCT_IDENTITY": 0.70,
                                "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                                "UNBOXING": 0.05, "PACKAGING": 0.05}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=EXPECTED_BARCODE,
            )

        lv = result.verification.label_verification
        assert lv != VideoVerificationResultStatus.MISMATCH, (
            f"Unrelated product QR must not produce MISMATCH without shipping-label evidence; got {lv}"
        )
        # Should be INSUFFICIENT_EVIDENCE (no shipping-label frames, no match)
        assert lv == VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE

    # --- 3. QR detected but no expected_barcode → NOT MATCH ---------------
    def test_qr_without_expected_barcode_not_match(self, tmp_path):
        """When a QR is decoded but no expected_barcode is provided, label_verification
        must NOT be MATCH (the code may be on product packaging)."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes",
                  return_value=[_make_code("SOME-RANDOM-QR-TEXT")]),
            patch("app.services.video_evidence_service.extract_text", return_value=[]),
            # Low shipping-label score
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.15, "PRODUCT_IDENTITY": 0.65,
                                "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                                "UNBOXING": 0.05, "PACKAGING": 0.05}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=None,
            )

        lv = result.verification.label_verification
        assert lv != VideoVerificationResultStatus.MATCH, (
            f"Detecting an arbitrary QR code without expected_barcode must not produce MATCH; got {lv}"
        )

    # --- 4. OCR-based shipping-label identification (no readable QR) → LIKELY_MATCH ----
    def test_ocr_only_label_verification_likely_match(self, tmp_path):
        """When no QR is decoded but OCR detects text on a shipping-label frame,
        label_verification should be LIKELY_MATCH."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes", return_value=[]),
            patch("app.services.video_evidence_service.extract_text",
                  return_value=[{"text": "ORDER: BLK123"}, {"text": "Blinkit Express"}]),
            # High shipping-label CLIP score so the frame becomes a SHIPPING_LABEL category
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.85, "PRODUCT_IDENTITY": 0.05,
                                "PRODUCT_CONDITION": 0.03, "QUANTITY": 0.03,
                                "UNBOXING": 0.02, "PACKAGING": 0.02}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
                expected_barcode=None,
            )

        lv = result.verification.label_verification
        assert lv == VideoVerificationResultStatus.LIKELY_MATCH, (
            f"OCR-based shipping-label detection without QR should produce LIKELY_MATCH; got {lv}"
        )

    # --- 5. Multiple codes across multiple frames → accumulated, no duplicates ----------
    def test_multiple_codes_across_frames_accumulated(self, tmp_path):
        """Codes from different frames should be accumulated without duplicates."""
        video_path = _synthetic_video(tmp_path, num_frames=50)

        code_a = _make_code("CODE-FRAME-A")
        code_b = _make_code("CODE-FRAME-B")
        # Frame 0 returns code_a; frame 1 returns code_b; frame 2 returns code_a again (duplicate)
        code_sequence = [
            [code_a],  # frame 0
            [code_b],  # frame 1
            [code_a],  # frame 2 — duplicate of code_a; must not be added again
        ]
        # Remaining frames return empty
        detect_side_effect = _mock_detect_codes_sequence(code_sequence)

        with (
            patch("app.services.video_evidence_service.detect_codes",
                  side_effect=detect_side_effect),
            patch("app.services.video_evidence_service.extract_text", return_value=[]),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.10, "PRODUCT_IDENTITY": 0.70,
                                "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                                "UNBOXING": 0.05, "PACKAGING": 0.05}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
            )

        # Collect all unique barcode_detected values reported across evidence items
        all_barcodes_reported = set()
        for ev in result.evidence:
            if ev.barcode_detected:
                for line in ev.barcode_detected.split("\n"):
                    line = line.strip()
                    if line:
                        all_barcodes_reported.add(line)

        assert "CODE-FRAME-A" in all_barcodes_reported
        assert "CODE-FRAME-B" in all_barcodes_reported

        # The combined narrative should contain both codes without duplicating them
        assert result.explanation.count("CODE-FRAME-A") <= 1

    # --- 6. No barcode and no shipping-label evidence → INSUFFICIENT_EVIDENCE ----------
    def test_no_barcode_no_label_evidence_insufficient(self, tmp_path):
        """When no QR code is decoded and no shipping-label frames are detected,
        label_verification must be INSUFFICIENT_EVIDENCE."""
        video_path = _synthetic_video(tmp_path)

        with (
            patch("app.services.video_evidence_service.detect_codes", return_value=[]),
            patch("app.services.video_evidence_service.extract_text", return_value=[]),
            patch("app.services.video_evidence_service.clip_service.compute_category_scores",
                  return_value={"SHIPPING_LABEL": 0.05, "PRODUCT_IDENTITY": 0.80,
                                "PRODUCT_CONDITION": 0.05, "QUANTITY": 0.05,
                                "UNBOXING": 0.03, "PACKAGING": 0.02}),
            patch("app.services.video_evidence_service.clip_service.compute_reference_similarity",
                  return_value=None),
        ):
            result = analyze_video_evidence(
                video_path=video_path,
                original_filename="test.mp4",
            )

        assert result.verification.label_verification == VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE
        assert result.verification.label_verification_confidence == 0.0
