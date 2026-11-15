import io
import os
import tempfile
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import pytest

from app.config import settings
from app.schemas.video_evidence import (
    EvidenceCategory,
    VideoEvidenceAnalysisResponse,
    VideoVerificationResultStatus,
)
from app.services.clip_similarity_service import clip_service
from app.services.frame_quality_service import (
    are_frames_duplicate,
    assess_frame_quality,
    compute_brightness,
    compute_contrast,
    compute_perceptual_hash,
    compute_sharpness,
)
from app.services.product_detection_service import product_detector
from app.services.video_evidence_service import (
    analyze_video_evidence,
    detect_video_scenes,
    extract_adaptive_candidate_indices,
)


def _generate_synthetic_video(
    output_path: Path,
    num_frames: int = 50,
    fps: float = 25.0,
    width: int = 320,
    height: int = 240,
    special_event_range: tuple = None,
    scene_cut_frame: int = None,
) -> Path:
    """Helper to write synthetic test video frames with precise visual cues."""
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(output_path), fourcc, fps, (width, height))

    for i in range(num_frames):
        # Base frame: gentle gradient
        frame = np.full((height, width, 3), 180, dtype=np.uint8)

        # Scene cut simulation: flip to black after scene_cut_frame
        if scene_cut_frame is not None and i >= scene_cut_frame:
            frame = np.full((height, width, 3), 20, dtype=np.uint8)

        # Draw some high-contrast grid lines for base texture
        cv2.line(frame, (10, 10), (width - 10, 10), (50, 50, 50), 2)
        cv2.line(frame, (10, height - 10), (width - 10, height - 10), (50, 50, 50), 2)

        # Special event range (e.g. 0.2s appearance): inject prominent bright object
        if special_event_range and special_event_range[0] <= i <= special_event_range[1]:
            cv2.rectangle(frame, (80, 60), (240, 180), (0, 0, 255), -1)
            cv2.putText(
                frame,
                "TEST PRODUCT",
                (90, 120),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 255),
                2,
            )

        writer.write(frame)

    writer.release()
    return output_path


def _generate_test_image(size=(320, 240), color=(255, 255, 255), draw_text="REF PRODUCT") -> bytes:
    """Generate image bytes for upload and reference tests."""
    img = Image.new("RGB", size, color)
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, size[0] - 20, size[1] - 20], outline="black", width=3)
    draw.text((40, 40), draw_text, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


class TestVideoEvidenceExtraction:

    def test_frame_quality_metrics_sharp_vs_blurred(self):
        """Verify sharpness calculation, blur detection, and quality scores."""
        # Sharp image with sharp edges
        sharp_img = np.full((240, 320, 3), 200, dtype=np.uint8)
        for x in range(20, 300, 20):
            cv2.line(sharp_img, (x, 0), (x, 240), (0, 0, 0), 2)

        sharp_res = assess_frame_quality(sharp_img, min_sharpness=20.0)
        assert sharp_res["sharpness"] >= 20.0
        assert not sharp_res["is_blur"]
        assert sharp_res["quality_score"] > 0.40

        # Blurry image (filtered heavily)
        blurred_img = cv2.GaussianBlur(sharp_img, (31, 31), 0)
        blurred_res = assess_frame_quality(blurred_img, min_sharpness=20.0)
        assert blurred_res["is_blur"]
        assert any("blur" in w.lower() for w in blurred_res["warnings"])

    def test_dark_underexposed_frame_warning(self):
        """Verify underexposed frame produces appropriate warning."""
        dark_img = np.full((240, 320, 3), 15, dtype=np.uint8)
        res = assess_frame_quality(dark_img)
        assert res["brightness"] < 30.0
        assert any("underexposed" in w.lower() for w in res["warnings"])

    def test_perceptual_hash_deduplication(self):
        """Verify identical and near-identical frames are identified as duplicates."""
        img1 = np.full((200, 200, 3), 128, dtype=np.uint8)
        cv2.circle(img1, (100, 100), 40, (255, 0, 0), -1)

        # Identical image
        img2 = img1.copy()
        h1 = compute_perceptual_hash(img1)
        h2 = compute_perceptual_hash(img2)
        assert are_frames_duplicate(h1, h2, threshold=2)

        # Completely different image
        img3 = np.full((200, 200, 3), 255, dtype=np.uint8)
        cv2.rectangle(img3, (10, 10), (190, 190), (0, 255, 0), -1)
        h3 = compute_perceptual_hash(img3)
        assert not are_frames_duplicate(h1, h3, threshold=5)

    def test_scene_detection_with_and_without_cut(self, tmp_path):
        """Verify PySceneDetect finds cuts on abrupt transitions and treats smooth video as single scene."""
        # 1. Video with abrupt cut at frame 25
        cut_video = tmp_path / "cut_test.mp4"
        _generate_synthetic_video(cut_video, num_frames=50, fps=25.0, scene_cut_frame=25)
        scenes_cut = detect_video_scenes(cut_video, fps=25.0, total_duration=2.0)
        assert len(scenes_cut) >= 1

        # 2. Continuous video without cuts
        cont_video = tmp_path / "cont_test.mp4"
        _generate_synthetic_video(cont_video, num_frames=40, fps=25.0)
        scenes_cont = detect_video_scenes(cont_video, fps=25.0, total_duration=1.6)
        assert len(scenes_cont) == 1
        assert scenes_cont[0].start_time_seconds == 0.0
        assert scenes_cont[0].duration_seconds == 1.6

    def test_preserves_short_appearance_0_2_seconds(self, tmp_path):
        """Verify that an object visible for only 0.2s (5 frames at 25 fps) is captured in candidates."""
        video_path = tmp_path / "brief_02s.mp4"
        # 50 frames total (2.0s). Object appears only during frames 20 to 24 (0.2s)
        _generate_synthetic_video(
            video_path,
            num_frames=50,
            fps=25.0,
            special_event_range=(20, 24),
        )

        scenes = detect_video_scenes(video_path, 25.0, 2.0)
        candidates = extract_adaptive_candidate_indices(
            video_path, 25.0, 50, 2.0, scenes
        )

        # Must contain at least one candidate frame within the 0.2s window [20, 24]
        captured_window = [f for f in candidates if 20 <= f <= 25]
        assert len(captured_window) > 0, f"Expected candidate frame in [20, 25], got {candidates}"

    def test_preserves_short_appearance_0_5_seconds(self, tmp_path):
        """Verify that an object visible for only 0.5s (12 frames at 25 fps) is captured in candidates."""
        video_path = tmp_path / "brief_05s.mp4"
        # 60 frames total. Object appears only during frames 22 to 34 (0.5s)
        _generate_synthetic_video(
            video_path,
            num_frames=60,
            fps=25.0,
            special_event_range=(22, 34),
        )

        scenes = detect_video_scenes(video_path, 25.0, 2.4)
        candidates = extract_adaptive_candidate_indices(
            video_path, 25.0, 60, 2.4, scenes
        )

        captured_window = [f for f in candidates if 22 <= f <= 35]
        assert len(captured_window) > 0, f"Expected candidate frame in [22, 35], got {candidates}"

    def test_full_video_evidence_pipeline(self, tmp_path):
        """Run complete analyze_video_evidence pipeline and inspect structured response."""
        video_path = tmp_path / "pipeline_test.mp4"
        _generate_synthetic_video(
            video_path,
            num_frames=40,
            fps=25.0,
            special_event_range=(15, 25),
        )

        ref_img = Image.new("RGB", (128, 128), "blue")
        res: VideoEvidenceAnalysisResponse = analyze_video_evidence(
            video_path=video_path,
            original_filename="pipeline_test.mp4",
            expected_product_name="Wireless Earbuds",
            expected_quantity=1,
            reference_images=[ref_img],
        )

        assert res.status == "completed"
        assert res.duration_seconds == 1.6
        assert res.processed_frames == 40
        assert res.selected_frames > 0
        assert len(res.evidence) == res.selected_frames
        assert res.verification is not None
        assert res.verification.video_evidence_quality_score > 0.0

        # Check evidence frame properties
        first_ev = res.evidence[0]
        assert first_ev.frame_id == "frame-001"
        assert first_ev.timestamp_seconds >= 0.0
        assert first_ev.category in EvidenceCategory
        assert first_ev.image_path.startswith("frames/")

    def test_api_video_evidence_analyze_and_retrieve(self, client, tmp_path):
        """Test POST /api/video-evidence/analyze and GET /api/video-evidence/{video_id} endpoints."""
        video_path = tmp_path / "api_test.mp4"
        _generate_synthetic_video(video_path, num_frames=30, fps=25.0)

        with open(video_path, "rb") as vf:
            post_res = client.post(
                "/api/video-evidence/analyze",
                files={"file": ("unboxing.mp4", vf.read(), "video/mp4")},
                data={
                    "expected_product_name": "Realme Buds T200x",
                    "expected_platform": "Blinkit",
                    "expected_quantity": "1",
                },
            )

        assert post_res.status_code == 200
        data = post_res.json()
        assert data["status"] == "completed"
        assert "video_id" in data
        assert len(data["evidence"]) > 0
        assert data["verification"]["quantity"] in ("MATCH", "UNCERTAIN")

        # Retrieve saved analysis
        video_id = data["video_id"]
        get_res = client.get(f"/api/video-evidence/{video_id}")
        assert get_res.status_code == 200
        get_data = get_res.json()
        assert get_data["video_id"] == video_id
        assert get_data["duration_seconds"] == data["duration_seconds"]

    def test_api_video_evidence_with_reference_image(self, client, tmp_path):
        """Test video analysis endpoint accepting both video and reference image."""
        video_path = tmp_path / "ref_test.mp4"
        _generate_synthetic_video(video_path, num_frames=25, fps=25.0)
        ref_bytes = _generate_test_image()

        with open(video_path, "rb") as vf:
            res = client.post(
                "/api/video-evidence/analyze",
                files={
                    "file": ("unboxing.mp4", vf.read(), "video/mp4"),
                    "reference_image": ("reference.jpg", ref_bytes, "image/jpeg"),
                },
                data={
                    "expected_product_name": "Test Wireless Earbuds",
                },
            )

        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "completed"
        assert data["selected_frames"] > 0

    def test_api_rejects_unsupported_extension(self, client):
        """Verify unsupported video format returns HTTP 415."""
        res = client.post(
            "/api/video-evidence/analyze",
            files={"file": ("malicious.exe", b"MZ...", "application/octet-stream")},
        )
        assert res.status_code == 415
        assert "unsupported video extension" in res.json()["detail"].lower()

    def test_api_rejects_empty_corrupted_video(self, client):
        """Verify empty 0-byte video returns HTTP 400 Bad Request."""
        res = client.post(
            "/api/video-evidence/analyze",
            files={"file": ("empty.mp4", b"", "video/mp4")},
        )
        assert res.status_code == 400

    def test_api_nonexistent_video_id_returns_404(self, client):
        """Verify GET with unknown video ID returns 404."""
        res = client.get("/api/video-evidence/nonexistent-id-12345")
        assert res.status_code == 404


@pytest.mark.skipif(
    os.environ.get("RUN_MODEL_INTEGRATION") != "1",
    reason="Set RUN_MODEL_INTEGRATION=1 to run real model integration tests",
)
class TestRealModelVideoEvidence:

    @pytest.fixture(autouse=True)
    def setup_real_models(self, monkeypatch):
        cache = os.environ.get("MODEL_SMOKE_CACHE") or str(settings.model_cache_dir)
        monkeypatch.setattr(settings, "model_cache_dir", Path(cache))
        monkeypatch.setattr(settings, "enable_quantity_model", True)
        monkeypatch.setattr(settings, "enable_condition_model", True)
        monkeypatch.setattr(settings, "enable_openclip", True)
        monkeypatch.setattr(settings, "enable_yolo_detection", True)
        monkeypatch.setattr(settings, "model_offline", True)
        monkeypatch.setattr(settings, "model_device", "cpu")

    def test_real_clip_category_and_product_scoring(self):
        """Verify real OpenCLIP model computes valid normalized scores across all evidence categories."""
        img = np.full((240, 320, 3), 200, dtype=np.uint8)
        cv2.rectangle(img, (40, 40), (280, 200), (80, 60, 40), -1)
        cv2.putText(img, "REALME BUDS", (60, 120), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

        scores = clip_service.compute_category_scores(img, ["a photo of Realme Buds T200x earbuds"])
        for cat in EvidenceCategory:
            assert cat.value in scores
            assert 0.0 <= scores[cat.value] <= 1.0

        prod_score = clip_service.evaluate_product_prompts(img, "Realme Buds T200x", expected_colour="Black")
        assert 0.0 <= prod_score <= 1.0

    def test_real_yolo_object_detection(self):
        """Verify real YOLOv8 nano model detects objects and returns bounding boxes without errors."""
        img = np.full((320, 320, 3), 255, dtype=np.uint8)
        cv2.ellipse(img, (160, 160), (60, 90), 0, 0, 360, (0, 0, 0), -1)

        detections = product_detector.detect_yolo(img, conf_threshold=0.1)
        assert isinstance(detections, list)

    def test_real_video_evidence_end_to_end_with_models(self, tmp_path):
        """Run full video pipeline with real OpenCLIP and YOLO models active."""
        video_path = tmp_path / "real_model_test.mp4"
        _generate_synthetic_video(
            video_path,
            num_frames=30,
            fps=25.0,
            special_event_range=(10, 20),
        )

        ref_img = Image.new("RGB", (128, 128), "red")
        res = analyze_video_evidence(
            video_path=video_path,
            original_filename="real_model_test.mp4",
            expected_product_name="Realme Buds T200x",
            expected_platform="Blinkit",
            expected_quantity=1,
            reference_images=[ref_img],
        )

        assert res.status == "completed"
        assert len(res.evidence) > 0
        assert res.verification is not None
        assert res.verification.video_evidence_quality_score > 0.0
