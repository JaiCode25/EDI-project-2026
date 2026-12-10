"""Pydantic schemas for complaint assistant and email delivery."""
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ResolutionType(str, Enum):
    REPLACEMENT = "replacement"
    REFUND = "refund"
    MISSING_ITEM_REFUND = "missing_item_refund"
    OTHER = "other"


class ComplaintDeliveryStatus(str, Enum):
    DRAFT = "draft"
    SENDING = "sending"
    SENT = "sent"
    FAILED = "failed"
    DRY_RUN = "dry_run"


class ComplaintEligibilityResult(BaseModel):
    verification_session_id: str
    eligible: bool
    issue_types: List[str] = []
    supporting_analysis_ids: Dict[str, Optional[str]] = {}
    confidence_values: Dict[str, float] = {}
    reasons: List[str] = []
    warnings: List[str] = []
    threshold: float = 0.80


class ComplaintDraftCreate(BaseModel):
    verification_session_id: str = Field(..., min_length=1, description="Verification session ID with completed analysis")
    submission_id: Optional[str] = Field(None, description="Optional customer product submission ID")
    requested_resolution: ResolutionType = Field(default=ResolutionType.REPLACEMENT, description="Requested remedy from retailer")
    custom_notes: Optional[str] = Field(None, max_length=2000, description="Optional custom notes from customer")
    recipient_email: Optional[str] = Field(None, max_length=200, description="Explicit recipient support email (if known)")
    regenerate: bool = Field(default=False, description="Whether to regenerate an existing draft for this session")
    allow_manual_inquiry: bool = Field(default=False, description="Explicitly allow generating a manual review inquiry when automated evidence is inconclusive or not eligible")

    @field_validator("recipient_email")
    @classmethod
    def validate_recipient_email(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if v and ("@" not in v or "." not in v.split("@", 1)[1]):
                raise ValueError("recipient_email must be a valid email address")
        return v or None


class ComplaintDraftUpdate(BaseModel):
    subject: Optional[str] = Field(None, min_length=1, max_length=255)
    body_text: Optional[str] = Field(None, min_length=1)
    body_html: Optional[str] = Field(None, min_length=1)
    recipient_email: Optional[str] = Field(None, max_length=200)
    requested_resolution: Optional[ResolutionType] = None
    intended_platform: Optional[str] = Field(None, max_length=100, description="Explicitly confirmed retailer platform resolving contradiction (e.g. 'Amazon' or 'Flipkart')")
    confirmed_destination: Optional[bool] = Field(None, description="Explicit confirmation that intended retailer platform and recipient email are verified")

    @field_validator("recipient_email")
    @classmethod
    def validate_recipient_email(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if v and ("@" not in v or "." not in v.split("@", 1)[1]):
                raise ValueError("recipient_email must be a valid email address")
        return v or None


class ComplaintDraftRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    draft_id: str
    id: str
    submission_id: Optional[str] = None
    verification_session_id: Optional[str] = None
    order_id: Optional[int] = None
    report_id: Optional[str] = None
    subject: str
    body_text: str
    body_html: str
    recipient_email: str
    requested_resolution: str
    issue_types: List[str] = []
    confidence_summary: Dict[str, Any] = {}
    attached_evidence_filenames: List[str] = []
    disclaimers: List[str] = []
    delivery_status: str
    delivery_attempts: List[Dict[str, Any]] = []
    sent_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    eligible: bool = False
    manual_inquiry: bool = False
    warnings: List[str] = []
    intended_platform: Optional[str] = None
    destination_confirmed: bool = False
    order_reference: Optional[str] = None


class ComplaintFromFindingsCreate(BaseModel):
    """Generate a complaint draft directly from verification findings (live or demo)."""
    platform: Optional[str] = Field(None, max_length=100)
    courier: Optional[str] = Field(None, max_length=100)
    order_id: Optional[str] = Field(None, max_length=100)
    tracking_number: Optional[str] = Field(None, max_length=100)
    expected_product: Optional[str] = Field(None, max_length=255)
    detected_product: Optional[str] = Field(None, max_length=255)
    expected_quantity: Optional[int] = Field(None, ge=1)
    detected_quantity: Optional[int] = Field(None, ge=0)
    qr_verification_result: Optional[str] = None
    shipping_label_ocr: Optional[str] = None
    video_verification_summary: Optional[str] = None
    package_condition: Optional[str] = None
    damage_severity_score: Optional[float] = Field(None, ge=0.0, le=1.0)
    evidence_confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    suspected_prior_opening: bool = False
    discrepancies: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    requested_resolution: ResolutionType = Field(default=ResolutionType.REPLACEMENT)
    recipient_email: Optional[str] = Field(None, max_length=200)
    custom_notes: Optional[str] = Field(None, max_length=2000)
    verification_session_id: Optional[str] = None
    uploaded_video_filename: Optional[str] = Field(None, max_length=255)
    original_video_filename: Optional[str] = Field(None, max_length=255)
    evidence_filenames: List[str] = Field(default_factory=list)

    @field_validator("recipient_email")
    @classmethod
    def validate_recipient_email(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if v and ("@" not in v or "." not in v.split("@", 1)[1]):
                raise ValueError("recipient_email must be a valid email address")
        return v or None


class ComplaintPreviewResponse(BaseModel):
    draft_id: str
    subject: str
    body_text: str
    body_html: str
    recipient_email: str
    requested_resolution: str
    attached_evidence_filenames: List[str] = []
    disclaimers: List[str] = []
    delivery_status: str
    eligible: bool = False
    manual_inquiry: bool = False
    warnings: List[str] = []
    issue_types: List[str] = []
    intended_platform: Optional[str] = None
    destination_confirmed: bool = False
    order_reference: Optional[str] = None


class ComplaintSendRequest(BaseModel):
    confirmed: bool = Field(..., description="Explicit user confirmation to send the email (must be true)")
    idempotency_key: Optional[str] = Field(None, max_length=100, description="Optional idempotency key to prevent double sends")


class ComplaintSendResponse(BaseModel):
    draft_id: str
    delivery_status: str
    recipient_email: str
    message: str
    delivery_attempt: Dict[str, Any] = {}
