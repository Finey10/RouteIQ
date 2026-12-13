from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AccidentZone, User, UserRole
from ..schemas import AccidentZoneCreate, AccidentZoneOut
from ..security import require_roles

router = APIRouter(prefix="/accident-zones", tags=["Accident-Prone Zones"])


@router.get("", response_model=List[AccidentZoneOut])
def list_accident_zones(db: Session = Depends(get_db)):
    return db.query(AccidentZone).order_by(AccidentZone.incident_count_recorded.desc()).all()


@router.post("", response_model=AccidentZoneOut, status_code=status.HTTP_201_CREATED)
def create_accident_zone(
    payload: AccidentZoneCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
):
    zone = AccidentZone(**payload.model_dump())
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return zone
