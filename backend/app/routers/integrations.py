from typing import Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import (
    AgentTriggerType,
    DataSourceType,
    HazardReport,
    RepairEvidence,
    RepairStatus,
    User,
    UserRole,
    VerificationStatus,
)
from ..schemas import PartnerRepairCallbackIn, WebhookReportIn
from ..security import get_current_user_optional
from ..services.anti_spoof import check_osrm_road_snap
from ..services.hazard_agent import hazard_agent
from ..services.notifications import create_ngo_notification
from ..services.risk_engine import score_hazard_model

router = APIRouter(prefix="/integrations", tags=["Bot, Dashcam & Anti-Spoof Integrations"])
settings = get_settings()


@router.get("/road-snap")
async def road_snap_check(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
):
    return await check_osrm_road_snap(lat, lng)


@router.post("/webhook/report", status_code=status.HTTP_201_CREATED)
async def ingest_external_webhook_report(
    payload: WebhookReportIn,
    db: Session = Depends(get_db),
    x_webhook_secret: Optional[str] = Header(default=None),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """
    Ingest road hazard reports from Telegram/WhatsApp bots or Dashcam edge clients.
    Requires either a valid X-Webhook-Secret header (when configured) or an authenticated
    ADMIN / NGO_COORDINATOR user for dashboard testing.
    """
    configured_secret = settings.webhook_secret.strip()
    valid_secret = bool(configured_secret and x_webhook_secret == configured_secret)
    valid_staff = bool(
        current_user and current_user.role in {UserRole.ADMIN, UserRole.NGO_COORDINATOR}
    )

    if configured_secret and not (valid_secret or valid_staff):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-Webhook-Secret or insufficient role permissions.",
        )
    if not configured_secret and not valid_staff:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticate as Admin/NGO or configure WEBHOOK_SECRET to use external webhooks.",
        )

    snap = await check_osrm_road_snap(payload.latitude, payload.longitude)
    notes = f"Ingested via {payload.channel} ({payload.sender_handle})."
    if snap.get("checked") and not snap.get("on_road"):
        notes += f" [Anti-Spoof Audit]: Pin is {snap.get('snap_distance_m')}m off nearest road."

    hazard = HazardReport(
        reporter_id=current_user.id if current_user else None,
        hazard_type=payload.hazard_type,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_name=payload.location_name.strip()
        or snap.get("road_name")
        or f"{payload.channel} Pin ({payload.latitude:.4f}, {payload.longitude:.4f})",
        area_name=payload.area_name.strip() or "Bengaluru",
        description=payload.message_text.strip() or f"Automated {payload.channel} road hazard submission.",
        notes=notes,
        severity=payload.severity,
        verification_status=VerificationStatus.NEW_REPORT,
        repair_status=RepairStatus.NEW_REPORT,
        image_url=payload.image_url,
        data_source=DataSourceType.USER_REPORT,
        is_demo=False,
        road_exposure_weight=1.15 if payload.channel == "DASHCAM" else 1.0,
        report_count=1,
    )
    db.add(hazard)
    db.flush()
    hazard.risk_score = score_hazard_model(hazard)["score"]
    run = hazard_agent.triage_hazard(
        db=db, hazard=hazard, trigger_type=AgentTriggerType.NEW_REPORT_INTAKE
    )
    create_ngo_notification(
        db,
        event_type="NEW_HAZARD_REPORT",
        title=f"Webhook Hazard Ingested (#{hazard.id})",
        message=(
            f"{payload.channel} ({payload.sender_handle}) submitted {hazard.hazard_type.value} "
            f"at {hazard.location_name}."
        ),
        hazard_id=hazard.id,
        actor_user_id=current_user.id if current_user else None,
        actor_name=payload.sender_handle or payload.channel,
        actor_role=payload.channel,
    )
    db.commit()
    db.refresh(hazard)

    return {
        "status": "ingested",
        "channel": payload.channel,
        "hazard_id": hazard.id,
        "risk_score": hazard.risk_score,
        "road_snap": snap,
        "agent_run_id": run.id,
        "agent_recommendation": run.final_action_recommended,
    }


@router.post("/webhook/partner-resolved")
def ingest_partner_repair_callback(
    payload: PartnerRepairCallbackIn,
    db: Session = Depends(get_db),
    x_webhook_secret: Optional[str] = Header(default=None),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """
    Two-way callback webhook for external Partner NGOs / Civic Agencies to notify
    Aegis when a road defect has been repaired, queueing it for Admin final confirmation.
    """
    configured_secret = settings.webhook_secret.strip()
    valid_secret = bool(configured_secret and x_webhook_secret == configured_secret)
    valid_staff = bool(
        current_user and current_user.role in {UserRole.ADMIN, UserRole.NGO_COORDINATOR}
    )

    if configured_secret and not (valid_secret or valid_staff):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid X-Webhook-Secret or insufficient role permissions.",
        )
    if not configured_secret and not valid_staff:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticate as Admin/NGO or configure WEBHOOK_SECRET to use partner callbacks.",
        )

    hazard = db.query(HazardReport).filter(HazardReport.id == payload.hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    ref_note = f" [{payload.external_ticket_ref}]" if payload.external_ticket_ref else ""
    evidence = RepairEvidence(
        hazard_id=hazard.id,
        submitted_by=current_user.id if current_user else None,
        image_url=payload.after_image_url,
        notes=f"Partner ({payload.partner_name}){ref_note}: {payload.repair_notes.strip()}",
    )
    db.add(evidence)

    hazard.verification_status = VerificationStatus.VERIFIED
    hazard.repair_status = RepairStatus.REPAIR_EVIDENCE_SUBMITTED
    hazard.notes = f"{hazard.notes}\n[Partner Fix Reported by {payload.partner_name}]: {payload.repair_notes.strip()}".strip()
    hazard.risk_score = score_hazard_model(hazard)["score"]

    db.flush()
    run = hazard_agent.review_repair_evidence(db=db, hazard=hazard)
    create_ngo_notification(
        db,
        event_type="PARTNER_REPAIR_CALLBACK",
        title=f"Partner Reported Road Fixed (#{hazard.id})",
        message=(
            f"{payload.partner_name} reported repair complete on {hazard.location_name}. "
            "Confirm in Admin / NGO Ops to remove the warning from the map."
        ),
        hazard_id=hazard.id,
        actor_user_id=current_user.id if current_user else None,
        actor_name=payload.partner_name,
        actor_role="PARTNER_NGO",
    )
    db.commit()
    db.refresh(hazard)

    return {
        "status": "awaiting_admin_confirmation",
        "hazard_id": hazard.id,
        "repair_status": hazard.repair_status.value,
        "agent_run_id": run.id,
    }
