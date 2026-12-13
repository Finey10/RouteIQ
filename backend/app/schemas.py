from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator
from .models import (
    AssignmentStatus,
    DataSourceType,
    HazardCategory,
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
