"""
Bengaluru Demo Dataset Seeder for Aegis.

All demo records are explicitly flagged with `is_demo=True` and clearly
distinguished from live commuter/OSM/verified data in the UI and API.
"""

from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from .models import (
    AccidentZone,
    AgentRun,
    AgentTriggerType,
    AssignmentStatus,
    DataSourceType,
    HazardCategory,
    HazardConfirmation,
    HazardReport,
    NGONotification,
    PartnerOrganization,
    PartnerOrgType,
    RepairEvidence,
    RepairStatus,
    RoadSegment,
    SeverityLevel,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from .security import hash_password
from .services.hazard_agent import hazard_agent
from .services.risk_engine import score_hazard_model, score_road_segment


def seed_demo_data(db: Session, force: bool = False) -> dict:
    if not force and db.query(User).count() > 0:
        return {"seeded": False, "reason": "Database already populated"}

    now = datetime.now(timezone.utc)

    # 1. Seed Users (one per role for 1-click hackathon demo + normal auth)
    demo_users_spec = [
        ("Aarav Commuter", "commuter@aegis.demo", "Aegis@123", UserRole.COMMUTER, "Bengaluru"),
        ("Vikram Volunteer", "volunteer@aegis.demo", "Aegis@123", UserRole.VOLUNTEER, "Bengaluru"),
        ("Meera NGO Lead", "ngo@aegis.demo", "Aegis@123", UserRole.NGO_COORDINATOR, "Bengaluru"),
        ("Rohan Admin", "admin@aegis.demo", "Aegis@123", UserRole.ADMIN, "Bengaluru"),
        ("Priya Volunteer", "priya.vol@aegis.demo", "Aegis@123", UserRole.VOLUNTEER, "Bengaluru"),
    ]

    users_by_email = {}
    for name, email, pwd, role, city in demo_users_spec:
        existing = db.query(User).filter(User.email == email).first()
        if not existing:
            existing = User(
                name=name,
                email=email,
                hashed_password=hash_password(pwd),
                role=role,
                city=city,
            )
            db.add(existing)
            db.flush()
        users_by_email[email] = existing

    commuter = users_by_email["commuter@aegis.demo"]
    volunteer = users_by_email["volunteer@aegis.demo"]
    volunteer2 = users_by_email["priya.vol@aegis.demo"]
    ngo = users_by_email["ngo@aegis.demo"]

    if db.query(HazardReport).count() > 0 and not force:
        db.commit()
        return {"seeded": False, "reason": "Hazards already exist"}

    # 2. Seed Illustrative Bengaluru Hazards (along Silk Board -> Koramangala -> Indiranagar -> MG Road -> Hebbal)
    hazards_spec = [
        {
            "hazard_type": HazardCategory.POTHOLE,
            "lat": 12.9352,
            "lng": 77.6245,
            "location_name": "80 Feet Road, Koramangala 4th Block",
            "area_name": "Koramangala",
            "description": "Deep crater-like pothole near Sony World signal affecting left two-wheeler lane.",
            "severity": SeverityLevel.CRITICAL,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.VERIFIED,
            "report_count": 6,
            "exposure": 1.4,
            "age_hours": 14,
            "conf": 0.89,
        },
        {
            "hazard_type": HazardCategory.WATERLOGGING,
            "lat": 12.9177,
            "lng": 77.6238,
            "location_name": "Silk Board Junction Service Road",
            "area_name": "Silk Board",
            "description": "Chronic rainwater stagnation hiding uneven tarmac beside bus bay.",
            "severity": SeverityLevel.HIGH,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.INSPECTION_ASSIGNED,
            "report_count": 5,
            "exposure": 1.5,
            "age_hours": 22,
            "conf": 0.81,
        },
        {
            "hazard_type": HazardCategory.SPEED_BREAKER,
            "lat": 12.9719,
            "lng": 77.6412,
            "location_name": "100 Feet Road, Indiranagar (near CMH)",
            "area_name": "Indiranagar",
            "description": "Unpainted speed breaker with faded reflective strips; hard to spot after dusk.",
            "severity": SeverityLevel.MEDIUM,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.VERIFIED,
            "report_count": 4,
            "exposure": 1.3,
            "age_hours": 36,
            "conf": None,
        },
        {
            "hazard_type": HazardCategory.DAMAGED_ROAD,
            "lat": 12.9756,
            "lng": 77.6066,
            "location_name": "MG Road – Brigade Junction Approach",
            "area_name": "MG Road",
            "description": "Milled asphalt edge and longitudinal cracks causing two-wheeler wheel wobble.",
            "severity": SeverityLevel.HIGH,
            "verification": VerificationStatus.PENDING_VERIFICATION,
            "repair": RepairStatus.PENDING_VERIFICATION,
            "report_count": 2,
            "exposure": 1.35,
            "age_hours": 8,
            "conf": 0.74,
        },
        {
            "hazard_type": HazardCategory.POTHOLE,
            "lat": 12.9592,
            "lng": 77.6480,
            "location_name": "Domlur Flyover Ramp",
            "area_name": "Domlur",
            "description": "Cluster of three medium potholes on downward ramp curve.",
            "severity": SeverityLevel.HIGH,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.REPAIR_IN_PROGRESS,
            "report_count": 4,
            "exposure": 1.3,
            "age_hours": 48,
            "conf": 0.85,
        },
        {
            "hazard_type": HazardCategory.BROKEN_SURFACE,
            "lat": 12.9279,
            "lng": 77.6271,
            "location_name": "Intermediate Ring Road, Ejipura",
            "area_name": "Ejipura",
            "description": "Loose gravel and broken concrete slab edge near metro pillar.",
            "severity": SeverityLevel.MEDIUM,
            "verification": VerificationStatus.AI_ANALYSED,
            "repair": RepairStatus.AI_ANALYSED,
            "report_count": 2,
            "exposure": 1.25,
            "age_hours": 5,
            "conf": 0.67,
        },
        {
            "hazard_type": HazardCategory.POTHOLE,
            "lat": 12.9507,
            "lng": 77.5848,
            "location_name": "Lalbagh Main Road Gate 2",
            "area_name": "Lalbagh",
            "description": "Utility trench poorly patched; sunken 4 inches below road grade.",
            "severity": SeverityLevel.MEDIUM,
            "verification": VerificationStatus.PENDING_VERIFICATION,
            "repair": RepairStatus.PENDING_VERIFICATION,
            "report_count": 1,
            "exposure": 1.1,
            "age_hours": 54,
            "conf": 0.62,
        },
        {
            "hazard_type": HazardCategory.SPEED_BREAKER,
            "lat": 12.9665,
            "lng": 77.5872,
            "location_name": "Cubbon Park – Kasturba Road Cross",
            "area_name": "Cubbon Park",
            "description": "Steep unmarked speed hump outside pedestrian crossing.",
            "severity": SeverityLevel.LOW,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.VERIFIED,
            "report_count": 3,
            "exposure": 1.15,
            "age_hours": 96,
            "conf": None,
        },
        {
            "hazard_type": HazardCategory.POTHOLE,
            "lat": 12.9784,
            "lng": 77.6408,
            "location_name": "Swami Vivekananda Road Metro Stretch",
            "area_name": "Indiranagar",
            "description": "Previously hazardous pothole filled with cold-mix asphalt by volunteer crew.",
            "severity": SeverityLevel.HIGH,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.RESOLVED,
            "report_count": 5,
            "exposure": 1.2,
            "age_hours": 120,
            "conf": 0.91,
        },
        {
            "hazard_type": HazardCategory.WATERLOGGING,
            "lat": 12.9982,
            "lng": 77.5921,
            "location_name": "Mekhri Circle Underpass",
            "area_name": "Mekhri Circle",
            "description": "Drainage choke causes pooling across left lane during showers.",
            "severity": SeverityLevel.HIGH,
            "verification": VerificationStatus.VERIFIED,
            "repair": RepairStatus.REPAIR_EVIDENCE_SUBMITTED,
            "report_count": 3,
            "exposure": 1.4,
            "age_hours": 30,
            "conf": 0.78,
        },
    ]

    created_hazards = []
    for spec in hazards_spec:
        created_ts = now - timedelta(hours=spec["age_hours"])
        h = HazardReport(
            reporter_id=commuter.id,
            hazard_type=spec["hazard_type"],
            latitude=spec["lat"],
            longitude=spec["lng"],
            location_name=spec["location_name"],
            area_name=spec["area_name"],
            description=spec["description"],
            notes="DEMO SEED DATA — Illustrative hazard for Bengaluru demonstration.",
            severity=spec["severity"],
            confidence_score=spec["conf"],
            ai_is_simulated=True if spec["conf"] else False,
            verification_status=spec["verification"],
            repair_status=spec["repair"],
            data_source=DataSourceType.DEMO_SAMPLE,
            is_demo=True,
            road_exposure_weight=spec["exposure"],
            report_count=spec["report_count"],
            created_at=created_ts,
            updated_at=created_ts,
        )
        db.add(h)
        db.flush()
        risk = score_hazard_model(h, now=now)
        h.risk_score = risk["score"]
        created_hazards.append(h)

    # 3. Seed Volunteer Assignments & Repair Evidence for NGO / Volunteer workflow demo
    # Silk Board waterlogging -> Assigned to Vikram
    assign1 = VolunteerAssignment(
        hazard_id=created_hazards[1].id,
        volunteer_id=volunteer.id,
        assigned_by=ngo.id,
        status=AssignmentStatus.ASSIGNED,
        inspection_notes="Inspect storm drain grating and place temporary reflective cones.",
        assigned_at=now - timedelta(hours=10),
    )
    # Domlur pothole -> In Progress by Vikram
    assign2 = VolunteerAssignment(
        hazard_id=created_hazards[4].id,
        volunteer_id=volunteer.id,
        assigned_by=ngo.id,
        status=AssignmentStatus.IN_PROGRESS,
        inspection_notes="Cold-mix patching crew scheduled; cordoned outer lane.",
        assigned_at=now - timedelta(hours=16),
    )
    # Mekhri Circle -> Evidence submitted by Priya
    assign3 = VolunteerAssignment(
        hazard_id=created_hazards[9].id,
        volunteer_id=volunteer2.id,
        assigned_by=ngo.id,
        status=AssignmentStatus.COMPLETED,
        inspection_notes="Cleared silt blockage at underpass inlet.",
        assigned_at=now - timedelta(hours=24),
        completed_at=now - timedelta(hours=4),
    )
    ev3 = RepairEvidence(
        hazard_id=created_hazards[9].id,
        submitted_by=volunteer2.id,
        notes="Drain inlet cleared and standing water drained. Ready for coordinator sign-off.",
        submitted_at=now - timedelta(hours=4),
    )
    ev_resolved = RepairEvidence(
        hazard_id=created_hazards[8].id,
        submitted_by=volunteer.id,
        notes="Patched and compacted with cold asphalt mix; surface level restored.",
        submitted_at=now - timedelta(hours=36),
    )
    db.add_all([assign1, assign2, assign3, ev3, ev_resolved])

    # Confirmation sample
    conf1 = HazardConfirmation(
        hazard_id=created_hazards[0].id,
        user_id=volunteer.id,
        confirmation_type="STILL_THERE",
    )
    db.add(conf1)

    # 4. Seed Illustrative Road Segments (for Red/Orange corridor overlays)
    seg1_hazards = [created_hazards[0], created_hazards[5]]
    seg1_score = score_road_segment(seg1_hazards, "JUNCTION")
    seg1 = RoadSegment(
        name="Koramangala 80ft Rd – Ejipura Corridor",
        area_name="Koramangala",
        geometry=[
            [12.9279, 77.6271],
            [12.9318, 77.6257],
            [12.9352, 77.6245],
            [12.9384, 77.6231],
        ],
        risk_score=seg1_score["risk_score"],
        hazard_count=seg1_score["hazard_count"],
        risk_factors=seg1_score,
        exposure_level="JUNCTION",
        is_demo=True,
    )

    seg2_hazards = [created_hazards[2], created_hazards[4]]
    seg2_score = score_road_segment(seg2_hazards, "ARTERIAL")
    seg2 = RoadSegment(
        name="Indiranagar 100ft Rd – Domlur Ramp",
        area_name="Indiranagar",
        geometry=[
            [12.9592, 77.6480],
            [12.9655, 77.6448],
            [12.9719, 77.6412],
        ],
        risk_score=seg2_score["risk_score"],
        hazard_count=seg2_score["hazard_count"],
        risk_factors=seg2_score,
        exposure_level="ARTERIAL",
        is_demo=True,
    )

    seg3_hazards = [created_hazards[1]]
    seg3_score = score_road_segment(seg3_hazards, "HIGHWAY")
    seg3 = RoadSegment(
        name="Silk Board Junction Approach",
        area_name="Silk Board",
        geometry=[
            [12.9155, 77.6212],
            [12.9177, 77.6238],
            [12.9205, 77.6258],
        ],
        risk_score=seg3_score["risk_score"],
        hazard_count=seg3_score["hazard_count"],
        risk_factors=seg3_score,
        exposure_level="HIGHWAY",
        is_demo=True,
    )
    db.add_all([seg1, seg2, seg3])

    # 5. Seed Illustrative Accident-Prone Zones (Explicitly labelled DEMO sample data)
    zones = [
        AccidentZone(
            name="Silk Board Outer Ring Merge Zone",
            area_name="Silk Board",
            latitude=12.9172,
            longitude=77.6228,
            radius_meters=260,
            risk_level=SeverityLevel.HIGH,
            historical_summary=(
                "SAMPLE DEMO DATA: Illustrative high-density merge zone with heavy bus, two-wheeler, "
                "and freight cross-traffic during peak hours."
            ),
            incident_count_recorded=19,
            data_source="DEMO SAMPLE DATASET (Not official police/MoRTH feed)",
            is_demo=True,
            last_updated=now - timedelta(days=3),
        ),
        AccidentZone(
            name="Hebbal / Mekhri Merge Approach",
            area_name="Mekhri Circle",
            latitude=12.9985,
            longitude=77.5918,
            radius_meters=240,
            risk_level=SeverityLevel.HIGH,
            historical_summary=(
                "SAMPLE DEMO DATA: Illustrative flyover descent and underpass merge corridor "
                "flagged for speed-differential caution."
            ),
            incident_count_recorded=14,
            data_source="DEMO SAMPLE DATASET (Not official police/MoRTH feed)",
            is_demo=True,
            last_updated=now - timedelta(days=5),
        ),
        AccidentZone(
            name="Domlur Inner Ring Flyover Curve",
            area_name="Domlur",
            latitude=12.9601,
            longitude=77.6468,
            radius_meters=200,
            risk_level=SeverityLevel.MEDIUM,
            historical_summary=(
                "SAMPLE DEMO DATA: Illustrative curved flyover ramp where visibility drops at night."
            ),
            incident_count_recorded=8,
            data_source="DEMO SAMPLE DATASET (Not official police/MoRTH feed)",
            is_demo=True,
            last_updated=now - timedelta(days=7),
        ),
    ]
    db.add_all(zones)

    db.commit()
    ensure_partner_templates(db)
    agent_stats = initialize_agent_for_demo(db, now=now)
    return {
        "seeded": True,
        "users": len(demo_users_spec),
        "hazards": len(created_hazards),
        "road_segments": 3,
        "accident_zones": len(zones),
        "agent": agent_stats,
    }


def ensure_partner_templates(db: Session) -> int:
    """
    Seed configurable NGO & Corporate CSR bridge templates only when none exist.
    Templates are explicitly marked `is_template=True` with no preset external URLs
    so Aegis never claims an unauthorized live affiliation.
    """
    if db.query(PartnerOrganization).count() > 0:
        return 0

    templates = [
        PartnerOrganization(
            name="SaveLIFE-Compatible Blackspot Feed (Template)",
            org_type=PartnerOrgType.NGO,
            focus_area="Zero-Fatality Corridors & Accident-Zone Engineering Audits",
            city="Bengaluru / National",
            integration_protocol="OPEN311_WEBHOOK",
            webhook_url=None,
            open311_service_code="BLACKSPOT_HAZARD",
            notes=(
                "CONFIGURABLE CONNECTOR TEMPLATE: Connect an authorized road-safety NGO "
                "Open311 or webhook intake URL to receive verified high-risk corridor packets."
            ),
            is_template=True,
            is_active=True,
        ),
        PartnerOrganization(
            name="Civic Ward Portal / IChangeMyCity Bridge (Template)",
            org_type=PartnerOrgType.CIVIC_AGENCY,
            focus_area="Ward-Level Pothole, Waterlogging & Street Repair Routing",
            city="Bengaluru",
            integration_protocol="OPEN311_WEBHOOK",
            webhook_url=None,
            open311_service_code="BBMP_WARD_REPAIR",
            notes=(
                "CONFIGURABLE CONNECTOR TEMPLATE: Pre-formatted Open311 GeoReport v2 & "
                "webhook relay for civic grievance and municipal repair teams."
            ),
            is_template=True,
            is_active=True,
        ),
        PartnerOrganization(
            name="Corporate CSR Road-Safety Sponsor Pool (Template)",
            org_type=PartnerOrgType.CORPORATE_CSR,
            focus_area="B2B CSR-Funded Pothole Repair & ESG Impact Verification",
            city="Bengaluru",
            integration_protocol="CSR_SPONSOR_PORTAL",
            webhook_url=None,
            open311_service_code="CSR_REPAIR_SPONSOR",
            notes=(
                "CONFIGURABLE CONNECTOR TEMPLATE: Enables corporate CSR teams (fleet, "
                "insurers, mobility sponsors) to fund verified NGO road repairs with before/after audit proof."
            ),
            is_template=True,
            is_active=True,
        ),
    ]
    db.add_all(templates)
    db.commit()
    return len(templates)


def ensure_demo_notifications(db: Session) -> int:
    """Seed an initial NGO notification for pending volunteer repair evidence if inbox is empty."""
    if db.query(NGONotification).count() > 0:
        return 0
    evidence_hazard = (
        db.query(HazardReport)
        .filter(HazardReport.repair_status == RepairStatus.REPAIR_EVIDENCE_SUBMITTED)
        .first()
    )
    if not evidence_hazard:
        return 0
    vol = db.query(User).filter(User.role == UserRole.VOLUNTEER).first()
    notif = NGONotification(
        hazard_id=evidence_hazard.id,
        actor_user_id=vol.id if vol else None,
        actor_name=vol.name if vol else "Field Volunteer",
        actor_role="VOLUNTEER",
        event_type="REPAIR_EVIDENCE_SUBMITTED",
        title=f"Repair Evidence Ready (#{evidence_hazard.id})",
        message=(
            f"{vol.name if vol else 'Field Volunteer'} submitted repair evidence for "
            f"{evidence_hazard.location_name} ({evidence_hazard.area_name}). Review and approve to mark resolved."
        ),
        is_read=False,
    )
    db.add(notif)
    db.commit()
    return 1


def initialize_agent_for_demo(db: Session, now: datetime | None = None) -> dict:
    """
    Execute real Hazard Intelligence Agent triage and SLA monitoring on seeded demo
    records if no agent runs exist yet, ensuring genuine tool logs and recommendations.
    """
    if db.query(AgentRun).count() > 0:
        return {"initialized": False, "reason": "Agent runs already recorded"}

    hazards = db.query(HazardReport).order_by(HazardReport.id.asc()).all()
    if not hazards:
        return {"initialized": False, "reason": "No hazards present"}

    current = now or datetime.now(timezone.utc)
    triaged = 0
    evidence_reviewed = 0

    for h in hazards:
        if h.repair_status in {
            RepairStatus.NEW_REPORT,
            RepairStatus.AI_ANALYSED,
            RepairStatus.PENDING_VERIFICATION,
        }:
            hazard_agent.triage_hazard(
                db=db,
                hazard=h,
                trigger_type=AgentTriggerType.MANUAL_TRIAGE,
                now=current,
            )
            triaged += 1
        elif h.repair_status == RepairStatus.VERIFIED and not h.assignments:
            hazard_agent.triage_hazard(
                db=db,
                hazard=h,
                trigger_type=AgentTriggerType.MANUAL_TRIAGE,
                now=current,
            )
            triaged += 1
        elif h.repair_status == RepairStatus.REPAIR_EVIDENCE_SUBMITTED:
            hazard_agent.review_repair_evidence(db=db, hazard=h)
            evidence_reviewed += 1

    db.commit()
    monitor_res = hazard_agent.run_overdue_monitor_sweep(db=db, now=current)
    return {
        "initialized": True,
        "triaged": triaged,
        "evidence_reviewed": evidence_reviewed,
        "overdue_flagged": monitor_res["overdue_count"],
    }
