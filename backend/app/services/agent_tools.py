"""
Tool Registry and Concrete Tools for the RouteIQ Hazard Intelligence Agent.

Each tool performs real database queries, spatial calculations, OpenCV/YOLO vision
inference, risk scoring, or volunteer workload matching and returns a structured
ToolResult with timing and explainable outputs.
"""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
import time
from typing import Any, Callable, Dict, List, Optional
import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import (
    AccidentZone,
    AssignmentStatus,
    DataSourceType,
    HazardCategory,
    HazardReport,
    RepairStatus,
    RoadSegment,
    SeverityLevel,
    User,
    UserRole,
    VolunteerAssignment,
)
from .ai_detector import detector_service
from .risk_engine import score_hazard_model
from .routing_service import _point_to_segment_distance_m, haversine_meters

settings = get_settings()

SEVERITY_RANK: Dict[SeverityLevel, int] = {
    SeverityLevel.LOW: 1,
    SeverityLevel.MEDIUM: 2,
    SeverityLevel.HIGH: 3,
    SeverityLevel.CRITICAL: 4,
}

RANK_TO_SEVERITY: Dict[int, SeverityLevel] = {v: k for k, v in SEVERITY_RANK.items()}

VERIFICATION_SLA_HOURS: Dict[SeverityLevel, int] = {
    SeverityLevel.CRITICAL: 12,
    SeverityLevel.HIGH: 24,
    SeverityLevel.MEDIUM: 48,
    SeverityLevel.LOW: 72,
}

REPAIR_SLA_HOURS: Dict[SeverityLevel, int] = {
    SeverityLevel.CRITICAL: 36,
    SeverityLevel.HIGH: 48,
    SeverityLevel.MEDIUM: 96,
    SeverityLevel.LOW: 120,
}

CLOSURE_SLA_HOURS = 24


def ensure_utc(dt: datetime) -> datetime:
    """Ensure a datetime loaded from SQLite/Postgres has UTC tzinfo."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


@dataclass
class ToolResult:
    tool_name: str
    status: str  # COMPLETED | SKIPPED | FLAGGED | FAILED
    summary: str
    data: Dict[str, Any] = field(default_factory=dict)
    duration_ms: float = 0.0


@dataclass(frozen=True)
class AgentTool:
    name: str
    description: str
    input_schema: Dict[str, Any]
    handler: Callable[..., ToolResult]


class ToolRegistry:
    """Explicit registry of callable tools available to the Hazard Intelligence Agent."""

    def __init__(self) -> None:
        self._tools: Dict[str, AgentTool] = {}

    def register(self, tool: AgentTool) -> None:
        self._tools[tool.name] = tool

    def get(self, name: str) -> AgentTool:
        if name not in self._tools:
            raise KeyError(f"Agent tool '{name}' is not registered.")
        return self._tools[name]

    def execute(self, name: str, **kwargs: Any) -> ToolResult:
        tool = self.get(name)
        start = time.perf_counter()
        result = tool.handler(**kwargs)
        elapsed = round((time.perf_counter() - start) * 1000.0, 2)
        if result.duration_ms <= 0.0:
            result.duration_ms = elapsed
        return result

    def list_definitions(self) -> List[Dict[str, Any]]:
        return [
            {
                "name": t.name,
                "description": t.description,
                "input_schema": t.input_schema,
            }
            for t in self._tools.values()
        ]


def _resolve_local_upload(image_url: Optional[str]) -> Optional[Path]:
    """Safely resolve a local /uploads/<filename> URL within settings.upload_path."""
    if not image_url or not image_url.startswith("/uploads/"):
        return None
    upload_root = settings.upload_path.resolve()
    candidate = (upload_root / Path(image_url).name).resolve()
    if candidate.parent != upload_root or not candidate.is_file():
        return None
    return candidate


def _bbox_coverage_ratio(detections: Optional[List[Dict[str, Any]]]) -> float:
    if not detections:
        return 0.0
    max_area = 0.0
    for det in detections:
        bbox = det.get("normalized_bbox")
        if isinstance(bbox, list) and len(bbox) == 4:
            area = max(0.0, (float(bbox[2]) - float(bbox[0])) * (float(bbox[3]) - float(bbox[1])))
            max_area = max(max_area, area)
    return round(max_area, 4)


def run_analyze_hazard_image(
    db: Session,
    hazard: HazardReport,
    force_reanalyze: bool = False,
) -> ToolResult:
    """Run YOLO/OpenCV image analysis on stored photo or verify pre-attached vision output."""
    local_file = _resolve_local_upload(hazard.image_url)

    if local_file is not None and (
        force_reanalyze or hazard.confidence_score is None or not hazard.ai_detections
    ):
        raw_bytes = local_file.read_bytes()
        vision = detector_service.analyze_image_bytes(raw_bytes)
        hazard.confidence_score = vision["confidence_score"]
        hazard.ai_is_simulated = bool(vision["is_simulated"])
        hazard.ai_detections = vision["detections"]
        db.flush()

        suggested_cat = vision["suggested_category"].value
        suggested_sev = vision["suggested_severity"].value
        return ToolResult(
            tool_name="analyze_hazard_image",
            status="COMPLETED",
            summary=(
                f"Executed {vision['model_status']} on uploaded road photo: "
                f"{len(vision['detections'])} region(s), top confidence "
                f"{vision['confidence_score']:.0%}, suggested {suggested_cat} ({suggested_sev})."
            ),
            data={
                "analysed": True,
                "execution_mode": "LIVE_IMAGE_INFERENCE",
                "model_status": vision["model_status"],
                "is_simulated": vision["is_simulated"],
                "confidence_score": vision["confidence_score"],
                "suggested_category": suggested_cat,
                "suggested_severity": suggested_sev,
                "detection_count": len(vision["detections"]),
                "max_bbox_coverage": _bbox_coverage_ratio(vision["detections"]),
                "opencv_metrics": vision["opencv_metrics"],
                "processing_ms": vision["processing_ms"],
            },
        )

    if hazard.confidence_score is not None:
        det_list = hazard.ai_detections or []
        mode = "FALLBACK_SIMULATED" if hazard.ai_is_simulated else "YOLO_LIVE"
        return ToolResult(
            tool_name="analyze_hazard_image",
            status="COMPLETED",
            summary=(
                f"Validated attached {mode} vision output: confidence "
                f"{hazard.confidence_score:.0%}, {len(det_list)} detection box(es)."
            ),
            data={
                "analysed": True,
                "execution_mode": "ATTACHED_VISION_RESULTS",
                "model_status": mode,
                "is_simulated": bool(hazard.ai_is_simulated),
                "confidence_score": round(float(hazard.confidence_score), 3),
                "suggested_category": hazard.hazard_type.value,
                "suggested_severity": hazard.severity.value,
                "detection_count": len(det_list),
                "max_bbox_coverage": _bbox_coverage_ratio(det_list),
                "image_file_present": local_file is not None,
            },
        )

    return ToolResult(
        tool_name="analyze_hazard_image",
        status="SKIPPED",
        summary="No road photo or AI detection payload attached; vision analysis skipped.",
        data={
            "analysed": False,
            "execution_mode": "NO_IMAGE_PROVIDED",
            "confidence_score": None,
            "detection_count": 0,
        },
    )


def run_check_nearby_hazards(
    db: Session,
    hazard: HazardReport,
    radius_m: float = 500.0,
) -> ToolResult:
    """Query nearby hazards within `radius_m` using Haversine distance."""
    candidates = (
        db.query(HazardReport)
        .filter(
            HazardReport.id != hazard.id,
            HazardReport.repair_status.notin_([RepairStatus.REJECTED, RepairStatus.DUPLICATE]),
        )
        .all()
    )

    nearby: List[Dict[str, Any]] = []
    for other in candidates:
        dist = haversine_meters(hazard.latitude, hazard.longitude, other.latitude, other.longitude)
        if dist <= radius_m:
            nearby.append(
                {
                    "hazard_id": other.id,
                    "hazard_type": other.hazard_type.value,
                    "severity": other.severity.value,
                    "repair_status": other.repair_status.value,
                    "location_name": other.location_name,
                    "area_name": other.area_name,
                    "distance_m": round(dist, 1),
                    "report_count": other.report_count,
                    "risk_score": other.risk_score,
                    "same_category": other.hazard_type == hazard.hazard_type,
                }
            )

    nearby.sort(key=lambda item: item["distance_m"])
    active_nearby = [n for n in nearby if n["repair_status"] != RepairStatus.RESOLVED.value]
    same_cat = [n for n in active_nearby if n["same_category"]]

    return ToolResult(
        tool_name="check_nearby_hazards",
        status="COMPLETED",
        summary=(
            f"Found {len(active_nearby)} active hazard(s) within {int(radius_m)}m "
            f"({len(same_cat)} matching {hazard.hazard_type.value})."
        ),
        data={
            "radius_m": radius_m,
            "total_nearby": len(nearby),
            "active_nearby_count": len(active_nearby),
            "same_category_active_count": len(same_cat),
            "closest_distance_m": nearby[0]["distance_m"] if nearby else None,
            "nearby_hazards": nearby[:8],
        },
    )


def _location_token_similarity(a: str, b: str) -> float:
    tokens_a = {w for w in a.lower().replace("-", " ").split() if len(w) > 2}
    tokens_b = {w for w in b.lower().replace("-", " ").split() if len(w) > 2}
    if not tokens_a or not tokens_b:
        return 0.0
    return len(tokens_a & tokens_b) / len(tokens_a | tokens_b)


def run_detect_duplicate_reports(
    hazard: HazardReport,
    nearby_data: Dict[str, Any],
) -> ToolResult:
    """Evaluate nearby reports using transparent distance & category duplicate rules."""
    nearby = nearby_data.get("nearby_hazards", [])
    best_match: Optional[Dict[str, Any]] = None
    best_conf = 0.0
    rule_reasons: List[str] = []
    cluster_100m = 0

    for cand in nearby:
        dist = float(cand["distance_m"])
        if cand["repair_status"] == RepairStatus.RESOLVED.value:
            continue
        if dist <= 100.0:
            cluster_100m += 1

        same_cat = bool(cand["same_category"])
        loc_sim = _location_token_similarity(hazard.location_name or "", cand.get("location_name") or "")

        if same_cat and dist <= 45.0:
            conf = round(max(0.78, min(0.97, 0.96 - (dist / 45.0) * 0.16)), 3)
            if conf > best_conf:
                best_conf = conf
                best_match = cand
                rule_reasons = [
                    f"Same category ({hazard.hazard_type.value}) within 45m ({dist:.1f}m from #{cand['hazard_id']}).",
                    f"Existing report '{cand['location_name']}' is currently {cand['repair_status']}.",
                ]
        elif same_cat and dist <= 90.0 and (
            loc_sim >= 0.35 or (hazard.area_name.lower() == (cand.get("area_name") or "").lower())
        ):
            conf = round(max(0.70, 0.84 - (dist / 120.0) * 0.14 + loc_sim * 0.08), 3)
            if conf > best_conf:
                best_conf = conf
                best_match = cand
                rule_reasons = [
                    f"Same category ({hazard.hazard_type.value}) within 90m ({dist:.1f}m from #{cand['hazard_id']}) "
                    f"with matching area/corridor context (name similarity {loc_sim:.0%}).",
                ]

    is_dup = best_match is not None and best_conf >= 0.70
    if not is_dup:
        if cluster_100m > 0:
            rule_reasons = [
                f"{cluster_100m} active hazard(s) within 100m, but none match duplicate category/proximity thresholds."
            ]
        else:
            rule_reasons = ["No matching active reports found within 90m duplicate radius."]

    return ToolResult(
        tool_name="detect_duplicate_reports",
        status="FLAGGED" if is_dup else "COMPLETED",
        summary=(
            f"Potential duplicate of Hazard #{best_match['hazard_id']} ({best_match['distance_m']}m away, "
            f"{best_conf:.0%} match confidence)."
            if is_dup and best_match
            else "No duplicate report detected; treated as a distinct hazard location."
        ),
        data={
            "is_duplicate_candidate": is_dup,
            "duplicate_confidence": best_conf,
            "matched_hazard_id": best_match["hazard_id"] if is_dup and best_match else None,
            "matched_location": best_match["location_name"] if is_dup and best_match else None,
            "matched_distance_m": best_match["distance_m"] if is_dup and best_match else None,
            "cluster_count_100m": cluster_100m,
            "rule_reasons": rule_reasons,
        },
    )


def _query_live_overpass_road(lat: float, lng: float) -> Optional[Dict[str, Any]]:
    query = f'[out:json][timeout:3];way(around:60,{lat},{lng})["highway"];out tags 3;'
    try:
        with httpx.Client(timeout=3.0) as client:
            resp = client.post(
                settings.overpass_api_url,
                data={"data": query},
                headers={"User-Agent": settings.osm_user_agent},
            )
            resp.raise_for_status()
            elements = resp.json().get("elements", [])
            if not elements:
                return None
            tags = elements[0].get("tags", {})
            return {
                "road_name": tags.get("name"),
                "highway_class": tags.get("highway"),
                "surface": tags.get("surface"),
                "lanes": tags.get("lanes"),
                "maxspeed": tags.get("maxspeed"),
                "lit": tags.get("lit"),
            }
    except Exception:
        return None


def run_retrieve_road_information(
    db: Session,
    hazard: HazardReport,
    allow_live_overpass: bool = False,
) -> ToolResult:
    """Retrieve corridor exposure, matching RoadSegments, nearby AccidentZones, and optional OSM tags."""
    segments = db.query(RoadSegment).all()
    matched_segment: Optional[Dict[str, Any]] = None
    best_seg_dist = float("inf")

    for seg in segments:
        coords = seg.geometry or []
        for i in range(len(coords) - 1):
            d = _point_to_segment_distance_m(
                hazard.latitude,
                hazard.longitude,
                coords[i][0],
                coords[i][1],
                coords[i + 1][0],
                coords[i + 1][1],
            )
            if d <= 180.0 and d < best_seg_dist:
                best_seg_dist = d
                matched_segment = {
                    "segment_id": seg.id,
                    "name": seg.name,
                    "exposure_level": seg.exposure_level,
                    "segment_risk_score": seg.risk_score,
                    "distance_m": round(d, 1),
                }

    zones = db.query(AccidentZone).all()
    nearby_zones: List[Dict[str, Any]] = []
    for z in zones:
        dist = haversine_meters(hazard.latitude, hazard.longitude, z.latitude, z.longitude)
        if dist <= max(float(z.radius_meters), 260.0):
            nearby_zones.append(
                {
                    "zone_id": z.id,
                    "name": z.name,
                    "risk_level": z.risk_level.value,
                    "distance_m": round(dist, 1),
                    "incident_count_recorded": z.incident_count_recorded,
                    "is_demo": z.is_demo,
                }
            )
    nearby_zones.sort(key=lambda z: z["distance_m"])

    osm_nearby_count = 0
    for osm_h in (
        db.query(HazardReport)
        .filter(HazardReport.data_source == DataSourceType.OSM_IMPORT, HazardReport.id != hazard.id)
        .all()
    ):
        if haversine_meters(hazard.latitude, hazard.longitude, osm_h.latitude, osm_h.longitude) <= 250.0:
            osm_nearby_count += 1

    live_osm = _query_live_overpass_road(hazard.latitude, hazard.longitude) if allow_live_overpass else None

    derived_weight = 1.0
    exposure_label = "LOCAL_STREET"
    if matched_segment:
        lvl = matched_segment["exposure_level"]
        exposure_label = lvl
        if lvl in {"HIGHWAY", "JUNCTION"}:
            derived_weight = 1.4
        elif lvl == "ARTERIAL":
            derived_weight = 1.25

    if live_osm and live_osm.get("highway_class"):
        hw = str(live_osm["highway_class"]).lower()
        if hw in {"trunk", "primary", "motorway"}:
            derived_weight = max(derived_weight, 1.4)
            exposure_label = f"OSM_{hw.upper()}"
        elif hw in {"secondary", "tertiary"}:
            derived_weight = max(derived_weight, 1.25)
            exposure_label = f"OSM_{hw.upper()}"

    if nearby_zones:
        derived_weight = min(1.5, round(derived_weight + 0.1, 2))

    if derived_weight > hazard.road_exposure_weight:
        hazard.road_exposure_weight = derived_weight
        db.flush()

    return ToolResult(
        tool_name="retrieve_road_information",
        status="COMPLETED",
        summary=(
            f"Road context: {matched_segment['name'] if matched_segment else hazard.area_name} "
            f"({exposure_label}, exposure weight {hazard.road_exposure_weight:.2f}); "
            f"{len(nearby_zones)} nearby accident zone(s)."
        ),
        data={
            "matched_segment": matched_segment,
            "nearby_accident_zones": nearby_zones,
            "in_accident_zone": len(nearby_zones) > 0,
            "osm_mapped_hazards_250m": osm_nearby_count,
            "live_overpass_road": live_osm,
            "osm_source": "OVERPASS_LIVE" if live_osm else "LOCAL_CORRIDOR_DB",
            "exposure_label": exposure_label,
            "road_exposure_weight": round(float(hazard.road_exposure_weight), 2),
        },
    )


def run_evaluate_severity_and_risk(
    db: Session,
    hazard: HazardReport,
    vision_data: Dict[str, Any],
    duplicate_data: Dict[str, Any],
    road_data: Dict[str, Any],
) -> ToolResult:
    """Evaluate hazard severity using transparent rules and recompute Risk Engine score."""
    reported = hazard.severity
    tier = SEVERITY_RANK[reported]
    rules_applied: List[Dict[str, Any]] = []

    conf = vision_data.get("confidence_score")
    bbox_cov = float(vision_data.get("max_bbox_coverage") or 0.0)
    in_zone = bool(road_data.get("in_accident_zone"))
    exposure = float(road_data.get("road_exposure_weight") or 1.0)
    cluster_cnt = int(duplicate_data.get("cluster_count_100m") or 0)

    if in_zone and tier < 3 and ((conf is not None and conf >= 0.65) or hazard.report_count >= 2):
        tier += 1
        rules_applied.append(
            {
                "rule_id": "SEV_ACCIDENT_ZONE_ESCALATION",
                "outcome": "ESCALATED",
                "reason": "Hazard overlaps a registered accident-prone zone with corroborating signals.",
            }
        )

    if exposure >= 1.35 and hazard.hazard_type in {HazardCategory.POTHOLE, HazardCategory.WATERLOGGING} and tier < 3:
        if bbox_cov >= 0.08 or (conf is not None and conf >= 0.78):
            tier = max(tier, 3)
            rules_applied.append(
                {
                    "rule_id": "SEV_HIGH_EXPOSURE_CORRIDOR",
                    "outcome": "ESCALATED",
                    "reason": "High-exposure highway/junction corridor with significant visual hazard footprint.",
                }
            )

    if (cluster_cnt >= 2 or hazard.report_count >= 4) and tier < 3:
        tier += 1
        rules_applied.append(
            {
                "rule_id": "SEV_CORRIDOR_CLUSTER_PRESSURE",
                "outcome": "ESCALATED",
                "reason": f"Corridor cluster ({cluster_cnt} nearby hazards, {hazard.report_count} confirmation(s)) increases rider impact.",
            }
        )

    evaluated_severity = RANK_TO_SEVERITY[min(4, tier)]
    if not rules_applied:
        rules_applied.append(
            {
                "rule_id": "SEV_BASELINE_CONFIRMED",
                "outcome": "CONFIRMED",
                "reason": f"Retained reported {reported.value} severity based on current evidence and corridor profile.",
            }
        )

    risk = score_hazard_model(hazard)
    hazard.risk_score = risk["score"]
    db.flush()

    sla_hours = VERIFICATION_SLA_HOURS[evaluated_severity]
    severity_changed = evaluated_severity != reported

    return ToolResult(
        tool_name="evaluate_severity_and_risk",
        status="COMPLETED",
        summary=(
            f"Evaluated severity: {evaluated_severity.value}"
            + (f" (escalated from {reported.value})" if severity_changed else "")
            + f" • Risk score {risk['score']:.1f}/100 ({risk['level']}) • Verification SLA {sla_hours}h."
        ),
        data={
            "reported_severity": reported.value,
            "evaluated_severity": evaluated_severity.value,
            "severity_escalation_suggested": severity_changed,
            "risk_score": risk["score"],
            "risk_level": risk["level"],
            "risk_reasons": risk["reasons"],
            "verification_sla_hours": sla_hours,
            "rules_applied": rules_applied,
        },
    )


def run_recommend_volunteer_or_ngo(
    db: Session,
    hazard: HazardReport,
    evaluated_severity: str,
) -> ToolResult:
    """Rank active volunteers and identify NGO coordinator using real workload and proximity data."""
    volunteers = (
        db.query(User)
        .filter(User.role == UserRole.VOLUNTEER, User.is_active.is_(True))
        .order_by(User.id.asc())
        .all()
    )
    ngo_coordinators = (
        db.query(User)
        .filter(User.role == UserRole.NGO_COORDINATOR, User.is_active.is_(True))
        .order_by(User.id.asc())
        .all()
    )

    ranked: List[Dict[str, Any]] = []
    for vol in volunteers:
        assignments = (
            db.query(VolunteerAssignment)
            .filter(VolunteerAssignment.volunteer_id == vol.id)
            .all()
        )
        active_count = sum(
            1 for a in assignments if a.status in {AssignmentStatus.ASSIGNED, AssignmentStatus.IN_PROGRESS}
        )
        completed_count = sum(1 for a in assignments if a.status == AssignmentStatus.COMPLETED)

        same_area_worked = False
        min_past_dist_km: Optional[float] = None
        for a in assignments:
            if a.hazard:
                if (a.hazard.area_name or "").lower() == (hazard.area_name or "").lower():
                    same_area_worked = True
                d_km = haversine_meters(hazard.latitude, hazard.longitude, a.hazard.latitude, a.hazard.longitude) / 1000.0
                min_past_dist_km = d_km if min_past_dist_km is None else min(min_past_dist_km, d_km)

        score = 70.0
        reasons: List[str] = []

        workload_penalty = min(45.0, active_count * 15.0)
        score -= workload_penalty
        reasons.append(f"{active_count} active assignment(s) (-{workload_penalty:.0f} pts)")

        if vol.city and vol.city.lower() in {"bengaluru", (hazard.area_name or "").lower()}:
            score += 10.0
            reasons.append(f"Operates in {vol.city} (+10 pts)")

        if same_area_worked:
            score += 15.0
            reasons.append(f"Prior field coverage in {hazard.area_name} (+15 pts)")
        elif min_past_dist_km is not None and min_past_dist_km <= 3.5:
            score += 8.0
            reasons.append(f"Recent work within {min_past_dist_km:.1f} km (+8 pts)")

        if completed_count > 0:
            bonus = min(10.0, completed_count * 5.0)
            score += bonus
            reasons.append(f"{completed_count} completed repair(s) (+{bonus:.0f} pts)")

        ranked.append(
            {
                "volunteer_id": vol.id,
                "name": vol.name,
                "city": vol.city,
                "active_assignments": active_count,
                "completed_assignments": completed_count,
                "suitability_score": round(max(0.0, min(100.0, score)), 1),
                "reasons": reasons,
            }
        )

    ranked.sort(key=lambda item: (-item["suitability_score"], item["active_assignments"], item["volunteer_id"]))
    top_vol = ranked[0] if ranked else None
    top_ngo = ngo_coordinators[0] if ngo_coordinators else None

    if not top_vol:
        return ToolResult(
            tool_name="recommend_volunteer_or_ngo",
            status="FLAGGED",
            summary="No active volunteers found in directory; routing to NGO Coordinator queue.",
            data={
                "recommended_volunteer": None,
                "recommended_ngo": (
                    {"ngo_id": top_ngo.id, "name": top_ngo.name, "city": top_ngo.city} if top_ngo else None
                ),
                "candidates": [],
                "evaluated_severity": evaluated_severity,
            },
        )

    return ToolResult(
        tool_name="recommend_volunteer_or_ngo",
        status="COMPLETED",
        summary=(
            f"Recommended volunteer: {top_vol['name']} (suitability {top_vol['suitability_score']}/100, "
            f"{top_vol['active_assignments']} active task(s))"
            + (f"; NGO reviewer: {top_ngo.name}." if top_ngo else ".")
        ),
        data={
            "recommended_volunteer": top_vol,
            "recommended_ngo": (
                {"ngo_id": top_ngo.id, "name": top_ngo.name, "city": top_ngo.city} if top_ngo else None
            ),
            "candidates": ranked,
            "evaluated_severity": evaluated_severity,
        },
    )


def evaluate_hazard_sla(hazard: HazardReport, now: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
    """Evaluate whether an active hazard has breached its stage SLA."""
    current = now or datetime.now(timezone.utc)
    if hazard.repair_status in {RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE}:
        return None

    created = ensure_utc(hazard.created_at)
    updated = ensure_utc(hazard.updated_at or hazard.created_at)

    if hazard.repair_status in {
        RepairStatus.NEW_REPORT,
        RepairStatus.AI_ANALYSED,
        RepairStatus.PENDING_VERIFICATION,
    }:
        sla_hours = VERIFICATION_SLA_HOURS[hazard.severity]
        age_hours = max(0.0, (current - created).total_seconds() / 3600.0)
        overdue_cat = "OVERDUE_VERIFICATION"
    elif hazard.repair_status == RepairStatus.REPAIR_EVIDENCE_SUBMITTED:
        sla_hours = CLOSURE_SLA_HOURS
        age_hours = max(0.0, (current - updated).total_seconds() / 3600.0)
        overdue_cat = "OVERDUE_CLOSURE_APPROVAL"
    else:
        sla_hours = REPAIR_SLA_HOURS[hazard.severity]
        age_hours = max(0.0, (current - created).total_seconds() / 3600.0)
        overdue_cat = "OVERDUE_REPAIR"

    if age_hours <= sla_hours:
        return None

    return {
        "hazard_id": hazard.id,
        "location_name": hazard.location_name,
        "area_name": hazard.area_name,
        "hazard_type": hazard.hazard_type,
        "severity": hazard.severity,
        "repair_status": hazard.repair_status,
        "age_hours": round(age_hours, 1),
        "sla_hours": sla_hours,
        "hours_overdue": round(age_hours - sla_hours, 1),
        "overdue_category": overdue_cat,
    }


def run_monitor_pending_and_overdue(
    db: Session,
    now: Optional[datetime] = None,
) -> ToolResult:
    """Scan all active/pending hazards against severity SLA windows and return overdue findings."""
    current = now or datetime.now(timezone.utc)
    active_hazards = (
        db.query(HazardReport)
        .filter(
            HazardReport.repair_status.notin_(
                [RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE]
            )
        )
        .all()
    )

    overdue_items: List[Dict[str, Any]] = []
    for h in active_hazards:
        breach = evaluate_hazard_sla(h, now=current)
        if breach:
            overdue_items.append(
                {
                    **breach,
                    "hazard_type": breach["hazard_type"].value,
                    "severity": breach["severity"].value,
                    "repair_status": breach["repair_status"].value,
                }
            )

    overdue_items.sort(key=lambda item: item["hours_overdue"], reverse=True)
    return ToolResult(
        tool_name="monitor_pending_and_overdue",
        status="FLAGGED" if overdue_items else "COMPLETED",
        summary=(
            f"Scanned {len(active_hazards)} open hazard(s): flagged {len(overdue_items)} overdue case(s)."
            if overdue_items
            else f"Scanned {len(active_hazards)} open hazard(s): all cases within SLA."
        ),
        data={
            "scanned_count": len(active_hazards),
            "overdue_count": len(overdue_items),
            "overdue_cases": overdue_items,
        },
    )


def build_default_tool_registry() -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(
        AgentTool(
            name="analyze_hazard_image",
            description="Invoke YOLO/OpenCV vision service on an uploaded road photo or validate pre-attached detections.",
            input_schema={"hazard_id": "int", "force_reanalyze": "bool"},
            handler=run_analyze_hazard_image,
        )
    )
    registry.register(
        AgentTool(
            name="check_nearby_hazards",
            description="Search nearby hazard reports within radius using Haversine spatial distance.",
            input_schema={"hazard_id": "int", "radius_m": "float"},
            handler=run_check_nearby_hazards,
        )
    )
    registry.register(
        AgentTool(
            name="detect_duplicate_reports",
            description="Evaluate spatial proximity, hazard category, and location overlap to flag duplicate reports.",
            input_schema={"hazard_id": "int", "nearby_data": "dict"},
            handler=run_detect_duplicate_reports,
        )
    )
    registry.register(
        AgentTool(
            name="retrieve_road_information",
            description="Retrieve road corridor exposure, accident-prone zones, local OSM imports, and optional Overpass tags.",
            input_schema={"hazard_id": "int", "allow_live_overpass": "bool"},
            handler=run_retrieve_road_information,
        )
    )
    registry.register(
        AgentTool(
            name="evaluate_severity_and_risk",
            description="Evaluate severity using transparent rules and compute explainable 0-100 risk score.",
            input_schema={"hazard_id": "int", "vision_data": "dict", "duplicate_data": "dict", "road_data": "dict"},
            handler=run_evaluate_severity_and_risk,
        )
    )
    registry.register(
        AgentTool(
            name="recommend_volunteer_or_ngo",
            description="Rank active volunteers by current assignment workload, city, and corridor familiarity.",
            input_schema={"hazard_id": "int", "evaluated_severity": "str"},
            handler=run_recommend_volunteer_or_ngo,
        )
    )
    registry.register(
        AgentTool(
            name="monitor_pending_and_overdue",
            description="Scan pending and in-progress hazard reports against SLA thresholds to flag overdue cases.",
            input_schema={"now": "optional datetime"},
            handler=run_monitor_pending_and_overdue,
        )
    )
    return registry
