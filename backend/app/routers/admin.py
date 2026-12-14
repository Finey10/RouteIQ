import csv
import io
import json
from typing import List
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import (
    AccidentZone,
    AssignmentStatus,
    HazardReport,
    RepairEvidence,
    RepairStatus,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from ..schemas import AdminResolveRequest, AdminRoleUpdate, UserOut
from ..security import require_roles
from ..seed import seed_demo_data
from ..services.ai_detector import detector_service
from ..services.dataset_importer import clear_demo_records, import_dataset_to_db
from ..services.hazard_agent import hazard_agent
from ..services.risk_engine import score_hazard_model

router = APIRouter(prefix="/admin", tags=["Administration"])
settings = get_settings()


@router.get("/users", response_model=List[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
):
    return db.query(User).order_by(User.created_at.desc()).all()


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user_role(
    user_id: int,
    payload: AdminRoleUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if user.id == current_user.id and payload.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admin cannot demote their own active admin session.",
        )

    user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.get("/system-status")
def system_status(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
):
    return {
        "environment": settings.environment,
        "demo_mode": settings.demo_mode,
        "database_dialect": db.bind.dialect.name if db.bind else "unknown",
        "ai_service": detector_service.get_status(),
        "counts": {
            "users": db.query(User).count(),
            "hazards": db.query(HazardReport).count(),
            "accident_zones": db.query(AccidentZone).count(),
        },
    }


@router.post("/seed-demo")
def trigger_demo_seed(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
):
    return seed_demo_data(db, force=False)


@router.post("/clear-demo")
def trigger_clear_demo(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
):
    return clear_demo_records(db)


@router.post("/import-dataset")
async def import_real_dataset(
    file: UploadFile = File(...),
    target_type: str = Form(default="HAZARDS"),
    data_source_label: str = Form(default="OpenStreetMap / OpenCity Civic Dataset"),
    clear_demo: bool = Form(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
):
    if target_type not in {"HAZARDS", "ACCIDENT_ZONES"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="target_type must be HAZARDS or ACCIDENT_ZONES.",
        )

    filename = file.filename or "dataset.csv"
    if not filename.lower().endswith((".csv", ".geojson", ".json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Please upload a .csv, .geojson, or .json file.",
        )

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded dataset file is empty.")
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Dataset file exceeds 10 MB limit.",
        )

    try:
        return import_dataset_to_db(
            db=db,
            raw_bytes=raw,
            filename=filename,
            target_type=target_type,
            data_source_label=data_source_label,
            clear_demo=clear_demo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not parse dataset: {exc}",
        )


@router.get("/export-dataset")
def export_collected_dataset(
    format: str = Query(default="geojson", pattern="^(geojson|csv)$"),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
):
    """
    Export collected and AI-verified hazard data (including 1-tap mobile photos,
    GPS coordinates, and YOLO confidence scores) for B2B / NGO / civic handoff.
    """
    query = db.query(HazardReport)
    if not include_demo:
        query = query.filter(HazardReport.is_demo.is_(False))
    rows = query.order_by(HazardReport.created_at.desc()).all()

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "id",
                "hazard_type",
                "severity",
                "risk_score",
                "latitude",
                "longitude",
                "location_name",
                "area_name",
                "confidence_score",
                "ai_is_simulated",
                "verification_status",
                "repair_status",
                "report_count",
                "image_url",
                "data_source",
                "is_demo",
                "created_at",
            ]
        )
        for h in rows:
            writer.writerow(
                [
                    h.id,
                    h.hazard_type.value,
                    h.severity.value,
                    h.risk_score,
                    h.latitude,
                    h.longitude,
                    h.location_name,
                    h.area_name,
                    h.confidence_score if h.confidence_score is not None else "",
                    h.ai_is_simulated,
                    h.verification_status.value,
                    h.repair_status.value,
                    h.report_count,
                    h.image_url or "",
                    h.data_source.value,
                    h.is_demo,
                    h.created_at.isoformat() if h.created_at else "",
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="aegis_road_hazards.csv"'},
        )

    fc = {
        "type": "FeatureCollection",
        "metadata": {
            "source": "Aegis Road Intelligence Platform",
            "exported_count": len(rows),
        },
        "features": [
            {
                "type": "Feature",
                "id": h.id,
                "geometry": {"type": "Point", "coordinates": [h.longitude, h.latitude]},
                "properties": {
                    "id": h.id,
                    "hazard_type": h.hazard_type.value,
                    "severity": h.severity.value,
                    "risk_score": h.risk_score,
                    "location_name": h.location_name,
                    "area_name": h.area_name,
                    "confidence_score": h.confidence_score,
                    "ai_is_simulated": h.ai_is_simulated,
                    "verification_status": h.verification_status.value,
                    "repair_status": h.repair_status.value,
                    "report_count": h.report_count,
                    "image_url": h.image_url,
                    "data_source": h.data_source.value,
                    "is_demo": h.is_demo,
                    "created_at": h.created_at.isoformat() if h.created_at else None,
                },
            }
            for h in rows
        ],
    }
    return Response(
        content=json.dumps(fc, indent=2),
        media_type="application/geo+json",
        headers={"Content-Disposition": 'attachment; filename="aegis_road_hazards.geojson"'},
    )


@router.post("/hazards/{hazard_id}/resolve")
def admin_confirm_road_fixed(
    hazard_id: int,
    payload: AdminResolveRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
    db: Session = Depends(get_db),
):
    """
    Confirm a road defect has been repaired, mark it RESOLVED (risk_score = 0.0),
    and remove its active warning from the Commuter Map and route alerts.
    """
    from datetime import datetime, timezone

    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    evidence = RepairEvidence(
        hazard_id=hazard.id,
        submitted_by=current_user.id,
        notes=payload.notes.strip(),
    )
    db.add(evidence)

    hazard.verification_status = VerificationStatus.VERIFIED
    hazard.repair_status = RepairStatus.RESOLVED
    hazard.notes = f"{hazard.notes}\n[Admin Confirmed Fixed - {current_user.name}]: {payload.notes.strip()}".strip()
    hazard.risk_score = score_hazard_model(hazard)["score"]

    for assign in db.query(VolunteerAssignment).filter(VolunteerAssignment.hazard_id == hazard.id).all():
        assign.status = AssignmentStatus.COMPLETED
        assign.completed_at = datetime.now(timezone.utc)

    hazard_agent.reconcile_direct_human_action(
        db=db,
        hazard=hazard,
        actor=current_user,
        action_description="Admin confirmed road repair and cleared active map warning (RESOLVED)",
    )
    db.commit()
    db.refresh(hazard)
    return {
        "hazard_id": hazard.id,
        "repair_status": hazard.repair_status.value,
        "risk_score": hazard.risk_score,
        "map_warning_removed": True,
    }
