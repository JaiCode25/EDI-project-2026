from pathlib import Path
from typing import List, Optional
from anyio import to_thread
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from PIL import Image
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.database.models import Order, ProductReference, VerificationSession
from app.schemas.video_evidence import VideoEvidenceAnalysisResponse
from app.services.demo_lookup_service import DemoValidationError, apply_prepared_video_result
from app.services.file_handler import save_upload
from app.services.video_evidence_service import analyze_video_evidence

router = APIRouter(prefix="/api/video-evidence", tags=["Video Evidence"])


@router.post("/analyze", response_model=VideoEvidenceAnalysisResponse, status_code=status.HTTP_200_OK)
async def analyze_video(
    file: UploadFile = File(...),
    reference_image: Optional[UploadFile] = File(None),
    order_id: Optional[str] = Form(None),
    verification_session_id: Optional[str] = Form(None),
    expected_product_name: Optional[str] = Form(None),
    expected_platform: Optional[str] = Form(None),
    expected_quantity: Optional[int] = Form(1),
    expected_colour: Optional[str] = Form(None),
    prepared_mode: bool = Form(False),
    qr_filename: Optional[str] = Form(None),
    qr_associated_product: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    """Analyze an unboxing video to extract categorized visual evidence and detect delivered products.

    Preserves short-lived events (0.2s - 0.5s), evaluates frame quality, extracts scene cuts,
    and runs multi-channel verification comparing with expected product reference images and order details.
    """
    ext = Path(file.filename or "").suffix.lower()
    if ext not in settings.allowed_video_extensions:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported video extension '{ext}'. Permitted: {sorted(list(settings.allowed_video_extensions))}",
        )

    saved_video_path, media_type = await save_upload(file)
    if media_type != "video":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must be a valid video.",
        )

    ref_images_pil: List[Image.Image] = []
    # 1. Process uploaded reference image if present
    if reference_image is not None and reference_image.filename:
        ref_path, ref_type = await save_upload(reference_image)
        if ref_type == "image":
            try:
                with Image.open(ref_path) as ref_img:
                    ref_images_pil.append(ref_img.convert("RGB").copy())
            except Exception:
                pass

    # 2. Look up order if order_id provided
    expected_barcode = None
    target_prod_name = expected_product_name
    target_qty = expected_quantity
    target_colour = expected_colour

    if order_id:
        order = db.query(Order).filter(Order.order_id == order_id).first()
        if order:
            expected_barcode = order.barcode_value
            if order.items:
                first_item = order.items[0]
                if not target_prod_name:
                    target_prod_name = first_item.product_name
                if not target_colour:
                    target_colour = first_item.colour
                if target_qty is None or target_qty == 1:
                    target_qty = first_item.expected_quantity

            # Also check if order has stored reference images
            stored_refs = db.query(ProductReference).filter(ProductReference.order_id == order.id).all()
            for sr in stored_refs:
                p = settings.reference_dir / sr.relative_path
                if p.is_file():
                    try:
                        with Image.open(p) as img:
                            ref_images_pil.append(img.convert("RGB").copy())
                    except Exception:
                        pass

    # 3. Offload intensive OpenCV and neural model inference to thread pool
    try:
        result = await to_thread.run_sync(
            analyze_video_evidence,
            saved_video_path,
            file.filename or saved_video_path.name,
            order_id,
            verification_session_id,
            target_prod_name,
            expected_platform,
            target_qty,
            target_colour,
            ref_images_pil,
            expected_barcode,
        )

        result.uploaded_video_filename = saved_video_path.name
        result.original_video_filename = file.filename or saved_video_path.name

        if prepared_mode:
            result = apply_prepared_video_result(
                result,
                original_filename=file.filename or saved_video_path.name,
                saved_video_filename=saved_video_path.name,
                selected_product=target_prod_name,
                qr_filename=qr_filename,
                qr_associated_product=qr_associated_product,
            )

        # Persist updated JSON result (with uploaded_video_filename / prepared_report)
        result_path = settings.result_dir / f"video_{result.video_id}.json"
        if result_path.parent.exists():
            result_path.write_text(result.model_dump_json(indent=2), encoding="utf-8")

        # 4. If verification session provided, link analysis
        if verification_session_id:
            session_rec = db.get(VerificationSession, verification_session_id)
            if session_rec:
                session_rec.video_timestamp_seconds = (
                    result.evidence[0].timestamp_seconds if result.evidence else 0.0
                )
                db.commit()

        return result
    except DemoValidationError as demo_err:
        raise HTTPException(
            status_code=demo_err.status_code,
            detail=demo_err.message,
        ) from demo_err
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(val_err),
        ) from val_err
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Video evidence analysis failed: {exc}",
        ) from exc


@router.get("", response_model=List[VideoEvidenceAnalysisResponse])
async def list_video_evidence():
    """Retrieve list of saved video evidence analysis results."""
    results = []
    files = sorted(
        settings.result_dir.glob("video_*.json"),
        key=lambda f: f.stat().st_mtime,
        reverse=True,
    )
    for p in files[:30]:
        try:
            content = p.read_text(encoding="utf-8")
            results.append(VideoEvidenceAnalysisResponse.model_validate_json(content))
        except Exception:
            pass
    return results


@router.get("/{video_id}", response_model=VideoEvidenceAnalysisResponse)
async def get_video_evidence(video_id: str):
    """Retrieve previously generated video evidence analysis result."""
    result_path = settings.result_dir / f"video_{video_id}.json"
    if not result_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video evidence analysis not found.")
    try:
        content = result_path.read_text(encoding="utf-8")
        return VideoEvidenceAnalysisResponse.model_validate_json(content)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to read analysis: {exc}") from exc
