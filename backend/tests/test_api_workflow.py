import io
import cv2
import numpy as np


def _login(client, email: str, password: str = "RouteIQ@123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def _make_sample_road_png() -> bytes:
    img = np.full((240, 320, 3), 120, dtype=np.uint8)
    # Draw a dark pothole-like circle in the lower road region
    cv2.circle(img, (160, 175), 34, (35, 35, 35), -1)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_health_and_demo_seed_present(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    hazards = client.get("/api/hazards")
    assert hazards.status_code == 200
    assert len(hazards.json()) >= 8

    zones = client.get("/api/accident-zones")
    assert zones.status_code == 200
    assert len(zones.json()) >= 2
    assert zones.json()[0]["is_demo"] is True


def test_register_and_prevent_self_admin(client):
    resp = client.post(
        "/api/auth/register",
        json={
            "name": "Test Rider",
            "email": "rider@test.example",
            "password": "StrongPassword1",
            "role": "ADMIN",  # Must be downgraded to COMMUTER
            "city": "Bengaluru",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["user"]["role"] == "COMMUTER"


def test_ai_detection_and_upload_validation(client):
    bad = client.post(
        "/api/ai/detect",
        files={"file": ("evil.txt", b"not an image", "text/plain")},
    )
    assert bad.status_code == 400

    png_bytes = _make_sample_road_png()
    ok = client.post(
        "/api/ai/detect",
        files={"file": ("road.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert ok.status_code == 200, ok.text
    payload = ok.json()
    assert payload["model_status"] in {"YOLO_LIVE", "FALLBACK_SIMULATED"}
    assert len(payload["detections"]) >= 1


def test_end_to_end_report_verify_assign_repair_resolve(client):
    commuter_tok = _login(client, "commuter@routeiq.demo")
    ngo_tok = _login(client, "ngo@routeiq.demo")
    vol_tok = _login(client, "volunteer@routeiq.demo")

    # 1. Commuter uploads photo & creates hazard report
    png_bytes = _make_sample_road_png()
    up = client.post(
        "/api/hazards/upload-image",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        files={"file": ("pothole.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert up.status_code == 200
    image_url = up.json()["image_url"]

    create_resp = client.post(
        "/api/hazards",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={
            "hazard_type": "POTHOLE",
            "latitude": 12.9415,
            "longitude": 77.6211,
            "location_name": "Test Koramangala Link Rd",
            "area_name": "Koramangala",
            "description": "Deep crater near turning.",
            "notes": "Captured safely while parked.",
            "severity": "HIGH",
            "confidence_score": 0.78,
            "ai_is_simulated": True,
            "image_url": image_url,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    hazard_id = create_resp.json()["id"]
    assert create_resp.json()["risk_score"] > 0

    # 2. Commuter is blocked from NGO verification
    forbidden_verify = client.post(
        f"/api/hazards/{hazard_id}/verify",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={"action": "APPROVE"},
    )
    assert forbidden_verify.status_code == 403

    # 3. Another user confirms hazard (duplicate confirmation blocked)
    conf_ok = client.post(
        f"/api/hazards/{hazard_id}/confirm",
        headers={"Authorization": f"Bearer {vol_tok}"},
    )
    assert conf_ok.status_code == 200
    assert conf_ok.json()["report_count"] == 2

    conf_dup = client.post(
        f"/api/hazards/{hazard_id}/confirm",
        headers={"Authorization": f"Bearer {vol_tok}"},
    )
    assert conf_dup.status_code == 409

    # 4. NGO verifies & assigns to Vikram Volunteer
    ver = client.post(
        f"/api/hazards/{hazard_id}/verify",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"action": "APPROVE", "notes": "Confirmed via photo"},
    )
    assert ver.status_code == 200
    assert ver.json()["repair_status"] == "VERIFIED"

    vols = client.get(
        "/api/ngo/volunteers",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    ).json()
    vikram = next(v for v in vols if v["email"] == "volunteer@routeiq.demo")

    assign = client.post(
        f"/api/hazards/{hazard_id}/assign",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"volunteer_id": vikram["id"], "inspection_notes": "Patch with cold mix"},
    )
    assert assign.status_code == 200
    assert assign.json()["repair_status"] == "INSPECTION_ASSIGNED"

    # 5. Volunteer marks in-progress and submits repair evidence
    prog = client.post(
        f"/api/hazards/{hazard_id}/transition",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"target_status": "REPAIR_IN_PROGRESS", "notes": "Crew arrived"},
    )
    assert prog.status_code == 200

    ev = client.post(
        f"/api/hazards/{hazard_id}/evidence",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"notes": "Cold asphalt compacted cleanly.", "image_url": image_url},
    )
    assert ev.status_code == 200
    assert ev.json()["repair_status"] == "REPAIR_EVIDENCE_SUBMITTED"

    # 6. NGO closes out to RESOLVED -> risk score drops to 0.0
    resolved = client.post(
        f"/api/hazards/{hazard_id}/transition",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"target_status": "RESOLVED", "notes": "Verified repaired"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["repair_status"] == "RESOLVED"
    assert resolved.json()["risk_score"] == 0.0


def test_route_calculation_and_ngo_analytics(client):
    route_resp = client.post(
        "/api/routes/calculate",
        json={
            "source_lat": 12.9177,
            "source_lng": 77.6238,
            "dest_lat": 12.9719,
            "dest_lng": 77.6412,
            "source_label": "Silk Board",
            "dest_label": "Indiranagar",
        },
    )
    assert route_resp.status_code == 200, route_resp.text
    routes = route_resp.json()["routes"]
    assert len(routes) >= 1
    assert routes[0]["distance_meters"] > 0

    ngo_tok = _login(client, "ngo@routeiq.demo")
    analytics = client.get(
        "/api/ngo/analytics",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert analytics.status_code == 200
    assert analytics.json()["total_reports"] >= 8
