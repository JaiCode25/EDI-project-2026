"""Prepared demonstration lookup, validation, and report-overlay service.

Reads prepared QR and video demonstration records from backend JSON databases,
validates uploaded filenames and product associations authoritatively on the
backend, and overlays prepared results onto completed processing responses.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.video_evidence import (
    VideoEvidenceAnalysisResponse,
    VideoVerificationResultStatus,
)

DEMO_DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "demo"
QR_DB_PATH = DEMO_DATA_DIR / "qr_demo_outputs.json"
VIDEO_DB_PATH = DEMO_DATA_DIR / "video_demo_outputs.json"

SUPPORTED_PRODUCTS: Tuple[str, ...] = (
    "realme Buds T200x",
    "boAt Rockerz 430",
    "VGR V-055 Trimmer",
)

_PRODUCT_ALIASES: Dict[str, str] = {
    "realme buds t200x": "realme Buds T200x",
    "realme buds t200x true wireless earbuds": "realme Buds T200x",
    "boat rockerz 430": "boAt Rockerz 430",
    "boat rockerz 430 wireless headphones": "boAt Rockerz 430",
    "vgr v-055 trimmer": "VGR V-055 Trimmer",
    "vgr v-055 professional hair trimmer": "VGR V-055 Trimmer",
    "vgr v-055": "VGR V-055 Trimmer",
}


class DemoValidationError(ValueError):
    """Raised when filename lookup or product association validation fails."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def sanitize_uploaded_filename(raw_filename: Optional[str]) -> str:
    """Safely extract and normalize a single-segment uploaded filename."""
    if not raw_filename or not isinstance(raw_filename, str):
        raise DemoValidationError("Uploaded file is missing a valid filename.")

    cleaned = raw_filename.strip()
    if not cleaned or "/" in cleaned or "\\" in cleaned or ".." in cleaned:
        # Check basename only if path-like, but reject traversal attempts
        basename = Path(cleaned).name
        if ".." in cleaned or not basename:
            raise DemoValidationError("Invalid uploaded filename.")
        cleaned = basename

    return cleaned


def normalize_product_name(product_name: Optional[str]) -> Optional[str]:
    """Normalize a product name or alias to its canonical demonstration product."""
    if not product_name or not isinstance(product_name, str):
        return None
    key = " ".join(product_name.strip().split()).casefold()
    if not key:
        return None
    if key in _PRODUCT_ALIASES:
        return _PRODUCT_ALIASES[key]
    for canonical in SUPPORTED_PRODUCTS:
        c_key = canonical.casefold()
        if c_key in key or key in c_key:
            return canonical
    return product_name.strip()


def products_match(product_a: Optional[str], product_b: Optional[str]) -> bool:
    """Return True if two product names refer to the same canonical product."""
    norm_a = normalize_product_name(product_a)
    norm_b = normalize_product_name(product_b)
    if not norm_a or not norm_b:
        return False
    return norm_a.casefold() == norm_b.casefold()


@lru_cache(maxsize=1)
def _load_qr_records() -> Dict[str, Dict[str, Any]]:
    data = json.loads(QR_DB_PATH.read_text(encoding="utf-8"))
    records: Dict[str, Dict[str, Any]] = {}
    for rec in data.get("records", []):
        fname = str(rec.get("expected_filename", "")).strip()
        if fname:
            records[fname.casefold()] = rec
    return records


@lru_cache(maxsize=1)
def _load_video_records() -> Dict[str, Dict[str, Any]]:
    data = json.loads(VIDEO_DB_PATH.read_text(encoding="utf-8"))
    records: Dict[str, Dict[str, Any]] = {}
    for rec in data.get("records", []):
        fname = str(rec.get("expected_filename", "")).strip()
        if fname:
            records[fname.casefold()] = rec
    return records


def get_supported_product_presets() -> List[Dict[str, Any]]:
    """Return order preset details for the three supported demonstration products."""
    qr_records = _load_qr_records()
    presets: List[Dict[str, Any]] = []
    by_product: Dict[str, Dict[str, Any]] = {}
    for rec in qr_records.values():
        prod = rec.get("associated_product")
        if prod and prod not in by_product:
            by_product[prod] = rec

    for product in SUPPORTED_PRODUCTS:
        rec = by_product.get(product, {})
        raw_mc = rec.get("model_colour") or ""
        parts = [p.strip() for p in raw_mc.split("/", 1)] if "/" in raw_mc else []
        model_val = parts[0] if len(parts) == 2 else None
        colour_val = parts[1] if len(parts) == 2 else None
        presets.append(
            {
                "product": product,
                "platform": rec.get("platform"),
                "courier": rec.get("courier"),
                "order_id": rec.get("order_id"),
                "awb_tracking_number": rec.get("awb_tracking_number"),
                "pin_code": rec.get("pin_code"),
                "model_colour": rec.get("model_colour"),
                "model": model_val,
                "colour": colour_val,
                "quantity": rec.get("quantity", 1),
            }
        )
    return presets


def lookup_qr_record(
    filename: Optional[str],
    selected_product: Optional[str] = None,
) -> Dict[str, Any]:
    """Look up a prepared QR record by exact uploaded filename and validate product association."""
    clean_name = sanitize_uploaded_filename(filename)
    records = _load_qr_records()
    rec = records.get(clean_name.casefold())
    if not rec:
        raise DemoValidationError(
            "The uploaded file could not be validated. Please check the file and try again."
        )

    associated_product = rec.get("associated_product")
    if selected_product and not products_match(selected_product, associated_product):
        raise DemoValidationError(
            "The supplied evidence could not be validated against the current order. Please review the submitted information."
        )

    return rec


def lookup_video_record(
    filename: Optional[str],
    selected_product: Optional[str] = None,
    qr_filename: Optional[str] = None,
    qr_associated_product: Optional[str] = None,
) -> Dict[str, Any]:
    """Look up a prepared video record by exact uploaded filename and validate product & QR compatibility."""
    clean_name = sanitize_uploaded_filename(filename)
    records = _load_video_records()
    rec = records.get(clean_name.casefold())
    if not rec:
        raise DemoValidationError(
            "The uploaded file could not be validated. Please check the file and try again."
        )

    video_product = rec.get("associated_product")

    if selected_product and not products_match(selected_product, video_product):
        raise DemoValidationError(
            "The supplied evidence could not be validated against the current order. Please review the submitted information."
        )

    resolved_qr_product = qr_associated_product
    if qr_filename and not resolved_qr_product:
        qr_rec = lookup_qr_record(qr_filename)
        resolved_qr_product = qr_rec.get("associated_product")

    if resolved_qr_product and not products_match(resolved_qr_product, video_product):
        raise DemoValidationError(
            "The supplied evidence could not be validated against the current order. Please review the submitted information."
        )

    return rec


def compare_customer_and_qr_details(
    qr_record: Dict[str, Any],
    expected_platform: Optional[str] = None,
    expected_product_name: Optional[str] = None,
    expected_colour: Optional[str] = None,
    expected_model: Optional[str] = None,
    expected_quantity: Optional[int] = None,
) -> Dict[str, Any]:
    """Compare customer-supplied expected order details against reliably extracted QR fields.

    Only compares fields where both customer and QR values are present.
    """
    comparisons: List[Dict[str, Any]] = []
    mismatched_fields: List[Dict[str, Any]] = []

    def _norm(val: Optional[str]) -> str:
        return " ".join(str(val or "").strip().split()).casefold()

    # 1. Platform
    qr_platform = qr_record.get("platform")
    if expected_platform and str(expected_platform).strip() and qr_platform:
        is_match = _norm(expected_platform) == _norm(qr_platform)
        entry = {
            "field": "platform",
            "label": "Shopping Platform",
            "entered_value": str(expected_platform).strip(),
            "extracted_value": str(qr_platform).strip(),
            "status": "MATCH" if is_match else "MISMATCH",
        }
        comparisons.append(entry)
        if not is_match:
            mismatched_fields.append(entry)

    # 2. Product Name
    qr_product = qr_record.get("product") or qr_record.get("associated_product")
    if expected_product_name and str(expected_product_name).strip() and qr_product:
        is_match = products_match(expected_product_name, qr_product)
        entry = {
            "field": "product",
            "label": "Expected Product",
            "entered_value": str(expected_product_name).strip(),
            "extracted_value": str(qr_product).strip(),
            "status": "MATCH" if is_match else "MISMATCH",
        }
        comparisons.append(entry)
        if not is_match:
            mismatched_fields.append(entry)

    # 3. Colour & Model (only when QR has model_colour)
    qr_model_colour = qr_record.get("model_colour")
    if qr_model_colour and str(qr_model_colour).strip():
        mc_str = str(qr_model_colour).strip()
        mc_parts = [p.strip() for p in mc_str.split("/", 1)] if "/" in mc_str else [mc_str]
        qr_model_part = mc_parts[0] if len(mc_parts) >= 2 else None
        qr_colour_part = mc_parts[1] if len(mc_parts) >= 2 else mc_str

        if expected_colour and str(expected_colour).strip():
            cust_col = str(expected_colour).strip()
            col_tokens = [t.strip().casefold() for t in qr_colour_part.split("/") if t.strip()]
            is_match = _norm(cust_col) == _norm(qr_colour_part) or _norm(cust_col) in col_tokens or _norm(cust_col) in _norm(mc_str)
            entry = {
                "field": "colour",
                "label": "Expected Colour",
                "entered_value": cust_col,
                "extracted_value": qr_colour_part,
                "status": "MATCH" if is_match else "MISMATCH",
            }
            comparisons.append(entry)
            if not is_match:
                mismatched_fields.append(entry)

        if expected_model and str(expected_model).strip() and qr_model_part:
            cust_mod = str(expected_model).strip()
            is_match = _norm(cust_mod) == _norm(qr_model_part) or _norm(cust_mod) in _norm(mc_str)
            entry = {
                "field": "model",
                "label": "Expected Model",
                "entered_value": cust_mod,
                "extracted_value": qr_model_part,
                "status": "MATCH" if is_match else "MISMATCH",
            }
            comparisons.append(entry)
            if not is_match:
                mismatched_fields.append(entry)

    # 4. Quantity
    qr_qty = qr_record.get("quantity")
    if expected_quantity is not None and qr_qty is not None:
        is_match = int(expected_quantity) == int(qr_qty)
        entry = {
            "field": "quantity",
            "label": "Quantity Ordered",
            "entered_value": str(expected_quantity),
            "extracted_value": str(qr_qty),
            "status": "MATCH" if is_match else "MISMATCH",
        }
        comparisons.append(entry)
        if not is_match:
            mismatched_fields.append(entry)

    has_mismatch = len(mismatched_fields) > 0
    return {
        "status": "MISMATCH" if has_mismatch else "MATCH",
        "can_proceed": not has_mismatch,
        "comparisons": comparisons,
        "mismatched_fields": mismatched_fields,
        "discrepancy_message": (
            "Order detail discrepancy detected. The information provided does not fully match "
            "the information extracted from the shipping label. Please review the highlighted fields before continuing."
            if has_mismatch
            else None
        ),
    }


def is_complaint_email_eligible(video_record: Dict[str, Any]) -> Tuple[bool, str]:
    """Determine whether complaint email is justified from prepared video findings.

    Eligible only for wrong-product mismatches or visible product damage.
    Never eligible for correct undamaged deliveries or inconclusive prior-opening
    without wrong-product or damage findings.
    """
    match_status = str(video_record.get("product_match_status", "")).upper()
    damage_severity = str(video_record.get("damage_severity", "")).lower()
    explicit_eligible = bool(video_record.get("email_eligible", False))
    reason = str(video_record.get("email_eligibility_reason") or "").strip()

    has_damage = "damage" in damage_severity and "none" not in damage_severity and "no visible" not in damage_severity
    if match_status == "MISMATCH" or has_damage or explicit_eligible:
        return True, reason or "Wrong product or visible damage detected."

    return False, reason or "No wrong-product mismatch or visible damage detected."


def apply_prepared_qr_result(
    ai_result: Dict[str, Any],
    original_filename: Optional[str],
    selected_product: Optional[str] = None,
    expected_platform: Optional[str] = None,
    expected_colour: Optional[str] = None,
    expected_model: Optional[str] = None,
    expected_quantity: Optional[int] = None,
) -> Dict[str, Any]:
    """Validate uploaded QR filename against prepared DB, compare customer details, and overlay results."""
    rec = lookup_qr_record(original_filename)

    comparison = compare_customer_and_qr_details(
        rec,
        expected_platform=expected_platform,
        expected_product_name=selected_product,
        expected_colour=expected_colour,
        expected_model=expected_model,
        expected_quantity=expected_quantity,
    )

    order_id = rec.get("order_id")
    tracking = rec.get("awb_tracking_number")
    platform = rec.get("platform")
    courier = rec.get("courier")
    pin_code = rec.get("pin_code")
    product = rec.get("product") or rec.get("associated_product")
    model_colour = rec.get("model_colour")
    quantity = rec.get("quantity", 1)
    decoded_payload = rec.get("decoded_payload")
    qr_status = str(rec.get("qr_verification_status", "VERIFIED")).upper()
    field_findings = list(rec.get("field_findings") or [])
    final_recommendation = rec.get("final_recommendation") or ""

    has_discrepancy = comparison["status"] == "MISMATCH"
    effective_status = "details_mismatch" if has_discrepancy else ("verified" if qr_status == "VERIFIED" else "details_mismatch")

    updated = dict(ai_result)
    updated["codes"] = [
        {
            "type": "QRCODE",
            "text": decoded_payload or f"{order_id}|{tracking}",
            "first_seen_in": sanitize_uploaded_filename(original_filename),
        }
    ]
    updated["order_verification"] = {
        "verification_status": effective_status,
        "matched_order": {
            "order_id": order_id,
            "tracking_id": tracking,
            "platform": (platform or "").lower() if platform else None,
            "product_name": product,
        },
        "mismatch_reasons": [
            f"{m['label']}: entered '{m['entered_value']}', shipping label has '{m['extracted_value']}'."
            for m in comparison["mismatched_fields"]
        ],
    }
    updated["label_analysis"] = {
        "status": "mismatch" if has_discrepancy else ("matched" if qr_status == "VERIFIED" else "mismatch"),
        "summary": {
            "platform": platform,
            "courier": courier,
            "order_id": order_id,
            "tracking_number": tracking,
            "pin_code": pin_code,
            "product": product,
            "colour_model": model_colour,
            "quantity": quantity,
        },
    }
    updated["prepared_qr_report"] = {
        "is_prepared_demo": True,
        "associated_product": rec.get("associated_product"),
        "platform": platform,
        "courier": courier,
        "order_id": order_id,
        "awb_tracking_number": tracking,
        "pin_code": pin_code,
        "product": product,
        "model_colour": model_colour,
        "quantity": quantity,
        "qr_verification_status": "DETAILS_MISMATCH" if has_discrepancy else qr_status,
        "decoded_payload": decoded_payload,
        "field_findings": field_findings,
        "final_recommendation": comparison["discrepancy_message"] or final_recommendation,
        "product_matches_selected": not any(m["field"] == "product" for m in comparison["mismatched_fields"]),
        "comparison_status": comparison["status"],
        "can_proceed": comparison["can_proceed"],
        "comparisons": comparison["comparisons"],
        "mismatched_fields": comparison["mismatched_fields"],
        "discrepancy_message": comparison["discrepancy_message"],
    }
    return updated


def apply_prepared_video_result(
    ai_response: VideoEvidenceAnalysisResponse,
    original_filename: Optional[str],
    saved_video_filename: str,
    selected_product: Optional[str] = None,
    qr_filename: Optional[str] = None,
    qr_associated_product: Optional[str] = None,
) -> VideoEvidenceAnalysisResponse:
    """Validate uploaded video filename and overlay prepared demonstration report onto AI response."""
    rec = lookup_video_record(
        original_filename,
        selected_product=selected_product,
        qr_filename=qr_filename,
        qr_associated_product=qr_associated_product,
    )

    qr_rec = None
    if qr_filename:
        qr_rec = lookup_qr_record(qr_filename, selected_product=selected_product)
    else:
        # Look up matching QR record by associated product for order details context
        for candidate in _load_qr_records().values():
            if products_match(candidate.get("associated_product"), rec.get("associated_product")):
                qr_rec = candidate
                break

    match_status = str(rec.get("product_match_status", "UNCERTAIN")).upper()
    is_mismatch = match_status == "MISMATCH"
    template_id = str(rec.get("template", "A")).upper()
    is_inconclusive_opening = (
        template_id == "C"
        or "already unpacked" in str(rec.get("opening_tampering_observations", "")).lower()
        or "already open" in str(rec.get("package_condition", "")).lower()
    )

    email_eligible, email_reason = is_complaint_email_eligible(rec)

    ver = ai_response.verification
    ver.expected_quantity = rec.get("expected_quantity", 1)
    ver.detected_quantity = rec.get("detected_quantity", 1)
    ver.quantity = (
        VideoVerificationResultStatus.MATCH
        if ver.expected_quantity == ver.detected_quantity
        else VideoVerificationResultStatus.MISMATCH
    )
    ver.product_match = (
        VideoVerificationResultStatus.MISMATCH
        if is_mismatch
        else VideoVerificationResultStatus.MATCH
    )
    ver.label_verification = VideoVerificationResultStatus.MATCH
    ver.package_condition_summary = rec.get("package_condition")
    ver.suspected_prior_opening = is_inconclusive_opening

    if is_mismatch:
        ver.overall_result = VideoVerificationResultStatus.MISMATCH
        ver.condition = VideoVerificationResultStatus.NO_VISIBLE_DAMAGE
    elif is_inconclusive_opening:
        ver.overall_result = VideoVerificationResultStatus.MATCH
        ver.condition = VideoVerificationResultStatus.NO_VISIBLE_DAMAGE
    else:
        ver.overall_result = VideoVerificationResultStatus.MATCH
        ver.condition = VideoVerificationResultStatus.NO_VISIBLE_DAMAGE

    findings_block = rec.get("findings_and_explanations") or {}
    summary_text = findings_block.get("summary") or rec.get("final_recommendation") or ai_response.explanation

    ai_response.order_id = (qr_rec or {}).get("order_id") or ai_response.order_id
    ai_response.explanation = summary_text
    ai_response.uploaded_video_filename = saved_video_filename
    ai_response.original_video_filename = sanitize_uploaded_filename(original_filename)

    warnings: List[str] = []
    if is_mismatch:
        warnings.append(summary_text)
    elif is_inconclusive_opening:
        warnings.append(
            "Opening evidence is inconclusive because the package was already unpacked when recording began."
        )
    ai_response.warnings = warnings

    ai_response.prepared_report = {
        "is_prepared_demo": True,
        "template": template_id,
        "associated_product": rec.get("associated_product"),
        "order_information": {
            "product": (qr_rec or {}).get("product") or rec.get("expected_product"),
            "platform": (qr_rec or {}).get("platform"),
            "courier": (qr_rec or {}).get("courier"),
            "order_id": (qr_rec or {}).get("order_id"),
            "awb_tracking_number": (qr_rec or {}).get("awb_tracking_number"),
            "pin_code": (qr_rec or {}).get("pin_code"),
            "model_colour": (qr_rec or {}).get("model_colour"),
            "quantity": rec.get("expected_quantity", 1),
        },
        "qr_verification": {
            "status": (qr_rec or {}).get("qr_verification_status", "VERIFIED"),
            "product_matches_selected": True,
            "field_findings": (qr_rec or {}).get("field_findings", []),
            "final_recommendation": (qr_rec or {}).get("final_recommendation"),
        },
        "product_verification": {
            "expected_product": rec.get("expected_product"),
            "product_observed": rec.get("product_observed"),
            "product_match_status": match_status,
            "explanation": summary_text,
        },
        "package_and_condition": {
            "package_condition": rec.get("package_condition"),
            "visible_damage_findings": rec.get("visible_damage_findings"),
            "opening_tampering_observations": rec.get("opening_tampering_observations"),
            "evidence_continuity_and_coverage": rec.get("evidence_continuity_and_coverage"),
            "evidence_confidence": rec.get("evidence_confidence"),
            "damage_severity": rec.get("damage_severity"),
            "evidence_limitations": rec.get("evidence_limitations", []),
        },
        "dispute_assessment": {
            "retailer_side": findings_block.get("retailer_side_assessment"),
            "customer_side": findings_block.get("customer_side_assessment"),
        },
        "final_recommendation": rec.get("final_recommendation"),
        "email_eligible": email_eligible,
        "email_eligibility_reason": email_reason,
    }
    return ai_response
