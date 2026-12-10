from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class EvidenceCategory(str, Enum):
    SHIPPING_LABEL = "SHIPPING_LABEL"
    PACKAGE_CONDITION = "PACKAGE_CONDITION"
    UNBOXING_CONTINUITY = "UNBOXING_CONTINUITY"
    PRODUCT_IDENTITY = "PRODUCT_IDENTITY"
    QUANTITY = "QUANTITY"
    PRODUCT_CONDITION = "PRODUCT_CONDITION"


class VideoVerificationResultStatus(str, Enum):
    MATCH = "MATCH"
    LIKELY_MATCH = "LIKELY_MATCH"
    MISMATCH = "MISMATCH"
    UNCERTAIN = "UNCERTAIN"
    INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE"
    NO_VISIBLE_DAMAGE = "NO_VISIBLE_DAMAGE"
    DAMAGED = "DAMAGED"
    LIKELY_DAMAGED = "LIKELY_DAMAGED"


class DetectionBox(BaseModel):
    label: str
    score: float = Field(ge=0.0, le=1.0)
    bounding_box: List[float] = Field(min_length=4, max_length=4)
    track_id: Optional[int] = None
    reference_similarity: Optional[float] = None


class VideoSceneItem(BaseModel):
    scene_index: int
    start_time_seconds: float
    end_time_seconds: float
    start_frame: int
    end_frame: int
    duration_seconds: float


class VideoEvidenceItem(BaseModel):
    frame_id: str
    timestamp_seconds: float
    frame_number: int
    category: EvidenceCategory
    category_scores: Dict[str, float] = Field(default_factory=dict)
    image_path: str
    quality_score: float = Field(default=0.0, ge=0.0, le=1.0)
    relevance_score: float = Field(default=0.0, ge=0.0, le=1.0)
    sharpness: float = Field(default=0.0, ge=0.0)
    brightness: float = Field(default=0.0, ge=0.0, le=255.0)
    contrast: float = Field(default=0.0, ge=0.0)
    is_blur: bool = False
    detections: List[DetectionBox] = Field(default_factory=list)
    ocr_text: List[str] = Field(default_factory=list)
    barcode_detected: Optional[str] = None
    reference_similarity: Optional[float] = None
    warnings: List[str] = Field(default_factory=list)


class VerificationComponents(BaseModel):
    product_match: VideoVerificationResultStatus = VideoVerificationResultStatus.UNCERTAIN
    product_match_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    quantity: VideoVerificationResultStatus = VideoVerificationResultStatus.UNCERTAIN
    quantity_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    detected_quantity: Optional[int] = None
    expected_quantity: Optional[int] = None
    condition: VideoVerificationResultStatus = VideoVerificationResultStatus.UNCERTAIN
    condition_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    damage_severity_score: float = Field(default=0.0, ge=0.0, le=1.0)
    evidence_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    suspected_prior_opening: bool = False
    package_condition_summary: Optional[str] = None
    label_verification: VideoVerificationResultStatus = VideoVerificationResultStatus.UNCERTAIN
    label_verification_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    video_evidence_quality_score: float = Field(default=0.0, ge=0.0, le=1.0)
    overall_result: VideoVerificationResultStatus = VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE


class VideoEvidenceAnalysisResponse(BaseModel):
    video_id: str
    status: str = "completed"
    duration_seconds: float
    processed_frames: int
    selected_frames: int
    fps: float
    resolution: str
    scenes: List[VideoSceneItem] = Field(default_factory=list)
    evidence: List[VideoEvidenceItem] = Field(default_factory=list)
    verification: VerificationComponents
    order_id: Optional[str] = None
    verification_session_id: Optional[str] = None
    explanation: str
    warnings: List[str] = Field(default_factory=list)
    model_metadata: Dict[str, Any] = Field(default_factory=dict)
    uploaded_video_filename: Optional[str] = None
    original_video_filename: Optional[str] = None
    prepared_report: Optional[Dict[str, Any]] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
