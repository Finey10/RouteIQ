from fastapi import APIRouter, File, HTTPException, UploadFile, status
from ..config import get_settings
from ..schemas import AIDetectionResponse
from ..services.ai_detector import detector_service

router = APIRouter(prefix="/ai", tags=["AI Road Hazard Detection"])
settings = get_settings()

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


@router.get("/status")
def get_ai_status():
    return detector_service.get_status()


@router.post("/detect", response_model=AIDetectionResponse)
async def detect_road_hazard(file: UploadFile = File(...)):
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported image type '{file.content_type}'. Allowed: JPEG, PNG, WEBP.",
        )

    raw = await file.read()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(raw) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded image is empty.")
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds max upload limit of {settings.max_upload_size_mb} MB.",
        )

    try:
        result = detector_service.analyze_image_bytes(raw)
        return AIDetectionResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
