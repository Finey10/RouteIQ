from datetime import datetime, timedelta, timezone
from app.models import HazardCategory, HazardReport, RepairStatus, SeverityLevel, VerificationStatus
from app.services.risk_engine import calculate_hazard_risk, score_road_segment


def test_severity_ordering_and_normalization():
    now = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)
    low = calculate_hazard_risk(
        severity=SeverityLevel.LOW,
        report_count=1,
        verification_status=VerificationStatus.PENDING_VERIFICATION,
        repair_status=RepairStatus.PENDING_VERIFICATION,
        created_at=now,
        now=now,
    )
    high = calculate_hazard_risk(
        severity=SeverityLevel.HIGH,
        report_count=1,
        verification_status=VerificationStatus.PENDING_VERIFICATION,
        repair_status=RepairStatus.PENDING_VERIFICATION,
        created_at=now,
        now=now,
    )
    critical = calculate_hazard_risk(
        severity=SeverityLevel.CRITICAL,
        report_count=10,
        verification_status=VerificationStatus.VERIFIED,
        repair_status=RepairStatus.VERIFIED,
        created_at=now,
        road_exposure_weight=1.5,
        now=now,
    )
    assert 0.0 <= low["score"] < high["score"] < critical["score"] <= 100.0
    assert "NOT an accident probability" in critical["disclaimer"]


def test_recency_decay_reduces_score_with_floor():
    now = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)
    fresh = calculate_hazard_risk(
        severity=SeverityLevel.HIGH,
        report_count=2,
        verification_status=VerificationStatus.VERIFIED,
        repair_status=RepairStatus.VERIFIED,
        created_at=now,
        now=now,
    )
    old = calculate_hazard_risk(
        severity=SeverityLevel.HIGH,
        report_count=2,
        verification_status=VerificationStatus.VERIFIED,
        repair_status=RepairStatus.VERIFIED,
        created_at=now - timedelta(days=90),
        now=now,
    )
    assert old["score"] < fresh["score"]
    assert old["recency_multiplier"] >= 0.35


def test_resolved_hazard_returns_zero_risk():
    now = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)
    resolved = calculate_hazard_risk(
        severity=SeverityLevel.CRITICAL,
        report_count=8,
        verification_status=VerificationStatus.VERIFIED,
        repair_status=RepairStatus.RESOLVED,
        created_at=now,
        now=now,
    )
    assert resolved["score"] == 0.0
    assert resolved["level"] == "RESOLVED"


def test_segment_with_zero_hazards_not_marked_safe():
    res = score_road_segment([])
    assert res["hazard_count"] == 0
    assert "unverified" in res["status_label"].lower()
    assert "does not guarantee road safety" in res["reasons"][0].lower()

    h = HazardReport(
        hazard_type=HazardCategory.POTHOLE,
        latitude=12.93,
        longitude=77.62,
        severity=SeverityLevel.HIGH,
        repair_status=RepairStatus.VERIFIED,
        verification_status=VerificationStatus.VERIFIED,
        risk_score=76.0,
    )
    seg = score_road_segment([h], "JUNCTION")
    assert seg["hazard_count"] == 1
    assert seg["risk_score"] > 76.0
