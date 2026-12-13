from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from ..config import get_settings
from ..schemas import AIDetectionResponse
from ..services.ai_detector import detector_service
from ..services.anti_spoof import extract_exif_audit

router = APIRouter(prefix="/ai", tags=["AI Road Hazard Detection"])
settings = get_settings()

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


@router.get("/status")
def get_ai_status():
    return {
        **detector_service.get_status(),
        "yolo_model_url_configured": bool(settings.yolo_model_url.strip()),
        "deployment_note": (
            "Set YOLO_MODEL_PATH to pothole .pt weights (or use scripts/download_yolo_weights.py on >=2GB RAM instances)."
        ),
    }


@router.post("/detect", response_model=AIDetectionResponse)
async def detect_road_hazard(
    file: UploadFile = File(...),
    latitude: Optional[float] = Form(default=None),
    longitude: Optional[float] = Form(default=None),
):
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
        result["exif_audit"] = extract_exif_audit(raw, reported_lat=latitude, reported_lng=longitude)
        return AIDetectionResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
