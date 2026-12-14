"""
Real Dataset CSV & GeoJSON Importer for Aegis (Round 2 Online Data Ingestion).

Supports importing:
- GeoJSON FeatureCollections (e.g. exported from overpass-turbo.eu, OpenCity, DataMeet)
- Raw Overpass API JSON exports
- CSV files (e.g. OpenCity BBMP Fix My Street pothole CSVs, MoRTH/data.gov.in blackspot CSVs)

All imported records are explicitly flagged with `is_demo=False` and attributed
to the provided `data_source_label`.
"""

import csv
import io
import json
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from ..models import (
    AccidentZone,
    DataSourceType,
    HazardCategory,
    HazardReport,
    RepairStatus,
    RoadSegment,
    SeverityLevel,
    VerificationStatus,
)
from .risk_engine import score_hazard_model


def _infer_category(raw_text: str, props: Optional[Dict[str, Any]] = None) -> HazardCategory:
    props = props or {}
    if props.get("traffic_calming"):
        return HazardCategory.SPEED_BREAKER
    combined = (
        f"{raw_text} {props.get('hazard_type', '')} {props.get('category', '')} "
        f"{props.get('smoothness', '')} {props.get('surface', '')} {props.get('highway', '')}"
    ).lower()
    if any(k in combined for k in ("speed", "bump", "hump", "rumble", "breaker", "cushion")):
        return HazardCategory.SPEED_BREAKER
    if any(k in combined for k in ("water", "flood", "drain", "rain", "stagnation", "ford")):
        return HazardCategory.WATERLOGGING
    if any(k in combined for k in ("broken", "crack", "spall", "gravel", "rubble")):
        return HazardCategory.BROKEN_SURFACE
    if any(
        k in combined
        for k in ("damage", "rough", "bad", "very_bad", "horrible", "poor", "unpaved", "construction")
    ):
        return HazardCategory.DAMAGED_ROAD
    return HazardCategory.POTHOLE


def _infer_severity(raw_text: str, props: Optional[Dict[str, Any]] = None) -> SeverityLevel:
    props = props or {}
    combined = f"{raw_text} {props.get('severity', '')} {props.get('smoothness', '')}".lower()
    if any(k in combined for k in ("critical", "impassable", "very_horrible", "severe", "fatal")):
        return SeverityLevel.CRITICAL
    if any(k in combined for k in ("high", "horrible", "very_bad", "major", "deep")):
        return SeverityLevel.HIGH
    if any(k in combined for k in ("low", "minor", "bump", "hump", "cushion")):
        return SeverityLevel.LOW
    return SeverityLevel.MEDIUM


def _extract_geojson_lat_lng(geometry: Optional[Dict[str, Any]]) -> Optional[Tuple[float, float]]:
    if not geometry:
        return None
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if not coords:
        return None
    try:
        if gtype == "Point":
            return float(coords[1]), float(coords[0])
        if gtype == "LineString" and len(coords) > 0:
            mid = coords[len(coords) // 2]
            return float(mid[1]), float(mid[0])
        if gtype == "MultiLineString" and len(coords) > 0 and len(coords[0]) > 0:
            mid = coords[0][len(coords[0]) // 2]
            return float(mid[1]), float(mid[0])
        if gtype == "Polygon" and len(coords) > 0 and len(coords[0]) > 0:
            ring = coords[0]
            avg_lat = sum(float(pt[1]) for pt in ring) / len(ring)
            avg_lng = sum(float(pt[0]) for pt in ring) / len(ring)
            return avg_lat, avg_lng
    except (IndexError, TypeError, ValueError):
        return None
    return None


def _pick_col(row_lower: Dict[str, str], keys: Tuple[str, ...]) -> str:
    for k in keys:
        val = row_lower.get(k)
        if val is not None and str(val).strip() != "":
            return str(val).strip()
    return ""


def _parse_float(val: str) -> Optional[float]:
    try:
        return float(val.strip())
    except Exception:
        return None


def _valid_coords(lat: Optional[float], lng: Optional[float]) -> bool:
    return (
        lat is not None
        and lng is not None
        and -90.0 <= lat <= 90.0
        and -180.0 <= lng <= 180.0
        and not (abs(lat) < 0.001 and abs(lng) < 0.001)
    )


def parse_records_from_bytes(
    raw_bytes: bytes,
    filename: str,
) -> Tuple[List[Dict[str, Any]], int]:
    """
    Parse normalized hazard/zone candidate dictionaries from CSV or GeoJSON/JSON bytes.
    Returns (records, skipped_invalid_rows).
    """
    text = raw_bytes.decode("utf-8-sig", errors="replace").strip()
    lower_name = filename.lower()
    records: List[Dict[str, Any]] = []
    skipped = 0

    if lower_name.endswith(".geojson") or lower_name.endswith(".json") or text.startswith("{") or text.startswith("["):
        payload = json.loads(text)
        # Handle GeoJSON FeatureCollection / Feature / list, or raw Overpass JSON
        if isinstance(payload, dict) and payload.get("type") == "FeatureCollection":
            items = payload.get("features", [])
        elif isinstance(payload, dict) and payload.get("type") == "Feature":
            items = [payload]
        elif isinstance(payload, dict) and "elements" in payload:
            items = payload.get("elements", [])
        elif isinstance(payload, list):
            items = payload
        else:
            raise ValueError("Unsupported JSON/GeoJSON structure.")

        for item in items:
            if not isinstance(item, dict):
                skipped += 1
                continue
            if item.get("type") == "Feature":
                props = item.get("properties") or {}
                lat_lng = _extract_geojson_lat_lng(item.get("geometry"))
                osm_id_raw = item.get("id") or props.get("@id") or props.get("osm_id")
            else:
                # Raw Overpass element or plain dict
                props = item.get("tags") or item
                lat = item.get("lat") or (item.get("center") or {}).get("lat") or props.get("latitude")
                lng = item.get("lon") or item.get("lng") or (item.get("center") or {}).get("lon") or props.get("longitude")
                lat_lng = (float(lat), float(lng)) if lat is not None and lng is not None else None
                osm_id_raw = f"{item.get('type', 'node')}/{item.get('id')}" if item.get("id") else None

            if not lat_lng or not _valid_coords(lat_lng[0], lat_lng[1]):
                skipped += 1
                continue

            lat, lng = round(lat_lng[0], 6), round(lat_lng[1], 6)
            cat_hint = str(props.get("hazard_type") or props.get("category") or props.get("type") or "")
            sev_hint = str(props.get("severity") or props.get("risk_level") or "")
            loc_name = str(
                props.get("name")
                or props.get("location_name")
                or props.get("road")
                or props.get("address")
                or f"Imported Feature ({lat:.4f}, {lng:.4f})"
            )[:250]
            area_name = str(
                props.get("area") or props.get("area_name") or props.get("ward") or props.get("addr:suburb") or "Bengaluru"
            )[:115]
            desc = str(
                props.get("description")
                or props.get("summary")
                or props.get("historical_summary")
                or f"Imported road feature ({cat_hint or props.get('traffic_calming') or props.get('smoothness') or props.get('surface') or 'mapped tag'})"
            )[:1500]
            incidents = int(props.get("incident_count") or props.get("incidents") or props.get("count") or 1)

            records.append(
                {
                    "latitude": lat,
                    "longitude": lng,
                    "location_name": loc_name,
                    "area_name": area_name,
                    "hazard_type": _infer_category(cat_hint, props),
                    "severity": _infer_severity(sev_hint, props),
                    "description": desc,
                    "osm_id": str(osm_id_raw)[:115] if osm_id_raw else None,
                    "incident_count": max(0, incidents),
                    "radius_meters": int(props.get("radius_meters") or 220),
                }
            )
        return records, skipped

    # CSV parsing
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file has no header row.")

    for row in reader:
        row_lower = {str(k).strip().lower(): (v or "") for k, v in row.items() if k is not None}
        lat = _parse_float(_pick_col(row_lower, ("latitude", "lat", "y", "lat_dd")))
        lng = _parse_float(_pick_col(row_lower, ("longitude", "lng", "lon", "long", "x", "lon_dd")))
        if not _valid_coords(lat, lng):
            skipped += 1
            continue

        loc_name = _pick_col(
            row_lower,
            ("location_name", "location", "road_name", "road", "address", "name", "junction", "place", "street"),
        ) or f"Imported Pin ({lat:.4f}, {lng:.4f})"
        area_name = _pick_col(
            row_lower, ("area_name", "area", "ward_name", "ward", "zone", "locality", "city", "district")
        ) or "Bengaluru"
        cat_raw = _pick_col(
            row_lower, ("hazard_type", "category", "type", "issue_type", "complaint_type", "classification")
        )
        sev_raw = _pick_col(row_lower, ("severity", "risk_level", "priority", "level"))
        desc = _pick_col(
            row_lower, ("description", "summary", "historical_summary", "details", "remarks", "notes")
        ) or f"Imported real record: {loc_name}"
        osm_id_val = _pick_col(row_lower, ("osm_id", "external_id")) or None
        inc_raw = _pick_col(
            row_lower, ("incident_count_recorded", "incident_count", "incidents", "accidents", "fatalities", "count")
        )
        incidents = int(float(inc_raw)) if _parse_float(inc_raw) is not None else 1
        rad_raw = _pick_col(row_lower, ("radius_meters", "radius"))
        radius_m = int(float(rad_raw)) if _parse_float(rad_raw) is not None else 220

        records.append(
            {
                "latitude": round(lat, 6),
                "longitude": round(lng, 6),
                "location_name": loc_name[:250],
                "area_name": area_name[:115],
                "hazard_type": _infer_category(cat_raw),
                "severity": _infer_severity(sev_raw),
                "description": desc[:1500],
                "osm_id": osm_id_val[:115] if osm_id_val else None,
                "incident_count": max(0, incidents),
                "radius_meters": max(50, min(2000, radius_m)),
            }
        )

    return records, skipped


def clear_demo_records(db: Session) -> Dict[str, int]:
    """Delete all seeded DEMO records while preserving real user, OSM, and imported records."""
    deleted_hazards = db.query(HazardReport).filter(HazardReport.is_demo.is_(True)).delete(
        synchronize_session=False
    )
    deleted_segments = db.query(RoadSegment).filter(RoadSegment.is_demo.is_(True)).delete(
        synchronize_session=False
    )
    deleted_zones = db.query(AccidentZone).filter(AccidentZone.is_demo.is_(True)).delete(
        synchronize_session=False
    )
    db.commit()
    return {
        "deleted_demo_hazards": int(deleted_hazards),
        "deleted_demo_segments": int(deleted_segments),
        "deleted_demo_zones": int(deleted_zones),
    }


def import_dataset_to_db(
    db: Session,
    raw_bytes: bytes,
    filename: str,
    target_type: str,
    data_source_label: str,
    clear_demo: bool = False,
    max_records: int = 500,
) -> Dict[str, Any]:
    records, skipped_invalid = parse_records_from_bytes(raw_bytes, filename)
    if not records:
        raise ValueError(
            "No valid rows with latitude/longitude found in uploaded file. "
            "Ensure CSV has lat/lng columns or GeoJSON contains Point/LineString features."
        )

    cleared = clear_demo_records(db) if clear_demo else None
    source_lower = data_source_label.lower()
    is_osm = any(k in source_lower for k in ("osm", "overpass", "openstreetmap"))
    data_source_enum = DataSourceType.OSM_IMPORT if is_osm else DataSourceType.USER_REPORT

    inserted = 0
    skipped_duplicates = 0

    for rec in records[:max_records]:
        if target_type == "ACCIDENT_ZONES":
            existing_zone = (
                db.query(AccidentZone)
                .filter(
                    AccidentZone.name == rec["location_name"][:180],
                    AccidentZone.latitude.between(rec["latitude"] - 0.0005, rec["latitude"] + 0.0005),
                    AccidentZone.longitude.between(rec["longitude"] - 0.0005, rec["longitude"] + 0.0005),
                )
                .first()
            )
            if existing_zone:
                skipped_duplicates += 1
                continue
            zone = AccidentZone(
                name=rec["location_name"][:180],
                area_name=rec["area_name"],
                latitude=rec["latitude"],
                longitude=rec["longitude"],
                radius_meters=rec["radius_meters"],
                risk_level=rec["severity"],
                historical_summary=rec["description"],
                incident_count_recorded=rec["incident_count"],
                data_source=data_source_label.strip() or "Public Civic Dataset",
                is_demo=False,
            )
            db.add(zone)
            inserted += 1
        else:
            if rec["osm_id"]:
                if db.query(HazardReport).filter(HazardReport.osm_id == rec["osm_id"]).first():
                    skipped_duplicates += 1
                    continue
            near_dup = (
                db.query(HazardReport)
                .filter(
                    HazardReport.hazard_type == rec["hazard_type"],
                    HazardReport.latitude.between(rec["latitude"] - 0.00015, rec["latitude"] + 0.00015),
                    HazardReport.longitude.between(rec["longitude"] - 0.00015, rec["longitude"] + 0.00015),
                )
                .first()
            )
            if near_dup:
                skipped_duplicates += 1
                continue

            hazard = HazardReport(
                reporter_id=None,
                hazard_type=rec["hazard_type"],
                latitude=rec["latitude"],
                longitude=rec["longitude"],
                location_name=rec["location_name"],
                area_name=rec["area_name"],
                description=rec["description"],
                notes=f"Imported real dataset ({data_source_label.strip() or filename}).",
                severity=rec["severity"],
                verification_status=VerificationStatus.VERIFIED,
                repair_status=RepairStatus.VERIFIED,
                data_source=data_source_enum,
                osm_id=rec["osm_id"],
                is_demo=False,
                road_exposure_weight=1.1,
                report_count=max(1, min(10, rec["incident_count"])),
            )
            db.add(hazard)
            db.flush()
            hazard.risk_score = score_hazard_model(hazard)["score"]
            inserted += 1

    db.commit()
    return {
        "target_type": target_type,
        "filename": filename,
        "data_source_label": data_source_label,
        "parsed_records": len(records),
        "inserted": inserted,
        "skipped_duplicates": skipped_duplicates,
        "skipped_invalid_rows": skipped_invalid,
        "cleared_demo": cleared,
    }
