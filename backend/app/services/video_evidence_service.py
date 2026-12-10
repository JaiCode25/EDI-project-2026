from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union
from uuid import uuid4
import cv2
import numpy as np
from PIL import Image

from app.config import settings
from app.schemas.video_evidence import (
    DetectionBox,
    EvidenceCategory,
    VerificationComponents,
    VideoEvidenceAnalysisResponse,
    VideoEvidenceItem,
    VideoSceneItem,
    VideoVerificationResultStatus,
)
from app.services.clip_similarity_service import clip_service
from app.services.code_detector import detect_codes
from app.services.frame_quality_service import (
    are_frames_duplicate,
    assess_frame_quality,
    compute_perceptual_hash,
)
from app.services.model_adapters import model_metadata
from app.services.ocr_service import extract_text
from app.services.product_detection_service import product_detector


def detect_video_scenes(video_path: Path, fps: float, total_duration: float) -> List[VideoSceneItem]:
    """Detect scene transitions using PySceneDetect ContentDetector, with robust fallback."""
    scenes: List[VideoSceneItem] = []
    try:
        from scenedetect import ContentDetector, detect
        detected_scenes = detect(str(video_path), ContentDetector(threshold=27.0))
        for idx, (start_tc, end_tc) in enumerate(detected_scenes):
            scenes.append(
                VideoSceneItem(
                    scene_index=idx,
                    start_time_seconds=round(float(start_tc.seconds), 3),
                    end_time_seconds=round(float(end_tc.seconds), 3),
                    start_frame=int(start_tc.frame_num),
                    end_frame=int(end_tc.frame_num),
                    duration_seconds=round(float(end_tc.seconds - start_tc.seconds), 3),
                )
            )
    except Exception:
        scenes = []

    if not scenes:
        scenes.append(
            VideoSceneItem(
                scene_index=0,
                start_time_seconds=0.0,
                end_time_seconds=round(total_duration, 3),
                start_frame=0,
                end_frame=max(1, int(round(total_duration * fps))),
                duration_seconds=round(total_duration, 3),
            )
        )
    return scenes


def extract_adaptive_candidate_indices(
    video_path: Path,
    fps: float,
    total_frames: int,
    duration_seconds: float,
    scenes: List[VideoSceneItem],
) -> List[int]:
    """Identify candidate frame indices by analyzing native or adaptive samples and motion/difference peaks.

    Guarantees preservation of short-lived appearances (down to 0.2s - 0.5s) without holding
    all full-resolution frames in memory at once.
    """
    candidate_indices: set[int] = set()

    # Add scene boundaries (start and middle of each scene)
    for sc in scenes:
        candidate_indices.add(sc.start_frame)
        mid_frame = (sc.start_frame + sc.end_frame) // 2
        candidate_indices.add(mid_frame)

    # Determine streaming sample step
    if duration_seconds <= settings.video_native_fps_max_duration:
        # For short clips (e.g. <= 8s), sample every frame at native FPS
        sample_step = 1
    else:
        # For longer videos, sample at base rate e.g. 5 fps for difference tracking
        target_fps = max(1.0, float(settings.video_adaptive_sample_fps))
        sample_step = max(1, int(round(fps / target_fps)))

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        return sorted(list(candidate_indices))

    frame_diffs: List[Tuple[int, float]] = []
    prev_gray: Optional[np.ndarray] = None
    curr_frame_idx = 0

    try:
        while True:
            success, frame = capture.read()
            if not success:
                break

            if curr_frame_idx % sample_step == 0:
                # Downscale to 160x120 for fast frame-difference computation
                small_gray = cv2.cvtColor(
                    cv2.resize(frame, (160, 120), interpolation=cv2.INTER_AREA),
                    cv2.COLOR_BGR2GRAY,
                )
                if prev_gray is not None:
                    # Normalized absolute difference between consecutive sampled frames
                    diff = float(np.mean(cv2.absdiff(small_gray, prev_gray)))
                    frame_diffs.append((curr_frame_idx, diff))
                prev_gray = small_gray

            curr_frame_idx += 1
    finally:
        capture.release()

    # Detect visual change peaks (including brief events of 0.2s - 0.5s)
    if frame_diffs:
        diff_values = [d for _, d in frame_diffs]
        mean_diff = float(np.mean(diff_values))
        std_diff = float(np.std(diff_values))
        peak_threshold = mean_diff + 1.2 * std_diff

        for i, (f_idx, diff) in enumerate(frame_diffs):
            # Check if this frame is a local maximum or above peak threshold
            is_peak = diff > peak_threshold
            if 0 < i < len(frame_diffs) - 1:
                prev_d = frame_diffs[i - 1][1]
                next_d = frame_diffs[i + 1][1]
                if diff > prev_d and diff > next_d and diff > (mean_diff + 0.5 * std_diff):
                    is_peak = True

            if is_peak:
                candidate_indices.add(f_idx)
                # For brief appearances, also include adjacent frame
                if f_idx + sample_step < total_frames:
                    candidate_indices.add(f_idx + sample_step)

    # Ensure temporal coverage across the video (at least one frame every 3 seconds)
    interval_frames = max(1, int(round(fps * 3.0)))
    for f in range(0, total_frames, interval_frames):
        candidate_indices.add(f)

    # Filter within valid frame bounds
    valid_indices = sorted([f for f in candidate_indices if 0 <= f < total_frames])
    return valid_indices


def analyze_video_evidence(
    video_path: Path,
    original_filename: str,
    order_id: Optional[str] = None,
    verification_session_id: Optional[str] = None,
    expected_product_name: Optional[str] = None,
    expected_platform: Optional[str] = None,
    expected_quantity: Optional[int] = 1,
    expected_colour: Optional[str] = None,
    reference_images: Optional[List[Union[Path, Image.Image, np.ndarray]]] = None,
    expected_barcode: Optional[str] = None,
) -> VideoEvidenceAnalysisResponse:
    """Full intelligent video evidence extraction, product detection, and multi-channel verification."""
    video_id = uuid4().hex
    output_dir = settings.frame_dir / video_id
    output_dir.mkdir(parents=True, exist_ok=True)

    capture = cv2.VideoCapture(str(video_path))
    if not capture.isOpened():
        raise ValueError("The uploaded video could not be opened or is corrupted")

    try:
        fps_raw = capture.get(cv2.CAP_PROP_FPS)
        fps = round(fps_raw, 2) if fps_raw > 0 else 25.0
        total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        duration = round(total_frames / max(1.0, fps), 2)
    finally:
        capture.release()

    if total_frames <= 0 or duration <= 0:
        raise ValueError("The uploaded video contains no decodable frames")

    # 1. Detect scenes
    scenes = detect_video_scenes(video_path, fps, duration)

    # 2. Extract candidate frame indices using adaptive motion/difference peak detection
    candidate_indices = extract_adaptive_candidate_indices(
        video_path, fps, total_frames, duration, scenes
    )

    # 3. Read and save candidate frames to disk, evaluating quality and computing pHash
    saved_candidates: List[Dict[str, Any]] = []
    capture = cv2.VideoCapture(str(video_path))
    target_set = set(candidate_indices)
    curr_idx = 0

    try:
        while True:
            success, frame = capture.read()
            if not success:
                break

            if curr_idx in target_set:
                timestamp = round(curr_idx / fps, 3)
                frame_filename = f"frame_{len(saved_candidates):04d}_{curr_idx:06d}.jpg"
                frame_path = output_dir / frame_filename
                cv2.imwrite(str(frame_path), frame)

                quality_data = assess_frame_quality(frame)
                phash = compute_perceptual_hash(frame)

                saved_candidates.append({
                    "frame_path": frame_path,
                    "frame_filename": frame_filename,
                    "frame_number": curr_idx,
                    "timestamp_seconds": timestamp,
                    "frame_image": frame,
                    "quality_data": quality_data,
                    "phash": phash,
                })
            curr_idx += 1
    finally:
        capture.release()

    if not saved_candidates:
        raise ValueError("No candidate frames could be extracted from video")

    # 4. Deduplicate near-identical static frames while preserving distinct visual events
    non_duplicate_candidates: List[Dict[str, Any]] = []
    for cand in saved_candidates:
        is_dup = False
        for existing in non_duplicate_candidates:
            # Check pHash distance and temporal closeness
            time_diff = abs(cand["timestamp_seconds"] - existing["timestamp_seconds"])
            if time_diff < 1.0 and are_frames_duplicate(cand["phash"], existing["phash"], threshold=5):
                is_dup = True
                # If current candidate is sharper, replace the existing one
                if cand["quality_data"]["sharpness"] > existing["quality_data"]["sharpness"]:
                    existing.update(cand)
                break
        if not is_dup:
            non_duplicate_candidates.append(cand)

    # 5. Cap selected frames to video_max_selected_frames
    max_frames = settings.video_max_selected_frames
    if len(non_duplicate_candidates) > max_frames:
        # Prioritize quality while keeping chronological coverage
        step = len(non_duplicate_candidates) / float(max_frames)
        selected_candidates = [
            non_duplicate_candidates[int(i * step)] for i in range(max_frames)
        ]
    else:
        selected_candidates = non_duplicate_candidates

    # 6. Analyze each selected candidate frame across the 6 evidence categories
    evidence_items: List[VideoEvidenceItem] = []
    custom_product_prompts = []
    if expected_product_name:
        custom_product_prompts.append(f"a photo of {expected_product_name}")
        if expected_colour:
            custom_product_prompts.append(f"{expected_colour} {expected_product_name}")

    barcode_found_val: Optional[str] = None
    best_product_sim = 0.0
    max_detected_quantity = 0
    damage_scores: List[float] = []
    # Accumulate unique codes across all candidate frames
    all_detected_codes: List[Dict[str, Any]] = []

    # Frame-Aware Shipping Label Tracking:
    # To prevent associating a product-packaging QR with a shipping label from another frame,
    # we determine shipping-label credibility on a per-frame basis:
    # A frame is a credible shipping label frame if category_scores['SHIPPING_LABEL'] >= 0.55
    # AND non-empty OCR text is extracted from that same frame.
    _LABEL_SCORE_THRESHOLD = 0.55

    confirmed_label_match = False
    confirmed_label_mismatch = False
    has_credible_shipping_label = False
    confirmed_label_code_texts: List[str] = []

    for i, cand in enumerate(selected_candidates):
        frame_id = f"frame-{i + 1:03d}"
        frame_img = cand["frame_image"]
        frame_path = cand["frame_path"]
        quality = cand["quality_data"]
        frame_num = cand["frame_number"]
        timestamp = cand["timestamp_seconds"]

        # A. OpenCLIP Category Relevance Scores
        cat_scores = clip_service.compute_category_scores(frame_img, custom_product_prompts)

        # B. Barcode / QR Detection
        detected_barcode_str = None
        codes = detect_codes(frame_path)

        if codes:
            # Deduplicate across frames by (type, text) key for overall reporting
            for code in codes:
                key = (code["type"], code["text"])
                if not any(c["type"] == key[0] and c["text"] == key[1] for c in all_detected_codes):
                    all_detected_codes.append(code)

            # Per-frame reported text (for evidence item barcode_detected field)
            detected_barcode_str = "\n".join(c["text"] for c in codes)
            # Combined view across all frames (for overall reporting/diagnostics)
            barcode_found_val = "\n".join(c["text"] for c in all_detected_codes)

        # C. OCR Text Extraction (if high SHIPPING_LABEL score or barcode present)
        # Note: threshold matches _LABEL_SCORE_THRESHOLD (0.55) so OCR is attempted on any
        # potential shipping label candidate frame.
        ocr_texts: List[str] = []
        if cat_scores.get("SHIPPING_LABEL", 0.0) >= _LABEL_SCORE_THRESHOLD or detected_barcode_str:
            try:
                ocr_results = extract_text(frame_path)
                ocr_texts = [item["text"] for item in ocr_results[:6]]
            except Exception:
                ocr_texts = []

        # Evaluate shipping-label credibility for THIS specific frame
        is_frame_credible_label = (
            cat_scores.get("SHIPPING_LABEL", 0.0) >= _LABEL_SCORE_THRESHOLD
            and bool(ocr_texts)
        )
        if is_frame_credible_label:
            has_credible_shipping_label = True

        # Frame-aware barcode verification:
        # Only evaluate label MATCH or MISMATCH when barcode detection and credible
        # shipping-label evidence occur in the SAME frame.
        if is_frame_credible_label and codes:
            frame_code_texts = [c["text"] for c in codes]
            confirmed_label_code_texts.extend(frame_code_texts)
            if expected_barcode:
                if any(expected_barcode in text for text in frame_code_texts):
                    confirmed_label_match = True
                else:
                    confirmed_label_mismatch = True

        # D. Object Detection & Reference Image Crop Comparison
        detections: List[DetectionBox] = []
        if settings.enable_yolo_detection or settings.enable_quantity_model:
            detections = product_detector.detect_and_compare(
                frame_img, reference_images=reference_images, conf_threshold=0.20
            )
            if len(detections) > max_detected_quantity:
                max_detected_quantity = len(detections)
            if len(detections) > 1:
                cat_scores["QUANTITY"] = max(cat_scores.get("QUANTITY", 0.0), 0.85)

        # E. Full-frame Reference Similarity
        ref_sim = None
        if reference_images:
            ref_sim = clip_service.compute_reference_similarity(frame_img, reference_images)
            if ref_sim is not None and ref_sim > best_product_sim:
                best_product_sim = ref_sim
            if ref_sim is not None and ref_sim >= 0.70:
                cat_scores["PRODUCT_IDENTITY"] = max(cat_scores.get("PRODUCT_IDENTITY", 0.0), ref_sim)

        # Track condition/damage scores
        damage_score = cat_scores.get("PRODUCT_CONDITION", 0.0)
        damage_scores.append(damage_score)

        # Determine primary category
        primary_cat_name = max(cat_scores, key=cat_scores.get)
        primary_category = EvidenceCategory(primary_cat_name)

        # Build evidence item
        relevance = round(float(cat_scores.get(primary_cat_name, 0.0)), 4)
        evidence_warnings = list(quality["warnings"])
        if timestamp < 1.0 and duration > 5.0 and len(selected_candidates) > 10:
            evidence_warnings.append("Early video appearance")

        item = VideoEvidenceItem(
            frame_id=frame_id,
            timestamp_seconds=timestamp,
            frame_number=frame_num,
            category=primary_category,
            category_scores=cat_scores,
            image_path=f"frames/{video_id}/{cand['frame_filename']}",
            quality_score=quality["quality_score"],
            relevance_score=relevance,
            sharpness=quality["sharpness"],
            brightness=quality["brightness"],
            contrast=quality["contrast"],
            is_blur=quality["is_blur"],
            detections=detections,
            ocr_text=ocr_texts,
            barcode_detected=detected_barcode_str,
            reference_similarity=ref_sim,
            warnings=evidence_warnings,
        )
        evidence_items.append(item)

    # 7. Verification Fusion and Component Confidence Calculations
    # Calculate overall video quality
    avg_quality = round(float(np.mean([e.quality_score for e in evidence_items])), 4) if evidence_items else 0.0

    # A. Label Verification
    # Frame-aware rules:
    # - MATCH: The expected barcode is decoded in a frame that independently satisfies
    #   the shipping-label evidence condition (SHIPPING_LABEL >= 0.55 and OCR text).
    # - MISMATCH: A conflicting barcode is decoded in a frame that independently satisfies
    #   the shipping-label evidence condition (and expected barcode was provided and not matched).
    # - LIKELY_MATCH: Credible shipping-label evidence (SHIPPING_LABEL >= 0.55 and OCR text)
    #   exists, but no readable barcode was available in that frame.
    # - INSUFFICIENT_EVIDENCE: No credible shipping-label evidence exists in any frame.
    #   (An unrelated QR on product packaging in one frame and shipping label OCR in another
    #   will not produce MATCH or MISMATCH).
    if confirmed_label_match:
        label_res = VideoVerificationResultStatus.MATCH
        label_conf = 0.95
    elif confirmed_label_mismatch:
        label_res = VideoVerificationResultStatus.MISMATCH
        label_conf = 0.80
    elif has_credible_shipping_label:
        label_res = VideoVerificationResultStatus.LIKELY_MATCH
        label_conf = 0.65
    else:
        label_res = VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE
        label_conf = 0.0

    # B. Product Identity
    if reference_images and best_product_sim > 0.0:
        if best_product_sim >= 0.80:
            prod_res = VideoVerificationResultStatus.MATCH
            prod_conf = round(best_product_sim, 4)
        elif best_product_sim >= 0.62:
            prod_res = VideoVerificationResultStatus.LIKELY_MATCH
            prod_conf = round(best_product_sim, 4)
        elif best_product_sim < 0.40 and any(e.category == EvidenceCategory.PRODUCT_IDENTITY for e in evidence_items):
            prod_res = VideoVerificationResultStatus.MISMATCH
            prod_conf = 0.75
        else:
            prod_res = VideoVerificationResultStatus.UNCERTAIN
            prod_conf = 0.40
    else:
        # Text description evaluation
        prod_frames = [e for e in evidence_items if e.category == EvidenceCategory.PRODUCT_IDENTITY]
        if prod_frames:
            best_rel = max(e.relevance_score for e in prod_frames)
            if best_rel >= 0.70:
                prod_res = VideoVerificationResultStatus.LIKELY_MATCH
                prod_conf = round(best_rel, 4)
            else:
                prod_res = VideoVerificationResultStatus.UNCERTAIN
                prod_conf = round(best_rel, 4)
        else:
            prod_res = VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE
            prod_conf = 0.0

    # C. Quantity
    exp_qty = expected_quantity if expected_quantity is not None else 1
    if max_detected_quantity > 0:
        if max_detected_quantity == exp_qty:
            qty_res = VideoVerificationResultStatus.MATCH
            qty_conf = 0.85
        else:
            qty_res = VideoVerificationResultStatus.MISMATCH
            qty_conf = 0.80
    else:
        # Check if single item unboxing was observed
        if any(e.category == EvidenceCategory.PRODUCT_IDENTITY for e in evidence_items):
            qty_res = VideoVerificationResultStatus.MATCH if exp_qty == 1 else VideoVerificationResultStatus.UNCERTAIN
            qty_conf = 0.60
        else:
            qty_res = VideoVerificationResultStatus.UNCERTAIN
            qty_conf = 0.20

    # D. Condition: Separate Damage Severity Score & Evidence Confidence
    max_damage = max(damage_scores) if damage_scores else 0.0
    non_blur_items = [e for e in evidence_items if not e.is_blur]
    clear_fraction = (len(non_blur_items) / len(evidence_items)) if evidence_items else 0.0
    pkg_cond_scores = [e.category_scores.get("PACKAGE_CONDITION", 0.0) for e in evidence_items]
    max_pkg_cond = max(pkg_cond_scores) if pkg_cond_scores else 0.0
    suspected_prior_opening = False
    package_condition_summary = "No visible product or severe packaging damage observed."
    condition_warnings: List[str] = []

    if max_damage >= 0.88 and avg_quality >= 0.45 and len(non_blur_items) >= 2:
        cond_res = VideoVerificationResultStatus.DAMAGED
        cond_conf = round(max_damage, 4)
        top_damage = sorted(damage_scores, reverse=True)[:2]
        damage_severity_score = round(float(np.mean(top_damage)), 4)
        evidence_confidence = round(min(1.0, avg_quality * 0.60 + clear_fraction * 0.25 + max_damage * 0.15), 4)
        package_condition_summary = "Visible physical damage or broken seal supported by clear multi-frame evidence."
    elif max_damage >= 0.72:
        if avg_quality < 0.50 or len(non_blur_items) < 2:
            # Suspected prior opening / damage concern without clear conclusive video evidence
            cond_res = VideoVerificationResultStatus.UNCERTAIN
            suspected_prior_opening = True
            damage_severity_score = round(min(0.28, max_damage * 0.32), 4)
            evidence_confidence = round(min(0.42, avg_quality * 0.65 + clear_fraction * 0.20), 4)
            cond_conf = evidence_confidence
            package_condition_summary = (
                "The package condition raises a concern about possible prior opening, "
                "but the available recording does not conclusively establish tampering."
            )
            condition_warnings.append(package_condition_summary)
        else:
            cond_res = VideoVerificationResultStatus.LIKELY_DAMAGED
            cond_conf = round(max_damage, 4)
            damage_severity_score = round(max_damage * 0.75, 4)
            evidence_confidence = round(min(1.0, avg_quality * 0.65 + clear_fraction * 0.25 + 0.10), 4)
            package_condition_summary = "Moderate surface damage cues observed; manual confirmation recommended."
    elif max_pkg_cond >= 0.65 and (avg_quality < 0.45 or len(non_blur_items) < 2):
        cond_res = VideoVerificationResultStatus.UNCERTAIN
        suspected_prior_opening = True
        damage_severity_score = round(min(0.22, max_damage * 0.30), 4)
        evidence_confidence = round(min(0.38, avg_quality * 0.60 + clear_fraction * 0.20), 4)
        cond_conf = evidence_confidence
        package_condition_summary = (
            "The package condition raises a concern about possible prior opening, "
            "but the available recording does not conclusively establish tampering."
        )
        condition_warnings.append(package_condition_summary)
    else:
        cond_res = VideoVerificationResultStatus.NO_VISIBLE_DAMAGE
        cond_conf = 0.85
        damage_severity_score = round(min(0.15, max_damage * 0.20), 4)
        evidence_confidence = round(min(1.0, avg_quality * 0.70 + clear_fraction * 0.30), 4) if evidence_items else 0.0

    # E. Overall Verification Decision
    if label_res == VideoVerificationResultStatus.MISMATCH or prod_res == VideoVerificationResultStatus.MISMATCH or qty_res == VideoVerificationResultStatus.MISMATCH or cond_res == VideoVerificationResultStatus.DAMAGED:
        overall_res = VideoVerificationResultStatus.MISMATCH
    elif label_res in (VideoVerificationResultStatus.MATCH, VideoVerificationResultStatus.LIKELY_MATCH) and prod_res in (VideoVerificationResultStatus.MATCH, VideoVerificationResultStatus.LIKELY_MATCH) and cond_res == VideoVerificationResultStatus.NO_VISIBLE_DAMAGE:
        overall_res = VideoVerificationResultStatus.MATCH
    else:
        overall_res = VideoVerificationResultStatus.INSUFFICIENT_EVIDENCE

    # Construct explanation narrative
    reasons: List[str] = []
    if confirmed_label_match and confirmed_label_code_texts:
        label_code_str = "\n".join(confirmed_label_code_texts)
        reasons.append(f"Expected barcode confirmed on shipping label (decoded: '{label_code_str}').")
    elif confirmed_label_mismatch and confirmed_label_code_texts:
        label_code_str = "\n".join(confirmed_label_code_texts)
        reasons.append(f"Shipping label contains conflicting barcode (decoded: '{label_code_str}', expected: '{expected_barcode}').")
    elif barcode_found_val:
        reasons.append(f"Barcode(s) decoded from video frames (may be product packaging, not shipping label): '{barcode_found_val}'.")
    if ref_sim is not None:
        reasons.append(f"Product reference similarity score is {best_product_sim:.2f}.")
    if max_detected_quantity > 0:
        reasons.append(f"Observed {max_detected_quantity} simultaneous product item(s) (expected {exp_qty}).")
    if cond_res == VideoVerificationResultStatus.NO_VISIBLE_DAMAGE:
        reasons.append("No visible product or severe packaging damage observed.")
    else:
        reasons.append(f"Condition evaluation returned {cond_res.value}.")

    explanation = " ".join(reasons) if reasons else "Video evidence was captured across multiple categories; manual inspection recommended."

    warnings: List[str] = list(condition_warnings)
    if duration > settings.video_max_duration_seconds:
        warnings.append(f"Video duration ({duration}s) exceeds recommended maximum.")
    if avg_quality < 0.40:
        warnings.append("Low overall video quality detected; evidence confidence may be reduced.")

    verification_comp = VerificationComponents(
        product_match=prod_res,
        product_match_confidence=prod_conf,
        quantity=qty_res,
        quantity_confidence=qty_conf,
        detected_quantity=max_detected_quantity if max_detected_quantity > 0 else 1,
        expected_quantity=exp_qty,
        condition=cond_res,
        condition_confidence=cond_conf,
        damage_severity_score=damage_severity_score,
        evidence_confidence=evidence_confidence,
        suspected_prior_opening=suspected_prior_opening,
        package_condition_summary=package_condition_summary,
        label_verification=label_res,
        label_verification_confidence=label_conf,
        video_evidence_quality_score=avg_quality,
        overall_result=overall_res,
    )

    models_info = {
        "clip": model_metadata("condition").model_dump(mode="json"),
        "yolo": model_metadata("quantity").model_dump(mode="json"),
        "scene_detector": "PySceneDetect-0.7.2",
    }

    response = VideoEvidenceAnalysisResponse(
        video_id=video_id,
        status="completed",
        duration_seconds=duration,
        processed_frames=total_frames,
        selected_frames=len(evidence_items),
        fps=fps,
        resolution=f"{width}x{height}",
        scenes=scenes,
        evidence=evidence_items,
        verification=verification_comp,
        order_id=order_id,
        verification_session_id=verification_session_id,
        explanation=explanation,
        warnings=warnings,
        model_metadata=models_info,
        created_at=datetime.now(timezone.utc),
    )

    # Persist analysis JSON in storage/results
    result_path = settings.result_dir / f"video_{video_id}.json"
    result_path.write_text(response.model_dump_json(indent=2), encoding="utf-8")

    return response
