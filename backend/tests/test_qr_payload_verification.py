"""QR payload verification uses isolated orders and no model inference."""
import io

import pytest
from PIL import Image

from app.database.models import Order, OrderItem, VerificationSession
from app.schemas.label import ParsedField, ParsedShippingLabel
from app.schemas.verification import BarcodeVerificationRequest
from app.services import analysis_service
from app.services.label_verification_service import cross_check_barcode_and_label
from app.services.qr_payload_parser import parse_qr_payload
from app.services.verification_engine import verify_barcode, verify_detected_codes


@pytest.fixture
def qr_order(seeded_db):
    return seeded_db.query(Order).filter_by(order_id="DEMO-BLK-99381023").one()


def structured(order, **overrides):
    item = order.items[0]
    values = {"Platform": order.platform, "Courier": "Example Courier", "Order ID": order.order_id,
              "Product": item.product_name, "Model": item.model, "Colour": item.colour,
              "Quantity": str(item.expected_quantity), "Serial No.": "123456789012345678"}
    values.update(overrides)
    return "\n".join(f"{key}: {value}" for key, value in values.items())


def verify(db, payload, **claims):
    return verify_barcode(db, BarcodeVerificationRequest(barcode_value=payload, barcode_type="QR_CODE", **claims))


def test_plain_order_id(seeded_db, qr_order):
    result = verify(seeded_db, qr_order.order_id)
    assert result.verification_status == "verified"
    assert result.matched_order.order_id == qr_order.order_id
    assert result.decoded_fields is None


def test_multiline_payload_matching_order_and_raw_text(seeded_db, qr_order):
    raw = "  " + structured(qr_order).replace("\n", "\r\n") + "\r\n"
    result = verify(seeded_db, raw)
    assert result.verification_status == "verified"
    assert result.matched_order.order_id == qr_order.order_id
    assert result.decoded_fields.quantity == qr_order.items[0].expected_quantity
    assert result.decoded_fields.product == qr_order.items[0].product_name
    assert result.decoded_value == raw
    assert seeded_db.get(VerificationSession, result.verification_session_id).decoded_code == raw
    assert "does not authenticate" in result.verification_note


@pytest.mark.parametrize("payload", ["UNKNOWN-ORDER", "Order ID: UNKNOWN-ORDER\nQuantity: 1"])
def test_unknown_order(seeded_db, payload):
    result = verify(seeded_db, payload)
    assert result.verification_status == "order_not_found"
    assert result.matched_order is None
    assert result.decoded_value == payload


@pytest.mark.parametrize("key,value,reason", [
    ("Product", "Unrelated Wireless Speaker", "Product mismatch"),
    ("Quantity", "99", "quantity mismatch"),
    ("Platform", "amazon", "Platform mismatch"),
    ("Model", "OTHER-MODEL", "model mismatch"),
    ("Colour", "Purple", "colour mismatch"),
])
def test_conflicting_qr_details(seeded_db, qr_order, key, value, reason):
    result = verify(seeded_db, structured(qr_order, **{key: value}))
    assert result.verification_status == "details_mismatch"
    assert any(reason in message for message in result.mismatch_reasons)


@pytest.mark.parametrize("raw", [None, "", "  \n "])
def test_unreadable_qr(seeded_db, raw):
    result = verify(seeded_db, raw)
    assert result.verification_status == "unreadable"
    assert result.matched_order is None and result.decoded_value is None


@pytest.mark.parametrize("quantity", ["0", "-1", "many", "1.5", ""])
def test_invalid_quantity_requires_review(seeded_db, qr_order, quantity):
    result = verify(seeded_db, structured(qr_order, Quantity=quantity))
    assert result.verification_status == "manual_review_required"
    assert result.decoded_fields.quantity is None


def test_conflicting_duplicate_order_ids_not_silently_accepted(seeded_db, qr_order):
    result = verify(seeded_db, structured(qr_order) + "\nOrder ID: DIFFERENT")
    assert result.verification_status == "manual_review_required"
    assert result.matched_order is None


def test_missing_order_id_not_replaced_with_user_claim(seeded_db, qr_order):
    result = verify(seeded_db, "Platform: Blinkit\nQuantity: 1", expected_order_id=qr_order.order_id)
    assert result.verification_status == "manual_review_required"
    assert result.matched_order is None


def test_structured_order_id_does_not_lookup_tracking_identifier(seeded_db, qr_order):
    result = verify(seeded_db, f"Order ID: {qr_order.tracking_id}")
    assert result.verification_status == "order_not_found"


def test_case_insensitive_keys_and_first_colon_only():
    fields, issues = parse_qr_payload(" order_id : TEST-123\nPRODUCT NAME: Product: Edition A\nCOLOR: Black\nQTY: 2")
    assert fields.order_id == "TEST-123"
    assert fields.product == "Product: Edition A"
    assert fields.colour == "Black" and fields.quantity == 2
    assert not issues


def test_detected_code_selection_uses_structured_order_id(seeded_db, qr_order):
    raw = structured(qr_order)
    result = verify_detected_codes(seeded_db, [{"text": "unknown", "type": "QR_CODE"},
                                             {"text": raw, "type": "QR_CODE"}])
    assert result.verification_status == "verified"
    assert result.decoded_value == raw


def test_user_claims_still_checked(seeded_db, qr_order):
    result = verify(seeded_db, structured(qr_order), expected_order_id="SOME-OTHER-ORDER")
    assert result.verification_status == "details_mismatch"


def test_finalized_claim_and_cancelled_order_rules_preserved(seeded_db, qr_order):
    qr_order.order_status = "cancelled"
    seeded_db.commit()
    assert verify(seeded_db, structured(qr_order)).verification_status == "manual_review_required"
    seeded_db.add(VerificationSession(order_id=qr_order.id, verification_status="verified", is_claim_finalized=True))
    seeded_db.commit()
    assert verify(seeded_db, structured(qr_order)).verification_status == "already_used"


def test_quantity_not_assumed_for_multi_item_order(seeded_db, qr_order):
    qr_order.items.append(OrderItem(product_name="Other Item", brand="Other", model="Other", colour="Brown", expected_quantity=1))
    seeded_db.commit()
    result = verify(seeded_db, f"Order ID: {qr_order.order_id}\nQuantity: 2")
    assert result.verification_status == "manual_review_required"


def test_structured_payload_not_compared_as_a_tracking_number(seeded_db, qr_order):
    result = verify(seeded_db, structured(qr_order))
    label = ParsedShippingLabel(tracking_id=ParsedField(value=qr_order.tracking_id,
        normalized_value=qr_order.tracking_id, confidence=.99))
    comparison = cross_check_barcode_and_label(seeded_db, label, barcode_result=result, matched_order=qr_order)
    assert not any("Contradiction alert" in warning for warning in comparison.warnings)


def test_analyze_preserves_qr_payload_without_populating_ocr(client, qr_order, monkeypatch):
    raw = structured(qr_order)
    monkeypatch.setattr(analysis_service, "detect_codes", lambda path: [{"text": raw, "type": "QR_CODE"}])
    monkeypatch.setattr(analysis_service, "extract_text", lambda path: [])
    buffer = io.BytesIO()
    Image.new("RGB", (100, 100), "white").save(buffer, format="PNG")
    response = client.post("/api/analyze", files={"file": ("qr.png", buffer.getvalue(), "image/png")})
    assert response.status_code == 200
    result = response.json()
    assert result["codes"][0]["text"] == raw
    assert result["order_verification"]["decoded_value"] == raw
    assert result["order_verification"]["verification_status"] == "verified"
    assert result["order_verification"]["decoded_fields"]["order_id"] == qr_order.order_id
    assert all(value is None for value in result["label_analysis"]["summary"].values())
