import io
import json


def _login(client, email: str, password: str = "Aegis@123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_routes_expose_fastest_safest_and_optimal_flags(client):
    resp = client.post(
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
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    routes = payload["routes"]
    assert len(routes) >= 1
    assert any(r["is_optimal"] for r in routes)
    assert any(r["is_safest"] for r in routes)
    assert any(r["is_fastest"] for r in routes)
    assert payload["recommended_route_index"] in [r["route_index"] for r in routes]


def test_csv_and_geojson_dataset_importer_and_clear_demo(client):
    admin_tok = _login(client, "admin@aegis.demo")

    # 1. Import CSV hazards
    csv_data = (
        "latitude,longitude,location_name,area_name,category,severity,description\n"
        "12.9481,77.6122,Dairy Circle Flyover Ramp,Dairy Circle,POTHOLE,HIGH,Deep crater reported\n"
        "12.9810,77.6380,CMH Road Signal,Indiranagar,WATERLOGGING,MEDIUM,Rain pooling near curb\n"
        "bad_lat,77.60,Invalid Row,Nowhere,POTHOLE,LOW,Should be skipped\n"
    ).encode("utf-8")

    csv_resp = client.post(
        "/api/admin/import-dataset",
        headers={"Authorization": f"Bearer {admin_tok}"},
        data={
            "target_type": "HAZARDS",
            "data_source_label": "OpenCity BBMP Civic CSV",
            "clear_demo": "false",
        },
        files={"file": ("bbmp_potholes.csv", io.BytesIO(csv_data), "text/csv")},
    )
    assert csv_resp.status_code == 200, csv_resp.text
    c_json = csv_resp.json()
    assert c_json["inserted"] == 2
    assert c_json["skipped_invalid_rows"] == 1

    # 2. Import GeoJSON from overpass-turbo style export into Accident Zones
    geojson_obj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "name": "ORR Mahadevapura Merge",
                    "area": "Mahadevapura",
                    "severity": "HIGH",
                    "incident_count": 11,
                    "description": "Published traffic police blackspot corridor.",
                },
                "geometry": {"type": "Point", "coordinates": [77.6974, 12.9912]},
            }
        ],
    }
    gj_resp = client.post(
        "/api/admin/import-dataset",
        headers={"Authorization": f"Bearer {admin_tok}"},
        data={
            "target_type": "ACCIDENT_ZONES",
            "data_source_label": "Bengaluru Traffic Police Blackspot Dataset",
            "clear_demo": "true",
        },
        files={
            "file": (
                "blackspots.geojson",
                io.BytesIO(json.dumps(geojson_obj).encode("utf-8")),
                "application/geo+json",
            )
        },
    )
    assert gj_resp.status_code == 200, gj_resp.text
    g_json = gj_resp.json()
    assert g_json["inserted"] == 1
    assert g_json["cleared_demo"]["deleted_demo_hazards"] >= 8

    # Confirm remaining hazards are ONLY real imported hazards (is_demo == False)
    hazards = client.get("/api/hazards").json()
    assert len(hazards) == 2
    assert all(h["is_demo"] is False for h in hazards)

    zones = client.get("/api/accident-zones").json()
    assert len(zones) == 1
    assert zones[0]["is_demo"] is False
    assert zones[0]["name"] == "ORR Mahadevapura Merge"


def test_admin_dataset_export_csv_and_geojson(client):
    commuter_tok = _login(client, "commuter@aegis.demo")
    admin_tok = _login(client, "admin@aegis.demo")

    denied = client.get(
        "/api/admin/export-dataset?format=csv",
        headers={"Authorization": f"Bearer {commuter_tok}"},
    )
    assert denied.status_code == 403

    csv_resp = client.get(
        "/api/admin/export-dataset?format=csv",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert csv_resp.status_code == 200
    assert "hazard_type,severity,risk_score,latitude,longitude" in csv_resp.text

    gj_resp = client.get(
        "/api/admin/export-dataset?format=geojson",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert gj_resp.status_code == 200
    fc = gj_resp.json()
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) >= 1
