from collections import Counter
from typing import List, Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from ..config import get_settings
from ..database import get_db
from ..models import (
    HazardCategory,
    HazardReport,
    NGONotification,
    PartnerDispatch,
    PartnerOrganization,
    RepairStatus,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from ..schemas import (
    NGOAnalyticsOut,
    NGONotificationFeedOut,
    NGONotificationOut,
    PartnerDispatchCreate,
    PartnerDispatchOut,
    PartnerOrganizationCreate,
    PartnerOrganizationOut,
    PartnerOrganizationUpdate,
    UserOut,
    VolunteerAssignmentOut,
)
from ..security import require_roles
from ..seed import ensure_demo_notifications, ensure_partner_templates

router = APIRouter(prefix="/ngo", tags=["NGO & Volunteer Operations"])
settings = get_settings()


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


@router.get("/notifications", response_model=NGONotificationFeedOut)
def list_ngo_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    if settings.demo_mode and db.query(NGONotification).count() == 0:
        ensure_demo_notifications(db)
    unread_count = db.query(NGONotification).filter(NGONotification.is_read.is_(False)).count()
    query = db.query(NGONotification)
    if unread_only:
        query = query.filter(NGONotification.is_read.is_(False))
    rows = query.order_by(NGONotification.created_at.desc(), NGONotification.id.desc()).limit(limit).all()
    return NGONotificationFeedOut(
        unread_count=unread_count,
        notifications=[NGONotificationOut.model_validate(r) for r in rows],
    )


@router.post("/notifications/{notification_id}/read", response_model=NGONotificationOut)
def mark_ngo_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    notif = db.query(NGONotification).filter(NGONotification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return NGONotificationOut.model_validate(notif)


@router.post("/notifications/read-all")
def mark_all_ngo_notifications_read(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    updated = (
        db.query(NGONotification)
        .filter(NGONotification.is_read.is_(False))
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"marked_read": updated}


def _serialize_dispatch(d: PartnerDispatch) -> PartnerDispatchOut:
    return PartnerDispatchOut(
        id=d.id,
        partner_id=d.partner_id,
        partner_name=d.partner.name if d.partner else f"Partner #{d.partner_id}",
        partner_type=d.partner.org_type if d.partner else "NGO",
        hazard_id=d.hazard_id,
        hazard_location=d.hazard.location_name if d.hazard else f"Hazard #{d.hazard_id}",
        hazard_area=d.hazard.area_name if d.hazard else "Bengaluru",
        external_ticket_ref=d.external_ticket_ref,
        delivery_status=d.delivery_status,
        http_status=d.http_status,
        notes=d.notes,
        created_at=d.created_at,
    )


@router.get("/partners", response_model=List[PartnerOrganizationOut])
def list_partner_organizations(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    if settings.demo_mode and db.query(PartnerOrganization).count() == 0:
        ensure_partner_templates(db)
    return (
        db.query(PartnerOrganization)
        .order_by(PartnerOrganization.is_template.asc(), PartnerOrganization.id.asc())
        .all()
    )


@router.post("/partners", response_model=PartnerOrganizationOut, status_code=status.HTTP_201_CREATED)
def create_partner_organization(
    payload: PartnerOrganizationCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    partner = PartnerOrganization(
        name=payload.name.strip(),
        org_type=payload.org_type,
        focus_area=payload.focus_area.strip(),
        city=payload.city.strip() or "Bengaluru",
        integration_protocol=payload.integration_protocol,
        webhook_url=payload.webhook_url,
        open311_service_code=payload.open311_service_code.strip() or "ROAD_HAZARD",
        contact_email=payload.contact_email.strip() if payload.contact_email else None,
        notes=payload.notes.strip(),
        is_template=False,
        is_active=True,
    )
    db.add(partner)
    db.commit()
    db.refresh(partner)
    return partner


@router.patch("/partners/{partner_id}", response_model=PartnerOrganizationOut)
def update_partner_organization(
    partner_id: int,
    payload: PartnerOrganizationUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    partner = db.query(PartnerOrganization).filter(PartnerOrganization.id == partner_id).first()
    if not partner:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Partner organization not found.")

    if "webhook_url" in payload.model_fields_set:
        partner.webhook_url = payload.webhook_url
        if payload.webhook_url:
            partner.is_template = False
    if payload.is_active is not None:
        partner.is_active = payload.is_active
    if payload.notes is not None:
        partner.notes = payload.notes.strip()

    db.commit()
    db.refresh(partner)
    return partner


@router.delete("/partners/{partner_id}")
def delete_partner_organization(
    partner_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    partner = db.query(PartnerOrganization).filter(PartnerOrganization.id == partner_id).first()
    if not partner:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Partner organization not found.")
    db.delete(partner)
    db.commit()
    return {"deleted": True, "partner_id": partner_id}


@router.get("/partners/dispatches", response_model=List[PartnerDispatchOut])
def list_partner_dispatches(
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    rows = (
        db.query(PartnerDispatch)
        .options(joinedload(PartnerDispatch.partner), joinedload(PartnerDispatch.hazard))
        .order_by(PartnerDispatch.created_at.desc())
        .limit(limit)
        .all()
    )
    return [_serialize_dispatch(r) for r in rows]


@router.post("/partners/dispatch", response_model=PartnerDispatchOut, status_code=status.HTTP_201_CREATED)
async def dispatch_hazard_to_partner(
    payload: PartnerDispatchCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.NGO_COORDINATOR, UserRole.ADMIN)),
):
    """
    Escalate a hazard report to a configured external Partner NGO, Civic Agency,
    or Corporate CSR sponsor via Open311-compatible JSON webhook or audit log dry-run.
    """
    partner = db.query(PartnerOrganization).filter(PartnerOrganization.id == payload.partner_id).first()
    if not partner or not partner.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active partner organization not found.",
        )

    hazard = db.query(HazardReport).filter(HazardReport.id == payload.hazard_id).first()
    if not hazard:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hazard report not found.")

    prefix = "CSR" if partner.org_type.value == "CORPORATE_CSR" else "NGO"
    ticket_ref = f"AEGIS-{prefix}-{hazard.id:04d}-{partner.id}"
    summary_text = (
        f"[{ticket_ref}] Aegis Hazard Escalation -> {partner.name} ({partner.org_type.value})\n"
        f"Category: {hazard.hazard_type.value} | Severity: {hazard.severity.value} | "
        f"Risk Score: {hazard.risk_score:.1f}/100\n"
        f"Location: {hazard.location_name} ({hazard.area_name}) "
        f"[{hazard.latitude:.5f}, {hazard.longitude:.5f}]\n"
        f"Status: {hazard.repair_status.value} | Verification: {hazard.verification_status.value}\n"
        f"OSM Map: https://www.openstreetmap.org/?mlat={hazard.latitude:.6f}&mlon={hazard.longitude:.6f}#map=18/{hazard.latitude:.6f}/{hazard.longitude:.6f}"
    )
    if payload.notes.strip():
        summary_text += f"\nCoordinator Note: {payload.notes.strip()}"

    outbound_payload = {
        "aegis_event": "hazard.escalated",
        "external_ticket_ref": ticket_ref,
        "text": summary_text,
        "content": summary_text,
        "open311": {
            "service_request_id": ticket_ref,
            "service_code": partner.open311_service_code,
            "service_name": hazard.hazard_type.value,
            "status": "closed" if hazard.repair_status == RepairStatus.RESOLVED else "open",
            "description": hazard.description or hazard.location_name,
            "lat": hazard.latitude,
            "long": hazard.longitude,
            "address_string": f"{hazard.location_name}, {hazard.area_name}",
            "requested_datetime": hazard.created_at.isoformat() if hazard.created_at else None,
        },
        "aegis_meta": {
            "hazard_id": hazard.id,
            "risk_score": hazard.risk_score,
            "severity": hazard.severity.value,
            "verification_status": hazard.verification_status.value,
            "repair_status": hazard.repair_status.value,
            "report_count": hazard.report_count,
            "is_demo": hazard.is_demo,
            "partner_id": partner.id,
            "partner_name": partner.name,
            "partner_type": partner.org_type.value,
            "dispatched_by": current_user.name,
        },
    }

    delivery_status = "LOGGED_DRY_RUN"
    http_status: Optional[int] = None
    dispatch_notes = payload.notes.strip()

    if partner.webhook_url:
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                resp = await client.post(
                    partner.webhook_url,
                    json=outbound_payload,
                    headers={"X-Aegis-Event": "hazard.escalated"},
                )
            http_status = resp.status_code
            if 200 <= resp.status_code < 300:
                delivery_status = "DELIVERED_WEBHOOK"
            else:
                delivery_status = "WEBHOOK_FAILED"
                dispatch_notes = (
                    f"{dispatch_notes} | Endpoint returned HTTP {resp.status_code}".strip(" |")
                )
        except Exception as exc:
            delivery_status = "WEBHOOK_FAILED"
            dispatch_notes = f"{dispatch_notes} | Webhook error: {str(exc)[:140]}".strip(" |")

    record = PartnerDispatch(
        partner_id=partner.id,
        hazard_id=hazard.id,
        dispatched_by=current_user.id,
        external_ticket_ref=ticket_ref,
        delivery_status=delivery_status,
        http_status=http_status,
        notes=dispatch_notes or "Escalated via Aegis NGO & CSR Partner Bridge.",
        payload_snapshot=outbound_payload,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    record.partner = partner
    record.hazard = hazard
    return _serialize_dispatch(record)


@router.get("/open311/requests.json")
def open311_georeport_feed(
    verified_only: bool = Query(default=False),
    include_traffic_calming: bool = Query(default=False),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """
    Standard Open311 GeoReport v2 read-only feed so external big NGOs, civic portals,
    and CSR partners can ingest verified Aegis hazards without custom adapters.
    """
    query = db.query(HazardReport).filter(
        HazardReport.repair_status.notin_([RepairStatus.REJECTED, RepairStatus.DUPLICATE])
    )
    if not include_traffic_calming:
        query = query.filter(HazardReport.hazard_type != HazardCategory.SPEED_BREAKER)
    if verified_only:
        query = query.filter(HazardReport.verification_status == VerificationStatus.VERIFIED)
    hazards = query.order_by(HazardReport.risk_score.desc(), HazardReport.created_at.desc()).limit(limit).all()

    return [
        {
            "service_request_id": f"AEGIS-{h.id}",
            "status": "closed" if h.repair_status == RepairStatus.RESOLVED else "open",
            "status_notes": h.repair_status.value,
            "service_name": h.hazard_type.value,
            "service_code": f"AEGIS_{h.hazard_type.value}",
            "description": h.description or h.location_name,
            "agency_responsible": "Aegis Civic Triage Network",
            "requested_datetime": h.created_at.isoformat() if h.created_at else None,
            "updated_datetime": h.updated_at.isoformat() if h.updated_at else None,
            "address": f"{h.location_name}, {h.area_name}",
            "lat": h.latitude,
            "long": h.longitude,
            "media_url": h.image_url,
            "aegis_risk_score": h.risk_score,
            "aegis_severity": h.severity.value,
            "aegis_verified": h.verification_status == VerificationStatus.VERIFIED,
            "is_demo": h.is_demo,
        }
        for h in hazards
    ]


@router.get("/partner-feed.geojson")
def partner_geojson_feed(
    verified_only: bool = Query(default=False),
    include_traffic_calming: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    """
    RFC 7946 GeoJSON feed for external NGO GIS teams, road-safety auditors, and CSR sponsors.
    """
    query = db.query(HazardReport).filter(
        HazardReport.repair_status.notin_([RepairStatus.REJECTED, RepairStatus.DUPLICATE])
    )
    if not include_traffic_calming:
        query = query.filter(HazardReport.hazard_type != HazardCategory.SPEED_BREAKER)
    if verified_only:
        query = query.filter(HazardReport.verification_status == VerificationStatus.VERIFIED)
    hazards = query.order_by(HazardReport.risk_score.desc()).limit(limit).all()

    return {
        "type": "FeatureCollection",
        "metadata": {
            "source": "Aegis Road Intelligence",
            "schema": "RFC7946-GeoJSON",
            "count": len(hazards),
        },
        "features": [
            {
                "type": "Feature",
                "id": h.id,
                "geometry": {
                    "type": "Point",
                    "coordinates": [h.longitude, h.latitude],
                },
                "properties": {
                    "ticket_id": f"AEGIS-{h.id}",
                    "hazard_type": h.hazard_type.value,
                    "severity": h.severity.value,
                    "risk_score": h.risk_score,
                    "location_name": h.location_name,
                    "area_name": h.area_name,
                    "verification_status": h.verification_status.value,
                    "repair_status": h.repair_status.value,
                    "report_count": h.report_count,
                    "is_demo": h.is_demo,
                    "updated_at": h.updated_at.isoformat() if h.updated_at else None,
                },
            }
            for h in hazards
        ],
    }
