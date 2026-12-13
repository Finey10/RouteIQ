from collections import Counter
from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import (
    HazardReport,
    RepairStatus,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from ..schemas import NGOAnalyticsOut, UserOut, VolunteerAssignmentOut
from ..security import require_roles

router = APIRouter(prefix="/ngo", tags=["NGO & Volunteer Operations"])


@router.get("/volunteers", response_model=List[UserOut])
def list_volunteers(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    return (
        db.query(User)
        .filter(User.role == UserRole.VOLUNTEER, User.is_active.is_(True))
        .order_by(User.name.asc())
        .all()
    )


@router.get("/my-tasks")
def get_my_volunteer_tasks(
    current_user: User = Depends(require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = db.query(VolunteerAssignment).options(
        joinedload(VolunteerAssignment.hazard),
        joinedload(VolunteerAssignment.volunteer),
    )
    if current_user.role == UserRole.VOLUNTEER:
        query = query.filter(VolunteerAssignment.volunteer_id == current_user.id)

    assignments = query.order_by(VolunteerAssignment.assigned_at.desc()).all()
    results = []
    for a in assignments:
        h = a.hazard
        results.append(
            {
                "assignment": VolunteerAssignmentOut(
                    id=a.id,
                    hazard_id=a.hazard_id,
                    volunteer_id=a.volunteer_id,
                    volunteer_name=a.volunteer.name if a.volunteer else None,
                    assigned_by=a.assigned_by,
                    status=a.status,
                    inspection_notes=a.inspection_notes,
                    assigned_at=a.assigned_at,
                    completed_at=a.completed_at,
                ),
                "hazard": {
                    "id": h.id,
                    "hazard_type": h.hazard_type.value,
                    "location_name": h.location_name,
                    "area_name": h.area_name,
                    "latitude": h.latitude,
                    "longitude": h.longitude,
                    "severity": h.severity.value,
                    "repair_status": h.repair_status.value,
                    "risk_score": h.risk_score,
                    "description": h.description,
                    "image_url": h.image_url,
                    "is_demo": h.is_demo,
                }
                if h
                else None,
            }
        )
    return results


@router.get("/analytics", response_model=NGOAnalyticsOut)
def get_ngo_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    hazards = db.query(HazardReport).all()
    total_reports = len(hazards)
    verified_hazards = sum(
        1 for h in hazards if h.verification_status == VerificationStatus.VERIFIED
    )
    pending_verification = sum(
        1
        for h in hazards
        if h.repair_status
        in {RepairStatus.NEW_REPORT, RepairStatus.AI_ANALYSED, RepairStatus.PENDING_VERIFICATION}
    )
    active_hotspots = sum(
        1
        for h in hazards
        if h.risk_score >= 65.0
        and h.repair_status not in {RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE}
    )
    hazards_resolved = sum(1 for h in hazards if h.repair_status == RepairStatus.RESOLVED)
    in_progress_repairs = sum(
        1
        for h in hazards
        if h.repair_status
        in {
            RepairStatus.INSPECTION_ASSIGNED,
            RepairStatus.REPAIR_IN_PROGRESS,
            RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
        }
    )

    cat_counts = Counter(h.hazard_type.value for h in hazards)
    sev_counts = Counter(h.severity.value for h in hazards)
    area_counts = Counter(h.area_name or "Bengaluru" for h in hazards)
    status_counts = Counter(h.repair_status.value for h in hazards)

    return NGOAnalyticsOut(
        total_reports=total_reports,
        verified_hazards=verified_hazards,
        pending_verification=pending_verification,
        active_hotspots=active_hotspots,
        hazards_resolved=hazards_resolved,
        in_progress_repairs=in_progress_repairs,
        reports_by_category=[{"name": k, "count": v} for k, v in cat_counts.items()],
        reports_by_severity=[{"name": k, "count": v} for k, v in sev_counts.items()],
        reports_by_area=[{"name": k, "count": v} for k, v in area_counts.most_common(8)],
        reports_by_status=[{"name": k, "count": v} for k, v in status_counts.items()],
    )
