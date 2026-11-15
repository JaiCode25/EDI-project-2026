# EDI Delivery Verification System - Frontend

A modern, responsive React + Vite application for the AI-powered EDI Delivery Verification System.

---

## 1. Features & Pages

- **Page 1: Dashboard (`/`)**
  - Displays real-time verification metrics (total verifications, verified matches, discrepancies/damage, manual review cases).
  - Seeded demonstration orders showcase.
  - Recent verifications table with direct links to AI evidence and full reports.

- **Page 2: New Verification (`/verify`)**
  - **Step 1: Order Details**: Select from pre-seeded orders or input custom details.
  - **Step 2: Product Reference**: Upload expected product photos for OpenCLIP image-to-image cosine similarity.
  - **Step 3: Shipping Label**: Upload package label for OCR text extraction and barcode verification.
  - **Step 4: Unboxing Video**: Drag-and-drop video upload (`.mp4`, `.mov`, `.avi`, `.webm`) with video preview, duration, file size, and upload progress. Triggers intelligent AI video analysis.

- **Page 3: AI Evidence Viewer (`/evidence` & `/evidence/:videoId`)**
  - Interactive video player with timeline.
  - Clickable evidence markers color-coded across the 6 categories.
  - Filter evidence by category: `SHIPPING_LABEL`, `PACKAGE_CONDITION`, `UNBOXING_CONTINUITY`, `PRODUCT_IDENTITY`, `QUANTITY`, `PRODUCT_CONDITION`.
  - Evidence cards with frame image, timestamp, quality score, sharpness, brightness, contrast, and blur warnings.
  - Overlay bounding boxes for objects detected by YOLOv8/OpenCLIP.
  - Frame inspection lightbox modal.
  - Clicking any frame or timeline pin instantly seeks the video to that exact timestamp.

- **Page 4: Verification Results (`/results`)**
  - Multi-channel verification breakdown:
    1. Shipping label & barcode verification (status + confidence).
    2. Product identity via OpenCLIP visual similarity (status + cosine decision score).
    3. Quantity verification via YOLOv8 (expected vs detected unit count).
    4. Condition assessment (damage and defect cues).
    5. Video evidence completeness & quality score.
  - Overall synthesis status (`MATCH`, `LIKELY_MATCH`, `MISMATCH`, `UNCERTAIN`, `INSUFFICIENT_EVIDENCE`).
  - Narrative explanation and contradiction warnings.

- **Page 5: Final Verification Report (`/reports/:reportId`)**
  - Structured verification summary with masked customer privacy protection.
  - Interactive HTML document preview (rendered via backend HTML template).
  - Print report action and open in standalone browser tab.

- **Page 6: Verification History (`/history`)**
  - Complete history log of video analyses and reports.
  - Searchable by Order ID, Video ID, platform, product name, or status.
  - Filter by video analyses or full reports.

---

## 2. Technology Stack

- **Framework**: React 18 + Vite 5
- **Routing**: React Router 6
- **Styling**: Tailwind CSS 3
- **Icons**: Lucide React
- **HTTP Client**: Axios with 300s timeout for CPU neural inference
- **Media Delivery**: Secure FastAPI streaming media endpoint (`/api/media/{category}/{file_path}`)

---

## 3. Running Locally on Windows

### 1. Start the Backend Server (Terminal 1)
```powershell
# From project root
$env:PYTHONPATH="backend"
.\backend\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the Frontend Development Server (Terminal 2)
```powershell
cd frontend
cmd.exe /c npm run dev
```

The frontend will be accessible at `http://localhost:5173`.
