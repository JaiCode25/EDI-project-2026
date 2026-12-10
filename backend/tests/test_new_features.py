"""Focused tests for damage severity/evidence confidence, cautious prior-opening logic,
rule-based email generation, and Email Center API endpoints.
"""
from unittest.mock import AsyncMock, patch

from app.schemas.condition_analysis import ConditionAnalysisResult, ConditionStatus, EvidenceType, ZeroShotScores, VisualCue
from app.services import model_adapters
from app.services.condition_analysis_service import decide_condition
from app.services.mail_provider import EmailDeliveryResult


def test_suspected_prior_opening_keeps_scores_low_and_uses_cautious_wording():
    """When evidence is inconclusive for an opened package, damage_severity_score and
    evidence_confidence must remain low and tampering must not be classified as confirmed.
    """
    result = ConditionAnalysisResult(
        condition_analysis_id="cond-test-1",
        order_id="DEMO-OD-FLIPKART-88214",
        verification_session_id="sess-test-1",
        evidence_type=EvidenceType.OPENED_PACKAGE,
        status=ConditionStatus.INSUFFICIENT_EVIDENCE,
        model_metadata=model_adapters.model_metadata("condition"),
        created_at="2026-01-01T00:00:00Z",
        zero_shot_scores=[
            ZeroShotScores(frame_filename="f1.jpg", damage=0.76, intact=0.24, margin=0.52),
        ],
        visual_cues=[
            VisualCue(frame_filename="f1.jpg", reference_aligned=False, supports_surface_change=False),
        ],
    )

    decide_condition(result, media_type="video")

    assert result.status != ConditionStatus.DAMAGED
    assert result.damage_detected is not True
    assert result.suspected_prior_opening is True
    assert result.damage_severity_score <= 0.25
    assert result.evidence_confidence <= 0.38
    assert any(
        "raises a concern about possible prior opening" in w and "does not conclusively establish tampering" in w
        for w in result.warnings
    )


def test_email_generation_different_discrepancy_scenarios(client):
    """Test rule-based email generation for wrong product, missing item, damaged item, and suspected prior opening."""
    # 1. Wrong product
    res_wrong = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Flipkart",
        "courier": "Ekart Logistics",
        "order_id": "OD-REALME-T200X-1001",
        "tracking_number": "FMPC-REALME-2001",
        "expected_product": "realme Buds T200x True Wireless Earbuds",
        "detected_product": "Soap Bar",
        "expected_quantity": 1,
        "detected_quantity": 1,
        "damage_severity_score": 0.08,
        "evidence_confidence": 0.89,
    })
    assert res_wrong.status_code == 201
    data_wrong = res_wrong.json()
    assert "wrong_product" in data_wrong["issue_types"]
    assert "Soap Bar" in data_wrong["body_text"]
    assert "realme Buds T200x" in data_wrong["body_text"]
    assert data_wrong["delivery_status"] == "draft"

    # 2. Missing item
    res_missing = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Amazon",
        "order_id": "OD-MISSING-2002",
        "expected_product": "Nescafe Classic 200g",
        "detected_product": "Nescafe Classic 200g",
        "expected_quantity": 2,
        "detected_quantity": 1,
        "evidence_confidence": 0.85,
    })
    assert res_missing.status_code == 201
    data_missing = res_missing.json()
    assert "missing_item" in data_missing["issue_types"]
    assert "expected 2 unit(s), detected 1 unit(s)" in data_missing["body_text"]

    # 3. Damaged item
    res_damaged = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Flipkart",
        "order_id": "OD-DMG-3003",
        "expected_product": "VGR V-055 Trimmer",
        "package_condition": "damaged",
        "damage_severity_score": 0.85,
        "evidence_confidence": 0.88,
    })
    assert res_damaged.status_code == 201
    data_damaged = res_damaged.json()
    assert "damaged_item" in data_damaged["issue_types"]

    # 4. Suspected prior opening (cautious wording, no confirmed tampering claim)
    res_suspect = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Amazon",
        "order_id": "OD-BOAT-R430-4021",
        "expected_product": "boAt Rockerz 430",
        "package_condition": "manual_review_required",
        "damage_severity_score": 0.22,
        "evidence_confidence": 0.34,
        "suspected_prior_opening": True,
    })
    assert res_suspect.status_code == 201
    data_suspect = res_suspect.json()
    assert "suspected_prior_opening" in data_suspect["issue_types"]
    assert "does not conclusively establish tampering" in data_suspect["body_text"]
    assert "tampering confirmed" not in data_suspect["body_text"].lower()


def test_email_not_sent_without_explicit_confirmation(client):
    """Sending an email without confirmed=true must be rejected."""
    create_res = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Flipkart",
        "order_id": "OD-CONFIRM-TEST-1",
        "expected_product": "realme Buds T200x",
        "detected_product": "Soap Bar",
        "recipient_email": "support@flipkart.com",
    })
    assert create_res.status_code == 201
    draft_id = create_res.json()["draft_id"]

    send_res = client.post(f"/api/complaints/drafts/{draft_id}/send", json={"confirmed": False})
    assert send_res.status_code == 400
    assert "confirmation is required" in send_res.json()["detail"].lower()

    # Draft remains unsent
    get_res = client.get(f"/api/complaints/drafts/{draft_id}")
    assert get_res.json()["delivery_status"] == "draft"


def test_email_history_persistence_filtering_and_failed_send(client):
    """Test email history retrieval, status filtering, config endpoint, and failed send handling."""
    create_res = client.post("/api/complaints/drafts/from-findings", json={
        "platform": "Amazon",
        "order_id": "OD-HIST-9001",
        "expected_product": "boAt Rockerz 430",
        "detected_product": "Wrong Item",
        "recipient_email": "cs-reply@amazon.in",
    })
    assert create_res.status_code == 201
    draft_id = create_res.json()["draft_id"]

    # Check config endpoint
    cfg_res = client.get("/api/complaints/config")
    assert cfg_res.status_code == 200
    assert "email_enabled" in cfg_res.json()
    assert "provider" in cfg_res.json()

    # Check pending filter
    pending_res = client.get("/api/complaints/drafts?status=pending&search=OD-HIST-9001")
    assert pending_res.status_code == 200
    assert any(d["draft_id"] == draft_id for d in pending_res.json())

    # Simulate failed SMTP delivery
    failed_result = EmailDeliveryResult(
        success=False,
        status="failed",
        message="SMTP connection refused",
        timestamp="2026-01-01T00:00:00Z",
        error="Connection refused",
        recipient_email="cs-reply@amazon.in",
        subject="Test",
    )
    mock_provider = AsyncMock()
    mock_provider.send_complaint.return_value = failed_result

    with patch("app.services.complaint_service.get_mail_provider", return_value=mock_provider):
        send_res = client.post(f"/api/complaints/drafts/{draft_id}/send", json={"confirmed": True})
    assert send_res.status_code == 200
    assert send_res.json()["delivery_status"] == "failed"

    # Verify failed status persisted in history
    failed_list = client.get("/api/complaints/drafts?status=failed")
    assert failed_list.status_code == 200
    assert any(d["draft_id"] == draft_id for d in failed_list.json())
