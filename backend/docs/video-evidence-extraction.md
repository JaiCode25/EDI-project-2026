# Intelligent Video Evidence Extraction & Product Detection

## 1. Overview
The **Intelligent Video Evidence Extraction & Product Detection Pipeline** extends the EDI Delivery Verification System to accept uploaded unboxing videos, extract non-redundant high-quality frames across critical visual transition events, categorize evidence into six distinct delivery verification categories, detect products via deep learning models (OpenCLIP and YOLOv8), and synthesize multi-channel verification results with clear confidence boundaries.

---

## 2. Architecture & Pipeline Stages

```
                        +----------------------------+
                        |   Uploaded Unboxing Video  |
                        +--------------+-------------+
                                       |
              +------------------------+------------------------+
              |                                                 |
              v                                                 v
+-------------------------------+             +----------------------------------+
| PySceneDetect Scene Detection |             |   Adaptive Motion / Peak Deltas  |
| ContentDetector(threshold=27) |             |   Preserves 0.2s - 0.5s Events   |
+--------------+----------------+             +-----------------+----------------+
              |                                                 |
              +------------------------+------------------------+
                                       |
                                       v
                     +-----------------------------------+
                     | Streaming Candidate Extraction    |
                     | Native FPS for <=8s / 5 FPS Base  |
                     +-----------------+-----------------+
                                       |
                                       v
                     +-----------------------------------+
                     | Quality & Blur Assessment         |
                     | Laplacian, Brightness, Contrast   |
                     | pHash Deduplication               |
                     +-----------------+-----------------+
                                       |
                                       v
                     +-----------------------------------+
                     | OpenCLIP ViT-B-32 Zero-Shot       |
                     | - Text-to-Image Category Scoring  |
                     | - Reference-Image Cosine Sim      |
                     +-----------------+-----------------+
                                       |
                                       v
                     +-----------------------------------+
                     | YOLOv8 / Grounding DINO Detection |
                     | - Bounding Boxes & Confidence     |
                     | - Crop Comparison with Reference  |
                     +-----------------+-----------------+
                                       |
                                       v
                     +-----------------------------------+
                     | Multi-Channel Evidence Fusion     |
                     | - Label, Product, Qty, Condition  |
                     | - Confidence vs Result Separation |
                     +-----------------------------------+
```

---

## 3. Evidence Categories

The pipeline categorizes all extracted evidence into six dedicated categories:

| Category | Description | Primary Verification Role |
| :--- | :--- | :--- |
| `SHIPPING_LABEL` | Courier tracking label, postal sticker, barcode/QR code | Cross-checks order ID, tracking number, and barcode |
| `PACKAGE_CONDITION` | Sealed box, tape, intact exterior, torn or crushed carton | Assesses package tampering, transit drops, or seal breaches |
| `UNBOXING_CONTINUITY` | Hands cutting tape, opening flaps, product removal | Proves unbroken chain of custody during unboxing |
| `PRODUCT_IDENTITY` | Retail packaging, brand logos, product unit in frame | Compares against expected product name & reference image |
| `QUANTITY` | Multiple units side by side, counting, package interior | Verifies visible unit count against expected quantity |
| `PRODUCT_CONDITION` | Dents, cracks, scratches, broken parts, pristine surface | Evaluates physical defects and physical integrity |

---

## 4. Models and Checkpoints

1. **Model A: OpenCLIP (Required)**
   - **Architecture:** ViT-B-32
   - **Pretrained Weights:** `laion2b_s34b_b79k` (`open_clip_pytorch_model.bin`, 605 MB)
   - **Repository:** https://github.com/mlfoundations/open_clip
   - **Source:** HuggingFace `laion/CLIP-ViT-B-32-laion2B-s34B-b79K`
   - **Inference Mode:** `torch.inference_mode()`, CPU default (optional CUDA).
   - **Role:** Text-to-image ensemble category scoring and reference-image cosine similarity.

2. **Model B: Grounding DINO (Optional Advanced Detector)**
   - **Repository:** https://github.com/IDEA-Research/GroundingDINO
   - **Status:** Optional pluggable adapter gated by `enable_grounding_dino`. Fallback to YOLO / OpenCLIP when not installed.

3. **Model C: YOLOv8 (Optional Fast Detector)**
   - **Architecture:** YOLOv8 nano (`yolov8n.pt`, 6.5 MB)
   - **Repository:** https://github.com/ultralytics/ultralytics
   - **Source:** Ultralytics official release assets v8.3.0
   - **License:** AGPL-3.0
   - **Role:** Fast bounding-box object detection, object cropping, and multi-unit quantity counting.

4. **Model D: PySceneDetect (Required)**
   - **Package:** `scenedetect==0.7.2`
   - **Repository:** https://github.com/Breakthrough/PySceneDetect
   - **Role:** Content-based scene boundary detection and cut classification.

5. **Model E: OpenCV (Required)**
   - **Package:** `opencv-python==4.12.0.88`
   - **Role:** Video decoding, timestamp math, Laplacian variance sharpness, luminance metrics, resizing, and cropping.

---

## 5. API Endpoints

### 1. Analyze Video Evidence
- **Endpoint:** `POST /api/video-evidence/analyze`
- **Content-Type:** `multipart/form-data`
- **Parameters:**
  - `file`: Video file (`.mp4`, `.mov`, `.avi`, `.mkv`, `.webm`) [Required]
  - `reference_image`: Optional reference image for product comparison [Optional]
  - `order_id`: Associated Order ID (e.g. `DEMO-OD-FLIPKART-88214`) [Optional]
  - `verification_session_id`: Verification session UUID [Optional]
  - `expected_product_name`: Target product name (e.g. `Realme Buds T200x`) [Optional]
  - `expected_platform`: Delivery platform (`Amazon`, `Flipkart`, `Blinkit`) [Optional]
  - `expected_quantity`: Positive integer count [Optional, default: 1]
  - `expected_colour`: Product variant/colour [Optional]

### 2. Retrieve Video Evidence Analysis
- **Endpoint:** `GET /api/video-evidence/{video_id}`
- **Response:** `VideoEvidenceAnalysisResponse` JSON object with frames, timestamps, and verification components.

---

## 6. Configuration Options

| Setting | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `ENABLE_VIDEO_EVIDENCE` | `bool` | `true` | Enables video evidence pipeline |
| `ENABLE_OPENCLIP` | `bool` | `true` | Enables OpenCLIP similarity |
| `ENABLE_YOLO_DETECTION` | `bool` | `false` | Enables YOLO object detection |
| `ENABLE_GROUNDING_DINO` | `bool` | `false` | Enables optional Grounding DINO |
| `VIDEO_MAX_DURATION_SECONDS`| `float`| `300.0` | Maximum recommended duration |
| `VIDEO_FRAME_STRATEGY` | `str` | `"adaptive"` | Sampling strategy (`adaptive`, `native`) |
| `VIDEO_MAX_SELECTED_FRAMES` | `int` | `30` | Max non-redundant frames preserved |
| `VIDEO_NATIVE_FPS_MAX_DURATION`|`float`| `8.0` | Threshold below which all frames decoded |
| `VIDEO_BLUR_LAPLACIAN_THRESHOLD`|`float`| `25.0` | Laplacian threshold for blur warning |
