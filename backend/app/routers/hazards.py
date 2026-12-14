from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from ..config import get_settings
from ..database import get_db
from ..models import (
    AgentTriggerType,
    AssignmentStatus,
    DataSourceType,
    HazardCategory,
    HazardConfirmation,
    HazardReport,
    RepairEvidence,
    RepairStatus,
    RoadSegment,
    SeverityLevel,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from ..schemas import (
    AgentHazardSummaryOut,
    AssignVolunteerRequest,
    HazardCreate,
    HazardOut,
    HazardTransitionRequest,
    HazardVerifyRequest,
    RepairEvidenceCreate,
    RepairEvidenceOut,
    RiskBreakdown,
    RoadSegmentOut,
    VolunteerAssignmentOut,
)
from ..security import get_current_user, require_roles
from ..services.anti_spoof import check_osrm_road_snap
from ..services.hazard_agent import hazard_agent
from ..services.notifications import create_ngo_notification
from ..services.risk_engine import score_hazard_model
from ..services.workflow import (
    get_allowed_next_statuses,
    sync_verification_from_repair,
    validate_status_transition,
)
from .agent import build_hazard_agent_summaries_map, build_hazard_agent_summary

router = APIRouter(prefix="/hazards", tags=["Hazards & Workflow"])
settings = get_settings()

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def _serialize_hazard(
    hazard: HazardReport,
    agent_summary: Optional[AgentHazardSummaryOut] = None,
) -> HazardOut:
    risk_data = score_hazard_model(hazard)
    assignments = [
        VolunteerAssignmentOut(
            id=a.id,
            hazard_id=a.hazard_id,
            volunteer_id=a.volunteer_id,
            volunteer_name=a.volunteer.name if a.volunteer else None,
            assigned_by=a.assigned_by,
            status=a.status,
            inspection_notes=a.inspection_notes,
            assigned_at=a.assigned_at,
            completed_at=a.completed_at,
        )
        for a in (hazard.assignments or [])
    ]
    evidence = [RepairEvidenceOut.model_validate(e) for e in (hazard.repair_evidence or [])]
    return HazardOut(
        id=hazard.id,
        reporter_id=hazard.reporter_id,
        reporter_name=hazard.reporter.name if hazard.reporter else None,
        hazard_type=hazard.hazard_type,
        latitude=hazard.latitude,
        longitude=hazard.longitude,
        location_name=hazard.location_name,
        area_name=hazard.area_name,
        description=hazard.description,
        notes=hazard.notes,
        severity=hazard.severity,
        confidence_score=hazard.confidence_score,
        ai_is_simulated=hazard.ai_is_simulated,
        ai_detections=hazard.ai_detections,
        verification_status=hazard.verification_status,
        repair_status=hazard.repair_status,
        image_url=hazard.image_url,
        data_source=hazard.data_source,
        osm_id=hazard.osm_id,
        is_demo=hazard.is_demo,
        road_exposure_weight=hazard.road_exposure_weight,
        report_count=hazard.report_count,
        risk_score=risk_data["score"],
        risk_breakdown=RiskBreakdown(**risk_data),
        created_at=hazard.created_at,
        updated_at=hazard.updated_at,
        assignments=assignments,
        repair_evidence=evidence,
        agent_summary=agent_summary,
    )


@router.get("", response_model=List[HazardOut])
def list_hazards(
    category: Optional[HazardCategory] = None,
    severity: Optional[SeverityLevel] = None,
    repair_status: Optional[RepairStatus] = None,
    include_resolved: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    query = db.query(HazardReport).options(
        joinedload(HazardReport.reporter),
        joinedload(HazardReport.assignments).joinedload(VolunteerAssignment.volunteer),
        joinedload(HazardReport.repair_evidence),
    )
    if category:
        query = query.filter(HazardReport.hazard_type == category)
    if severity:
        query = query.filter(HazardReport.severity == severity)
    if repair_status:
        query = query.filter(HazardReport.repair_status == repair_status)
    elif not include_resolved:
        query = query.filter(
            HazardReport.repair_status.notin_(
                [RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE]
            )
        )

    hazards = query.order_by(HazardReport.created_at.desc()).all()
    summaries = build_hazard_agent_summaries_map(db, [h.id for h in hazards])
    return [_serialize_hazard(h, agent_summary=summaries.get(h.id)) for h in hazards]


@router.get("/segments", response_model=List[RoadSegmentOut])
def list_road_segments(db: Session = Depends(get_db)):
    return db.query(RoadSegment).order_by(RoadSegment.risk_score.desc()).all()


@router.get("/{hazard_id}", response_model=HazardOut)
def get_hazard(hazard_id: int, db: Session = Depends(get_db)):
    hazard = (
        db.query(HazardReport)
        .options(
            joinedload(HazardReport.reporter),
            joinedload(HazardReport.assignments).joinedload(VolunteerAssignment.volunteer),
            joinedload(HazardReport.repair_evidence),
        )
        .filter(HazardReport.id == hazard_id)
        .first()
    )
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.get("/{hazard_id}/allowed-transitions")
def allowed_transitions(
    hazard_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")
    return {
        "current_status": hazard.repair_status.value,
        "allowed_next": get_allowed_next_statuses(hazard.repair_status, current_user.role),
    }


@router.post("/upload-image")
async def upload_hazard_image(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
):
    ext = ALLOWED_IMAGE_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed: JPEG, PNG, WEBP.",
        )
    data = await file.read()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file uploaded.")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds max upload limit of {settings.max_upload_size_mb} MB.",
        )

    filename = f"{uuid.uuid4().hex}{ext}"
    dest = Path(settings.upload_path) / filename
    dest.write_bytes(data)
    return {"image_url": f"/uploads/{filename}"}


@router.post("", response_model=HazardOut, status_code=status.HTTP_201_CREATED)
async def create_hazard(
    payload: HazardCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notes_text = payload.notes.strip()
    road_snap = await check_osrm_road_snap(payload.latitude, payload.longitude)
    if road_snap.get("checked") and not road_snap.get("on_road"):
        dist_m = road_snap.get("snap_distance_m")
        flag_note = (
            f"[Anti-Spoof Audit]: Pin is {dist_m}m from nearest mapped road — requires coordinator verification."
        )
        notes_text = f"{notes_text}\n{flag_note}".strip()

    hazard = HazardReport(
        reporter_id=current_user.id,
        hazard_type=payload.hazard_type,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_name=payload.location_name.strip()
        or road_snap.get("road_name")
        or f"{payload.latitude:.4f}, {payload.longitude:.4f}",
        area_name=payload.area_name.strip() or "Bengaluru",
        description=payload.description.strip(),
        notes=notes_text,
        severity=payload.severity,
        confidence_score=payload.confidence_score,
        ai_is_simulated=payload.ai_is_simulated,
        ai_detections=payload.ai_detections,
        verification_status=VerificationStatus.NEW_REPORT,
        repair_status=RepairStatus.NEW_REPORT,
        image_url=payload.image_url,
        data_source=DataSourceType.USER_REPORT,
        is_demo=False,
        road_exposure_weight=payload.road_exposure_weight,
        report_count=1,
    )
    db.add(hazard)
    db.flush()
    hazard.risk_score = score_hazard_model(hazard)["score"]

    # Run Aegis Hazard Intelligence Agent intake triage (prepares recommendation, awaits human approval)
    hazard_agent.triage_hazard(db=db, hazard=hazard, trigger_type=AgentTriggerType.NEW_REPORT_INTAKE)

    create_ngo_notification(
        db,
        event_type="NEW_HAZARD_REPORT",
        title=f"New {hazard.severity.value} Hazard (#{hazard.id})",
        message=(
            f"{hazard.hazard_type.value.replace('_', ' ')} reported at "
            f"{hazard.location_name} ({hazard.area_name}) by {current_user.name}."
        ),
        hazard_id=hazard.id,
        actor_user_id=current_user.id,
        actor_name=current_user.name,
        actor_role=current_user.role.value,
    )

    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.post("/{hazard_id}/confirm", response_model=HazardOut)
def confirm_hazard(
    hazard_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    existing = (
        db.query(HazardConfirmation)
        .filter(
            HazardConfirmation.hazard_id == hazard_id,
            HazardConfirmation.user_id == current_user.id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already confirmed this hazard report.",
        )

    conf = HazardConfirmation(hazard_id=hazard_id, user_id=current_user.id)
    db.add(conf)
    hazard.report_count += 1
    hazard.risk_score = score_hazard_model(hazard)["score"]
    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard)


@router.post("/{hazard_id}/verify", response_model=HazardOut)
def verify_hazard(
    hazard_id: int,
    payload: HazardVerifyRequest,
    current_user: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    target_map = {
        "APPROVE": RepairStatus.VERIFIED,
        "REJECT": RepairStatus.REJECTED,
        "DUPLICATE": RepairStatus.DUPLICATE,
    }
    target = target_map[payload.action]
    validate_status_transition(hazard.repair_status, target, current_user.role)

    hazard.repair_status = target
    hazard.verification_status = sync_verification_from_repair(target)
    if payload.notes:
        hazard.notes = f"{hazard.notes}\n[Review by {current_user.name}]: {payload.notes.strip()}".strip()
    hazard.risk_score = score_hazard_model(hazard)["score"]
    hazard_agent.reconcile_direct_human_action(
        db=db,
        hazard=hazard,
        actor=current_user,
        action_description=f"Verification action {payload.action} -> {target.value}",
    )
    if payload.action == "APPROVE":
        create_ngo_notification(
            db,
            event_type="ADMIN_APPROVED_TO_NGO",
            title=f"Sent to NGO Queue (#{hazard.id})",
            message=(
                f"{current_user.name} verified {hazard.hazard_type.value.replace('_', ' ')} at "
                f"{hazard.location_name} ({hazard.area_name}) for NGO / Partner escalation."
            ),
            hazard_id=hazard.id,
            actor_user_id=current_user.id,
            actor_name=current_user.name,
            actor_role=current_user.role.value,
        )
    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.post("/{hazard_id}/transition", response_model=HazardOut)
def transition_hazard_status(
    hazard_id: int,
    payload: HazardTransitionRequest,
    current_user: User = Depends(
        require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    # Volunteers can only transition hazards assigned to them
    if current_user.role == UserRole.VOLUNTEER:
        assigned = (
            db.query(VolunteerAssignment)
            .filter(
                VolunteerAssignment.hazard_id == hazard_id,
                VolunteerAssignment.volunteer_id == current_user.id,
            )
            .first()
        )
        if not assigned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Volunteers can only update hazards assigned to them.",
            )

    validate_status_transition(hazard.repair_status, payload.target_status, current_user.role)
    hazard.repair_status = payload.target_status
    hazard.verification_status = sync_verification_from_repair(payload.target_status)

    if payload.notes:
        hazard.notes = f"{hazard.notes}\n[{current_user.role.value} {current_user.name}]: {payload.notes.strip()}".strip()

    # Keep assignment status synced
    active_assignments = (
        db.query(VolunteerAssignment).filter(VolunteerAssignment.hazard_id == hazard_id).all()
    )
    for assign in active_assignments:
        if payload.target_status == RepairStatus.REPAIR_IN_PROGRESS:
            assign.status = AssignmentStatus.IN_PROGRESS
        elif payload.target_status in {RepairStatus.REPAIR_EVIDENCE_SUBMITTED, RepairStatus.RESOLVED}:
            assign.status = AssignmentStatus.COMPLETED
            assign.completed_at = datetime.now(timezone.utc)

    hazard.risk_score = score_hazard_model(hazard)["score"]
    hazard_agent.reconcile_direct_human_action(
        db=db,
        hazard=hazard,
        actor=current_user,
        action_description=f"Transitioned repair status to {payload.target_status.value}",
    )
    if current_user.role == UserRole.VOLUNTEER or payload.target_status == RepairStatus.REPAIR_IN_PROGRESS:
        create_ngo_notification(
            db,
            event_type="VOLUNTEER_STATUS_UPDATE",
            title=f"Field Update: {payload.target_status.value.replace('_', ' ')} (#{hazard.id})",
            message=(
                f"{current_user.name} updated #{hazard.id} ({hazard.location_name}) "
                f"to {payload.target_status.value.replace('_', ' ')}."
            ),
            hazard_id=hazard.id,
            actor_user_id=current_user.id,
            actor_name=current_user.name,
            actor_role=current_user.role.value,
        )
    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.post("/{hazard_id}/assign", response_model=HazardOut)
def assign_volunteer(
    hazard_id: int,
    payload: AssignVolunteerRequest,
    current_user: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    volunteer = (
        db.query(User)
        .filter(User.id == payload.volunteer_id, User.role == UserRole.VOLUNTEER, User.is_active.is_(True))
        .first()
    )
    if not volunteer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active volunteer not found.")

    if hazard.repair_status in {
        RepairStatus.NEW_REPORT,
        RepairStatus.AI_ANALYSED,
        RepairStatus.PENDING_VERIFICATION,
    }:
        # Coordinator assigning directly implies verification first
        hazard.repair_status = RepairStatus.VERIFIED
        hazard.verification_status = VerificationStatus.VERIFIED

    validate_status_transition(hazard.repair_status, RepairStatus.INSPECTION_ASSIGNED, current_user.role)

    assignment = VolunteerAssignment(
        hazard_id=hazard.id,
        volunteer_id=volunteer.id,
        assigned_by=current_user.id,
        status=AssignmentStatus.ASSIGNED,
        inspection_notes=payload.inspection_notes.strip(),
    )
    db.add(assignment)
    hazard.repair_status = RepairStatus.INSPECTION_ASSIGNED
    hazard.verification_status = VerificationStatus.VERIFIED
    hazard.risk_score = score_hazard_model(hazard)["score"]
    hazard_agent.reconcile_direct_human_action(
        db=db,
        hazard=hazard,
        actor=current_user,
        action_description=f"Assigned volunteer {volunteer.name} ({RepairStatus.INSPECTION_ASSIGNED.value})",
    )
    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.post("/{hazard_id}/evidence", response_model=HazardOut)
def submit_repair_evidence(
    hazard_id: int,
    payload: RepairEvidenceCreate,
    current_user: User = Depends(
        require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)
    ),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    if current_user.role == UserRole.VOLUNTEER:
        assigned = (
            db.query(VolunteerAssignment)
            .filter(
                VolunteerAssignment.hazard_id == hazard_id,
                VolunteerAssignment.volunteer_id == current_user.id,
            )
            .first()
        )
        if not assigned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Volunteers may only submit evidence for hazards assigned to them.",
            )

    evidence = RepairEvidence(
        hazard_id=hazard.id,
        submitted_by=current_user.id,
        image_url=payload.image_url,
        notes=payload.notes.strip(),
    )
    db.add(evidence)

    target = (
        RepairStatus.RESOLVED
        if (payload.mark_resolved and current_user.role in {UserRole.NGO_COORDINATOR, UserRole.ADMIN})
        else RepairStatus.REPAIR_EVIDENCE_SUBMITTED
    )

    if hazard.repair_status == RepairStatus.INSPECTION_ASSIGNED and target == RepairStatus.RESOLVED:
        hazard.repair_status = RepairStatus.REPAIR_IN_PROGRESS

    validate_status_transition(hazard.repair_status, target, current_user.role)
    hazard.repair_status = target
    hazard.verification_status = sync_verification_from_repair(target)

    for assign in db.query(VolunteerAssignment).filter(VolunteerAssignment.hazard_id == hazard.id).all():
        assign.status = AssignmentStatus.COMPLETED
        assign.completed_at = datetime.now(timezone.utc)

    hazard.risk_score = score_hazard_model(hazard)["score"]
    if target == RepairStatus.RESOLVED:
        hazard_agent.reconcile_direct_human_action(
            db=db,
            hazard=hazard,
            actor=current_user,
            action_description="Submitted repair evidence and marked hazard RESOLVED",
        )
    else:
        db.flush()
        hazard_agent.review_repair_evidence(db=db, hazard=hazard)
        create_ngo_notification(
            db,
            event_type="REPAIR_EVIDENCE_SUBMITTED",
            title=f"Repair Evidence Submitted (#{hazard.id})",
            message=(
                f"{current_user.name} submitted repair evidence on {hazard.location_name} "
                f"({hazard.area_name}). Ready for NGO review & resolution."
            ),
            hazard_id=hazard.id,
            actor_user_id=current_user.id,
            actor_name=current_user.name,
            actor_role=current_user.role.value,
        )
    db.commit()
    db.refresh(hazard)
    return _serialize_hazard(hazard, agent_summary=build_hazard_agent_summary(db, hazard.id))


@router.delete("/{hazard_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_hazard(
    hazard_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    is_owner = hazard.reporter_id == current_user.id and hazard.repair_status in {
        RepairStatus.NEW_REPORT,
        RepairStatus.PENDING_VERIFICATION,
    }
    if not (is_owner or current_user.role == UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete this hazard report.",
        )

    db.delete(hazard)
    db.commit()
    return None
