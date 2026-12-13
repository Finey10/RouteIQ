from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import AccidentZone, HazardReport, User, UserRole
from ..schemas import AdminRoleUpdate, UserOut
from ..security import require_roles
from ..seed import seed_demo_data
from ..services.ai_detector import detector_service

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
