"""
RouteIQ Hazard Intelligence Agent Orchestrator.

Implements an explainable, tool-calling agent workflow with strict human-in-the-loop
controls for sensitive actions (confirming hazards, assigning repairs, marking
duplicates, and resolving reports).
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from ..models import (
    AgentActivityLog,
    AgentRecommendation,
    AgentRecommendationStatus,
    AgentRecommendationType,
    AgentRun,
    AgentRunStatus,
    AgentStage,
    AgentStepStatus,
    AgentTriggerType,
    AssignmentStatus,
    HazardReport,
    RepairStatus,
    SeverityLevel,
    User,
    UserRole,
    VerificationStatus,
    VolunteerAssignment,
)
from .agent_tools import (
    ToolRegistry,
    build_default_tool_registry,
    ensure_utc,
    evaluate_hazard_sla,
)
from .risk_engine import score_hazard_model
from .workflow import sync_verification_from_repair, validate_status_transition

STAGE_LABELS: Dict[str, str] = {
    AgentStage.REPORT_RECEIVED.value: "Report received",
    AgentStage.IMAGE_ANALYSED.value: "Image analysed",
    AgentStage.DUPLICATE_CHECK_COMPLETED.value: "Duplicate check completed",
    AgentStage.SEVERITY_EVALUATED.value: "Severity evaluated",
    AgentStage.VOLUNTEER_RECOMMENDATION_GENERATED.value: "Volunteer recommendation generated",
    AgentStage.HUMAN_VERIFICATION_PENDING.value: "Human verification pending",
    AgentStage.OVERDUE_CHECK_COMPLETED.value: "Overdue SLA check completed",
    AgentStage.REPAIR_EVIDENCE_EVALUATED.value: "Repair evidence evaluated",
    AgentStage.HUMAN_DECISION_RECORDED.value: "Human decision recorded",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HazardIntelligenceAgent:
    """Single, reliable agent orchestrator calling registered tools and transparent rules."""

    def __init__(self, registry: Optional[ToolRegistry] = None) -> None:
        self.registry = registry or build_default_tool_registry()

    def _add_log(
        self,
        db: Session,
        run: AgentRun,
        hazard_id: Optional[int],
        step_order: int,
        stage: AgentStage,
        step_status: str,
        decision_reason: str,
        tool_name: Optional[str] = None,
        tool_input: Optional[Dict[str, Any]] = None,
        tool_output: Optional[Dict[str, Any]] = None,
        duration_ms: float = 0.0,
    ) -> AgentActivityLog:
        entry = AgentActivityLog(
            run_id=run.id,
            hazard_id=hazard_id,
            step_order=step_order,
            stage=stage.value,
            stage_label=STAGE_LABELS.get(stage.value, stage.value.replace("_", " ").title()),
            step_status=step_status,
            tool_name=tool_name,
            tool_input=tool_input,
            tool_output=tool_output,
            decision_reason=decision_reason,
            duration_ms=round(float(duration_ms), 2),
        )
        db.add(entry)
        db.flush()
        return entry

    def _supersede_open_recommendations(
        self,
        db: Session,
        hazard_id: int,
        reason: str,
        actor_id: Optional[int] = None,
    ) -> None:
        open_recs = (
            db.query(AgentRecommendation)
            .filter(
                AgentRecommendation.hazard_id == hazard_id,
                AgentRecommendation.status == AgentRecommendationStatus.PENDING_APPROVAL.value,
            )
            .all()
        )
        for rec in open_recs:
            rec.status = AgentRecommendationStatus.SUPERSEDED.value
            rec.decided_by = actor_id
            rec.decided_at = utcnow()
            rec.decision_notes = reason
        db.flush()

    def _synthesize_decision(
        self,
        hazard: HazardReport,
        vision_data: Dict[str, Any],
        dup_data: Dict[str, Any],
        road_data: Dict[str, Any],
        sev_data: Dict[str, Any],
        vol_data: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Evaluate transparent, explainable decision rules to prepare the next workflow action."""
        rules_triggered: List[Dict[str, Any]] = []
        conf = vision_data.get("confidence_score")
        is_sim = bool(hazard.ai_is_simulated)
        analysed = bool(vision_data.get("analysed"))
        eval_sev = SeverityLevel(sev_data["evaluated_severity"])
        top_vol = vol_data.get("recommended_volunteer")
        top_ngo = vol_data.get("recommended_ngo")

        # Rule 1: Repair evidence ready for closure approval
        if hazard.repair_status == RepairStatus.REPAIR_EVIDENCE_SUBMITTED:
            rules_triggered.append(
                {
                    "rule_id": "RULE_EVIDENCE_READY_FOR_CLOSURE",
                    "matched": True,
                    "reason": "Repair evidence has been submitted and awaits authorized NGO/Admin closure approval.",
                }
            )
            return {
                "recommendation_type": AgentRecommendationType.APPROVE_RESOLUTION.value,
                "title": f"Approve repair evidence & resolve Hazard #{hazard.id}",
                "rationale": (
                    f"Volunteer field evidence submitted ({len(hazard.repair_evidence or [])} entry). "
                    "Human coordinator verification required before marking hazard RESOLVED."
                ),
                "confidence": 0.88,
                "priority": "HIGH" if eval_sev in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} else "MEDIUM",
                "suggested_repair_status": RepairStatus.RESOLVED.value,
                "suggested_severity": eval_sev.value,
                "prepared_payload": {"target_status": RepairStatus.RESOLVED.value},
                "rules_triggered": rules_triggered,
                "recommended_volunteer_id": top_vol["volunteer_id"] if top_vol else None,
                "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                "duplicate_of_hazard_id": None,
            }

        # Rule 2: Strong duplicate candidate on pre-verified report
        if dup_data.get("is_duplicate_candidate") and hazard.repair_status in {
            RepairStatus.NEW_REPORT,
            RepairStatus.AI_ANALYSED,
            RepairStatus.PENDING_VERIFICATION,
        }:
            matched_id = dup_data["matched_hazard_id"]
            dup_conf = float(dup_data["duplicate_confidence"])
            rules_triggered.append(
                {
                    "rule_id": "RULE_DUPLICATE_DETECTED",
                    "matched": True,
                    "reason": (
                        f"Matched active {hazard.hazard_type.value} Hazard #{matched_id} "
                        f"at {dup_data['matched_distance_m']}m ({dup_conf:.0%} match)."
                    ),
                }
            )
            return {
                "recommendation_type": AgentRecommendationType.MARK_DUPLICATE.value,
                "title": f"Flag Hazard #{hazard.id} as duplicate of #{matched_id}",
                "rationale": (
                    f"Spatial & category duplicate check matched active Hazard #{matched_id} "
                    f"({dup_data['matched_location']}, {dup_data['matched_distance_m']}m away). "
                    "Prepared duplicate triage action for NGO approval."
                ),
                "confidence": dup_conf,
                "priority": "MEDIUM",
                "suggested_repair_status": RepairStatus.DUPLICATE.value,
                "suggested_severity": eval_sev.value,
                "prepared_payload": {
                    "action": "DUPLICATE",
                    "duplicate_of_hazard_id": matched_id,
                    "distance_m": dup_data["matched_distance_m"],
                },
                "rules_triggered": rules_triggered,
                "recommended_volunteer_id": None,
                "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                "duplicate_of_hazard_id": matched_id,
            }

        # Rule 3: High confidence / high severity / high exposure -> Verify & Assign Volunteer
        high_conf_signal = analysed and conf is not None and float(conf) >= 0.72
        corroborated_signal = hazard.report_count >= 2 or (analysed and conf is not None and float(conf) >= 0.55 and not is_sim)
        urgent_corridor = eval_sev in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} or bool(road_data.get("in_accident_zone"))

        if hazard.repair_status in {
            RepairStatus.NEW_REPORT,
            RepairStatus.AI_ANALYSED,
            RepairStatus.PENDING_VERIFICATION,
        }:
            if high_conf_signal or (corroborated_signal and urgent_corridor):
                rule_id = (
                    "RULE_HIGH_CONF_PRIORITY_DISPATCH"
                    if high_conf_signal and urgent_corridor
                    else "RULE_CORROBORATED_VERIFY_AND_ASSIGN"
                )
                rules_triggered.append(
                    {
                        "rule_id": rule_id,
                        "matched": True,
                        "reason": (
                            f"Vision confidence {(conf or 0.0):.0%}, evaluated severity {eval_sev.value}, "
                            f"risk score {sev_data['risk_score']:.1f}, confirmations {hazard.report_count}."
                        ),
                    }
                )
                if top_vol:
                    brief = (
                        f"Agent triage brief: {eval_sev.value} {hazard.hazard_type.value.replace('_', ' ').lower()} "
                        f"at {hazard.location_name}. Risk {sev_data['risk_score']:.0f}/100"
                        + (" (near accident-prone zone)." if road_data.get("in_accident_zone") else ".")
                    )
                    return {
                        "recommendation_type": AgentRecommendationType.APPROVE_AND_ASSIGN_VOLUNTEER.value,
                        "title": f"Verify Hazard #{hazard.id} & dispatch {top_vol['name']}",
                        "rationale": (
                            f"Evaluated as {eval_sev.value} severity (Risk {sev_data['risk_score']:.1f}/100). "
                            f"Top volunteer {top_vol['name']} scored {top_vol['suitability_score']}/100 "
                            f"({', '.join(top_vol['reasons'][:2])}). Requires human coordinator approval."
                        ),
                        "confidence": round(max(0.65, float(conf or 0.68)), 3),
                        "priority": "URGENT" if eval_sev == SeverityLevel.CRITICAL else (
                            "HIGH" if eval_sev == SeverityLevel.HIGH else "MEDIUM"
                        ),
                        "suggested_repair_status": RepairStatus.INSPECTION_ASSIGNED.value,
                        "suggested_severity": eval_sev.value,
                        "prepared_payload": {
                            "action": "APPROVE_AND_ASSIGN",
                            "volunteer_id": top_vol["volunteer_id"],
                            "volunteer_name": top_vol["name"],
                            "inspection_notes": brief,
                        },
                        "rules_triggered": rules_triggered,
                        "recommended_volunteer_id": top_vol["volunteer_id"],
                        "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                        "duplicate_of_hazard_id": None,
                    }

                return {
                    "recommendation_type": AgentRecommendationType.VERIFY_HAZARD.value,
                    "title": f"Approve verification for Hazard #{hazard.id}",
                    "rationale": (
                        f"Evidence meets verification threshold ({eval_sev.value} severity, risk {sev_data['risk_score']:.1f}), "
                        "but no active volunteer is currently available for auto-assignment."
                    ),
                    "confidence": round(max(0.62, float(conf or 0.65)), 3),
                    "priority": "HIGH" if eval_sev in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} else "MEDIUM",
                    "suggested_repair_status": RepairStatus.VERIFIED.value,
                    "suggested_severity": eval_sev.value,
                    "prepared_payload": {"action": "APPROVE"},
                    "rules_triggered": rules_triggered,
                    "recommended_volunteer_id": None,
                    "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                    "duplicate_of_hazard_id": None,
                }

            # Rule 4: Low confidence / simulated fallback without multi-report / no image -> Request field verification
            reason_parts = []
            if not analysed:
                reason_parts.append("no road image attached")
            elif conf is not None and float(conf) < 0.72:
                reason_parts.append(f"AI confidence {(conf * 100):.0f}% is below auto-confirm threshold (72%)")
            if is_sim:
                reason_parts.append("vision ran in OpenCV simulated fallback mode")
            if hazard.report_count < 2:
                reason_parts.append("single uncorroborated report")

            rules_triggered.append(
                {
                    "rule_id": "RULE_FIELD_VERIFICATION_REQUIRED",
                    "matched": True,
                    "reason": "Human/field verification advised because: " + "; ".join(reason_parts) + ".",
                }
            )
            brief = (
                f"Field verification requested for {eval_sev.value} {hazard.hazard_type.value.replace('_', ' ').lower()} "
                f"at {hazard.location_name}: {'; '.join(reason_parts)}."
            )
            return {
                "recommendation_type": AgentRecommendationType.REQUEST_FIELD_VERIFICATION.value,
                "title": (
                    f"Request field verification via {top_vol['name']}"
                    if top_vol
                    else f"Human verification required for Hazard #{hazard.id}"
                ),
                "rationale": (
                    f"Needs human review before confirmation ({', '.join(reason_parts)}). "
                    + (
                        f"Recommended field verifier: {top_vol['name']} (suitability {top_vol['suitability_score']}/100)."
                        if top_vol
                        else "Route to NGO verification queue."
                    )
                ),
                "confidence": round(float(conf) if conf is not None else 0.45, 3),
                "priority": "HIGH" if eval_sev in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} else "MEDIUM",
                "suggested_repair_status": (
                    RepairStatus.INSPECTION_ASSIGNED.value if top_vol else RepairStatus.VERIFIED.value
                ),
                "suggested_severity": eval_sev.value,
                "prepared_payload": (
                    {
                        "action": "VERIFY_AND_ASSIGN_FIELD_CHECK",
                        "volunteer_id": top_vol["volunteer_id"],
                        "volunteer_name": top_vol["name"],
                        "inspection_notes": brief,
                    }
                    if top_vol
                    else {"action": "APPROVE"}
                ),
                "rules_triggered": rules_triggered,
                "recommended_volunteer_id": top_vol["volunteer_id"] if top_vol else None,
                "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                "duplicate_of_hazard_id": None,
            }

        # Rule 5: Verified hazard without assignment yet
        if hazard.repair_status == RepairStatus.VERIFIED and top_vol:
            rules_triggered.append(
                {
                    "rule_id": "RULE_VERIFIED_AWAITING_DISPATCH",
                    "matched": True,
                    "reason": "Verified hazard has no active volunteer assignment; prepared crew dispatch.",
                }
            )
            return {
                "recommendation_type": AgentRecommendationType.APPROVE_AND_ASSIGN_VOLUNTEER.value,
                "title": f"Dispatch {top_vol['name']} to verified Hazard #{hazard.id}",
                "rationale": (
                    f"Hazard is verified ({eval_sev.value}, Risk {sev_data['risk_score']:.1f}/100) "
                    f"with no active repair assignment. Recommended volunteer: {top_vol['name']}."
                ),
                "confidence": 0.85,
                "priority": "HIGH" if eval_sev in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} else "MEDIUM",
                "suggested_repair_status": RepairStatus.INSPECTION_ASSIGNED.value,
                "suggested_severity": eval_sev.value,
                "prepared_payload": {
                    "action": "ASSIGN_VOLUNTEER",
                    "volunteer_id": top_vol["volunteer_id"],
                    "volunteer_name": top_vol["name"],
                    "inspection_notes": f"Dispatch for verified {hazard.hazard_type.value.lower()} at {hazard.location_name}.",
                },
                "rules_triggered": rules_triggered,
                "recommended_volunteer_id": top_vol["volunteer_id"],
                "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
                "duplicate_of_hazard_id": None,
            }

        # Default: active repair already in progress
        rules_triggered.append(
            {
                "rule_id": "RULE_ACTIVE_LIFECYCLE_TRACKING",
                "matched": True,
                "reason": f"Hazard is currently in {hazard.repair_status.value}; tracking SLA and field updates.",
            }
        )
        return {
            "recommendation_type": None,
            "title": None,
            "rationale": f"Hazard #{hazard.id} is actively progressing in {hazard.repair_status.value}.",
            "confidence": 0.9,
            "priority": "LOW",
            "suggested_repair_status": hazard.repair_status.value,
            "suggested_severity": eval_sev.value,
            "prepared_payload": {},
            "rules_triggered": rules_triggered,
            "recommended_volunteer_id": top_vol["volunteer_id"] if top_vol else None,
            "recommended_ngo_id": top_ngo["ngo_id"] if top_ngo else None,
            "duplicate_of_hazard_id": None,
        }

    def triage_hazard(
        self,
        db: Session,
        hazard: HazardReport,
        trigger_type: AgentTriggerType = AgentTriggerType.NEW_REPORT_INTAKE,
        force_vision: bool = False,
        include_live_osm: bool = False,
        now: Optional[datetime] = None,
    ) -> AgentRun:
        """
        Execute the full 6-stage Hazard Intelligence Agent workflow on a report.
        Stops cleanly at HUMAN_VERIFICATION_PENDING when sensitive approval is required.
        """
        current_time = now or utcnow()
        self._supersede_open_recommendations(
            db,
            hazard.id,
            reason=f"Superseded by new agent triage run ({trigger_type.value}).",
        )

        run = AgentRun(
            hazard_id=hazard.id,
            trigger_type=trigger_type.value,
            status=AgentRunStatus.RUNNING.value,
            decision_summary="Starting Hazard Intelligence Agent orchestration...",
            started_at=current_time,
        )
        db.add(run)
        db.flush()

        # Step 1: Report received
        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=1,
            stage=AgentStage.REPORT_RECEIVED,
            step_status=AgentStepStatus.COMPLETED.value,
            tool_name="intake_report_context",
            tool_input={"hazard_id": hazard.id, "trigger": trigger_type.value},
            tool_output={
                "hazard_type": hazard.hazard_type.value,
                "area_name": hazard.area_name,
                "location_name": hazard.location_name,
                "coordinates": [hazard.latitude, hazard.longitude],
                "initial_repair_status": hazard.repair_status.value,
                "has_image_url": bool(hazard.image_url),
            },
            decision_reason=(
                f"Received {hazard.hazard_type.value} report #{hazard.id} at {hazard.location_name} "
                f"({hazard.area_name})."
            ),
        )

        # Step 2: Image analysed
        vision_res = self.registry.execute(
            "analyze_hazard_image",
            db=db,
            hazard=hazard,
            force_reanalyze=force_vision,
        )
        if vision_res.data.get("analysed") and hazard.repair_status == RepairStatus.NEW_REPORT:
            hazard.repair_status = RepairStatus.AI_ANALYSED
            hazard.verification_status = VerificationStatus.AI_ANALYSED
            db.flush()

        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=2,
            stage=AgentStage.IMAGE_ANALYSED,
            step_status=vision_res.status,
            tool_name=vision_res.tool_name,
            tool_input={"hazard_id": hazard.id, "image_url": hazard.image_url, "force_reanalyze": force_vision},
            tool_output=vision_res.data,
            decision_reason=vision_res.summary,
            duration_ms=vision_res.duration_ms,
        )

        # Step 3: Nearby & Duplicate check completed
        nearby_res = self.registry.execute(
            "check_nearby_hazards",
            db=db,
            hazard=hazard,
            radius_m=500.0,
        )
        dup_res = self.registry.execute(
            "detect_duplicate_reports",
            hazard=hazard,
            nearby_data=nearby_res.data,
        )
        dup_combined_output = {
            "nearby_summary": {
                "radius_m": nearby_res.data["radius_m"],
                "active_nearby_count": nearby_res.data["active_nearby_count"],
                "same_category_active_count": nearby_res.data["same_category_active_count"],
                "closest_distance_m": nearby_res.data["closest_distance_m"],
                "top_nearby": nearby_res.data["nearby_hazards"][:4],
            },
            "duplicate_assessment": dup_res.data,
        }
        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=3,
            stage=AgentStage.DUPLICATE_CHECK_COMPLETED,
            step_status=dup_res.status,
            tool_name=f"{nearby_res.tool_name} -> {dup_res.tool_name}",
            tool_input={"hazard_id": hazard.id, "radius_m": 500.0},
            tool_output=dup_combined_output,
            decision_reason=f"{nearby_res.summary} {dup_res.summary}",
            duration_ms=nearby_res.duration_ms + dup_res.duration_ms,
        )

        # Step 4: Road retrieval & Severity evaluation
        road_res = self.registry.execute(
            "retrieve_road_information",
            db=db,
            hazard=hazard,
            allow_live_overpass=include_live_osm,
        )
        sev_res = self.registry.execute(
            "evaluate_severity_and_risk",
            db=db,
            hazard=hazard,
            vision_data=vision_res.data,
            duplicate_data=dup_res.data,
            road_data=road_res.data,
        )
        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=4,
            stage=AgentStage.SEVERITY_EVALUATED,
            step_status=sev_res.status,
            tool_name=f"{road_res.tool_name} -> {sev_res.tool_name}",
            tool_input={"hazard_id": hazard.id, "include_live_osm": include_live_osm},
            tool_output={"road_context": road_res.data, "severity_evaluation": sev_res.data},
            decision_reason=f"{road_res.summary} {sev_res.summary}",
            duration_ms=road_res.duration_ms + sev_res.duration_ms,
        )

        # Step 5: Volunteer recommendation generated
        vol_res = self.registry.execute(
            "recommend_volunteer_or_ngo",
            db=db,
            hazard=hazard,
            evaluated_severity=sev_res.data["evaluated_severity"],
        )
        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=5,
            stage=AgentStage.VOLUNTEER_RECOMMENDATION_GENERATED,
            step_status=vol_res.status,
            tool_name=vol_res.tool_name,
            tool_input={"hazard_id": hazard.id, "evaluated_severity": sev_res.data["evaluated_severity"]},
            tool_output=vol_res.data,
            decision_reason=vol_res.summary,
            duration_ms=vol_res.duration_ms,
        )

        # Transition intake reports into PENDING_VERIFICATION when appropriate
        if hazard.repair_status in {RepairStatus.NEW_REPORT, RepairStatus.AI_ANALYSED}:
            hazard.repair_status = RepairStatus.PENDING_VERIFICATION
            hazard.verification_status = (
                VerificationStatus.AI_ANALYSED
                if vision_res.data.get("analysed")
                else VerificationStatus.PENDING_VERIFICATION
            )
            db.flush()

        # Synthesize rule-based decision & prepare human-in-the-loop recommendation
        decision = self._synthesize_decision(
            hazard=hazard,
            vision_data=vision_res.data,
            dup_data=dup_res.data,
            road_data=road_res.data,
            sev_data=sev_res.data,
            vol_data=vol_res.data,
        )
        sla_breach = evaluate_hazard_sla(hazard, now=current_time)
        age_hours = round(
            max(0.0, (current_time - ensure_utc(hazard.created_at)).total_seconds() / 3600.0), 1
        )
        sla_hours = int(sev_res.data["verification_sla_hours"])

        created_rec: Optional[AgentRecommendation] = None
        if decision["recommendation_type"]:
            created_rec = AgentRecommendation(
                run_id=run.id,
                hazard_id=hazard.id,
                recommendation_type=decision["recommendation_type"],
                title=decision["title"],
                rationale=decision["rationale"],
                confidence=decision["confidence"],
                priority="URGENT" if sla_breach else decision["priority"],
                recommended_volunteer_id=decision["recommended_volunteer_id"],
                recommended_ngo_id=decision["recommended_ngo_id"],
                duplicate_of_hazard_id=decision["duplicate_of_hazard_id"],
                suggested_severity=decision["suggested_severity"],
                suggested_repair_status=decision["suggested_repair_status"],
                prepared_payload=decision["prepared_payload"],
                rules_applied=decision["rules_triggered"] + sev_res.data.get("rules_applied", []),
                requires_human_approval=True,
                status=AgentRecommendationStatus.PENDING_APPROVAL.value,
                is_overdue_flag=sla_breach is not None,
                sla_hours=sla_breach["sla_hours"] if sla_breach else sla_hours,
                age_hours=sla_breach["age_hours"] if sla_breach else age_hours,
            )
            db.add(created_rec)
            db.flush()

            # Step 6: Human verification pending
            self._add_log(
                db=db,
                run=run,
                hazard_id=hazard.id,
                step_order=6,
                stage=AgentStage.HUMAN_VERIFICATION_PENDING,
                step_status=AgentStepStatus.PENDING_HUMAN.value,
                tool_name="human_in_the_loop_gate",
                tool_input={
                    "recommendation_id": created_rec.id,
                    "recommendation_type": created_rec.recommendation_type,
                    "requires_human_approval": True,
                },
                tool_output={
                    "recommendation_id": created_rec.id,
                    "status": created_rec.status,
                    "prepared_payload": created_rec.prepared_payload,
                    "is_overdue_flag": created_rec.is_overdue_flag,
                },
                decision_reason=(
                    f"Prepared '{created_rec.title}' ({created_rec.recommendation_type}). "
                    "Awaiting authorized NGO Coordinator or Admin approval before executing sensitive state changes."
                ),
            )
            run.status = AgentRunStatus.AWAITING_HUMAN_APPROVAL.value
            run.final_action_recommended = created_rec.recommendation_type
            run.decision_summary = created_rec.rationale
        else:
            self._add_log(
                db=db,
                run=run,
                hazard_id=hazard.id,
                step_order=6,
                stage=AgentStage.HUMAN_VERIFICATION_PENDING,
                step_status=AgentStepStatus.COMPLETED.value,
                tool_name="human_in_the_loop_gate",
                tool_input={"hazard_id": hazard.id, "repair_status": hazard.repair_status.value},
                tool_output={"requires_human_approval": False, "repair_status": hazard.repair_status.value},
                decision_reason=decision["rationale"],
            )
            run.status = AgentRunStatus.COMPLETED.value
            run.final_action_recommended = "MONITOR_ACTIVE_REPAIR"
            run.decision_summary = decision["rationale"]

        run.rules_triggered = decision["rules_triggered"] + sev_res.data.get("rules_applied", [])
        run.context_snapshot = {
            "vision_analysed": bool(vision_res.data.get("analysed")),
            "confidence_score": vision_res.data.get("confidence_score"),
            "is_duplicate_candidate": bool(dup_res.data.get("is_duplicate_candidate")),
            "matched_hazard_id": dup_res.data.get("matched_hazard_id"),
            "evaluated_severity": sev_res.data.get("evaluated_severity"),
            "risk_score": sev_res.data.get("risk_score"),
            "in_accident_zone": bool(road_res.data.get("in_accident_zone")),
            "recommended_volunteer": (
                vol_res.data["recommended_volunteer"]["name"]
                if vol_res.data.get("recommended_volunteer")
                else None
            ),
            "is_overdue": sla_breach is not None,
        }
        run.completed_at = utcnow()
        db.flush()
        return run

    def review_repair_evidence(self, db: Session, hazard: HazardReport) -> AgentRun:
        """Agent review run when repair evidence is submitted; prepares resolution approval."""
        self._supersede_open_recommendations(
            db,
            hazard.id,
            reason="Superseded by repair evidence submission review.",
        )
        run = AgentRun(
            hazard_id=hazard.id,
            trigger_type=AgentTriggerType.REPAIR_EVIDENCE_REVIEW.value,
            status=AgentRunStatus.AWAITING_HUMAN_APPROVAL.value,
            final_action_recommended=AgentRecommendationType.APPROVE_RESOLUTION.value,
            decision_summary=(
                f"Repair evidence submitted for Hazard #{hazard.id}; awaiting NGO/Admin sign-off to mark RESOLVED."
            ),
            rules_triggered=[
                {
                    "rule_id": "RULE_EVIDENCE_READY_FOR_CLOSURE",
                    "matched": True,
                    "reason": "Repair completion notes/photo received; human approval required to resolve hazard.",
                }
            ],
            started_at=utcnow(),
            completed_at=utcnow(),
        )
        db.add(run)
        db.flush()

        ev_count = len(hazard.repair_evidence or [])
        latest_ev = (hazard.repair_evidence or [])[-1] if ev_count else None
        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=1,
            stage=AgentStage.REPAIR_EVIDENCE_EVALUATED,
            step_status=AgentStepStatus.COMPLETED.value,
            tool_name="inspect_repair_evidence",
            tool_input={"hazard_id": hazard.id, "evidence_count": ev_count},
            tool_output={
                "evidence_count": ev_count,
                "has_after_photo": bool(latest_ev and latest_ev.image_url),
                "latest_notes": latest_ev.notes if latest_ev else "",
            },
            decision_reason=(
                f"Inspected {ev_count} repair evidence submission(s) for Hazard #{hazard.id}; "
                "prepared closure recommendation."
            ),
        )

        rec = AgentRecommendation(
            run_id=run.id,
            hazard_id=hazard.id,
            recommendation_type=AgentRecommendationType.APPROVE_RESOLUTION.value,
            title=f"Approve repair evidence & resolve Hazard #{hazard.id}",
            rationale=(
                f"Field evidence submitted ({ev_count} submission(s)). "
                "Marking a road hazard RESOLVED drops active risk score to 0.0 and requires human approval."
            ),
            confidence=0.9,
            priority="HIGH" if hazard.severity in {SeverityLevel.HIGH, SeverityLevel.CRITICAL} else "MEDIUM",
            suggested_severity=hazard.severity.value,
            suggested_repair_status=RepairStatus.RESOLVED.value,
            prepared_payload={"target_status": RepairStatus.RESOLVED.value},
            rules_applied=run.rules_triggered,
            requires_human_approval=True,
            status=AgentRecommendationStatus.PENDING_APPROVAL.value,
            sla_hours=24,
            age_hours=0.0,
        )
        db.add(rec)
        db.flush()

        self._add_log(
            db=db,
            run=run,
            hazard_id=hazard.id,
            step_order=2,
            stage=AgentStage.HUMAN_VERIFICATION_PENDING,
            step_status=AgentStepStatus.PENDING_HUMAN.value,
            tool_name="human_in_the_loop_gate",
            tool_input={"recommendation_id": rec.id},
            tool_output={"recommendation_type": rec.recommendation_type, "status": rec.status},
            decision_reason="Prepared RESOLVED transition; awaiting NGO Coordinator or Admin approval.",
        )
        return run

    def run_overdue_monitor_sweep(self, db: Session, now: Optional[datetime] = None) -> Dict[str, Any]:
        """Scan open reports for SLA breaches, flag overdue cases, and prepare escalation recommendations."""
        current = now or utcnow()
        monitor_res = self.registry.execute("monitor_pending_and_overdue", db=db, now=current)
        overdue_cases = monitor_res.data.get("overdue_cases", [])

        run = AgentRun(
            hazard_id=None,
            trigger_type=AgentTriggerType.OVERDUE_MONITOR_SWEEP.value,
            status=(
                AgentRunStatus.AWAITING_HUMAN_APPROVAL.value
                if overdue_cases
                else AgentRunStatus.COMPLETED.value
            ),
            final_action_recommended=(
                AgentRecommendationType.ESCALATE_OVERDUE.value if overdue_cases else "ALL_WITHIN_SLA"
            ),
            decision_summary=monitor_res.summary,
            rules_triggered=[
                {
                    "rule_id": "RULE_SLA_OVERDUE_MONITOR",
                    "matched": len(overdue_cases) > 0,
                    "reason": monitor_res.summary,
                }
            ],
            context_snapshot={
                "scanned_count": monitor_res.data["scanned_count"],
                "overdue_count": monitor_res.data["overdue_count"],
            },
            started_at=current,
            completed_at=current,
        )
        db.add(run)
        db.flush()

        self._add_log(
            db=db,
            run=run,
            hazard_id=None,
            step_order=1,
            stage=AgentStage.OVERDUE_CHECK_COMPLETED,
            step_status=monitor_res.status,
            tool_name=monitor_res.tool_name,
            tool_input={"checked_at": current.isoformat()},
            tool_output=monitor_res.data,
            decision_reason=monitor_res.summary,
            duration_ms=monitor_res.duration_ms,
        )

        flagged_rec_ids: List[int] = []
        for idx, item in enumerate(overdue_cases, start=2):
            hid = item["hazard_id"]
            open_rec = (
                db.query(AgentRecommendation)
                .filter(
                    AgentRecommendation.hazard_id == hid,
                    AgentRecommendation.status == AgentRecommendationStatus.PENDING_APPROVAL.value,
                )
                .first()
            )
            if open_rec:
                open_rec.is_overdue_flag = True
                open_rec.sla_hours = item["sla_hours"]
                open_rec.age_hours = item["age_hours"]
                open_rec.priority = "URGENT"
                flagged_rec_ids.append(open_rec.id)
                self._add_log(
                    db=db,
                    run=run,
                    hazard_id=hid,
                    step_order=idx,
                    stage=AgentStage.OVERDUE_CHECK_COMPLETED,
                    step_status=AgentStepStatus.FLAGGED.value,
                    tool_name="flag_overdue_recommendation",
                    tool_input={"hazard_id": hid, "recommendation_id": open_rec.id},
                    tool_output=item,
                    decision_reason=(
                        f"Flagged Hazard #{hid} ({item['location_name']}) as overdue: "
                        f"{item['age_hours']}h elapsed vs {item['sla_hours']}h SLA ({item['overdue_category']})."
                    ),
                )
            else:
                hazard = db.query(HazardReport).filter(HazardReport.id == hid).first()
                if not hazard:
                    continue
                vol_res = self.registry.execute(
                    "recommend_volunteer_or_ngo",
                    db=db,
                    hazard=hazard,
                    evaluated_severity=hazard.severity.value,
                )
                top_vol = vol_res.data.get("recommended_volunteer")
                top_ngo = vol_res.data.get("recommended_ngo")
                esc_rec = AgentRecommendation(
                    run_id=run.id,
                    hazard_id=hid,
                    recommendation_type=AgentRecommendationType.ESCALATE_OVERDUE.value,
                    title=f"Escalate overdue Hazard #{hid} ({item['hours_overdue']}h past SLA)",
                    rationale=(
                        f"{item['overdue_category'].replace('_', ' ').title()}: Hazard #{hid} has remained in "
                        f"{item['repair_status']} for {item['age_hours']}h (SLA {item['sla_hours']}h). "
                        + (
                            f"Suggested backup volunteer: {top_vol['name']}."
                            if top_vol
                            else "Requires urgent coordinator intervention."
                        )
                    ),
                    confidence=0.95,
                    priority="URGENT",
                    recommended_volunteer_id=top_vol["volunteer_id"] if top_vol else None,
                    recommended_ngo_id=top_ngo["ngo_id"] if top_ngo else None,
                    suggested_severity=hazard.severity.value,
                    suggested_repair_status=hazard.repair_status.value,
                    prepared_payload={
                        "action": "ESCALATE_OVERDUE",
                        "overdue_category": item["overdue_category"],
                        "volunteer_id": top_vol["volunteer_id"] if top_vol else None,
                        "volunteer_name": top_vol["name"] if top_vol else None,
                    },
                    rules_applied=[
                        {
                            "rule_id": "RULE_SLA_BREACH_ESCALATION",
                            "matched": True,
                            "reason": (
                                f"{item['age_hours']}h elapsed exceeds {item['sla_hours']}h SLA "
                                f"for {item['severity']} {item['repair_status']}."
                            ),
                        }
                    ],
                    requires_human_approval=True,
                    status=AgentRecommendationStatus.PENDING_APPROVAL.value,
                    is_overdue_flag=True,
                    sla_hours=item["sla_hours"],
                    age_hours=item["age_hours"],
                )
                db.add(esc_rec)
                db.flush()
                flagged_rec_ids.append(esc_rec.id)
                self._add_log(
                    db=db,
                    run=run,
                    hazard_id=hid,
                    step_order=idx,
                    stage=AgentStage.OVERDUE_CHECK_COMPLETED,
                    step_status=AgentStepStatus.FLAGGED.value,
                    tool_name="create_overdue_escalation",
                    tool_input={"hazard_id": hid},
                    tool_output={**item, "recommendation_id": esc_rec.id},
                    decision_reason=(
                        f"Created overdue escalation recommendation #{esc_rec.id} for Hazard #{hid} "
                        f"({item['hours_overdue']}h over SLA)."
                    ),
                )

        db.commit()
        return {
            "run_id": run.id,
            "scanned_count": monitor_res.data["scanned_count"],
            "overdue_count": monitor_res.data["overdue_count"],
            "overdue_cases": overdue_cases,
            "flagged_recommendation_ids": flagged_rec_ids,
        }

    def decide_recommendation(
        self,
        db: Session,
        rec_id: int,
        actor: User,
        decision: str,
        volunteer_id: Optional[int] = None,
        severity: Optional[SeverityLevel] = None,
        notes: str = "",
    ) -> AgentRecommendation:
        """
        Execute or reject a prepared recommendation after explicit human approval.
        Strictly enforces NGO_COORDINATOR / ADMIN authorization.
        """
        if actor.role not in {UserRole.NGO_COORDINATOR, UserRole.ADMIN}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only NGO Coordinators or Administrators may approve or reject agent actions.",
            )

        rec = db.query(AgentRecommendation).filter(AgentRecommendation.id == rec_id).first()
        if not rec:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent recommendation not found.")

        if rec.status != AgentRecommendationStatus.PENDING_APPROVAL.value:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Recommendation #{rec.id} is already {rec.status}.",
            )

        hazard = db.query(HazardReport).filter(HazardReport.id == rec.hazard_id).first()
        if not hazard:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated hazard not found.")

        clean_notes = notes.strip()
        if decision == "REJECT":
            rec.status = AgentRecommendationStatus.REJECTED.value
            rec.decided_by = actor.id
            rec.decided_at = utcnow()
            rec.decision_notes = clean_notes or f"Rejected by {actor.name}."
            if rec.run:
                rec.run.status = AgentRunStatus.COMPLETED.value

            self._add_log(
                db=db,
                run=rec.run,
                hazard_id=hazard.id,
                step_order=len(rec.run.activities) + 1 if rec.run else 7,
                stage=AgentStage.HUMAN_DECISION_RECORDED,
                step_status=AgentStepStatus.COMPLETED.value,
                tool_name="human_approval_gate",
                tool_input={"recommendation_id": rec.id, "decision": "REJECT", "actor": actor.name},
                tool_output={"status": rec.status, "hazard_repair_status": hazard.repair_status.value},
                decision_reason=(
                    f"{actor.name} ({actor.role.value}) rejected recommendation '{rec.title}'. "
                    f"No sensitive workflow state was mutated."
                ),
            )
            db.commit()
            db.refresh(rec)
            return rec

        # APPROVE or MODIFY_AND_APPROVE
        is_modified = decision == "MODIFY_AND_APPROVE"
        if severity is not None and severity != hazard.severity:
            hazard.severity = severity
            is_modified = True

        rec_type = rec.recommendation_type
        action_summary = ""

        if rec_type in {
            AgentRecommendationType.APPROVE_AND_ASSIGN_VOLUNTEER.value,
            AgentRecommendationType.REQUEST_FIELD_VERIFICATION.value,
        }:
            target_vol_id = volunteer_id or rec.recommended_volunteer_id
            if volunteer_id is not None and volunteer_id != rec.recommended_volunteer_id:
                is_modified = True

            if hazard.repair_status in {
                RepairStatus.NEW_REPORT,
                RepairStatus.AI_ANALYSED,
                RepairStatus.PENDING_VERIFICATION,
            }:
                validate_status_transition(hazard.repair_status, RepairStatus.VERIFIED, actor.role)
                hazard.repair_status = RepairStatus.VERIFIED
                hazard.verification_status = VerificationStatus.VERIFIED

            if target_vol_id is not None:
                volunteer = (
                    db.query(User)
                    .filter(
                        User.id == target_vol_id,
                        User.role == UserRole.VOLUNTEER,
                        User.is_active.is_(True),
                    )
                    .first()
                )
                if not volunteer:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Selected active volunteer not found.",
                    )
                validate_status_transition(hazard.repair_status, RepairStatus.INSPECTION_ASSIGNED, actor.role)
                brief = (
                    clean_notes
                    or (rec.prepared_payload or {}).get("inspection_notes")
                    or f"Human-approved agent dispatch for Hazard #{hazard.id}."
                )
                assignment = VolunteerAssignment(
                    hazard_id=hazard.id,
                    volunteer_id=volunteer.id,
                    assigned_by=actor.id,
                    status=AssignmentStatus.ASSIGNED,
                    inspection_notes=brief,
                )
                db.add(assignment)
                hazard.repair_status = RepairStatus.INSPECTION_ASSIGNED
                hazard.verification_status = VerificationStatus.VERIFIED
                action_summary = f"Verified hazard & assigned {volunteer.name} ({RepairStatus.INSPECTION_ASSIGNED.value})."
            else:
                action_summary = f"Verified hazard ({RepairStatus.VERIFIED.value})."

        elif rec_type == AgentRecommendationType.VERIFY_HAZARD.value:
            validate_status_transition(hazard.repair_status, RepairStatus.VERIFIED, actor.role)
            hazard.repair_status = RepairStatus.VERIFIED
            hazard.verification_status = VerificationStatus.VERIFIED
            action_summary = f"Confirmed & verified hazard ({RepairStatus.VERIFIED.value})."

        elif rec_type == AgentRecommendationType.MARK_DUPLICATE.value:
            validate_status_transition(hazard.repair_status, RepairStatus.DUPLICATE, actor.role)
            hazard.repair_status = RepairStatus.DUPLICATE
            hazard.verification_status = VerificationStatus.DUPLICATE
            dup_ref = rec.duplicate_of_hazard_id
            note_line = f"[Agent + {actor.name}]: Confirmed duplicate of Hazard #{dup_ref}."
            hazard.notes = f"{hazard.notes}\n{note_line}".strip()
            action_summary = f"Marked duplicate of Hazard #{dup_ref}."

        elif rec_type == AgentRecommendationType.APPROVE_RESOLUTION.value:
            validate_status_transition(hazard.repair_status, RepairStatus.RESOLVED, actor.role)
            hazard.repair_status = RepairStatus.RESOLVED
            hazard.verification_status = sync_verification_from_repair(RepairStatus.RESOLVED)
            for assign in (
                db.query(VolunteerAssignment).filter(VolunteerAssignment.hazard_id == hazard.id).all()
            ):
                assign.status = AssignmentStatus.COMPLETED
                assign.completed_at = utcnow()
            action_summary = "Approved repair evidence and marked hazard RESOLVED."

        elif rec_type == AgentRecommendationType.ESCALATE_OVERDUE.value:
            target_vol_id = volunteer_id or (
                rec.recommended_volunteer_id
                if hazard.repair_status in {RepairStatus.PENDING_VERIFICATION, RepairStatus.VERIFIED}
                else None
            )
            if target_vol_id is not None and hazard.repair_status in {
                RepairStatus.NEW_REPORT,
                RepairStatus.AI_ANALYSED,
                RepairStatus.PENDING_VERIFICATION,
                RepairStatus.VERIFIED,
            }:
                volunteer = (
                    db.query(User)
                    .filter(
                        User.id == target_vol_id,
                        User.role == UserRole.VOLUNTEER,
                        User.is_active.is_(True),
                    )
                    .first()
                )
                if not volunteer:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Selected active volunteer not found.",
                    )
                if hazard.repair_status in {
                    RepairStatus.NEW_REPORT,
                    RepairStatus.AI_ANALYSED,
                    RepairStatus.PENDING_VERIFICATION,
                }:
                    validate_status_transition(hazard.repair_status, RepairStatus.VERIFIED, actor.role)
                    hazard.repair_status = RepairStatus.VERIFIED
                    hazard.verification_status = VerificationStatus.VERIFIED
                validate_status_transition(hazard.repair_status, RepairStatus.INSPECTION_ASSIGNED, actor.role)
                db.add(
                    VolunteerAssignment(
                        hazard_id=hazard.id,
                        volunteer_id=volunteer.id,
                        assigned_by=actor.id,
                        status=AssignmentStatus.ASSIGNED,
                        inspection_notes=clean_notes or f"Overdue escalation dispatched by {actor.name}.",
                    )
                )
                hazard.repair_status = RepairStatus.INSPECTION_ASSIGNED
                hazard.verification_status = VerificationStatus.VERIFIED
                action_summary = f"Escalated overdue hazard & assigned {volunteer.name}."
            else:
                note_line = f"[Overdue Escalation acknowledged by {actor.name}]: {clean_notes or 'Priority follow-up triggered.'}"
                hazard.notes = f"{hazard.notes}\n{note_line}".strip()
                action_summary = "Overdue escalation reviewed and prioritized by coordinator."

        if clean_notes and rec_type != AgentRecommendationType.MARK_DUPLICATE.value:
            hazard.notes = f"{hazard.notes}\n[Human Approval by {actor.name}]: {clean_notes}".strip()

        hazard.risk_score = score_hazard_model(hazard)["score"]
        rec.status = (
            AgentRecommendationStatus.MODIFIED_APPROVED.value
            if is_modified
            else AgentRecommendationStatus.APPROVED.value
        )
        rec.decided_by = actor.id
        rec.decided_at = utcnow()
        rec.decision_notes = clean_notes or action_summary
        if rec.run:
            rec.run.status = AgentRunStatus.COMPLETED.value

        self._add_log(
            db=db,
            run=rec.run,
            hazard_id=hazard.id,
            step_order=len(rec.run.activities) + 1 if rec.run else 7,
            stage=AgentStage.HUMAN_DECISION_RECORDED,
            step_status=AgentStepStatus.COMPLETED.value,
            tool_name="human_approval_gate",
            tool_input={
                "recommendation_id": rec.id,
                "decision": decision,
                "actor": actor.name,
                "volunteer_id": volunteer_id,
                "severity": severity.value if severity else None,
            },
            tool_output={
                "recommendation_status": rec.status,
                "new_repair_status": hazard.repair_status.value,
                "new_risk_score": hazard.risk_score,
            },
            decision_reason=f"{actor.name} ({actor.role.value}) approved agent action: {action_summary}",
        )

        db.commit()
        db.refresh(rec)
        return rec

    def reconcile_direct_human_action(
        self,
        db: Session,
        hazard: HazardReport,
        actor: User,
        action_description: str,
    ) -> None:
        """Keep agent logs and pending recommendations truthful when humans act via direct workflow endpoints."""
        open_recs = (
            db.query(AgentRecommendation)
            .filter(
                AgentRecommendation.hazard_id == hazard.id,
                AgentRecommendation.status == AgentRecommendationStatus.PENDING_APPROVAL.value,
            )
            .all()
        )
        for rec in open_recs:
            rec.status = AgentRecommendationStatus.SUPERSEDED.value
            rec.decided_by = actor.id
            rec.decided_at = utcnow()
            rec.decision_notes = f"Direct workflow action by {actor.name}: {action_description}"
            if rec.run:
                rec.run.status = AgentRunStatus.COMPLETED.value

        latest_run = (
            db.query(AgentRun)
            .filter(AgentRun.hazard_id == hazard.id)
            .order_by(AgentRun.started_at.desc(), AgentRun.id.desc())
            .first()
        )
        if latest_run:
            self._add_log(
                db=db,
                run=latest_run,
                hazard_id=hazard.id,
                step_order=len(latest_run.activities) + 1,
                stage=AgentStage.HUMAN_DECISION_RECORDED,
                step_status=AgentStepStatus.COMPLETED.value,
                tool_name="direct_workflow_sync",
                tool_input={"actor": actor.name, "role": actor.role.value},
                tool_output={
                    "repair_status": hazard.repair_status.value,
                    "verification_status": hazard.verification_status.value,
                    "risk_score": hazard.risk_score,
                },
                decision_reason=f"{actor.name} ({actor.role.value}) executed direct workflow update: {action_description}",
            )


hazard_agent = HazardIntelligenceAgent()
