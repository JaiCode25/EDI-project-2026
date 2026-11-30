from pathlib import Path
from unittest.mock import MagicMock, patch

import cv2
import numpy as np
import pytest
from PIL import Image
from fastapi.testclient import TestClient

from app.main import app
from app.services.code_detector import detect_codes
from app.services.frame_extractor import ExtractedFrame, extract_frame_metadata


BLINKIT_IMAGE_PATH = Path(__file__).resolve().parent.parent / "correct_blinkit_qr.png"
EXPECTED_BLINKIT_SUBSTRINGS = [
    "Platform: Blinkit",
    "Courier: Blinkit",
    "Order ID: BLK20260502123456",
    "Product: realme Buds T200x",
    "Model: RMA2415-A",
    "Colour: Black",
    "Quantity: 1",
    "Serial No.: 260410952415402923",
]


class TestCodeDetector:
    """Comprehensive test suite for the robust QR and barcode detection pipeline."""

    def test_correct_blinkit_qr_decodes_successfully(self):
        """1. correct_blinkit_qr.png decodes successfully."""
        assert BLINKIT_IMAGE_PATH.exists(), f"Missing test fixture: {BLINKIT_IMAGE_PATH}"
        results = detect_codes(BLINKIT_IMAGE_PATH)
        assert len(results) >= 1, "Expected at least one QR code to be detected"
        assert results[0]["type"] in ("QR Code", "QR_CODE", "BarcodeFormat.QRCode")

    def test_decoder_returns_correct_qr_text(self):
        """2. The decoder returns the correct QR text matching all Blinkit fields."""
        results = detect_codes(BLINKIT_IMAGE_PATH)
        assert len(results) >= 1
        decoded_text = results[0]["text"]
        for expected in EXPECTED_BLINKIT_SUBSTRINGS:
            assert expected in decoded_text, f"Decoded text missing expected line: {expected}"

    def test_duplicate_results_removed(self, tmp_path):
        """3. Duplicate results across multiple passes/variants are deduplicated."""
        img_path = tmp_path / "test_dup.png"
        Image.new("RGB", (100, 100), color="white").save(str(img_path))

        mock_barcode = MagicMock()
        mock_barcode.format = "QR Code"
        mock_barcode.text = "TEST-DUPLICATE-PAYLOAD-999"
        mock_barcode.position = None

        # Return multiple instances of the exact same barcode
        with patch("app.services.code_detector._safe_read_barcodes", return_value=[mock_barcode, mock_barcode]):
            results = detect_codes(img_path)

        assert len(results) == 1, "Duplicate codes with identical format and text must be deduplicated"
        assert results[0]["text"] == "TEST-DUPLICATE-PAYLOAD-999"

    def test_blank_images_return_empty_result(self, tmp_path):
        """4. Blank images (solid white, solid black) return an empty result without crashing."""
        # Solid white image
        white_path = tmp_path / "blank_white.png"
        Image.new("RGB", (300, 300), color="white").save(str(white_path))
        res_white = detect_codes(white_path)
        assert res_white == [], "Solid white image should return empty list"

        # Solid black image
        black_path = tmp_path / "blank_black.png"
        Image.new("RGB", (300, 300), color="black").save(str(black_path))
        res_black = detect_codes(black_path)
        assert res_black == [], "Solid black image should return empty list"

    def test_invalid_or_unreadable_images_handled_safely(self, tmp_path):
        """5. Non-existent files, 0-byte files, and corrupted headers are handled safely without unhandled exceptions."""
        # Non-existent file
        res_missing = detect_codes(tmp_path / "does_not_exist.png")
        assert res_missing == []

        # 0-byte file
        empty_path = tmp_path / "empty.png"
        empty_path.write_bytes(b"")
        res_empty = detect_codes(empty_path)
        assert res_empty == []

        # Corrupted garbage bytes
        corrupt_path = tmp_path / "corrupt.png"
        corrupt_path.write_bytes(b"\x89PNG\r\n\x1a\nGARBAGE_PAYLOAD_NOT_AN_IMAGE")
        res_corrupt = detect_codes(corrupt_path)
        assert res_corrupt == []

    def test_video_frame_detection_compatibility(self, tmp_path):
        """6. Frame metadata extracted from media remains fully compatible with detect_codes."""
        # Simulate an extracted video frame on disk
        frame_path = tmp_path / "simulated_frame_0001.jpg"
        img = cv2.imread(str(BLINKIT_IMAGE_PATH))
        cv2.imwrite(str(frame_path), img)

        frame = ExtractedFrame(
            path=frame_path,
            frame_index=1,
            timestamp_seconds=0.5,
            sharpness=450.0,
        )

        detected = detect_codes(frame.path)
        assert len(detected) >= 1
        assert "Order ID: BLK20260502123456" in detected[0]["text"]
        assert "position" in detected[0]

    def test_transparent_image_handling(self, tmp_path):
        """8. Transparent PNGs are composited onto white background without crashing or error."""
        rgba_path = tmp_path / "transparent_label.png"
        img = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
        img.save(str(rgba_path))
        results = detect_codes(rgba_path)
        assert results == []

    def test_bounding_box_coordinate_remapping_bounds(self):
        """9. Bounding-box coordinates are correctly mapped within image boundaries."""
        results = detect_codes(BLINKIT_IMAGE_PATH)
        assert len(results) >= 1
        pos = results[0].get("position")
        assert pos is not None
        for corner in ("top_left", "top_right", "bottom_right", "bottom_left"):
            assert corner in pos
            assert "x" in pos[corner] and "y" in pos[corner]
            assert pos[corner]["x"] >= 0
            assert pos[corner]["y"] >= 0
            assert pos[corner]["x"] <= 1386
            assert pos[corner]["y"] <= 1386

    def test_analysis_endpoint_response_structure(self, client):
        """7. The /api/analyze endpoint returns the expected response schema when provided with correct_blinkit_qr.png."""
        with open(BLINKIT_IMAGE_PATH, "rb") as f:
            resp = client.post(
                "/api/analyze",
                files={"file": ("correct_blinkit_qr.png", f, "image/png")},
                data={"expected_platform": "blinkit"},
            )

        assert resp.status_code == 200, f"Expected 200 OK, got {resp.status_code}: {resp.text}"
        data = resp.json()

        # Validate top-level response keys
        assert "analysis_id" in data
        assert data.get("status") == "completed"
        assert "codes" in data
        assert len(data["codes"]) >= 1

        first_code = data["codes"][0]
        assert "type" in first_code
        assert "text" in first_code
        assert "Order ID: BLK20260502123456" in first_code["text"]

        assert "order_verification" in data
        assert "verification_status" in data["order_verification"]
        assert "label_analysis" in data
