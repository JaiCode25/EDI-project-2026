from pathlib import Path
from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse

from app.config import settings

router = APIRouter(prefix="/api/media", tags=["Media"])

ALLOWED_CATEGORIES = {
    "frames": settings.frame_dir,
    "uploads": settings.upload_dir,
    "references": settings.reference_dir,
    "reports": settings.report_dir,
}


@router.get("/{category}/{file_path:path}")
def get_media_file(category: str, file_path: str):
    """Securely serve media files (frames, uploaded evidence, references, reports).

    Strictly validates category, prohibits path traversal, and prevents arbitrary file access.
    """
    if category not in ALLOWED_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid media category '{category}'. Allowed: {list(ALLOWED_CATEGORIES.keys())}",
        )

    base_dir = ALLOWED_CATEGORIES[category].resolve()
    # Normalize and resolve target path
    normalized_rel = Path(file_path.replace("\\", "/"))
    target_path = (base_dir / normalized_rel).resolve()

    # Enforce directory containment to prevent path traversal
    if not target_path.is_relative_to(base_dir):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access forbidden: Path traversal is prohibited.",
        )

    if not target_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Media file '{file_path}' not found in category '{category}'.",
        )

    return FileResponse(target_path)
