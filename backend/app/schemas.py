from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator
from .models import (
    AssignmentStatus,
    DataSourceType,
    HazardCategory,
    PartnerOrgType,
    RepairStatus,
    SeverityLevel,
    UserRole,
    VerificationStatus,
)


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole = UserRole.COMMUTER
    city: str = Field(default="Bengaluru", max_length=100)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Invalid email address")
        return v


class UserLogin(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: UserRole
    city: str
    is_active: bool
    voice_alerts_enabled: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UserPreferencesUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    city: Optional[str] = Field(default=None, max_length=100)
    voice_alerts_enabled: Optional[bool] = None


class AdminRoleUpdate(BaseModel):
    role: UserRole
    is_active: Optional[bool] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DetectionBox(BaseModel):
    label: str
    confidence: float
    bbox: List[float]  # [x1, y1, x2, y2] normalized 0..1 or pixel coords
    normalized_bbox: List[float]


class AIDetectionResponse(BaseModel):
    model_config = {"protected_namespaces": ()}

    model_status: str  # "YOLO_LIVE" | "FALLBACK_SIMULATED"
    is_simulated: bool
    disclaimer: str
    suggested_category: HazardCategory
    suggested_severity: SeverityLevel
    confidence_score: float
    detections: List[DetectionBox]
    image_width: int
    image_height: int
    processing_ms: float
    opencv_metrics: Dict[str, Any]
    exif_audit: Optional[Dict[str, Any]] = None


class WebhookReportIn(BaseModel):
    channel: str = Field(default="TELEGRAM", pattern="^(TELEGRAM|WHATSAPP|DASHCAM)$")
    sender_handle: str = Field(default="field_bot", max_length=120)
    hazard_type: HazardCategory = HazardCategory.POTHOLE
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    location_name: str = Field(default="", max_length=255)
    area_name: str = Field(default="Bengaluru", max_length=120)
    message_text: str = Field(default="", max_length=1500)
    severity: SeverityLevel = SeverityLevel.MEDIUM
    image_url: Optional[str] = None


class HazardCreate(BaseModel):
    hazard_type: HazardCategory
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    location_name: str = Field(default="", max_length=255)
    area_name: str = Field(default="Bengaluru", max_length=120)
    description: str = Field(default="", max_length=2000)
    notes: str = Field(default="", max_length=1000)
    severity: SeverityLevel = SeverityLevel.MEDIUM
    confidence_score: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    ai_is_simulated: bool = False
    ai_detections: Optional[List[Dict[str, Any]]] = None
    image_url: Optional[str] = None
    road_exposure_weight: float = Field(default=1.0, ge=0.5, le=2.0)


class RiskBreakdown(BaseModel):
    score: float
    level: str
    severity_points: float
    frequency_points: float
    verification_points: float
    recency_multiplier: float
    exposure_bonus: float
    reasons: List[str]
    disclaimer: str


class RepairEvidenceOut(BaseModel):
    id: int
    hazard_id: int
    submitted_by: Optional[int]
    image_url: Optional[str]
    notes: str
    submitted_at: datetime

    model_config = {"from_attributes": True}


class VolunteerAssignmentOut(BaseModel):
    id: int
    hazard_id: int
    volunteer_id: int
    volunteer_name: Optional[str] = None
    assigned_by: Optional[int]
    status: AssignmentStatus
    inspection_notes: str
    assigned_at: datetime
    completed_at: Optional[datetime]

    model_config = {"from_attributes": True}


class HazardOut(BaseModel):
    id: int
    reporter_id: Optional[int]
    reporter_name: Optional[str] = None
    hazard_type: HazardCategory
    latitude: float
    longitude: float
    location_name: str
    area_name: str
    description: str
    notes: str
    severity: SeverityLevel
    confidence_score: Optional[float]
    ai_is_simulated: bool
    ai_detections: Optional[List[Dict[str, Any]]]
    verification_status: VerificationStatus
    repair_status: RepairStatus
    image_url: Optional[str]
    data_source: DataSourceType
    osm_id: Optional[str]
    is_demo: bool
    road_exposure_weight: float
    report_count: int
    risk_score: float
    risk_breakdown: Optional[RiskBreakdown] = None
    created_at: datetime
    updated_at: datetime
    assignments: List[VolunteerAssignmentOut] = []
    repair_evidence: List[RepairEvidenceOut] = []
    agent_summary: Optional["AgentHazardSummaryOut"] = None

    model_config = {"from_attributes": True}


class HazardVerifyRequest(BaseModel):
    action: str = Field(..., pattern="^(APPROVE|REJECT|DUPLICATE)$")
    notes: Optional[str] = Field(default="", max_length=1000)


class HazardTransitionRequest(BaseModel):
    target_status: RepairStatus
    notes: Optional[str] = Field(default="", max_length=1000)


class AssignVolunteerRequest(BaseModel):
    volunteer_id: int
    inspection_notes: str = Field(default="", max_length=1000)


class RepairEvidenceCreate(BaseModel):
    notes: str = Field(..., min_length=3, max_length=2000)
    image_url: Optional[str] = None
    mark_resolved: bool = False


class RouteQueryRequest(BaseModel):
    source_lat: float = Field(..., ge=-90.0, le=90.0)
    source_lng: float = Field(..., ge=-180.0, le=180.0)
    dest_lat: float = Field(..., ge=-90.0, le=90.0)
    dest_lng: float = Field(..., ge=-180.0, le=180.0)
    source_label: str = "Origin"
    dest_label: str = "Destination"


class RouteHazardSummary(BaseModel):
    id: int
    hazard_type: HazardCategory
    severity: SeverityLevel
    latitude: float
    longitude: float
    location_name: str
    risk_score: float
    distance_from_route_m: float
    distance_along_route_m: float
    voice_prompt: str
    is_demo: bool


class RouteAlternativeOut(BaseModel):
    route_index: int
    label: str
    route_badge: str = "ALTERNATIVE"  # OPTIMAL | SAFEST | FASTEST | ALTERNATIVE
    is_optimal: bool = False
    is_safest: bool = False
    is_fastest: bool = False
    optimal_score: float = 0.0
    provider: str
    is_fallback: bool
    distance_meters: float
    duration_seconds: float
    geometry: List[List[float]]  # [[lat, lng], ...]
    hazard_count: int
    high_risk_count: int
    route_risk_score: float
    hazards_on_route: List[RouteHazardSummary]
    accident_zones_near_route: int
    comparison_note: str


class RouteComparisonResponse(BaseModel):
    source_label: str
    dest_label: str
    provider_note: str
    recommended_route_index: int = 0
    routes: List[RouteAlternativeOut]


class AccidentZoneOut(BaseModel):
    id: int
    name: str
    area_name: str
    latitude: float
    longitude: float
    radius_meters: int
    risk_level: SeverityLevel
    historical_summary: str
    incident_count_recorded: int
    data_source: str
    is_demo: bool
    last_updated: datetime

    model_config = {"from_attributes": True}


class AccidentZoneCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    area_name: str = Field(default="Bengaluru", max_length=120)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    radius_meters: int = Field(default=220, ge=50, le=2000)
    risk_level: SeverityLevel = SeverityLevel.HIGH
    historical_summary: str = Field(..., min_length=5, max_length=2000)
    incident_count_recorded: int = Field(default=0, ge=0)
    data_source: str = Field(..., min_length=3, max_length=255)
    is_demo: bool = True


class RoadSegmentOut(BaseModel):
    id: int
    name: str
    area_name: str
    geometry: List[List[float]]
    risk_score: float
    hazard_count: int
    risk_factors: Optional[Dict[str, Any]]
    exposure_level: str
    is_demo: bool
    updated_at: datetime

    model_config = {"from_attributes": True}


class NGOAnalyticsOut(BaseModel):
    total_reports: int
    verified_hazards: int
    pending_verification: int
    active_hotspots: int
    hazards_resolved: int
    in_progress_repairs: int
    reports_by_category: List[Dict[str, Any]]
    reports_by_severity: List[Dict[str, Any]]
    reports_by_area: List[Dict[str, Any]]
    reports_by_status: List[Dict[str, Any]]


class AgentActivityLogOut(BaseModel):
    id: int
    run_id: int
    hazard_id: Optional[int]
    step_order: int
    stage: str
    stage_label: str
    step_status: str
    tool_name: Optional[str] = None
    tool_input: Optional[Dict[str, Any]] = None
    tool_output: Optional[Dict[str, Any]] = None
    decision_reason: str
    duration_ms: float
    created_at: datetime

    model_config = {"from_attributes": True}


class AgentRecommendationOut(BaseModel):
    id: int
    run_id: int
    hazard_id: int
    hazard_location: Optional[str] = None
    hazard_area: Optional[str] = None
    hazard_type: Optional[HazardCategory] = None
    hazard_severity: Optional[SeverityLevel] = None
    hazard_repair_status: Optional[RepairStatus] = None
    hazard_risk_score: Optional[float] = None
    recommendation_type: str
    title: str
    rationale: str
    confidence: float
    priority: str
    recommended_volunteer_id: Optional[int] = None
    recommended_volunteer_name: Optional[str] = None
    recommended_ngo_id: Optional[int] = None
    recommended_ngo_name: Optional[str] = None
    duplicate_of_hazard_id: Optional[int] = None
    suggested_severity: Optional[str] = None
    suggested_repair_status: Optional[str] = None
    prepared_payload: Optional[Dict[str, Any]] = None
    rules_applied: Optional[List[Dict[str, Any]]] = None
    requires_human_approval: bool
    status: str
    decided_by: Optional[int] = None
    decided_by_name: Optional[str] = None
    decision_notes: str = ""
    decided_at: Optional[datetime] = None
    is_overdue_flag: bool = False
    sla_hours: Optional[int] = None
    age_hours: Optional[float] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AgentRunOut(BaseModel):
    id: int
    hazard_id: Optional[int]
    trigger_type: str
    status: str
    final_action_recommended: Optional[str] = None
    decision_summary: str
    rules_triggered: Optional[List[Dict[str, Any]]] = None
    context_snapshot: Optional[Dict[str, Any]] = None
    started_at: datetime
    completed_at: Optional[datetime] = None
    activities: List[AgentActivityLogOut] = []
    recommendations: List[AgentRecommendationOut] = []

    model_config = {"from_attributes": True}


class AgentHazardSummaryOut(BaseModel):
    latest_run_id: int
    run_status: str
    final_action_recommended: Optional[str] = None
    decision_summary: str
    pending_recommendation_id: Optional[int] = None
    pending_recommendation_type: Optional[str] = None
    recommended_volunteer_name: Optional[str] = None
    is_overdue_flag: bool = False
    stages: List[AgentActivityLogOut] = []


class AgentHazardDetailOut(BaseModel):
    hazard_id: int
    latest_run: Optional[AgentRunOut] = None
    runs: List[AgentRunOut] = []
    pending_recommendation: Optional[AgentRecommendationOut] = None
    recommendation_history: List[AgentRecommendationOut] = []


class AgentDecisionRequest(BaseModel):
    decision: str = Field(..., pattern="^(APPROVE|MODIFY_AND_APPROVE|REJECT)$")
    volunteer_id: Optional[int] = None
    severity: Optional[SeverityLevel] = None
    notes: str = Field(default="", max_length=1000)


class AgentTriageRequest(BaseModel):
    force_vision: bool = False
    include_live_osm: bool = False


class AgentToolDefinitionOut(BaseModel):
    name: str
    description: str
    input_schema: Dict[str, Any]


class OverdueHazardOut(BaseModel):
    hazard_id: int
    location_name: str
    area_name: str
    hazard_type: HazardCategory
    severity: SeverityLevel
    repair_status: RepairStatus
    age_hours: float
    sla_hours: int
    hours_overdue: float
    overdue_category: str
    recommendation_id: Optional[int] = None


class AgentOverviewOut(BaseModel):
    total_runs: int
    total_tool_calls: int
    pending_approvals_count: int
    overdue_count: int
    duplicate_alerts_count: int
    approved_actions_count: int
    rejected_actions_count: int
    pending_recommendations: List[AgentRecommendationOut]
    overdue_hazards: List[OverdueHazardOut]
    recent_runs: List[AgentRunOut]
    recent_activities: List[AgentActivityLogOut]
    registered_tools: List[AgentToolDefinitionOut]


class PartnerOrganizationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    org_type: PartnerOrgType = PartnerOrgType.NGO
    focus_area: str = Field(default="Road Safety & Pothole Remediation", max_length=220)
    city: str = Field(default="Bengaluru", max_length=100)
    integration_protocol: str = Field(
        default="OPEN311_WEBHOOK",
        pattern="^(OPEN311_WEBHOOK|WEBHOOK_JSON|CSR_SPONSOR_PORTAL)$",
    )
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    open311_service_code: str = Field(default="ROAD_HAZARD", max_length=60)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    notes: str = Field(default="", max_length=1000)

    @field_validator("webhook_url")
    @classmethod
    def validate_webhook_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
            raise ValueError("Webhook URL must start with http:// or https://")
        return cleaned


class PartnerOrganizationUpdate(BaseModel):
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("webhook_url")
    @classmethod
    def validate_webhook_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
            raise ValueError("Webhook URL must start with http:// or https://")
        return cleaned


class PartnerOrganizationOut(BaseModel):
    id: int
    name: str
    org_type: PartnerOrgType
    focus_area: str
    city: str
    integration_protocol: str
    webhook_url: Optional[str] = None
    open311_service_code: str
    contact_email: Optional[str] = None
    notes: str
    is_template: bool
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class PartnerDispatchCreate(BaseModel):
    partner_id: int
    hazard_id: int
    notes: str = Field(default="", max_length=1000)


class PartnerDispatchOut(BaseModel):
    id: int
    partner_id: int
    partner_name: str
    partner_type: PartnerOrgType
    hazard_id: int
    hazard_location: str
    hazard_area: str
    external_ticket_ref: str
    delivery_status: str
    http_status: Optional[int] = None
    notes: str
    created_at: datetime


class NGONotificationOut(BaseModel):
    id: int
    hazard_id: Optional[int] = None
    actor_user_id: Optional[int] = None
    actor_name: str
    actor_role: str
    event_type: str
    title: str
    message: str
    is_read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class NGONotificationFeedOut(BaseModel):
    unread_count: int
    notifications: List[NGONotificationOut]


class PartnerRepairCallbackIn(BaseModel):
    hazard_id: int
    partner_name: str = Field(..., min_length=2, max_length=160)
    external_ticket_ref: str = Field(default="", max_length=80)
    repair_notes: str = Field(default="Road patch/repair completed by partner crew.", max_length=1000)
    after_image_url: Optional[str] = Field(default=None, max_length=500)


class AdminResolveRequest(BaseModel):
    notes: str = Field(default="Verified road repair completed — hazard warning removed from map.", max_length=1000)
