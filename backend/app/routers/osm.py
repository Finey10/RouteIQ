from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User, UserRole
from ..security import require_roles
from ..services.osm_service import (
    OSM_ATTRIBUTION,
    OSM_COVERAGE_NOTE,
    fetch_osm_features_overpass,
    ingest_osm_features_to_db,
)

router = APIRouter(prefix="/osm", tags=["OpenStreetMap Integration"])


@router.get("/info")
def get_osm_info():
    return {
        "attribution": OSM_ATTRIBUTION,
        "coverage_note": OSM_COVERAGE_NOTE,
        "supported_tags": [
            "traffic_calming=bump|hump|table|cushion|rumble_strip",
            "highway=* + surface=bad|poor|cobblestone|unpaved|gravel",
        ],
    }


@router.post("/ingest")
async def ingest_osm_features(
    south: float = Query(12.91, ge=-90, le=90),
    west: float = Query(77.57, ge=-180, le=180),
    north: float = Query(13.00, ge=-90, le=90),
    east: float = Query(77.67, ge=-180, le=180),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.NGO_COORDINATOR)),
):
    features, live_ok, message = await fetch_osm_features_overpass(south, west, north, east)
    if not live_ok:
        return {
            "live_overpass": False,
            "message": message,
            "inserted": 0,
            "skipped_existing": 0,
            "attribution": OSM_ATTRIBUTION,
            "coverage_note": OSM_COVERAGE_NOTE,
        }
    stats = ingest_osm_features_to_db(db, features)
    return {
        "live_overpass": True,
        "message": message,
        "fetched": len(features),
        "inserted": stats["inserted"],
        "skipped_existing": stats["skipped_existing"],
        "attribution": OSM_ATTRIBUTION,
        "coverage_note": OSM_COVERAGE_NOTE,
    }
