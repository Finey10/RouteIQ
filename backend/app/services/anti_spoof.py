"""
Anti-Spoofing & Metadata Verification Service for Aegis.

Provides:
1. EXIF GPS & Capture Timestamp Extraction + Mismatch Auditing
2. OSRM Nearest-Road Snapping Check (detects pins dropped far from mapped roads)
"""

import io
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import httpx
from PIL import ExifTags, Image

from ..config import get_settings
from .routing_service import haversine_meters

settings = get_settings()

_TAG_NAMES = {v: k for k, v in ExifTags.TAGS.items()}
_GPS_TAGS = ExifTags.GPSTAGS


def _dms_to_decimal(dms: Any, ref: str) -> Optional[float]:
    try:
        d = float(dms[0])
        m = float(dms[1])
        s = float(dms[2])
        val = d + (m / 60.0) + (s / 3600.0)
        if ref in {"S", "W"}:
            val = -val
        return round(val, 6)
    except Exception:
        return None


def extract_exif_audit(
    image_bytes: bytes,
    reported_lat: Optional[float] = None,
    reported_lng: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Inspect EXIF metadata for GPS coordinates and capture timestamp.
    Note: Social/compressed phone images often strip EXIF, so missing EXIF is noted
    neutrally rather than treated as proof of spoofing; large GPS mismatches ARE flagged.
    """
    audit: Dict[str, Any] = {
        "has_exif": False,
        "exif_lat": None,
        "exif_lng": None,
        "exif_timestamp": None,
        "gps_mismatch_m": None,
        "spoof_flags": [],
    }
    try:
        img = Image.open(io.BytesIO(image_bytes))
        exif_raw = img.getexif()
        if not exif_raw:
            return audit

        audit["has_exif"] = True
        dt_candidates = [_TAG_NAMES.get("DateTimeOriginal"), _TAG_NAMES.get("DateTime")]
        dt_tag = next((t for t in dt_candidates if t and t in exif_raw), None)
        if dt_tag:
            raw_dt = str(exif_raw[dt_tag]).strip()
            audit["exif_timestamp"] = raw_dt
            try:
                parsed = datetime.strptime(raw_dt, "%Y:%m:%d %H:%M:%S").replace(tzinfo=timezone.utc)
                age_days = (datetime.now(timezone.utc) - parsed).total_seconds() / 86400.0
                if age_days > 14:
                    audit["spoof_flags"].append(
                        f"Photo EXIF timestamp is {age_days:.0f} days old (stale photo check)"
                    )
            except ValueError:
                pass

        gps_ifd = exif_raw.get_ifd(0x8825) if hasattr(exif_raw, "get_ifd") else None
        if gps_ifd:
            gps_named = {_GPS_TAGS.get(k, k): v for k, v in gps_ifd.items()}
            lat_dms = gps_named.get("GPSLatitude")
            lat_ref = str(gps_named.get("GPSLatitudeRef", "N"))
            lng_dms = gps_named.get("GPSLongitude")
            lng_ref = str(gps_named.get("GPSLongitudeRef", "E"))
            if lat_dms and lng_dms:
                ex_lat = _dms_to_decimal(lat_dms, lat_ref)
                ex_lng = _dms_to_decimal(lng_dms, lng_ref)
                audit["exif_lat"] = ex_lat
                audit["exif_lng"] = ex_lng
                if (
                    ex_lat is not None
                    and ex_lng is not None
                    and reported_lat is not None
                    and reported_lng is not None
                ):
                    dist_m = round(haversine_meters(ex_lat, ex_lng, reported_lat, reported_lng), 1)
                    audit["gps_mismatch_m"] = dist_m
                    if dist_m > 300.0:
                        audit["spoof_flags"].append(
                            f"EXIF GPS differs by {dist_m:.0f}m from reported pin"
                        )
    except Exception:
        return audit

    return audit


async def check_osrm_road_snap(lat: float, lng: float) -> Dict[str, Any]:
    """
    Query OSRM /nearest to check whether the submitted pin lies near a mapped road.
    Gracefully skips if OSRM is unreachable.
    """
    url = f"{settings.osrm_base_url.rstrip('/')}/nearest/v1/driving/{lng},{lat}?number=1"
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(url, headers={"User-Agent": settings.osm_user_agent})
            resp.raise_for_status()
            data = resp.json()
            waypoints = data.get("waypoints") or []
            if not waypoints:
                return {"checked": True, "on_road": False, "snap_distance_m": None, "road_name": None}
            wp = waypoints[0]
            dist = float(wp.get("distance", 0.0))
            return {
                "checked": True,
                "on_road": dist <= 75.0,
                "snap_distance_m": round(dist, 1),
                "road_name": wp.get("name") or None,
                "snapped_location": [wp["location"][1], wp["location"][0]] if wp.get("location") else None,
            }
    except Exception as exc:
        return {
            "checked": False,
            "on_road": True,
            "snap_distance_m": None,
            "road_name": None,
            "error": str(exc),
        }
