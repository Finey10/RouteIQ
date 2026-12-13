import io
from PIL import Image
from app.services.anti_spoof import extract_exif_audit


def _login(client, email: str, password: str = "Aegis@123") -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_exif_audit_handles_clean_image_and_flags_gps_mismatch():
    img = Image.new("RGB", (120, 120), color=(90, 90, 90))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    clean_audit = extract_exif_audit(buf.getvalue(), reported_lat=12.9352, reported_lng=77.6245)
    assert clean_audit["has_exif"] is False
    assert clean_audit["spoof_flags"] == []

    # Build a JPEG with EXIF GPS far away (Delhi 28.6139N, 77.2090E vs Bengaluru 12.9352N, 77.6245E)
    exif = Image.Exif()
    exif[0x0132] = "2020:01:01 10:00:00"  # stale timestamp
    exif[0x8825] = {
        1: "N",
        2: (28.0, 36.0, 50.0),
        3: "E",
        4: (77.0, 12.0, 32.0),
    }
    jpg_buf = io.BytesIO()
    img.save(jpg_buf, format="JPEG", exif=exif.tobytes())
    spoof_audit = extract_exif_audit(jpg_buf.getvalue(), reported_lat=12.9352, reported_lng=77.6245)
    assert spoof_audit["has_exif"] is True
    assert spoof_audit["gps_mismatch_m"] is not None
    assert spoof_audit["gps_mismatch_m"] > 100000
    assert len(spoof_audit["spoof_flags"]) >= 2


def test_webhook_report_ingestion_and_auth(client):
    # Unauthenticated request without webhook secret is rejected
    unauth = client.post(
        "/api/integrations/webhook/report",
        json={
            "channel": "TELEGRAM",
            "sender_handle": "@anon",
            "hazard_type": "POTHOLE",
            "latitude": 12.9612,
            "longitude": 77.6387,
            "location_name": "Domlur Test",
            "area_name": "Domlur",
            "message_text": "Large pothole",
            "severity": "HIGH",
        },
    )
    assert unauth.status_code == 401

    admin_tok = _login(client, "admin@aegis.demo")
    ok = client.post(
        "/api/integrations/webhook/report",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "channel": "DASHCAM",
            "sender_handle": "dashcam_01",
            "hazard_type": "DAMAGED_ROAD",
            "latitude": 12.9612,
            "longitude": 77.6387,
            "location_name": "Domlur Dashcam Alert",
            "area_name": "Domlur",
            "message_text": "Rough edge detected by dashcam",
            "severity": "HIGH",
        },
    )
    assert ok.status_code == 201, ok.text
    data = ok.json()
    assert data["status"] == "ingested"
    assert data["channel"] == "DASHCAM"
    assert data["agent_run_id"] >= 1
