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
