def _login(client, email: str, password: str = "Aegis@123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_partner_ngo_and_csr_bridge_workflow(client):
    commuter_tok = _login(client, "commuter@aegis.demo")
    ngo_tok = _login(client, "ngo@aegis.demo")

    # Commuter cannot list or create external NGO/CSR partner connectors
    forbidden = client.get(
        "/api/ngo/partners",
        headers={"Authorization": f"Bearer {commuter_tok}"},
    )
    assert forbidden.status_code == 403

    # NGO Coordinator sees default clearly-labelled configurable templates
    partners_resp = client.get(
        "/api/ngo/partners",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert partners_resp.status_code == 200, partners_resp.text
    partners = partners_resp.json()
    assert len(partners) >= 3
    assert any(p["is_template"] is True and p["org_type"] == "CORPORATE_CSR" for p in partners)

    # Register a new Corporate CSR partner company (dry-run mode without external HTTP call)
    created_resp = client.post(
        "/api/ngo/partners",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={
            "name": "Bengaluru Mobility CSR Road Fund",
            "org_type": "CORPORATE_CSR",
            "focus_area": "CSR-Funded Pothole & Signage Remediation",
            "city": "Bengaluru",
            "integration_protocol": "CSR_SPONSOR_PORTAL",
        },
    )
    assert created_resp.status_code == 201, created_resp.text
    partner = created_resp.json()
    assert partner["is_template"] is False
    assert partner["org_type"] == "CORPORATE_CSR"

    # Fetch an existing hazard to escalate
    hazards_resp = client.get("/api/hazards")
    assert hazards_resp.status_code == 200
    hazard_id = hazards_resp.json()[0]["id"]

    dispatch_resp = client.post(
        "/api/ngo/partners/dispatch",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={
            "partner_id": partner["id"],
            "hazard_id": hazard_id,
            "notes": "Priority CSR remediation ticket.",
        },
    )
    assert dispatch_resp.status_code == 201, dispatch_resp.text
    dispatch = dispatch_resp.json()
    assert dispatch["external_ticket_ref"].startswith("AEGIS-CSR-")
    assert dispatch["delivery_status"] == "LOGGED_DRY_RUN"

    history_resp = client.get(
        "/api/ngo/partners/dispatches",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert history_resp.status_code == 200
    assert any(d["external_ticket_ref"] == dispatch["external_ticket_ref"] for d in history_resp.json())


def test_open311_and_partner_geojson_feeds(client):
    open311_resp = client.get("/api/ngo/open311/requests.json")
    assert open311_resp.status_code == 200, open311_resp.text
    items = open311_resp.json()
    assert len(items) >= 1
    assert "service_request_id" in items[0]
    assert "lat" in items[0] and "long" in items[0]

    geojson_resp = client.get("/api/ngo/partner-feed.geojson")
    assert geojson_resp.status_code == 200, geojson_resp.text
    fc = geojson_resp.json()
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) >= 1
    assert fc["features"][0]["geometry"]["type"] == "Point"


def test_volunteer_actions_trigger_ngo_notifications(client):
    ngo_tok = _login(client, "ngo@aegis.demo")
    vol_tok = _login(client, "volunteer@aegis.demo")
    vol_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {vol_tok}"}).json()

    # Clear initial seeded unread notifications
    client.post("/api/ngo/notifications/read-all", headers={"Authorization": f"Bearer {ngo_tok}"})

    # Find or assign a verified hazard to volunteer
    hazards = client.get("/api/hazards").json()
    target_hazard = next(
        (h for h in hazards if h["repair_status"] in {"PENDING_VERIFICATION", "VERIFIED"}),
        hazards[0],
    )
    assign_resp = client.post(
        f"/api/hazards/{target_hazard['id']}/assign",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={"volunteer_id": vol_me["id"], "inspection_notes": "Inspect site."},
    )
    assert assign_resp.status_code == 200, assign_resp.text

    # Volunteer clicks "Mark Repair In Progress"
    start_resp = client.post(
        f"/api/hazards/{target_hazard['id']}/transition",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"target_status": "REPAIR_IN_PROGRESS", "notes": "Crew arrived on site."},
    )
    assert start_resp.status_code == 200, start_resp.text

    # Volunteer clicks "Submit Repair Evidence"
    ev_resp = client.post(
        f"/api/hazards/{target_hazard['id']}/evidence",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"notes": "Patched crater with cold mix.", "mark_resolved": False},
    )
    assert ev_resp.status_code == 200, ev_resp.text

    # NGO checks notifications feed and sees 2 new unread alerts
    feed_resp = client.get("/api/ngo/notifications", headers={"Authorization": f"Bearer {ngo_tok}"})
    assert feed_resp.status_code == 200, feed_resp.text
    feed = feed_resp.json()
    assert feed["unread_count"] >= 2
    event_types = {n["event_type"] for n in feed["notifications"]}
    assert "VOLUNTEER_STATUS_UPDATE" in event_types
    assert "REPAIR_EVIDENCE_SUBMITTED" in event_types

    # Mark first unread notification read
    first_id = feed["notifications"][0]["id"]
    read_resp = client.post(
        f"/api/ngo/notifications/{first_id}/read",
        headers={"Authorization": f"Bearer {ngo_tok}"},
    )
    assert read_resp.status_code == 200
    assert read_resp.json()["is_read"] is True


def test_partner_resolved_callback_and_admin_warning_removal(client):
    admin_tok = _login(client, "admin@aegis.demo")
    ngo_tok = _login(client, "ngo@aegis.demo")

    hazards = client.get("/api/hazards").json()
    target = next(h for h in hazards if h["repair_status"] != "RESOLVED")

    # 1. Partner NGO notifies Aegis via callback that road was fixed
    cb_resp = client.post(
        "/api/integrations/webhook/partner-resolved",
        headers={"Authorization": f"Bearer {ngo_tok}"},
        json={
            "hazard_id": target["id"],
            "partner_name": "SaveLIFE Corridor Partner",
            "external_ticket_ref": f"AEGIS-NGO-{target['id']:04d}",
            "repair_notes": "Cold asphalt patch applied and rolled.",
        },
    )
    assert cb_resp.status_code == 200, cb_resp.text
    assert cb_resp.json()["repair_status"] == "REPAIR_EVIDENCE_SUBMITTED"

    # Notification exists for NGO/Admin
    feed = client.get("/api/ngo/notifications", headers={"Authorization": f"Bearer {ngo_tok}"}).json()
    assert any(n["event_type"] == "PARTNER_REPAIR_CALLBACK" for n in feed["notifications"])

    # 2. Admin confirms fixed and clears map warning (risk_score -> 0.0, RESOLVED)
    res_resp = client.post(
        f"/api/admin/hazards/{target['id']}/resolve",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"notes": "Confirmed fixed via Admin panel."},
    )
    assert res_resp.status_code == 200, res_resp.text
    body = res_resp.json()
    assert body["repair_status"] == "RESOLVED"
    assert body["risk_score"] == 0.0
    assert body["map_warning_removed"] is True


def test_admin_verify_new_report_sends_notification_to_ngo(client):
    commuter_tok = _login(client, "commuter@aegis.demo")
    admin_tok = _login(client, "admin@aegis.demo")
    ngo_tok = _login(client, "ngo@aegis.demo")

    created = client.post(
        "/api/hazards",
        headers={"Authorization": f"Bearer {commuter_tok}"},
        json={
            "hazard_type": "POTHOLE",
            "latitude": 12.9522,
            "longitude": 77.6311,
            "location_name": "Domlur 1-Tap Snap",
            "area_name": "Domlur",
            "description": "1-Tap pothole capture awaiting Admin gatekeeper.",
            "severity": "HIGH",
        },
    )
    assert created.status_code == 201, created.text
    hid = created.json()["id"]
    assert created.json()["repair_status"] in {"NEW_REPORT", "AI_ANALYSED", "PENDING_VERIFICATION"}

    # Admin confirms and sends straight to NGO Ops
    approved = client.post(
        f"/api/hazards/{hid}/verify",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"action": "APPROVE", "notes": "Verified by Admin — send to NGO."},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["repair_status"] == "VERIFIED"

    feed = client.get("/api/ngo/notifications", headers={"Authorization": f"Bearer {ngo_tok}"}).json()
    assert any(n["event_type"] == "ADMIN_APPROVED_TO_NGO" and n["hazard_id"] == hid for n in feed["notifications"])
