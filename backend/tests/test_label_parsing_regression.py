"""Regression tests for label parsing improvements.

Tests cover:
- Separate key/value OCR tokens (spatial proximity matching)
- Quantity normalisation (1N, 2Nos, etc.)
- Serial No. NOT misidentified as AWB/tracking ID
- Inline field:value parsing on single tokens
- Generic order ID pattern recognition
- QR code multi-strategy detection (via mocked zxingcpp)
"""
import io
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import MagicMock, patch

import numpy as np
import pytest

from app.services.label_parser import (
    _normalize_quantity_value,
    build_label_summary,
    parse_shipping_label,
)


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------


def _det(text: str, conf: float = 0.90, bbox=None) -> Dict[str, Any]:
    """Build a minimal OCR detection dict."""
    item: Dict[str, Any] = {"text": text, "confidence": conf}
    if bbox:
        item["bounding_box"] = bbox
    return item


def _bboxes_column(items: List[str], start_y: int = 10, row_height: int = 30, label_x: int = 10, value_x: int = 180) -> List[Dict[str, Any]]:
    """Create detections laid out as a two-column label (key on left, value on right)."""
    result = []
    y = start_y
    for i in range(0, len(items), 2):
        key = items[i]
        val = items[i + 1] if i + 1 < len(items) else None
        result.append({
            "text": key,
            "confidence": 0.90,
            "bounding_box": {
                "top_left": {"x": label_x, "y": y},
                "top_right": {"x": label_x + 160, "y": y},
                "bottom_right": {"x": label_x + 160, "y": y + row_height},
                "bottom_left": {"x": label_x, "y": y + row_height},
            },
        })
        if val is not None:
            result.append({
                "text": val,
                "confidence": 0.90,
                "bounding_box": {
                    "top_left": {"x": value_x, "y": y},
                    "top_right": {"x": value_x + 200, "y": y},
                    "bottom_right": {"x": value_x + 200, "y": y + row_height},
                    "bottom_left": {"x": value_x, "y": y + row_height},
                },
            })
        y += row_height + 5
    return result


# ---------------------------------------------------------------------------
# 1. Quantity normalisation unit tests
# ---------------------------------------------------------------------------


class TestQuantityNormalisation:
    def test_plain_integer(self):
        assert _normalize_quantity_value("1") == "1"
        assert _normalize_quantity_value("12") == "12"

    def test_1N_suffix(self):
        assert _normalize_quantity_value("1N") == "1"

    def test_nos_suffix(self):
        assert _normalize_quantity_value("2Nos") == "2"
        assert _normalize_quantity_value("3No") == "3"

    def test_pcs_suffix(self):
        assert _normalize_quantity_value("5Pcs") == "5"
        assert _normalize_quantity_value("10Pc") == "10"

    def test_leading_zeros(self):
        assert _normalize_quantity_value("01") == "1"

    def test_empty_returns_none(self):
        assert _normalize_quantity_value("") is None
        assert _normalize_quantity_value("abc") is None

    def test_too_large_returns_none(self):
        assert _normalize_quantity_value("1000") is None  # > 999


# ---------------------------------------------------------------------------
# 2. Inline field:value parsing (single token, colon-separated)
# ---------------------------------------------------------------------------


class TestInlineFieldParsing:
    def test_product_inline(self):
        dets = [_det("Platform: Blinkit"), _det("Product: TWS Earbuds X2")]
        parsed = parse_shipping_label(dets)
        assert parsed.product_description is not None
        assert "Earbuds" in parsed.product_description.value or "earbuds" in parsed.product_description.value.lower()

    def test_quantity_inline_1N(self):
        dets = [_det("Qty: 1N")]
        parsed = parse_shipping_label(dets)
        assert parsed.quantity is not None
        assert parsed.quantity.value == "1"

    def test_colour_inline(self):
        dets = [_det("Colour: Black")]
        parsed = parse_shipping_label(dets)
        assert parsed.colour_model is not None
        assert "Black" in parsed.colour_model.value or "black" in parsed.colour_model.value.lower()

    def test_model_inline(self):
        dets = [_det("Model: TW-500")]
        parsed = parse_shipping_label(dets)
        assert parsed.colour_model is not None
        assert "TW-500" in parsed.colour_model.value

    def test_platform_inline(self):
        dets = [_det("Platform: Blinkit")]
        parsed = parse_shipping_label(dets)
        assert parsed.platform is not None
        assert "blinkit" in parsed.platform.normalized_value.lower()


# ---------------------------------------------------------------------------
# 3. Separate-token key/value layout (the main regression case)
# ---------------------------------------------------------------------------


class TestSeparateTokenKVParsing:
    """When EasyOCR emits the field label and value as different tokens."""

    def test_order_id_separate_tokens_no_bbox(self):
        """Field label then value, no bounding boxes (sequential token fallback)."""
        dets = [
            _det("Platform"),
            _det("Blinkit"),
            _det("Order ID"),
            _det("BORD-241201-7890"),
            _det("Product"),
            _det("TWS Earbuds X2"),
        ]
        parsed = parse_shipping_label(dets)
        assert parsed.order_id is not None, "Order ID should be extracted from separate token"
        assert "BORD" in parsed.order_id.value or "7890" in parsed.order_id.value
        assert parsed.product_description is not None
        assert parsed.platform is not None

    def test_product_separate_tokens_no_bbox(self):
        dets = [
            _det("Product"),
            _det("Wireless Earbuds"),
        ]
        parsed = parse_shipping_label(dets)
        assert parsed.product_description is not None
        assert "Wireless" in parsed.product_description.value or "Earbuds" in parsed.product_description.value

    def test_quantity_separate_1N_no_bbox(self):
        dets = [
            _det("Qty"),
            _det("1N"),
        ]
        parsed = parse_shipping_label(dets)
        assert parsed.quantity is not None
        assert parsed.quantity.value == "1"

    def test_colour_separate_tokens_no_bbox(self):
        dets = [
            _det("Colour"),
            _det("Black"),
        ]
        parsed = parse_shipping_label(dets)
        assert parsed.colour_model is not None
        assert "Black" in parsed.colour_model.value or "black" in parsed.colour_model.value.lower()

    def test_platform_separate_tokens_no_bbox(self):
        dets = [
            _det("Platform"),
            _det("Blinkit"),
        ]
        parsed = parse_shipping_label(dets)
        assert parsed.platform is not None
        assert "blinkit" in parsed.platform.normalized_value.lower()

    def test_separate_tokens_with_bboxes(self):
        """Simulated two-column label layout with bounding boxes."""
        dets = _bboxes_column([
            "Platform:", "Blinkit",
            "Order ID:", "BORD-241201-7890",
            "Product:", "TWS Earbuds X2",
            "Colour:", "Black",
            "Qty:", "1N",
        ])
        parsed = parse_shipping_label(dets)
        assert parsed.platform is not None, "Platform should be parsed"
        assert parsed.product_description is not None, "Product should be parsed"
        assert parsed.quantity is not None, "Quantity should be parsed"
        assert parsed.quantity.value == "1", "1N should normalise to 1"


# ---------------------------------------------------------------------------
# 4. Serial No. must NOT be confused with AWB/tracking
# ---------------------------------------------------------------------------


class TestSerialNoExclusion:
    def test_serial_no_inline_not_tracking(self):
        """Serial No. value must not end up in tracking_id."""
        dets = [
            _det("Serial No.: SN-A7B3C9D2E1"),
            _det("Tracking ID: FMPC6414359435"),
        ]
        parsed = parse_shipping_label(dets)
        # Tracking ID should be the FMPC... value, NOT the serial number
        assert parsed.tracking_id is not None
        assert "FMPC" in parsed.tracking_id.value, (
            f"Expected FMPC tracking, got: {parsed.tracking_id.value}"
        )
        # Serial value should not appear in tracking
        assert "SN-A7B3C9D2E1" not in (parsed.tracking_id.value or "")

    def test_serial_no_standalone_not_tracking(self):
        """Serial No. label followed by value — value must not go into tracking_id."""
        dets = [
            _det("Serial No."),
            _det("SN-A7B3C9D2E1"),
            _det("AWB No"),
            _det("981240182345"),
        ]
        parsed = parse_shipping_label(dets)
        if parsed.tracking_id is not None:
            assert "SN-A7B3C9D2E1" not in parsed.tracking_id.value, (
                "Serial number value should not appear as tracking ID"
            )

    def test_no_tracking_from_serial_no_only(self):
        """Label with only a serial number — tracking_id should be None."""
        dets = [
            _det("Serial No."),
            _det("SN-XYZ1234"),
        ]
        parsed = parse_shipping_label(dets)
        # Tracking ID should NOT be populated with the serial number
        if parsed.tracking_id is not None:
            assert "SN-XYZ1234" not in parsed.tracking_id.value


# ---------------------------------------------------------------------------
# 5. Summary builder from parsed label
# ---------------------------------------------------------------------------


class TestLabelSummaryBuilder:
    def test_summary_all_fields_populated(self):
        dets = [
            _det("Platform: Blinkit"),
            _det("Order ID"),
            _det("BORD-241201-7890"),
            _det("Product"),
            _det("TWS Earbuds X2"),
            _det("Colour: Black"),
            _det("Qty: 1N"),
        ]
        parsed = parse_shipping_label(dets)
        summary = build_label_summary(parsed)
        assert summary.platform is not None
        assert "blinkit" in summary.platform.lower()

    def test_summary_quantity_is_int(self):
        dets = [_det("Qty: 1N")]
        parsed = parse_shipping_label(dets)
        summary = build_label_summary(parsed)
        if summary.quantity is not None:
            assert isinstance(summary.quantity, int)
            assert summary.quantity == 1

    def test_summary_null_for_missing(self):
        dets = [_det("Platform: Flipkart")]
        parsed = parse_shipping_label(dets)
        summary = build_label_summary(parsed)
        # Fields not in the label should be None
        assert summary.order_id is None
        assert summary.tracking_number is None
        assert summary.product is None


# ---------------------------------------------------------------------------
# 6. QR code multi-strategy detection
# ---------------------------------------------------------------------------


class TestQRCodeDetection:
    """Unit tests for the QR detector with mocked ZXing."""

    def _make_barcode_result(self, text: str, fmt: str = "QR_CODE"):
        mock_bc = MagicMock()
        mock_bc.text = text
        mock_bc.format = fmt
        pos = MagicMock()
        pos.top_left.x = 10
        pos.top_left.y = 10
        pos.top_right.x = 110
        pos.top_right.y = 10
        pos.bottom_right.x = 110
        pos.bottom_right.y = 110
        pos.bottom_left.x = 10
        pos.bottom_left.y = 110
        mock_bc.position = pos
        return mock_bc

    def test_detects_qr_on_first_attempt(self, tmp_path):
        """ZXing succeeds on the original image — no fallback needed."""
        from app.services.code_detector import detect_codes
        img_path = tmp_path / "test.png"
        # Write a minimal valid PNG (1×1 white pixel)
        import struct, zlib
        def png_1x1_white():
            sig = b"\x89PNG\r\n\x1a\n"
            ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
            ihdr_chunk = b"IHDR" + ihdr
            ihdr_crc = zlib.crc32(ihdr_chunk) & 0xFFFFFFFF
            idat_data = zlib.compress(b"\x00\xff\xff\xff")
            idat_chunk = b"IDAT" + idat_data
            idat_crc = zlib.crc32(idat_chunk) & 0xFFFFFFFF
            iend_crc = zlib.crc32(b"IEND") & 0xFFFFFFFF
            def chunk(name, data, crc):
                return struct.pack(">I", len(data)) + name + data + struct.pack(">I", crc)
            return sig + chunk(b"IHDR", ihdr, ihdr_crc) + chunk(b"IDAT", idat_data, idat_crc) + chunk(b"IEND", b"", iend_crc)
        img_path.write_bytes(png_1x1_white())

        bc = self._make_barcode_result("BORD-241201-7890")
        with patch("app.services.code_detector.zxingcpp") as mock_zx:
            mock_zx.read_barcodes.return_value = [bc]
            results = detect_codes(img_path)

        assert len(results) == 1
        assert results[0]["text"] == "BORD-241201-7890"
        assert results[0]["type"] == "QR_CODE"

    def test_fallback_when_original_fails(self, tmp_path):
        """ZXing returns empty on original but succeeds on a preprocessed variant."""
        from app.services.code_detector import detect_codes
        img_path = tmp_path / "tricky.png"
        # Minimal PNG
        from PIL import Image
        Image.new("RGB", (100, 100), color=(200, 200, 200)).save(str(img_path))

        bc = self._make_barcode_result("FALLBACK-CODE-123")
        call_count = [0]

        def _mock_read(image):
            call_count[0] += 1
            # First call (original) returns nothing; subsequent calls find the code
            if call_count[0] == 1:
                return []
            return [bc]

        with patch("app.services.code_detector.zxingcpp") as mock_zx:
            mock_zx.read_barcodes.side_effect = _mock_read
            results = detect_codes(img_path)

        assert len(results) == 1
        assert results[0]["text"] == "FALLBACK-CODE-123"
        assert call_count[0] >= 2, "Should have retried with preprocessed variant"

    def test_deduplication_across_variants(self, tmp_path):
        """Same barcode detected in multiple variants — only one entry returned."""
        from app.services.code_detector import detect_codes
        from PIL import Image
        img_path = tmp_path / "dup.png"
        Image.new("RGB", (100, 100), color=(200, 200, 200)).save(str(img_path))

        bc = self._make_barcode_result("UNIQUE-CODE")
        with patch("app.services.code_detector.zxingcpp") as mock_zx:
            mock_zx.read_barcodes.return_value = [bc]
            results = detect_codes(img_path)

        unique_texts = {r["text"] for r in results}
        assert len(unique_texts) == 1
        assert "UNIQUE-CODE" in unique_texts

    def test_empty_text_barcode_excluded(self, tmp_path):
        """Barcodes with empty text are filtered out."""
        from app.services.code_detector import detect_codes
        from PIL import Image
        img_path = tmp_path / "empty.png"
        Image.new("RGB", (50, 50), "white").save(str(img_path))

        bc_empty = self._make_barcode_result("   ")  # whitespace only
        with patch("app.services.code_detector.zxingcpp") as mock_zx:
            mock_zx.read_barcodes.return_value = [bc_empty]
            results = detect_codes(img_path)

        assert results == [], "Empty/whitespace barcodes should be filtered"
