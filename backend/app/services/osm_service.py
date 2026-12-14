"""
OpenStreetMap (Overpass API) Data Ingestion Service.

Retrieves mapped traffic calming infrastructure (speed bumps, humps, tables)
and damaged/unpaved road tags within a bounding box while respecting Overpass
API usage policies, proper attribution, and honest coverage caveats.
"""

from typing import Any, Dict, List, Tuple
import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import (
    DataSourceType,
    HazardCategory,
    HazardReport,
    RepairStatus,
    SeverityLevel,
    VerificationStatus,
)
from .risk_engine import score_hazard_model

settings = get_settings()

OSM_ATTRIBUTION = "Map & traffic-calming data © OpenStreetMap contributors (ODbL)"
OSM_COVERAGE_NOTE = (
    "OpenStreetMap coverage is crowd-mapped and incomplete; not all speed breakers "
    "or damaged surfaces in Bengaluru are present in OSM."
)


async def fetch_osm_features_overpass(
    south: float = 12.90,
    west: float = 77.55,
    north: float = 13.02,
    east: float = 77.68,
) -> Tuple[List[Dict[str, Any]], bool, str]:
    """
    Query Overpass API for mapped speed bumps/humps and damaged road surfaces.
    Returns (features, used_live_overpass, message).
    """
    query = f"""
    [out:json][timeout:12];
    (
      node["traffic_calming"~"bump|hump|table|cushion|rumble_strip"]({south},{west},{north},{east});
      way["smoothness"~"bad|very_bad|horrible|very_horrible|impassable"]["highway"]({south},{west},{north},{east});
      way["surface"~"bad|poor|cobblestone|unpaved|gravel"]["highway"]({south},{west},{north},{east});
    );
    out center 40;
    """
    headers = {"User-Agent": settings.osm_user_agent}
    try:
        async with httpx.AsyncClient(timeout=14.0) as client:
            resp = await client.post(
                settings.overpass_api_url,
                data={"data": query},
                headers=headers,
            )
            resp.raise_for_status()
            payload = resp.json()
            elements = payload.get("elements", [])
            parsed: List[Dict[str, Any]] = []
            for el in elements:
                lat = el.get("lat") or (el.get("center") or {}).get("lat")
                lng = el.get("lon") or (el.get("center") or {}).get("lon")
                if lat is None or lng is None:
                    continue
                tags = el.get("tags", {})
                tc = tags.get("traffic_calming")
                if tc:
                    category = HazardCategory.SPEED_BREAKER
                    desc = f"OSM mapped traffic calming ({tc})"
                    sev = SeverityLevel.LOW
                else:
                    category = HazardCategory.DAMAGED_ROAD
                    surface = tags.get("surface", "rough")
                    desc = f"OSM mapped road surface ({surface})"
                    sev = SeverityLevel.MEDIUM
                parsed.append(
                    {
                        "osm_id": f"{el.get('type', 'node')}/{el.get('id')}",
                        "hazard_type": category,
                        "latitude": float(lat),
                        "longitude": float(lng),
                        "location_name": tags.get("name") or f"OSM {category.value.replace('_', ' ').title()}",
                        "description": f"{desc}. Source: {OSM_ATTRIBUTION}",
                        "severity": sev,
                    }
                )
            return parsed, True, f"Fetched {len(parsed)} OpenStreetMap features via Overpass API."
    except Exception as exc:
        return [], False, f"Overpass API unavailable or rate-limited ({exc}). Use cached/demo features instead."


def ingest_osm_features_to_db(db: Session, features: List[Dict[str, Any]]) -> Dict[str, int]:
    inserted = 0
    skipped = 0
    for feat in features:
        existing = db.query(HazardReport).filter(HazardReport.osm_id == feat["osm_id"]).first()
        if existing:
            skipped += 1
            continue
        hazard = HazardReport(
            reporter_id=None,
            hazard_type=feat["hazard_type"],
            latitude=feat["latitude"],
            longitude=feat["longitude"],
            location_name=feat["location_name"],
            area_name="Bengaluru (OSM)",
            description=feat["description"],
            notes="Imported from OpenStreetMap public tags. Coverage is partial.",
            severity=feat["severity"],
            verification_status=VerificationStatus.VERIFIED,
            repair_status=RepairStatus.VERIFIED,
            data_source=DataSourceType.OSM_IMPORT,
            osm_id=feat["osm_id"],
            is_demo=False,
            road_exposure_weight=1.0,
            report_count=1,
        )
        db.add(hazard)
        db.flush()
        risk = score_hazard_model(hazard)
        hazard.risk_score = risk["score"]
        inserted += 1

    db.commit()
    return {"inserted": inserted, "skipped_existing": skipped}
