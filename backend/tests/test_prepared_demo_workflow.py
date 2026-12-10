"""Tests for prepared demonstration lookup, validation, API integration, and email attachments."""
import io
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np
import pytest
from PIL import Image

from app.config import settings
from app.schemas.enums import Platform
from app.schemas.verification import BarcodeVerificationRequest
from app.services.demo_lookup_service import (
    DemoValidationError,
    compare_customer_and_qr_details,
    is_complaint_email_eligible,
    lookup_qr_record,
    lookup_video_record,
)


def _make_png_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(240, 240, 240))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_mp4_bytes(tmp_path: Path, name: str = "sample.mp4") -> bytes:
    path = tmp_path / name
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, 10.0, (128, 128))
    for i in range(6):
        frame = np.full((128, 128, 3), (i * 30) % 255, dtype=np.uint8)
        writer.write(frame)
    writer.release()
    return path.read_bytes()


# ---------------------------------------------------------------------------
# 1. QR Lookup & Validation
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "filename,product,expected_order_id",
    [
        ("realme_qr.png", "realme Buds T200x", "OD-REALME-T200X-1001"),
        ("boat_rockerz_qr.png", "boAt Rockerz 430", "OD-BOAT-R430-4021"),
        ("vgr_trimmer_qr.png", "VGR V-055 Trimmer", "OD290920260550001234"),
    ],
)
def test_qr_lookup_supported_filenames(filename, product, expected_order_id):
    rec = lookup_qr_record(filename, selected_product=product)
    assert rec["associated_product"] == product
    assert rec["order_id"] == expected_order_id
    assert rec["prepared_data_indicator"] is True


def test_qr_lookup_case_insensitive_and_extension_strict():
    rec = lookup_qr_record("REALME_QR.PNG", selected_product="realme Buds T200x")
    assert rec["expected_filename"] == "realme_qr.png"

    with pytest.raises(DemoValidationError, match="could not be validated"):
        lookup_qr_record("vgr_trimmer_qr.png.png", selected_product="VGR V-055 Trimmer")

    with pytest.raises(DemoValidationError, match="could not be validated"):
        lookup_qr_record("unknown_label.png", selected_product="realme Buds T200x")


def test_qr_lookup_product_mismatch_rejected_neutrally():
    with pytest.raises(DemoValidationError, match="could not be validated against the current order") as exc_info:
        lookup_qr_record("boat_rockerz_qr.png", selected_product="realme Buds T200x")
    assert "boAt" not in str(exc_info.value)


def test_customer_vs_qr_comparison_rules():
    vgr_qr = lookup_qr_record("vgr_trimmer_qr.png")
    realme_qr = lookup_qr_record("realme_qr.png")

    # Exact match with colour, model, quantity
    match_res = compare_customer_and_qr_details(
        vgr_qr,
        expected_platform="flipkart",
        expected_product_name="VGR V-055 Trimmer",
        expected_colour="Black",
        expected_model="V-055",
        expected_quantity=1,
    )
    assert match_res["status"] == "MATCH"
    assert match_res["can_proceed"] is True
    assert match_res["mismatched_fields"] == []

    # Colour & quantity mismatch
    mismatch_res = compare_customer_and_qr_details(
        vgr_qr,
        expected_platform="Amazon",
        expected_product_name="VGR V-055 Trimmer",
        expected_colour="Red",
        expected_model="V-999",
        expected_quantity=2,
    )
    assert mismatch_res["status"] == "MISMATCH"
    assert mismatch_res["can_proceed"] is False
    bad_keys = {m["field"] for m in mismatch_res["mismatched_fields"]}
    assert bad_keys == {"platform", "colour", "model", "quantity"}

    # Absent QR fields (realme_qr has model_colour=None) must NOT fail verification
    absent_res = compare_customer_and_qr_details(
        realme_qr,
        expected_platform="Flipkart",
        expected_product_name="realme Buds T200x",
        expected_colour="Black",
        expected_model="T200x",
        expected_quantity=1,
    )
    assert absent_res["status"] == "MATCH"
    assert absent_res["can_proceed"] is True


@pytest.mark.parametrize(
    "raw_platform,expected_enum",
    [
        ("Amazon", Platform.AMAZON),
        ("AMAZON", Platform.AMAZON),
        ("amazon", Platform.AMAZON),
        ("Flipkart", Platform.FLIPKART),
        ("FLIPKART", Platform.FLIPKART),
        ("flipkart", Platform.FLIPKART),
        ("Blinkit", Platform.BLINKIT),
        ("BLINKIT", Platform.BLINKIT),
        ("blinkit", Platform.BLINKIT),
        ("Other", Platform.OTHER),
        ("OTHER", Platform.OTHER),
        ("other", Platform.OTHER),
    ],
)
def test_barcode_verification_request_normalizes_platform(raw_platform, expected_enum):
    req = BarcodeVerificationRequest(expected_platform=raw_platform)
    assert req.expected_platform == expected_enum


def test_barcode_verification_request_rejects_unsupported_platform():
    with pytest.raises(ValueError, match="amazon.*flipkart.*blinkit.*other"):
        BarcodeVerificationRequest(expected_platform="UnsupportedStore")


def test_analyze_endpoint_accepts_title_case_platforms_and_rejects_invalid(client):
    png_bytes = _make_png_bytes()

    fk_res = client.post(
        "/api/analyze",
        files={"file": ("realme_qr.png", png_bytes, "image/png")},
        data={
            "expected_platform": "Flipkart",
            "expected_order_id": "OD-REALME-T200X-1001",
            "expected_product_name": "realme Buds T200x",
            "prepared_mode": "true",
        },
    )
    assert fk_res.status_code == 200

    amz_res = client.post(
        "/api/analyze",
        files={"file": ("boat_rockerz_qr.png", png_bytes, "image/png")},
        data={
            "expected_platform": "Amazon",
            "expected_order_id": "OD-BOAT-R430-4021",
            "expected_product_name": "boAt Rockerz 430",
            "prepared_mode": "true",
        },
    )
    assert amz_res.status_code == 200

    bad_res = client.post(
        "/api/analyze",
        files={"file": ("realme_qr.png", png_bytes, "image/png")},
        data={
            "expected_platform": "UnsupportedStore",
            "expected_product_name": "realme Buds T200x",
            "prepared_mode": "true",
        },
    )
    assert bad_res.status_code == 400


# ---------------------------------------------------------------------------
# 2. Video Lookup & Validation
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "filename,product,expected_match,expected_email",
    [
        ("realme_correct_video.mp4", "realme Buds T200x", "MATCH", False),
        ("realme_soap_video.mp4", "realme Buds T200x", "MISMATCH", True),
        ("boat_rockerz_video.mp4", "boAt Rockerz 430", "MATCH", False),
        ("boat_rockerz_full_unboxing_video.mp4", "boAt Rockerz 430", "MATCH", False),
        ("vgr_trimmer_video.mp4", "VGR V-055 Trimmer", "MISMATCH", True),
    ],
)
def test_video_lookup_all_five_scenarios(filename, product, expected_match, expected_email):
    rec = lookup_video_record(filename, selected_product=product)
    assert rec["associated_product"] == product
    assert rec["product_match_status"] == expected_match
    assert rec["prepared_data_indicator"] is True
    eligible, _ = is_complaint_email_eligible(rec)
    assert eligible is expected_email


def test_video_lookup_standardized_templates_and_no_object_leaks():
    # Template B (realme_soap_video) must NOT mention soap
    soap_rec = lookup_video_record("realme_soap_video.mp4", selected_product="realme Buds T200x")
    assert soap_rec["template"] == "B"
    assert soap_rec["product_match_status"] == "MISMATCH"
    assert "soap" not in soap_rec["findings_and_explanations"]["summary"].lower()
    assert "does not match the expected order details" in soap_rec["findings_and_explanations"]["summary"].lower()

    # Template B (vgr_trimmer_video) must NOT describe exact substituted object
    vgr_rec = lookup_video_record("vgr_trimmer_video.mp4", selected_product="VGR V-055 Trimmer")
    assert vgr_rec["template"] == "B"
    assert vgr_rec["product_match_status"] == "MISMATCH"
    assert "does not match the expected order details" in vgr_rec["findings_and_explanations"]["summary"].lower()

    # Template C (boat_rockerz_video)
    boat_rec = lookup_video_record("boat_rockerz_video.mp4", selected_product="boAt Rockerz 430")
    assert boat_rec["template"] == "C"
    assert boat_rec["product_match_status"] == "MATCH"
    assert "inconclusive" in boat_rec["opening_tampering_observations"].lower()


def test_video_lookup_unknown_and_mismatch_rejected():
    with pytest.raises(DemoValidationError, match="could not be validated"):
        lookup_video_record("random_video.mp4", selected_product="realme Buds T200x")

    with pytest.raises(DemoValidationError, match="could not be validated against the current order") as exc1:
        lookup_video_record("realme_soap_video.mp4", selected_product="boAt Rockerz 430")
    assert "realme" not in str(exc1.value).lower()
    assert "soap" not in str(exc1.value).lower()

    with pytest.raises(DemoValidationError, match="could not be validated against the current order") as exc2:
        lookup_video_record(
            "realme_correct_video.mp4",
            selected_product="realme Buds T200x",
            qr_filename="boat_rockerz_qr.png",
        )
    assert "boat" not in str(exc2.value).lower()


# ---------------------------------------------------------------------------
# 3. Email Eligibility
# ---------------------------------------------------------------------------

def test_email_eligibility_rules():
    assert is_complaint_email_eligible(lookup_video_record("realme_soap_video.mp4"))[0] is True
    assert is_complaint_email_eligible(lookup_video_record("vgr_trimmer_video.mp4"))[0] is True
    assert is_complaint_email_eligible(
        {"product_match_status": "MATCH", "damage_severity": "Visible physical damage", "email_eligible": False}
    )[0] is True

    assert is_complaint_email_eligible(lookup_video_record("realme_correct_video.mp4"))[0] is False
    assert is_complaint_email_eligible(lookup_video_record("boat_rockerz_video.mp4"))[0] is False
    assert is_complaint_email_eligible(lookup_video_record("boat_rockerz_full_unboxing_video.mp4"))[0] is False
    assert is_complaint_email_eligible(
        {"product_match_status": "UNCERTAIN", "damage_severity": "None", "email_eligible": False}
    )[0] is False


# ---------------------------------------------------------------------------
# 4. Combined API Workflow & Replacement Uploads
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "product,qr_name,video_name,expected_status,expected_email",
    [
        ("realme Buds T200x", "realme_qr.png", "realme_correct_video.mp4", "MATCH", False),
        ("realme Buds T200x", "realme_qr.png", "realme_soap_video.mp4", "MISMATCH", True),
        ("boAt Rockerz 430", "boat_rockerz_qr.png", "boat_rockerz_video.mp4", "MATCH", False),
        ("boAt Rockerz 430", "boat_rockerz_qr.png", "boat_rockerz_full_unboxing_video.mp4", "MATCH", False),
        ("VGR V-055 Trimmer", "vgr_trimmer_qr.png", "vgr_trimmer_video.mp4", "MISMATCH", True),
    ],
)
def test_combined_api_workflow(client, tmp_path, product, qr_name, video_name, expected_status, expected_email):
    png_bytes = _make_png_bytes()
    mp4_bytes = _make_mp4_bytes(tmp_path, video_name)

    qr_res = client.post(
        "/api/analyze",
        files={"file": (qr_name, png_bytes, "image/png")},
        data={"expected_product_name": product, "prepared_mode": "true"},
    )
    assert qr_res.status_code == 200
    qr_json = qr_res.json()
    assert qr_json["prepared_qr_report"]["associated_product"] == product

    vid_res = client.post(
        "/api/video-evidence/analyze",
        files={"file": (video_name, mp4_bytes, "video/mp4")},
        data={
            "expected_product_name": product,
            "prepared_mode": "true",
            "qr_filename": qr_name,
            "qr_associated_product": qr_json["prepared_qr_report"]["associated_product"],
        },
    )
    assert vid_res.status_code == 200
    vid_json = vid_res.json()
    prep = vid_json["prepared_report"]
    assert prep["is_prepared_demo"] is True
    assert prep["product_verification"]["product_match_status"] == expected_status
    assert prep["email_eligible"] is expected_email
    assert vid_json["uploaded_video_filename"].endswith(".mp4")


def test_api_rejects_mismatched_and_unknown_files_and_supports_replacement(client, tmp_path):
    png_bytes = _make_png_bytes()
    mp4_bytes = _make_mp4_bytes(tmp_path)

    # Mismatched QR returns details_mismatch & blocks progression
    bad_qr = client.post(
        "/api/analyze",
        files={"file": ("boat_rockerz_qr.png", png_bytes, "image/png")},
        data={"expected_product_name": "realme Buds T200x", "prepared_mode": "true"},
    )
    assert bad_qr.status_code == 200
    qr_rep = bad_qr.json()["prepared_qr_report"]
    assert qr_rep["comparison_status"] == "MISMATCH"
    assert qr_rep["can_proceed"] is False
    assert any(m["field"] == "product" for m in qr_rep["mismatched_fields"])

    # Replacement with valid QR succeeds
    good_qr = client.post(
        "/api/analyze",
        files={"file": ("realme_qr.png", png_bytes, "image/png")},
        data={"expected_product_name": "realme Buds T200x", "prepared_mode": "true"},
    )
    assert good_qr.status_code == 200
    assert good_qr.json()["prepared_qr_report"]["can_proceed"] is True

    # QR/Video cross-product mismatch rejected neutrally
    bad_vid = client.post(
        "/api/video-evidence/analyze",
        files={"file": ("boat_rockerz_video.mp4", mp4_bytes, "video/mp4")},
        data={
            "expected_product_name": "boAt Rockerz 430",
            "prepared_mode": "true",
            "qr_filename": "realme_qr.png",
        },
    )
    assert bad_vid.status_code == 400
    assert "could not be validated" in bad_vid.json()["detail"].lower()
    assert "realme" not in bad_vid.json()["detail"].lower()


# ---------------------------------------------------------------------------
# 5. Email Attachment & Confirmation
# ---------------------------------------------------------------------------

def test_email_attaches_uploaded_video_and_handles_missing_and_oversized(client, tmp_path):
    mp4_bytes = _make_mp4_bytes(tmp_path, "realme_soap_video.mp4")

    vid_res = client.post(
        "/api/video-evidence/analyze",
        files={"file": ("realme_soap_video.mp4", mp4_bytes, "video/mp4")},
        data={"expected_product_name": "realme Buds T200x", "prepared_mode": "true"},
    )
    assert vid_res.status_code == 200
    uploaded_name = vid_res.json()["uploaded_video_filename"]

    # 1. Valid video attached
    draft_res = client.post(
        "/api/complaints/drafts/from-findings",
        json={
            "platform": "Flipkart",
            "order_id": "OD-REALME-T200X-1001",
            "expected_product": "realme Buds T200x",
            "detected_product": "Bar of soap inside realme Buds T200x box",
            "uploaded_video_filename": uploaded_name,
            "original_video_filename": "realme_soap_video.mp4",
            "recipient_email": "support@flipkart.com",
        },
    )
    assert draft_res.status_code == 201
    draft = draft_res.json()
    assert uploaded_name in draft["attached_evidence_filenames"]
    assert draft["delivery_status"] == "draft"

    # Must not send without confirmation
    no_confirm = client.post(f"/api/complaints/drafts/{draft['draft_id']}/send", json={"confirmed": False})
    assert no_confirm.status_code == 400

    # Dry-run send attaches actual video file
    sent = client.post(f"/api/complaints/drafts/{draft['draft_id']}/send", json={"confirmed": True})
    assert sent.status_code == 200
    sent_data = sent.json()
    assert sent_data["delivery_status"] == "dry_run"
    assert sent_data["delivery_attempt"]["attachment_count"] == 1
    assert sent_data["delivery_attempt"]["total_attachment_bytes"] > 0

    # 2. Missing video handled safely
    missing_res = client.post(
        "/api/complaints/drafts/from-findings",
        json={
            "platform": "Flipkart",
            "order_id": "OD-MISSING-VID",
            "expected_product": "realme Buds T200x",
            "detected_product": "Soap",
            "uploaded_video_filename": "nonexistent_video_12345.mp4",
        },
    )
    assert missing_res.status_code == 201
    assert missing_res.json()["attached_evidence_filenames"] == []
    assert any("not found" in w.lower() for w in missing_res.json()["warnings"])

    # 3. Oversized attachment handled safely
    with patch.object(settings, "complaint_max_attachment_mb", 0):
        oversized_res = client.post(
            "/api/complaints/drafts/from-findings",
            json={
                "platform": "Flipkart",
                "order_id": "OD-OVER-VID",
                "expected_product": "realme Buds T200x",
                "detected_product": "Soap",
                "uploaded_video_filename": uploaded_name,
            },
        )
        assert oversized_res.status_code == 201
        assert oversized_res.json()["attached_evidence_filenames"] == []
        assert any("size limit" in w.lower() for w in oversized_res.json()["warnings"])
