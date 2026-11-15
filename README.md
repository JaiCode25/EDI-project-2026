# Digital Wrong Item Detection for Online Deliveries

An intelligent, multi-channel verification and automated dispute resolution platform that authenticates e-commerce package contents, shipping labels, and unboxing videos using classical computer vision, optical character recognition (OCR), and multimodal AI.

---

## 1. Problem Statement

Modern e-commerce and quick-commerce platforms process millions of shipments daily, leading to frequent dispute scenarios:
* **Customer Verification Friction:** Customers receiving incorrect, missing, empty, or damaged items struggle to provide convincing proof to automated chat support or customer service representatives.
* **Unboxing Dispute Vulnerabilities:** Standard static photos fail to establish an unbroken chain of custody. Fraudulent return claims and genuine delivery mishaps look indistinguishable without temporal proof.
* **Courier & Transit Tampering:** Shipping labels and courier tapes can be re-applied, torn, or swapped during transit without automated inspection at delivery.
* **Manual Review Bottlenecks:** Retailers expend significant human reviewer hours examining unstructured customer complaints, leading to slow claim processing and high operational overhead.

---

## 2. Proposed Solution

The **Digital Wrong Item Detection System** addresses this problem by providing an automated verification pipeline that bridges customer evidence with retailer order databases:
1. **Intelligent Video & Media Processing:** Accepts customer-recorded unboxing videos and package images, breaking them into non-redundant, high-sharpness keyframes with temporal timecodes.
2. **Dual-Channel Label Verification:** Decodes 1D/2D barcodes (via ZXing-CPP) and runs optical character recognition (via EasyOCR) to extract shipping labels, cross-verifying carrier tracking IDs, customer details, and retailer order IDs against backend records.
3. **Multi-Signal Visual Product Matching:** Compares delivered items against stored product reference images using perceptual hashing, HSV color histograms, ORB feature matching with Lowe's ratio test, and optional zero-shot neural embeddings (OpenCLIP).
4. **Heuristic & Neural Evidence Synthesis:** Verifies visible item quantities and package/product condition cues, categorizes video moments into six verification categories, and synthesizes an explainable final verdict (`verified`, `likely_verified`, `mismatch`, or `manual_review_required`).
5. **Audit-Ready Reporting & Dispute Drafting:** Generates privacy-preserving JSON records, responsive standalone HTML reports with customer PII masking, and customer complaint email drafts.

---

## 3. Key Features & AI Breakdown

The system explicitly distinguishes between classical computer vision algorithms, core text recognition neural models, optional deep-learning models, and planned functionality:

### A. Classical Computer Vision (Core, Always Active, CPU-Friendly)
* **ORB Visual Keypoint Matching:** Multi-scale FAST keypoint detection, oriented BRIEF descriptors, and Brute-Force Matcher with Lowe's ratio test (threshold: 0.75).
* **2D HSV Color Histograms:** Evaluates normalized hue-saturation color distribution correlations across product packaging.
* **Perceptual Image Hashing (`ImageHash`):** 64-bit pHash (DCT-based) and dHash (gradient-based) Hamming distance calculations for visual structural similarity.
* **Laplacian Variance Sharpness Scoring:** Computes variance of the Laplacian filter over candidate frames to rank and discard motion-blurred frames.
* **PySceneDetect Content Detection:** Fast content-based scene cut detection (`threshold=27.0`) combined with adaptive motion sampling.
* **High-Performance 1D/2D Barcode & QR Decoding (`zxing-cpp`):** C++ engine extracting Code 128, QR codes, DataMatrix, and EAN payloads.

### B. Core Neural Models (Active by Default)
* **Shipping Label OCR (`EasyOCR`):** Deep-learning text detection (CRAFT) and text recognition network running on CPU for shipping label parsing across Amazon, Flipkart, and Blinkit formats.
* **Multi-Frame Label Voting Consensus:** Assembles fragmented OCR detections across multiple video frames into a unified shipping label structure.

### C. Optional Neural Models & Disabled-by-Default Functionality
* **Neural Quantity Detection (`YOLOv8 nano`):**
  * Architecture: Ultralytics YOLOv8 nano (`yolov8n.pt`, 6.5 MB, COCO classes).
  * Default State: **Disabled** (`ENABLE_QUANTITY_MODEL=false`, `ENABLE_YOLO_DETECTION=false`, `MODEL_OFFLINE=true`).
  * Behavior when disabled: Uses heuristic tracking or safely reports `model_unavailable` without attempting external weight downloads.
* **Zero-Shot Visual Similarity & Condition Scoring (`OpenCLIP ViT-B-32`):**
  * Architecture: OpenCLIP `ViT-B-32` (`laion2b_s34b_b79k`, 605 MB).
  * Default State: **Disabled** (`ENABLE_CONDITION_MODEL=false`, `ENABLE_OPENCLIP=false`, `MODEL_OFFLINE=true`).
  * Behavior when disabled: Evaluates edge variance or records `model_unavailable`.
* **Automated Complaint Email Dispatch:**
  * Default State: **Mock / Dry-run** (`COMPLAINT_EMAIL_ENABLED=false`, `COMPLAINT_EMAIL_PROVIDER="dry_run"`). Drafts are persisted in SQLite and previewable in HTML without requiring an external SMTP server.
* **Remote Product URL Extraction:**
  * Default State: **Disabled** (`ENABLE_URL_METADATA_EXTRACTION=false`). Resolves against the local demonstration catalogue with SSRF safeguards.

### D. Planned Features (Not Yet Implemented)
* **Grounding DINO Object Detector:** Configuration hooks exist (`ENABLE_GROUNDING_DINO=false`), but the package is not bundled in default dependencies.
* **Live Courier API Webhooks:** Direct integrations with commercial carrier APIs (Delhivery, Blue Dart, Ekart).
* **Audio-Visual Unboxing Analysis:** Acoustic detection of tape peeling and carton tearing.

---

## 4. Complete System Workflow

```
[ Customer / Delivery Agent ]
              │
              ▼
   Upload Video / Image Media (POST /api/analyze or POST /api/video-evidence/analyze)
              │
              ├──► File Validation (Magic bytes, extension check, 200 MB limit)
              │
              ├──► Video Decoding & Scene Segmentation (PySceneDetect + OpenCV)
              │       └─ Filter candidate frames via Laplacian sharpness & pHash deduplication
              │
              ├──► Shipping Label Processing
              │       ├─ Barcode / QR Decoding (ZXing-CPP)
              │       ├─ Deep-Learning Text Extraction (EasyOCR)
              │       └─ Heuristic Parser & Multi-Frame Consensus (Order ID, Tracking ID, Address)
              │
              ├──► Order Cross-Check
              │       └─ Query SQLite database against decoded tracking numbers and barcodes
              │
              ├──► Product Identity Verification
              │       ├─ Retrieve stored reference images for Order Item (storage/references/)
              │       └─ Execute Hybrid Multi-Signal Matching (OCR + ORB + pHash + HSV Color)
              │
              ├──► Quantity & Physical Condition Analysis
              │       ├─ Count visible items (YOLOv8 / heuristic tracking)
              │       └─ Evaluate surface damage & defect cues (OpenCLIP / edge variance)
              │
              ▼
  Multi-Channel Synthesis & Verdict Engine (app/services/report_service.py)
              │
              ├─ Verified: Barcode matches + Label fields align + Product matches reference
              ├─ Likely Verified: Barcode matches + Partial label match + Likely product match
              ├─ Mismatch: Barcode/Order conflict, wrong product detected, or severe defect
              └─ Manual Review Required: Blurry label, missing references, or ambiguous cues
              │
              ├──► Generate JSON Result & Responsive HTML Report (PII Masked)
              │
              └──► Check Complaint Eligibility (POST /api/complaints/drafts)
```

---

## 5. Technology Stack

### Backend
* **Runtime:** Python 3.11.x (verified on Python 3.11.9)
* **Web Framework:** FastAPI 0.116.1 (with Uvicorn 0.35.0)
* **ORM & Database:** SQLAlchemy 2.0.52 with SQLite (`storage/delivery_verification.db`)
* **Validation & Settings:** Pydantic 2.15.0 & Pydantic-Settings
* **Templating:** Jinja2 3.1.6 (Responsive HTML reports)
* **Email Handling:** FastAPI-Mail 1.4.2 (Mock / SMTP support)
* **Testing:** Pytest 9.1.1 (251 collected test cases)

### Computer Vision & AI Models
* **Optical Character Recognition:** EasyOCR 1.7.2 (PyTorch backend, English/Latin recognition)
* **Barcode & QR Decoding:** ZXing-CPP 3.0.0 (High-performance C++ bindings)
* **Frame & Image Processing:** OpenCV (`opencv-python==4.12.0.88`), Pillow 11.3.0, NumPy 2.2.6
* **Perceptual Image Hashing:** ImageHash 4.3.2 (pHash, dHash)
* **Video Scene Boundary Detection:** PySceneDetect 0.7.2
* **Object Detection & Counting (Optional):** Ultralytics YOLOv8 nano (`yolov8n.pt`, AGPL-3.0)
* **Zero-Shot Embeddings (Optional):** OpenCLIP (`open_clip_torch==3.2.0`, `ViT-B-32`, `laion2b_s34b_b79k`)

### Frontend
* **Core Framework:** React 18.3.1 + Vite 5.4.6
* **Routing:** React Router DOM 6.26.2
* **Styling:** Tailwind CSS 3.4.11, PostCSS 8.4.47, Autoprefixer 10.4.20
* **Icons:** Lucide React 0.441.0
* **HTTP Client:** Axios 1.7.7 (configured with 300-second timeout for neural inference)

---

## 6. Project Architecture

The application is structured into clearly separated layers:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                             React 18 Frontend                               │
│   Dashboard │ New Verification │ Evidence Viewer │ Results │ Reports │ Hist │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │ HTTP / REST (Axios)
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                          FastAPI Backend (app/)                             │
│                                                                             │
│  [API Routers] (app/api/)                                                   │
│    ├── analysis.py               ├── quantity_verification.py               │
│    ├── orders.py                 ├── condition_analysis.py                  │
│    ├── verification.py           ├── customer_submissions.py                │
│    ├── product_matching.py       ├── complaints.py                          │
│    ├── reports.py                ├── video_evidence.py                      │
│    └── media.py                                                             │
│                                                                             │
│  [Service Layer] (app/services/)                                            │
│    ├── file_handler.py           ├── product_matching_service.py            │
│    ├── frame_extractor.py        ├── frame_selection_service.py             │
│    ├── code_detector.py          ├── video_evidence_service.py              │
│    ├── ocr_service.py            ├── clip_similarity_service.py             │
│    ├── label_parser.py           ├── product_detection_service.py           │
│    ├── label_verification_service.py                                        │
│    ├── verification_engine.py    ├── report_service.py                      │
│    └── complaint_service.py      ├── model_adapters.py                      │
│                                                                             │
│  [Data & Storage Layer] (app/database/ & storage/)                          │
│    ├── SQLite Database (orders, items, references, sessions, reports)       │
│    └── File Storage (uploads/, frames/, references/, results/, reports/)    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 7. Project Folder Structure

```
delivery-verification-system/
│
├── pytest.ini                     # Pytest configuration (pythonpath=backend)
├── README.md                      # Project root documentation
├── .gitignore                     # Git exclusion rules
│
├── backend/                       # FastAPI Backend
│   ├── requirements.txt           # Python dependencies
│   ├── .env.example               # Backend environment template
│   ├── README.md                  # Backend developer guide
│   ├── docs/                      # Technical specifications
│   │   ├── customer-intake-complaints.md
│   │   ├── quantity-condition.md
│   │   └── video-evidence-extraction.md
│   │
│   ├── app/
│   │   ├── main.py                # FastAPI entry point & router registration
│   │   ├── config.py              # Pydantic Settings configuration
│   │   ├── api/                   # REST API route handlers
│   │   │   ├── analysis.py
│   │   │   ├── complaints.py
│   │   │   ├── condition_analysis.py
│   │   │   ├── customer_submissions.py
│   │   │   ├── media.py
│   │   │   ├── orders.py
│   │   │   ├── product_matching.py
│   │   │   ├── quantity_verification.py
│   │   │   ├── reports.py
│   │   │   ├── verification.py
│   │   │   └── video_evidence.py
│   │   │
│   │   ├── database/              # Database models & migrations
│   │   │   ├── connection.py      # SQLAlchemy engine & session maker
│   │   │   ├── models.py          # SQLAlchemy table models
│   │   │   └── seed.py            # Pre-seeded demonstration orders
│   │   │
│   │   ├── schemas/               # Pydantic request & response schemas
│   │   │   ├── analysis.py
│   │   │   ├── complaints.py
│   │   │   ├── condition.py
│   │   │   ├── customer_intake.py
│   │   │   ├── orders.py
│   │   │   ├── product_matching.py
│   │   │   ├── quantity.py
│   │   │   ├── reports.py
│   │   │   ├── verification.py
│   │   │   └── video_evidence.py
│   │   │
│   │   ├── services/              # Business logic & Computer Vision services
│   │   │   ├── analysis_service.py
│   │   │   ├── clip_similarity_service.py
│   │   │   ├── code_detector.py
│   │   │   ├── complaint_service.py
│   │   │   ├── file_handler.py
│   │   │   ├── frame_extractor.py
│   │   │   ├── frame_quality_service.py
│   │   │   ├── frame_selection_service.py
│   │   │   ├── image_preprocessor.py
│   │   │   ├── image_similarity.py
│   │   │   ├── label_parser.py
│   │   │   ├── label_verification_service.py
│   │   │   ├── mail_service.py
│   │   │   ├── model_adapters.py
│   │   │   ├── ocr_service.py
│   │   │   ├── order_service.py
│   │   │   ├── product_detection_service.py
│   │   │   ├── product_matching_service.py
│   │   │   ├── qr_payload_parser.py
│   │   │   ├── reference_service.py
│   │   │   ├── report_service.py
│   │   │   ├── verification_engine.py
│   │   │   └── video_evidence_service.py
│   │   │
│   │   └── templates/             # Jinja2 HTML report templates
│   │       └── report_template.html
│   │
│   ├── scripts/                   # Helper scripts (model weight caching)
│   │   └── cache_evidence_models.py
│   │
│   ├── storage/                   # Runtime file artifacts (ignored by git)
│   │   ├── frames/                # Extracted video frame images
│   │   ├── models/                # Local model weight caches (yolov8n.pt, etc.)
│   │   ├── references/            # Uploaded product reference images
│   │   ├── reports/               # Persisted JSON & HTML reports
│   │   ├── results/               # Intermediate analysis results
│   │   └── uploads/               # Temporary uploads
│   │
│   └── tests/                     # Pytest automated test suite
│       ├── conftest.py
│       ├── test_analysis_api.py
│       ├── test_complaints.py
│       ├── test_condition_analysis.py
│       ├── test_customer_intake.py
│       ├── test_e2e_real_models.py
│       ├── test_health.py
│       ├── test_label_parser.py
│       ├── test_orders.py
│       ├── test_product_matching.py
│       ├── test_reports.py
│       ├── test_video_evidence.py
│       └── ...
│
└── frontend/                      # React 18 + Vite Frontend
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── .env.example               # Frontend environment template
    ├── README.md                  # Frontend developer guide
    ├── index.html
    └── src/
        ├── main.jsx               # React entry point
        ├── App.jsx                # Router configuration
        ├── api/                   # Axios HTTP client & API wrappers
        │   ├── client.js
        │   └── verificationApi.js
        ├── components/            # Reusable UI components
        │   ├── BoundingBoxOverlay.jsx
        │   ├── CategoryBadge.jsx
        │   ├── ConfidenceMeter.jsx
        │   ├── EvidenceCard.jsx
        │   ├── Layout.jsx
        │   ├── StatusBadge.jsx
        │   └── VideoPlayerWithTimeline.jsx
        └── pages/                 # Full application pages
            ├── Dashboard.jsx
            ├── NewVerification.jsx
            ├── EvidenceViewer.jsx
            ├── VerificationResults.jsx
            ├── ReportView.jsx
            └── History.jsx
```

---

## 8. Backend Setup (Windows PowerShell)

### Prerequisites
* **Python:** Python 3.11.x (verified on Python 3.11.9, 64-bit).
* **PowerShell:** Windows PowerShell 5.1+ or PowerShell 7+.

### Step 1: Open PowerShell at Project Root
Navigate to your local repository clone:
```powershell
cd delivery-verification-system
```

### Step 2: Create and Activate Virtual Environment
```powershell
# Create venv if not already created
python -m venv backend\venv

# Set execution policy for the current session if needed
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process

# Activate the environment
.\backend\venv\Scripts\Activate.ps1
```

### Step 3: Install Backend Dependencies
```powershell
.\backend\venv\Scripts\python.exe -m pip install --upgrade pip
.\backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

### Step 4: Configure Environment Variables
Create `backend/.env` from the provided template:
```powershell
Copy-Item backend\.env.example backend\.env
```
Default configuration values in `backend/.env`:
* `DATABASE_URL=sqlite:///./storage/delivery_verification.db`
* `UPLOAD_DIR=./storage/uploads`
* `CORS_ORIGINS=["http://localhost:3000","http://localhost:5173","http://127.0.0.1:5173","http://localhost:8000"]`

### Step 5: Start the FastAPI Server
From the repository root:
```powershell
.\backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```
* **Base URL:** `http://127.0.0.1:8000`
* **Health Check:** `http://127.0.0.1:8000/health`
* **Interactive Swagger UI:** `http://127.0.0.1:8000/docs`
* **Alternative ReDoc UI:** `http://127.0.0.1:8000/redoc`

---

## 9. Frontend Setup (Windows PowerShell)

### Prerequisites
* **Node.js:** v18.0.0 or higher (verified on Node.js v24.20.0).
* **npm:** v9.0.0 or higher (verified on npm 11.19.0).

> **Windows PowerShell Execution Policy Note:** On Windows systems with restricted PowerShell script execution policies, running `npm` directly can trigger `npm.ps1 cannot be loaded`. To prevent this, execute npm commands through `cmd.exe /c` (e.g., `cmd.exe /c npm run dev`).

### Step 1: Navigate to Frontend Directory
From the repository root:
```powershell
cd frontend
```

### Step 2: Configure Frontend Environment
Create `frontend/.env` from the provided template:
```powershell
# In the frontend directory:
Copy-Item .env.example .env

# Or from the repository root:
# Copy-Item frontend\.env.example frontend\.env
```
The file contains:
```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```
Update this variable if your backend runs on a custom port or remote host.

### Step 3: Install Node Dependencies
```powershell
cmd.exe /c npm install
```

### Step 4: Start the Vite Development Server
```powershell
cmd.exe /c npm run dev
```

* **Frontend Application URL:** `http://localhost:5173`

---

## 10. Running Backend Tests

The project includes 251 test cases across 18 test modules with zero database pollution (using isolated SQLite in-memory and temporary directory fixtures).

### Run Complete Test Suite
From the repository root:
```powershell
.\backend\venv\Scripts\python.exe -m pytest -v
```

**Verified Test Results:**
* **Total Collected:** 251 test cases
* **Passed:** 239 tests
* **Skipped:** 12 tests (optional real-weight neural smoke tests requiring `RUN_MODEL_INTEGRATION=1` and pre-downloaded weights)
* **Duration:** ~23 seconds

### Run Targeted Subsystems
```powershell
# Health and database seeding checks
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_health.py -v

# Shipping label OCR and heuristic parser tests
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_label_parser.py -v
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_label_parsing_regression.py -v

# Product reference management and visual matching tests
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_product_references.py -v
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_product_matching.py -v

# Verification report generation and HTML template rendering
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_reports.py -v

# Customer product intake and automated complaint assistant
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_customer_intake.py -v
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_complaints.py -v

# Video evidence extraction and frame quality pipeline
.\backend\venv\Scripts\python.exe -m pytest backend\tests\test_video_evidence.py -v
```

---

## 11. API Overview

All routes are served under the FastAPI application at `http://127.0.0.1:8000`:

| HTTP Method | Route | Description |
| :--- | :--- | :--- |
| **System** | | |
| `GET` | `/` | Backend version and documentation link |
| `GET` | `/health` | System health check (`{"status": "healthy"}`) |
| **Package & Video Analysis** | | |
| `POST` | `/api/analyze` | Upload package image/video for barcode decoding and OCR |
| `POST` | `/api/video-evidence/analyze` | Intelligent unboxing video analysis with scene detection & frame extraction |
| `GET` | `/api/video-evidence` | List all persisted video evidence analysis records |
| `GET` | `/api/video-evidence/{video_id}` | Retrieve video analysis result, timeline frames, and component scores |
| **Orders & References** | | |
| `GET` | `/api/orders` | List registered orders |
| `POST` | `/api/orders` | Register a new order |
| `GET` | `/api/orders/{order_id}` | Retrieve order details by Order ID |
| `GET` | `/api/orders/tracking/{tracking_id}` | Retrieve order by carrier tracking number |
| `GET` | `/api/orders/barcode/{barcode_value}` | Retrieve order by decoded barcode/QR payload |
| `POST` | `/api/orders/{order_id}/references` | Upload 1–5 reference images for an order item |
| `GET` | `/api/orders/{order_id}/references` | Retrieve stored reference images for an order |
| `DELETE` | `/api/orders/{order_id}/references/{ref_id}` | Delete a stored reference image |
| **Verification & Matching** | | |
| `POST` | `/api/verification/barcode` | Verify raw decoded barcode value against database |
| `POST` | `/api/verification/label` | Verify parsed shipping label fields against order |
| `POST` | `/api/verification/claim/finalize/{session_id}` | Lock verification claim state |
| `POST` | `/api/product-matching/analyze` | Multi-signal image matching against order references |
| `POST` | `/api/quantity-verification/analyze` | Count visible units across evidence frames |
| `GET` | `/api/quantity-verification/{id}` | Retrieve quantity verification result |
| `POST` | `/api/condition-analysis/analyze` | Evaluate visible packaging and product damage |
| `GET` | `/api/condition-analysis/{id}` | Retrieve condition analysis result |
| **Reports** | | |
| `POST` | `/api/reports/generate/{session_id}` | Synthesize multi-channel evidence into a verdict and report |
| `GET` | `/api/reports` | List generated verification reports |
| `GET` | `/api/reports/{report_id}` | Retrieve JSON verification report with masked PII |
| `GET` | `/api/reports/{report_id}/html` | Render responsive standalone HTML verification report |
| **Customer Intake & Complaints** | | |
| `POST` | `/api/customer/submissions` | Create customer product intake submission |
| `GET` | `/api/customer/submissions/{id}` | Retrieve intake submission details |
| `PATCH` | `/api/customer/submissions/{id}` | Update customer intake submission |
| `POST` | `/api/customer/submissions/{id}/link-session` | Link submission to verification session and check contradictions |
| `GET` | `/api/complaints/eligibility/{session_id}` | Evaluate complaint eligibility against confidence thresholds |
| `POST` | `/api/complaints/drafts` | Generate automated complaint email draft |
| `GET` | `/api/complaints/drafts/{draft_id}` | Retrieve complaint draft |
| `GET` | `/api/complaints/drafts/{draft_id}/preview` | Preview formatted HTML complaint email |
| `POST` | `/api/complaints/drafts/{draft_id}/send` | Send complaint email via SMTP (or dry-run record) |
| **Media Delivery** | | |
| `GET` | `/api/media/{category}/{file_path}` | Stream stored frames, uploads, and reports securely |

---

## 12. Pre-Seeded Demonstration Orders

The system automatically initializes an SQLite database and seeds four demonstration scenarios on startup:

| Platform | Order ID | Barcode / Tracking Value | Product Name | Expected Variant |
| :--- | :--- | :--- | :--- | :--- |
| **Flipkart** | `OD290920260550001234` | `VGR055-DEMO-2026-01` | VGR V-055 Professional Hair Trimmer | Black/Blue |
| **Flipkart** | `DEMO-OD-FLIPKART-88214` | `FMPC6414359435` | Rocsil Analog Watch For Women | Black |
| **Amazon** | `DEMO-AMZ-402-9981245-11002` | `AMZN-IN-981240182` | Sony WH-1000XM5 Wireless Headphones | Silver |
| **Blinkit** | `DEMO-BLK-99381023` | `BLK-PNQ-5521` | Nescafe Classic Coffee 200g Jar | Brown |

---

## 13. Current Implementation Status

| Capability | Status | Implementation Details |
| :--- | :--- | :--- |
| Barcode & QR Decoding | **Completed** | ZXing-CPP engine with high-confidence symbology identification |
| Shipping Label OCR | **Completed** | EasyOCR text recognition with multi-frame heuristic consensus |
| Visual Similarity Matching | **Completed** | Multi-signal engine combining OCR, ORB, pHash/dHash, and HSV color histograms |
| Video Scene & Frame Extraction | **Completed** | PySceneDetect scene cuts, Laplacian blur scoring, and perceptual deduplication |
| Multi-Channel Verdict Synthesis | **Completed** | Explainable verdicts (`verified`, `likely_verified`, `mismatch`, `manual_review_required`) |
| Report Generation | **Completed** | JSON reports with customer PII masking and responsive standalone HTML documents |
| Customer Intake & Contradictions | **Completed** | Storefront URL normalization, SSRF defenses, and non-destructive contradiction tracking |
| Interactive Frontend UI | **Completed** | React 18 dashboard, 4-step verification wizard, video timeline player, and report view |
| Neural Quantity Detection | **Partially Implemented** | YOLOv8 integration implemented; disabled by default (`ENABLE_QUANTITY_MODEL=false`) |
| Neural Condition Analysis | **Partially Implemented** | OpenCLIP zero-shot prompt evaluation implemented; disabled by default (`ENABLE_CONDITION_MODEL=false`) |
| Automated Email Dispatch | **Partially Implemented** | Complaint drafting and HTML rendering complete; default provider set to `dry_run` |
| Grounding DINO Object Detector | **Planned** | Configuration hooks exist; package is not bundled in default dependencies |

---

## 14. Limitations and Future Scope

### Current Limitations
1. **Explainable Computer Vision Baseline:** The primary product matching pipeline relies on classical computer vision algorithms (ORB, color histograms, perceptual hashes) and OCR tokens rather than an end-to-end proprietary trained classifier.
2. **Specular Reflections on Transparent Wrap:** Highly reflective cellophane wrapping or glossy boxes can disperse ORB keypoint detectors. The system mitigates this via color histograms and perceptual hashing.
3. **Severe Camera Motion Blur:** Video frames captured during rapid camera rotation have low Laplacian variance; the pipeline ranks and discards blurry frames, but excessively degraded videos will trigger `manual_review_required`.
4. **Offline CPU-First Defaults:** To allow immediate out-of-the-box local execution on standard developer laptops without dedicated GPUs, heavy neural models (`open_clip`, `yolov8`) are disabled by default.
5. **No Direct Carrier Webhook Ingestion:** Carrier tracking statuses are evaluated against local database records rather than live commercial carrier API integrations.

### Future Scope
* **Hardware-Accelerated Neural Pipeline:** Enable automated GPU detection and batched CUDA tensor inference for sub-second video analysis.
* **Fine-Tuned Damage Detection Model:** Train a specialized vision transformer model on e-commerce packaging defects (punctured boxes, broken tamper seals, crushed corners).
* **Audio-Visual Chain-of-Custody:** Add audio stream analysis to detect sound signatures of unbroken adhesive tape peeling and carton tearing.
* **Mobile Flutter Application:** Build a native camera app with live guidance overlays prompting users to capture labels and clear unboxing angles.

---

## 15. Team Contribution & Git Workflow

### 1. Clone the Repository
```powershell
git clone https://github.com/JaiCode25/delivery-verification-system.git
cd delivery-verification-system
```

### 2. Create a Feature Branch
```powershell
git checkout -b feature/your-feature-name
```

### 3. Verify Local Changes Before Committing
Always verify tests and linting before pushing changes:
```powershell
# Run backend tests
.\backend\venv\Scripts\python.exe -m pytest -v

# Run frontend build check
cd frontend
cmd.exe /c npm run build
cd ..
```

### 4. Commit and Push
```powershell
git add .
git commit -m "feat: describe your change cleanly"
git push origin feature/your-feature-name
```
