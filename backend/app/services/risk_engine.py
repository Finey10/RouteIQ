"""
RouteIQ Road-Condition Risk Scoring Engine.

Configurable, explainable 0-100 scoring model evaluating road hazard severity,
report frequency/confirmations, verification strength, recency decay, and
road exposure weight.

IMPORTANT DESIGN CONSTRAINTS:
- This score reflects reported road-condition hazard intensity ONLY.
- It must NEVER be presented as an accident probability.
- Roads with zero reported hazards are labelled as unverified/no-data rather than "safe".
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from ..models import HazardReport, RepairStatus, SeverityLevel, VerificationStatus


@dataclass(frozen=True)
class RiskEngineConfig:
    severity_weights: Dict[SeverityLevel, float]
    max_frequency_bonus: float = 16.0
    per_extra_report_points: float = 4.0
    recency_half_life_days: float = 30.0
    recency_floor: float = 0.35
    max_exposure_bonus: float = 8.0


DEFAULT_RISK_CONFIG = RiskEngineConfig(
    severity_weights={
        SeverityLevel.LOW: 24.0,
        SeverityLevel.MEDIUM: 46.0,
        SeverityLevel.HIGH: 68.0,
        SeverityLevel.CRITICAL: 84.0,
    }
)

RISK_DISCLAIMER = (
    "Road-condition risk score (0–100) reflects reported hazard severity, verification, "
    "frequency, and recency. It is NOT an accident probability."
)


def classify_risk_level(score: float) -> str:
    if score >= 70.0:
        return "HIGH"
    if score >= 45.0:
        return "MEDIUM"
    if score > 0.0:
        return "CAUTION"
    return "RESOLVED"


def calculate_hazard_risk(
    severity: SeverityLevel,
    report_count: int,
    verification_status: VerificationStatus,
    repair_status: RepairStatus,
    created_at: datetime,
    road_exposure_weight: float = 1.0,
    now: Optional[datetime] = None,
    config: RiskEngineConfig = DEFAULT_RISK_CONFIG,
) -> Dict[str, Any]:
    """Compute a normalized 0–100 road-condition risk score with explainable factors."""
    current_time = now or datetime.now(timezone.utc)
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)

    # Resolved, rejected, or duplicate items carry zero active hazard risk
    if repair_status in {RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE}:
        return {
            "score": 0.0,
            "level": "RESOLVED",
            "severity_points": 0.0,
            "frequency_points": 0.0,
            "verification_points": 0.0,
            "recency_multiplier": 0.0,
            "exposure_bonus": 0.0,
            "reasons": [f"Hazard marked {repair_status.value.replace('_', ' ').lower()}."],
            "disclaimer": RISK_DISCLAIMER,
        }

    severity_points = config.severity_weights.get(severity, 46.0)

    extra_reports = max(0, report_count - 1)
    frequency_points = min(
        config.max_frequency_bonus,
        extra_reports * config.per_extra_report_points,
    )

    if verification_status == VerificationStatus.VERIFIED:
        verification_points = 8.0
        verification_reason = "Verified by NGO/volunteer review (+8.0)"
    elif verification_status == VerificationStatus.AI_ANALYSED:
        verification_points = 3.0
        verification_reason = "AI image analysis attached (+3.0)"
    else:
        verification_points = 0.0
        verification_reason = "Pending independent verification (+0.0)"

    age_seconds = max(0.0, (current_time - created_at).total_seconds())
    age_days = age_seconds / 86400.0
    decay = 0.5 ** (age_days / config.recency_half_life_days)
    recency_multiplier = round(max(config.recency_floor, min(1.0, decay)), 3)

    clamped_exposure = max(0.8, min(1.6, road_exposure_weight))
    exposure_bonus = round(max(0.0, (clamped_exposure - 1.0) * 13.33), 2)
    exposure_bonus = min(config.max_exposure_bonus, exposure_bonus)

    raw_score = (severity_points + frequency_points + verification_points + exposure_bonus) * recency_multiplier
    final_score = round(max(0.0, min(100.0, raw_score)), 1)

    reasons: List[str] = [
        f"Base {severity.value.lower()} severity rating ({severity_points:.0f} pts)",
    ]
    if extra_reports > 0:
        reasons.append(f"Confirmed by {report_count} commuter report(s) (+{frequency_points:.1f} pts)")
    reasons.append(verification_reason)
    reasons.append(f"Recency factor: {recency_multiplier:.2f}x ({age_days:.1f}d old)")
    if exposure_bonus > 0:
        reasons.append(f"High-usage corridor exposure (+{exposure_bonus:.1f} pts)")

    return {
        "score": final_score,
        "level": classify_risk_level(final_score),
        "severity_points": round(severity_points, 1),
        "frequency_points": round(frequency_points, 1),
        "verification_points": round(verification_points, 1),
        "recency_multiplier": recency_multiplier,
        "exposure_bonus": round(exposure_bonus, 1),
        "reasons": reasons,
        "disclaimer": RISK_DISCLAIMER,
    }


def score_hazard_model(hazard: HazardReport, now: Optional[datetime] = None) -> Dict[str, Any]:
    return calculate_hazard_risk(
        severity=hazard.severity,
        report_count=hazard.report_count,
        verification_status=hazard.verification_status,
        repair_status=hazard.repair_status,
        created_at=hazard.created_at,
        road_exposure_weight=hazard.road_exposure_weight,
        now=now,
    )


def score_road_segment(hazards: List[HazardReport], exposure_level: str = "ARTERIAL") -> Dict[str, Any]:
    """
    Compute explainable segment risk from hazards along that corridor.
    Never claims zero-hazard segments are guaranteed safe.
    """
    active = [
        h for h in hazards
        if h.repair_status not in {RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE}
    ]
    if not active:
        return {
            "risk_score": 0.0,
            "hazard_count": 0,
            "status_label": "No reported hazards (unverified coverage)",
            "reasons": ["No active hazards reported here. Absence of reports does not guarantee road safety."],
        }

    scores = sorted([h.risk_score for h in active], reverse=True)
    peak = scores[0]
    density_bonus = min(18.0, max(0, len(scores) - 1) * 6.5)
    exposure_bonus = 4.0 if exposure_level in {"HIGHWAY", "JUNCTION"} else 1.5 if exposure_level == "ARTERIAL" else 0.0

    combined = round(min(100.0, peak + density_bonus + exposure_bonus), 1)
    top_types = list(dict.fromkeys([h.hazard_type.value.replace("_", " ").title() for h in active[:3]]))
    reasons = [
        f"{len(active)} active hazard(s) on corridor (peak score {peak:.1f})",
        f"Dominant hazards: {', '.join(top_types)}",
    ]
    if density_bonus > 0:
        reasons.append(f"Cluster density penalty (+{density_bonus:.1f})")

    return {
        "risk_score": combined,
        "hazard_count": len(active),
        "status_label": classify_risk_level(combined),
        "reasons": reasons,
    }
