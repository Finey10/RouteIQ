from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import (
    AgentActivityLog,
    AgentRecommendation,
    AgentRecommendationStatus,
    AgentRun,
    AgentTriggerType,
    HazardReport,
    User,
    UserRole,
)
from ..schemas import (
    AgentActivityLogOut,
    AgentDecisionRequest,
    AgentHazardDetailOut,
    AgentHazardSummaryOut,
    AgentOverviewOut,
    AgentRecommendationOut,
    AgentRunOut,
    AgentToolDefinitionOut,
    AgentTriageRequest,
    OverdueHazardOut,
)
from ..security import require_roles
from ..services.agent_tools import evaluate_hazard_sla
from ..services.hazard_agent import hazard_agent

router = APIRouter(prefix="/agent", tags=["RouteIQ Hazard Intelligence Agent"])


def serialize_recommendation(rec: AgentRecommendation) -> AgentRecommendationOut:
    h = rec.hazard
    return AgentRecommendationOut(
        id=rec.id,
        run_id=rec.run_id,
        hazard_id=rec.hazard_id,
        hazard_location=h.location_name if h else None,
        hazard_area=h.area_name if h else None,
        hazard_type=h.hazard_type if h else None,
        hazard_severity=h.severity if h else None,
        hazard_repair_status=h.repair_status if h else None,
        hazard_risk_score=h.risk_score if h else None,
        recommendation_type=rec.recommendation_type,
        title=rec.title,
        rationale=rec.rationale,
        confidence=rec.confidence,
        priority=rec.priority,
        recommended_volunteer_id=rec.recommended_volunteer_id,
        recommended_volunteer_name=rec.recommended_volunteer.name if rec.recommended_volunteer else None,
        recommended_ngo_id=rec.recommended_ngo_id,
        recommended_ngo_name=rec.recommended_ngo.name if rec.recommended_ngo else None,
        duplicate_of_hazard_id=rec.duplicate_of_hazard_id,
        suggested_severity=rec.suggested_severity,
        suggested_repair_status=rec.suggested_repair_status,
        prepared_payload=rec.prepared_payload,
        rules_applied=rec.rules_applied,
        requires_human_approval=rec.requires_human_approval,
        status=rec.status,
        decided_by=rec.decided_by,
        decided_by_name=rec.decider.name if rec.decider else None,
        decision_notes=rec.decision_notes,
        decided_at=rec.decided_at,
        is_overdue_flag=rec.is_overdue_flag,
        sla_hours=rec.sla_hours,
        age_hours=rec.age_hours,
        created_at=rec.created_at,
    )


def serialize_run(run: AgentRun) -> AgentRunOut:
    return AgentRunOut(
        id=run.id,
        hazard_id=run.hazard_id,
        trigger_type=run.trigger_type,
        status=run.status,
        final_action_recommended=run.final_action_recommended,
        decision_summary=run.decision_summary,
        rules_triggered=run.rules_triggered,
        context_snapshot=run.context_snapshot,
        started_at=run.started_at,
        completed_at=run.completed_at,
        activities=[AgentActivityLogOut.model_validate(a) for a in (run.activities or [])],
        recommendations=[serialize_recommendation(r) for r in (run.recommendations or [])],
    )


def build_hazard_agent_summary(db: Session, hazard_id: int) -> Optional[AgentHazardSummaryOut]:
    return build_hazard_agent_summaries_map(db, [hazard_id]).get(hazard_id)


def build_hazard_agent_summaries_map(
    db: Session, hazard_ids: List[int]
) -> Dict[int, AgentHazardSummaryOut]:
    if not hazard_ids:
        return {}

    runs = (
        db.query(AgentRun)
        .options(
            joinedload(AgentRun.activities),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_volunteer),
        )
        .filter(AgentRun.hazard_id.in_(hazard_ids))
        .order_by(AgentRun.started_at.desc(), AgentRun.id.desc())
        .all()
    )

    latest_run_by_hazard: Dict[int, AgentRun] = {}
    for r in runs:
        if r.hazard_id is not None and r.hazard_id not in latest_run_by_hazard:
            latest_run_by_hazard[r.hazard_id] = r

    pending_recs = (
        db.query(AgentRecommendation)
        .options(joinedload(AgentRecommendation.recommended_volunteer))
        .filter(
            AgentRecommendation.hazard_id.in_(hazard_ids),
            AgentRecommendation.status == AgentRecommendationStatus.PENDING_APPROVAL.value,
        )
        .order_by(AgentRecommendation.created_at.desc(), AgentRecommendation.id.desc())
        .all()
    )
    pending_by_hazard: Dict[int, AgentRecommendation] = {}
    for rec in pending_recs:
        if rec.hazard_id not in pending_by_hazard:
            pending_by_hazard[rec.hazard_id] = rec

    summaries: Dict[int, AgentHazardSummaryOut] = {}
    for hid, latest_run in latest_run_by_hazard.items():
        pending_rec = pending_by_hazard.get(hid)
        rec_for_vol = pending_rec or (latest_run.recommendations[0] if latest_run.recommendations else None)
        summaries[hid] = AgentHazardSummaryOut(
            latest_run_id=latest_run.id,
            run_status=latest_run.status,
            final_action_recommended=latest_run.final_action_recommended,
            decision_summary=latest_run.decision_summary,
            pending_recommendation_id=pending_rec.id if pending_rec else None,
            pending_recommendation_type=pending_rec.recommendation_type if pending_rec else None,
            recommended_volunteer_name=(
                rec_for_vol.recommended_volunteer.name
                if rec_for_vol and rec_for_vol.recommended_volunteer
                else None
            ),
            is_overdue_flag=bool(pending_rec.is_overdue_flag) if pending_rec else False,
            stages=[AgentActivityLogOut.model_validate(a) for a in (latest_run.activities or [])],
        )
    return summaries


@router.get("/tools", response_model=List[AgentToolDefinitionOut])
def list_registered_tools():
    return [AgentToolDefinitionOut(**t) for t in hazard_agent.registry.list_definitions()]


@router.get("/overview", response_model=AgentOverviewOut)
def get_agent_overview(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    total_runs = db.query(AgentRun).count()
    total_tool_calls = db.query(AgentActivityLog).filter(AgentActivityLog.tool_name.isnot(None)).count()

    pending_recs = (
        db.query(AgentRecommendation)
        .options(
            joinedload(AgentRecommendation.hazard),
            joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRecommendation.decider),
        )
        .filter(AgentRecommendation.status == AgentRecommendationStatus.PENDING_APPROVAL.value)
        .order_by(
            AgentRecommendation.is_overdue_flag.desc(),
            AgentRecommendation.created_at.desc(),
        )
        .all()
    )

    approved_count = (
        db.query(AgentRecommendation)
        .filter(
            AgentRecommendation.status.in_(
                [
                    AgentRecommendationStatus.APPROVED.value,
                    AgentRecommendationStatus.MODIFIED_APPROVED.value,
                ]
            )
        )
        .count()
    )
    rejected_count = (
        db.query(AgentRecommendation)
        .filter(AgentRecommendation.status == AgentRecommendationStatus.REJECTED.value)
        .count()
    )

    duplicate_alerts = sum(
        1 for r in pending_recs if r.recommendation_type == "MARK_DUPLICATE"
    )

    # Real-time SLA evaluation across active hazards
    rec_by_hazard = {r.hazard_id: r for r in pending_recs}
    active_hazards = db.query(HazardReport).all()
    overdue_hazards: List[OverdueHazardOut] = []
    for h in active_hazards:
        breach = evaluate_hazard_sla(h)
        if breach:
            linked_rec = rec_by_hazard.get(h.id)
            overdue_hazards.append(
                OverdueHazardOut(
                    **breach,
                    recommendation_id=linked_rec.id if linked_rec else None,
                )
            )
    overdue_hazards.sort(key=lambda item: item.hours_overdue, reverse=True)

    recent_runs = (
        db.query(AgentRun)
        .options(
            joinedload(AgentRun.activities),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.hazard),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.decider),
        )
        .order_by(AgentRun.started_at.desc(), AgentRun.id.desc())
        .limit(12)
        .all()
    )

    recent_activities = (
        db.query(AgentActivityLog)
        .order_by(AgentActivityLog.created_at.desc(), AgentActivityLog.id.desc())
        .limit(30)
        .all()
    )

    return AgentOverviewOut(
        total_runs=total_runs,
        total_tool_calls=total_tool_calls,
        pending_approvals_count=len(pending_recs),
        overdue_count=len(overdue_hazards),
        duplicate_alerts_count=duplicate_alerts,
        approved_actions_count=approved_count,
        rejected_actions_count=rejected_count,
        pending_recommendations=[serialize_recommendation(r) for r in pending_recs],
        overdue_hazards=overdue_hazards,
        recent_runs=[serialize_run(r) for r in recent_runs],
        recent_activities=[AgentActivityLogOut.model_validate(a) for a in recent_activities],
        registered_tools=[AgentToolDefinitionOut(**t) for t in hazard_agent.registry.list_definitions()],
    )


@router.get("/hazards/{hazard_id}", response_model=AgentHazardDetailOut)
def get_hazard_agent_trace(hazard_id: int, db: Session = Depends(get_db)):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    runs = (
        db.query(AgentRun)
        .options(
            joinedload(AgentRun.activities),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.hazard),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.decider),
        )
        .filter(AgentRun.hazard_id == hazard_id)
        .order_by(AgentRun.started_at.desc(), AgentRun.id.desc())
        .all()
    )

    recs = (
        db.query(AgentRecommendation)
        .options(
            joinedload(AgentRecommendation.hazard),
            joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRecommendation.decider),
        )
        .filter(AgentRecommendation.hazard_id == hazard_id)
        .order_by(AgentRecommendation.created_at.desc(), AgentRecommendation.id.desc())
        .all()
    )

    serialized_runs = [serialize_run(r) for r in runs]
    serialized_recs = [serialize_recommendation(r) for r in recs]
    pending = next(
        (r for r in serialized_recs if r.status == AgentRecommendationStatus.PENDING_APPROVAL.value),
        None,
    )

    return AgentHazardDetailOut(
        hazard_id=hazard_id,
        latest_run=serialized_runs[0] if serialized_runs else None,
        runs=serialized_runs,
        pending_recommendation=pending,
        recommendation_history=serialized_recs,
    )


@router.post("/hazards/{hazard_id}/triage", response_model=AgentRunOut)
def run_hazard_triage(
    hazard_id: int,
    payload: Optional[AgentTriageRequest] = None,
    current_user: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    hazard = db.query(HazardReport).filter(HazardReport.id == hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    req = payload or AgentTriageRequest()
    run = hazard_agent.triage_hazard(
        db=db,
        hazard=hazard,
        trigger_type=AgentTriggerType.MANUAL_TRIAGE,
        force_vision=req.force_vision,
        include_live_osm=req.include_live_osm,
    )
    db.commit()

    hydrated = (
        db.query(AgentRun)
        .options(
            joinedload(AgentRun.activities),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.hazard),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRun.recommendations).joinedload(AgentRecommendation.decider),
        )
        .filter(AgentRun.id == run.id)
        .first()
    )
    return serialize_run(hydrated)


@router.post("/monitor")
def trigger_overdue_monitor(
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    return hazard_agent.run_overdue_monitor_sweep(db)


@router.get("/recommendations", response_model=List[AgentRecommendationOut])
def list_recommendations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    only_overdue: bool = Query(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    query = db.query(AgentRecommendation).options(
        joinedload(AgentRecommendation.hazard),
        joinedload(AgentRecommendation.recommended_volunteer),
        joinedload(AgentRecommendation.recommended_ngo),
        joinedload(AgentRecommendation.decider),
    )
    if status_filter:
        query = query.filter(AgentRecommendation.status == status_filter)
    if only_overdue:
        query = query.filter(AgentRecommendation.is_overdue_flag.is_(True))

    recs = query.order_by(
        AgentRecommendation.is_overdue_flag.desc(),
        AgentRecommendation.created_at.desc(),
    ).all()
    return [serialize_recommendation(r) for r in recs]


@router.post("/recommendations/{rec_id}/decide", response_model=AgentRecommendationOut)
def decide_agent_recommendation(
    rec_id: int,
    payload: AgentDecisionRequest,
    current_user: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    rec = hazard_agent.decide_recommendation(
        db=db,
        rec_id=rec_id,
        actor=current_user,
        decision=payload.decision,
        volunteer_id=payload.volunteer_id,
        severity=payload.severity,
        notes=payload.notes,
    )
    hydrated = (
        db.query(AgentRecommendation)
        .options(
            joinedload(AgentRecommendation.hazard),
            joinedload(AgentRecommendation.recommended_volunteer),
            joinedload(AgentRecommendation.recommended_ngo),
            joinedload(AgentRecommendation.decider),
        )
        .filter(AgentRecommendation.id == rec.id)
        .first()
    )
    return serialize_recommendation(hydrated)


@router.get("/activity-logs", response_model=List[AgentActivityLogOut])
def list_activity_logs(
    hazard_id: Optional[int] = None,
    stage: Optional[str] = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.VOLUNTEER, UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    query = db.query(AgentActivityLog)
    if hazard_id is not None:
        query = query.filter(AgentActivityLog.hazard_id == hazard_id)
    if stage:
        query = query.filter(AgentActivityLog.stage == stage)
    rows = (
        query.order_by(AgentActivityLog.created_at.desc(), AgentActivityLog.id.desc())
        .limit(limit)
        .all()
    )
    return [AgentActivityLogOut.model_validate(r) for r in rows]
