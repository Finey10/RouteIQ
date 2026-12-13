import io
import cv2
import numpy as np


def _login(client, email: str, password: str = "RouteIQ@123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def _make_sample_road_png() -> bytes:
    img = np.full((240, 320, 3), 125, dtype=np.uint8)
    cv2.circle(img, (160, 175), 36, (30, 30, 30), -1)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_agent_intake_with_uploaded_image_and_6_stages(client):
    commuter_tok = _login(client, "commuter@routeiq.demo")
    ngo_tok = _login(client, "ngo@routeiq.demo")
    vol_tok = _login(client, "volunteer@routeiq.demo")

    # Upload road image WITHOUT pre-running /api/ai/detect so agent vision tool runs on disk
    up = client.post(
        "/api/hazards/upload-image",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        files={"file": ("silkboard_pothole.png", io.BytesIO(_make_sample_road_png()), "image/png")},
    )
    assert up.status_code == 200
    image_url = up.json()["image_url"]

    # Create hazard inside Silk Board AccidentZone / Highway corridor
    created = client.post(
        "/api/hazards",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={
            "hazard_type": "POTHOLE",
            "latitude": 12.9173,
            "longitude": 77.6229,
            "location_name": "Silk Board Outer Ring Merge Approach",
            "area_name": "Silk Board",
            "description": "Large wheel-trap pothole right on merge lane.",
            "severity": "MEDIUM",
            "image_url": image_url,
        },
    )
    assert created.status_code == 201, created.text
    hazard = created.json()
    hazard_id = hazard["id"]

    # Agent must NOT confirm or assign without human approval
    assert hazard["repair_status"] == "PENDING_VERIFICATION"
    assert hazard["assignments"] == []
    # Vision tool executed on uploaded image
    assert hazard["confidence_score"] is not None
    assert hazard["confidence_score"] > 0
    assert hazard["ai_detections"] is not None and len(hazard["ai_detections"]) >= 1
    # Road information tool bumped exposure weight due to HIGHWAY + AccidentZone
    assert hazard["road_exposure_weight"] > 1.0

    # Inspect full agent trace
    trace_resp = client.get(f"/api/agent/hazards/{hazard_id}")
    assert trace_resp.status_code == 200, trace_resp.text
    trace = trace_resp.json()
    assert trace["latest_run"] is not None
    stages = [a["stage"] for a in trace["latest_run"]["activities"]]
    assert stages == [
        "REPORT_RECEIVED",
        "IMAGE_ANALYSED",
        "DUPLICATE_CHECK_COMPLETED",
        "SEVERITY_EVALUATED",
        "VOLUNTEER_RECOMMENDATION_GENERATED",
        "HUMAN_VERIFICATION_PENDING",
    ]
    stage_labels = [a["stage_label"] for a in trace["latest_run"]["activities"]]
    assert stage_labels == [
        "Report received",
        "Image analysed",
        "Duplicate check completed",
        "Severity evaluated",
        "Volunteer recommendation generated",
        "Human verification pending",
    ]
    assert trace["latest_run"]["activities"][1]["step_status"] == "COMPLETED"
    assert trace["latest_run"]["activities"][1]["tool_name"] == "analyze_hazard_image"

    pending_rec = trace["pending_recommendation"]
    assert pending_rec is not None
    assert pending_rec["status"] == "PENDING_APPROVAL"
    assert pending_rec["requires_human_approval"] is True
    assert pending_rec["recommended_volunteer_id"] is not None

    # Human-in-the-loop RBAC: Commuter and Volunteer are forbidden from approving agent actions
    for tok in (commuter_tok, vol_tok):
        denied = client.post(
            f"/api/agent/recommendations/{pending_rec['id']}/decide",
            headers={"Authorization": f"Bearer {tok}"},
            json={"decision": "APPROVE"},
        )
        assert denied.status_code == 403

    # NGO Coordinator approves the prepared recommendation -> executes verify + volunteer assign
    approved = client.post(
        f"/api/agent/recommendations/{pending_rec['id']}/decide",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"decision": "APPROVE", "notes": "Approved agent dispatch for Silk Board pothole."},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "APPROVED"

    updated_hazard = client.get(f"/api/hazards/{hazard_id}").json()
    assert updated_hazard["repair_status"] == "INSPECTION_ASSIGNED"
    assert len(updated_hazard["assignments"]) == 1

    # Trace now includes HUMAN_DECISION_RECORDED
    after_trace = client.get(f"/api/agent/hazards/{hazard_id}").json()
    assert any(a["stage"] == "HUMAN_DECISION_RECORDED" for a in after_trace["latest_run"]["activities"])


def test_agent_honestly_skips_vision_when_no_image_and_handles_reject(client):
    commuter_tok = _login(client, "commuter@routeiq.demo")
    ngo_tok = _login(client, "ngo@routeiq.demo")

    created = client.post(
        "/api/hazards",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={
            "hazard_type": "BROKEN_SURFACE",
            "latitude": 12.9612,
            "longitude": 77.6115,
            "location_name": "Richmond Road Side Lane",
            "area_name": "Richmond Town",
            "description": "Loose aggregate patches near bus shelter.",
            "severity": "LOW",
        },
    )
    assert created.status_code == 201
    hazard_id = created.json()["id"]

    trace = client.get(f"/api/agent/hazards/{hazard_id}").json()
    image_step = next(a for a in trace["latest_run"]["activities"] if a["stage"] == "IMAGE_ANALYSED")
    assert image_step["step_status"] == "SKIPPED"
    assert image_step["tool_output"]["analysed"] is False

    rec = trace["pending_recommendation"]
    assert rec["recommendation_type"] == "REQUEST_FIELD_VERIFICATION"

    # Rejecting must leave hazard unverified in PENDING_VERIFICATION
    rej = client.post(
        f"/api/agent/recommendations/{rec['id']}/decide",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"decision": "REJECT", "notes": "Insufficient details for dispatch right now."},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "REJECTED"

    hazard_after = client.get(f"/api/hazards/{hazard_id}").json()
    assert hazard_after["repair_status"] == "PENDING_VERIFICATION"
    assert hazard_after["assignments"] == []


def test_agent_duplicate_detection_and_human_approval(client):
    commuter_tok = _login(client, "commuter@routeiq.demo")
    ngo_tok = _login(client, "ngo@routeiq.demo")

    # Submit near seeded Koramangala Critical Pothole (12.9352, 77.6245)
    created = client.post(
        "/api/hazards",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={
            "hazard_type": "POTHOLE",
            "latitude": 12.93525,
            "longitude": 77.62455,
            "location_name": "80 Feet Road Koramangala Sony World",
            "area_name": "Koramangala",
            "description": "Same deep pothole near Sony World signal.",
            "severity": "HIGH",
        },
    )
    assert created.status_code == 201
    hazard = created.json()
    # Must NOT auto-mark DUPLICATE without human approval
    assert hazard["repair_status"] == "PENDING_VERIFICATION"

    trace = client.get(f"/api/agent/hazards/{hazard['id']}").json()
    dup_step = next(a for a in trace["latest_run"]["activities"] if a["stage"] == "DUPLICATE_CHECK_COMPLETED")
    assert dup_step["step_status"] == "FLAGGED"
    assert dup_step["tool_output"]["duplicate_assessment"]["is_duplicate_candidate"] is True

    rec = trace["pending_recommendation"]
    assert rec["recommendation_type"] == "MARK_DUPLICATE"
    assert rec["duplicate_of_hazard_id"] is not None

    # NGO approves duplicate flag -> hazard becomes DUPLICATE and risk_score drops to 0.0
    approved = client.post(
        f"/api/agent/recommendations/{rec['id']}/decide",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"decision": "APPROVE", "notes": "Confirmed duplicate of existing Koramangala pothole."},
    )
    assert approved.status_code == 200
    hazard_after = client.get(f"/api/hazards/{hazard['id']}").json()
    assert hazard_after["repair_status"] == "DUPLICATE"
    assert hazard_after["risk_score"] == 0.0


def test_agent_overdue_monitoring_and_overview(client):
    ngo_tok = _login(client, "ngo@routeiq.demo")

    monitor_resp = client.post(
        "/api/agent/monitor",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert monitor_resp.status_code == 200, monitor_resp.text
    monitor_data = monitor_resp.json()
    assert monitor_data["scanned_count"] >= 8
    assert monitor_data["overdue_count"] >= 1

    overview_resp = client.get(
        "/api/agent/overview",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert overview_resp.status_code == 200, overview_resp.text
    overview = overview_resp.json()
    assert overview["total_runs"] >= 1
    assert overview["total_tool_calls"] >= 5
    assert overview["overdue_count"] >= 1
    assert len(overview["registered_tools"]) == 7


def test_agent_repair_evidence_resolution_approval(client):
    ngo_tok = _login(client, "ngo@routeiq.demo")
    vol_tok = _login(client, "volunteer@routeiq.demo")

    # Seeded Hazard #2 (Silk Board Waterlogging) is INSPECTION_ASSIGNED to Vikram Volunteer
    hazards = client.get("/api/hazards").json()
    silk_board = next(h for h in hazards if h["repair_status"] == "INSPECTION_ASSIGNED")
    hid = silk_board["id"]

    prog = client.post(
        f"/api/hazards/{hid}/transition",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"target_status": "REPAIR_IN_PROGRESS", "notes": "Started clearing drain"},
    )
    assert prog.status_code == 200

    ev = client.post(
        f"/api/hazards/{hid}/evidence",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"notes": "Cleared storm drain grating and verified drainage."},
    )
    assert ev.status_code == 200
    assert ev.json()["repair_status"] == "REPAIR_EVIDENCE_SUBMITTED"

    trace = client.get(f"/api/agent/hazards/{hid}").json()
    pending = trace["pending_recommendation"]
    assert pending is not None
    assert pending["recommendation_type"] == "APPROVE_RESOLUTION"
    assert pending["requires_human_approval"] is True

    # Volunteer cannot approve resolution
    denied = client.post(
        f"/api/agent/recommendations/{pending['id']}/decide",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"decision": "APPROVE"},
    )
    assert denied.status_code == 403

    # NGO Coordinator approves resolution -> RESOLVED + risk score 0.0
    approved = client.post(
        f"/api/agent/recommendations/{pending['id']}/decide",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"decision": "APPROVE", "notes": "Verified drain clearance evidence."},
    )
    assert approved.status_code == 200, approved.text
    after = client.get(f"/api/hazards/{hid}").json()
    assert after["repair_status"] == "RESOLVED"
    assert after["risk_score"] == 0.0
