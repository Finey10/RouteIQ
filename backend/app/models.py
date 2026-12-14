import enum
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, enum.Enum):
    COMMUTER = "COMMUTER"
    VOLUNTEER = "VOLUNTEER"
    NGO_COORDINATOR = "NGO_COORDINATOR"
    ADMIN = "ADMIN"


class HazardCategory(str, enum.Enum):
    POTHOLE = "POTHOLE"
    SPEED_BREAKER = "SPEED_BREAKER"
    WATERLOGGING = "WATERLOGGING"
    DAMAGED_ROAD = "DAMAGED_ROAD"
    BROKEN_SURFACE = "BROKEN_SURFACE"


class SeverityLevel(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class VerificationStatus(str, enum.Enum):
    NEW_REPORT = "NEW_REPORT"
    AI_ANALYSED = "AI_ANALYSED"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"
    DUPLICATE = "DUPLICATE"


class RepairStatus(str, enum.Enum):
    NEW_REPORT = "NEW_REPORT"
    AI_ANALYSED = "AI_ANALYSED"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    VERIFIED = "VERIFIED"
    INSPECTION_ASSIGNED = "INSPECTION_ASSIGNED"
    REPAIR_IN_PROGRESS = "REPAIR_IN_PROGRESS"
    REPAIR_EVIDENCE_SUBMITTED = "REPAIR_EVIDENCE_SUBMITTED"
    RESOLVED = "RESOLVED"
    REJECTED = "REJECTED"
    DUPLICATE = "DUPLICATE"


class DataSourceType(str, enum.Enum):
    USER_REPORT = "USER_REPORT"
    OSM_IMPORT = "OSM_IMPORT"
    DEMO_SAMPLE = "DEMO_SAMPLE"


class AssignmentStatus(str, enum.Enum):
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"


class PartnerOrgType(str, enum.Enum):
    NGO = "NGO"
    CORPORATE_CSR = "CORPORATE_CSR"
    CIVIC_AGENCY = "CIVIC_AGENCY"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), default=UserRole.COMMUTER, nullable=False, index=True)
    city = Column(String(100), default="Bengaluru", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    voice_alerts_enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    reports = relationship("HazardReport", back_populates="reporter", foreign_keys="HazardReport.reporter_id")
    confirmations = relationship("HazardConfirmation", back_populates="user")
    assignments = relationship(
        "VolunteerAssignment",
        back_populates="volunteer",
        foreign_keys="VolunteerAssignment.volunteer_id",
    )


class HazardReport(Base):
    __tablename__ = "hazard_reports"

    id = Column(Integer, primary_key=True, index=True)
    reporter_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    hazard_type = Column(Enum(HazardCategory), nullable=False, index=True)
    latitude = Column(Float, nullable=False, index=True)
    longitude = Column(Float, nullable=False, index=True)
    location_name = Column(String(255), default="", nullable=False)
    area_name = Column(String(120), default="Bengaluru", nullable=False, index=True)
    description = Column(Text, default="", nullable=False)
    notes = Column(Text, default="", nullable=False)
    severity = Column(Enum(SeverityLevel), default=SeverityLevel.MEDIUM, nullable=False, index=True)
    confidence_score = Column(Float, nullable=True)
    ai_is_simulated = Column(Boolean, default=False, nullable=False)
    ai_detections = Column(JSON, nullable=True)

    verification_status = Column(
        Enum(VerificationStatus),
        default=VerificationStatus.PENDING_VERIFICATION,
        nullable=False,
        index=True,
    )
    repair_status = Column(
        Enum(RepairStatus),
        default=RepairStatus.PENDING_VERIFICATION,
        nullable=False,
        index=True,
    )

    image_url = Column(String(500), nullable=True)
    data_source = Column(Enum(DataSourceType), default=DataSourceType.USER_REPORT, nullable=False, index=True)
    osm_id = Column(String(120), nullable=True, unique=True)
    is_demo = Column(Boolean, default=False, nullable=False, index=True)
    road_exposure_weight = Column(Float, default=1.0, nullable=False)
    report_count = Column(Integer, default=1, nullable=False)
    risk_score = Column(Float, default=45.0, nullable=False)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    reporter = relationship("User", back_populates="reports", foreign_keys=[reporter_id])
    confirmations = relationship("HazardConfirmation", back_populates="hazard", cascade="all, delete-orphan")
    assignments = relationship("VolunteerAssignment", back_populates="hazard", cascade="all, delete-orphan")
    repair_evidence = relationship("RepairEvidence", back_populates="hazard", cascade="all, delete-orphan")
    agent_runs = relationship("AgentRun", back_populates="hazard", cascade="all, delete-orphan")
    agent_recommendations = relationship(
        "AgentRecommendation",
        back_populates="hazard",
        foreign_keys="AgentRecommendation.hazard_id",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        Index("ix_hazard_lat_lng", "latitude", "longitude"),
    )


class HazardConfirmation(Base):
    __tablename__ = "hazard_confirmations"

    id = Column(Integer, primary_key=True, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    confirmation_type = Column(String(40), default="STILL_THERE", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    hazard = relationship("HazardReport", back_populates="confirmations")
    user = relationship("User", back_populates="confirmations")

    __table_args__ = (
        UniqueConstraint("hazard_id", "user_id", name="uq_hazard_user_confirmation"),
    )


class VolunteerAssignment(Base):
    __tablename__ = "volunteer_assignments"

    id = Column(Integer, primary_key=True, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    volunteer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(Enum(AssignmentStatus), default=AssignmentStatus.ASSIGNED, nullable=False, index=True)
    inspection_notes = Column(Text, default="", nullable=False)
    assigned_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    hazard = relationship("HazardReport", back_populates="assignments")
    volunteer = relationship("User", back_populates="assignments", foreign_keys=[volunteer_id])


class RepairEvidence(Base):
    __tablename__ = "repair_evidence"

    id = Column(Integer, primary_key=True, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    submitted_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    image_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=False)
    submitted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    hazard = relationship("HazardReport", back_populates="repair_evidence")


class AccidentZone(Base):
    __tablename__ = "accident_zones"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(180), nullable=False)
    area_name = Column(String(120), default="Bengaluru", nullable=False)
    latitude = Column(Float, nullable=False, index=True)
    longitude = Column(Float, nullable=False, index=True)
    radius_meters = Column(Integer, default=220, nullable=False)
    risk_level = Column(Enum(SeverityLevel), default=SeverityLevel.HIGH, nullable=False)
    historical_summary = Column(Text, nullable=False)
    incident_count_recorded = Column(Integer, default=0, nullable=False)
    data_source = Column(String(255), nullable=False)
    is_demo = Column(Boolean, default=True, nullable=False)
    last_updated = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RoadSegment(Base):
    __tablename__ = "road_segments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(180), nullable=False)
    area_name = Column(String(120), default="Bengaluru", nullable=False)
    geometry = Column(JSON, nullable=False)  # List of [lat, lng] coordinates
    risk_score = Column(Float, default=0.0, nullable=False)
    hazard_count = Column(Integer, default=0, nullable=False)
    risk_factors = Column(JSON, nullable=True)
    exposure_level = Column(String(40), default="ARTERIAL", nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class AgentTriggerType(str, enum.Enum):
    NEW_REPORT_INTAKE = "NEW_REPORT_INTAKE"
    MANUAL_TRIAGE = "MANUAL_TRIAGE"
    REPAIR_EVIDENCE_REVIEW = "REPAIR_EVIDENCE_REVIEW"
    OVERDUE_MONITOR_SWEEP = "OVERDUE_MONITOR_SWEEP"


class AgentRunStatus(str, enum.Enum):
    RUNNING = "RUNNING"
    AWAITING_HUMAN_APPROVAL = "AWAITING_HUMAN_APPROVAL"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class AgentStage(str, enum.Enum):
    REPORT_RECEIVED = "REPORT_RECEIVED"
    IMAGE_ANALYSED = "IMAGE_ANALYSED"
    DUPLICATE_CHECK_COMPLETED = "DUPLICATE_CHECK_COMPLETED"
    SEVERITY_EVALUATED = "SEVERITY_EVALUATED"
    VOLUNTEER_RECOMMENDATION_GENERATED = "VOLUNTEER_RECOMMENDATION_GENERATED"
    HUMAN_VERIFICATION_PENDING = "HUMAN_VERIFICATION_PENDING"
    OVERDUE_CHECK_COMPLETED = "OVERDUE_CHECK_COMPLETED"
    REPAIR_EVIDENCE_EVALUATED = "REPAIR_EVIDENCE_EVALUATED"
    HUMAN_DECISION_RECORDED = "HUMAN_DECISION_RECORDED"


class AgentStepStatus(str, enum.Enum):
    COMPLETED = "COMPLETED"
    SKIPPED = "SKIPPED"
    FLAGGED = "FLAGGED"
    PENDING_HUMAN = "PENDING_HUMAN"
    FAILED = "FAILED"


class AgentRecommendationType(str, enum.Enum):
    APPROVE_AND_ASSIGN_VOLUNTEER = "APPROVE_AND_ASSIGN_VOLUNTEER"
    VERIFY_HAZARD = "VERIFY_HAZARD"
    REQUEST_FIELD_VERIFICATION = "REQUEST_FIELD_VERIFICATION"
    MARK_DUPLICATE = "MARK_DUPLICATE"
    APPROVE_RESOLUTION = "APPROVE_RESOLUTION"
    ESCALATE_OVERDUE = "ESCALATE_OVERDUE"


class AgentRecommendationStatus(str, enum.Enum):
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    MODIFIED_APPROVED = "MODIFIED_APPROVED"
    REJECTED = "REJECTED"
    SUPERSEDED = "SUPERSEDED"


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id = Column(Integer, primary_key=True, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=True, index=True)
    trigger_type = Column(String(50), nullable=False, index=True)
    status = Column(String(40), default=AgentRunStatus.RUNNING.value, nullable=False, index=True)
    final_action_recommended = Column(String(60), nullable=True)
    decision_summary = Column(Text, default="", nullable=False)
    rules_triggered = Column(JSON, nullable=True)
    context_snapshot = Column(JSON, nullable=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    hazard = relationship("HazardReport", back_populates="agent_runs")
    activities = relationship(
        "AgentActivityLog",
        back_populates="run",
        order_by="AgentActivityLog.step_order.asc()",
        cascade="all, delete-orphan",
    )
    recommendations = relationship(
        "AgentRecommendation",
        back_populates="run",
        cascade="all, delete-orphan",
    )


class AgentActivityLog(Base):
    __tablename__ = "agent_activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(Integer, ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=True, index=True)
    step_order = Column(Integer, default=1, nullable=False)
    stage = Column(String(60), nullable=False, index=True)
    stage_label = Column(String(120), nullable=False)
    step_status = Column(String(30), nullable=False, index=True)
    tool_name = Column(String(80), nullable=True, index=True)
    tool_input = Column(JSON, nullable=True)
    tool_output = Column(JSON, nullable=True)
    decision_reason = Column(Text, nullable=False)
    duration_ms = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    run = relationship("AgentRun", back_populates="activities")


class AgentRecommendation(Base):
    __tablename__ = "agent_recommendations"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(Integer, ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    recommendation_type = Column(String(60), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    rationale = Column(Text, nullable=False)
    confidence = Column(Float, default=0.5, nullable=False)
    priority = Column(String(20), default="MEDIUM", nullable=False, index=True)

    recommended_volunteer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    recommended_ngo_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    duplicate_of_hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="SET NULL"), nullable=True)
    suggested_severity = Column(String(20), nullable=True)
    suggested_repair_status = Column(String(40), nullable=True)

    prepared_payload = Column(JSON, nullable=True)
    rules_applied = Column(JSON, nullable=True)
    requires_human_approval = Column(Boolean, default=True, nullable=False)
    status = Column(String(30), default=AgentRecommendationStatus.PENDING_APPROVAL.value, nullable=False, index=True)

    decided_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision_notes = Column(Text, default="", nullable=False)
    decided_at = Column(DateTime(timezone=True), nullable=True)

    is_overdue_flag = Column(Boolean, default=False, nullable=False, index=True)
    sla_hours = Column(Integer, nullable=True)
    age_hours = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    run = relationship("AgentRun", back_populates="recommendations")
    hazard = relationship("HazardReport", back_populates="agent_recommendations", foreign_keys=[hazard_id])
    recommended_volunteer = relationship("User", foreign_keys=[recommended_volunteer_id])
    recommended_ngo = relationship("User", foreign_keys=[recommended_ngo_id])
    decider = relationship("User", foreign_keys=[decided_by])


class PartnerOrganization(Base):
    __tablename__ = "partner_organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(160), nullable=False)
    org_type = Column(Enum(PartnerOrgType), default=PartnerOrgType.NGO, nullable=False, index=True)
    focus_area = Column(String(220), default="Road Safety & Pothole Remediation", nullable=False)
    city = Column(String(100), default="Bengaluru", nullable=False)
    integration_protocol = Column(String(60), default="OPEN311_WEBHOOK", nullable=False)
    webhook_url = Column(String(500), nullable=True)
    open311_service_code = Column(String(60), default="ROAD_HAZARD", nullable=False)
    contact_email = Column(String(255), nullable=True)
    notes = Column(Text, default="", nullable=False)
    is_template = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    dispatches = relationship("PartnerDispatch", back_populates="partner", cascade="all, delete-orphan")


class PartnerDispatch(Base):
    __tablename__ = "partner_dispatches"

    id = Column(Integer, primary_key=True, index=True)
    partner_id = Column(Integer, ForeignKey("partner_organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    dispatched_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    external_ticket_ref = Column(String(80), nullable=False, index=True)
    delivery_status = Column(String(40), nullable=False, index=True)
    http_status = Column(Integer, nullable=True)
    notes = Column(Text, default="", nullable=False)
    payload_snapshot = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    partner = relationship("PartnerOrganization", back_populates="dispatches")
    hazard = relationship("HazardReport")
    dispatcher = relationship("User", foreign_keys=[dispatched_by])


class NGONotification(Base):
    __tablename__ = "ngo_notifications"

    id = Column(Integer, primary_key=True, index=True)
    hazard_id = Column(Integer, ForeignKey("hazard_reports.id", ondelete="CASCADE"), nullable=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = Column(String(120), default="System", nullable=False)
    actor_role = Column(String(40), default="SYSTEM", nullable=False)
    event_type = Column(String(60), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    hazard = relationship("HazardReport")
    actor = relationship("User", foreign_keys=[actor_user_id])
