from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import RouteComparisonResponse, RouteQueryRequest
from ..services.routing_service import compute_hazard_aware_routes

router = APIRouter(prefix="/routes", tags=["Route Navigation"])

BENGALURU_PRESETS = [
    {"label": "Silk Board Junction", "lat": 12.9177, "lng": 77.6238},
    {"label": "Koramangala 4th Block", "lat": 12.9352, "lng": 77.6245},
    {"label": "Indiranagar 100ft Rd", "lat": 12.9719, "lng": 77.6412},
    {"label": "MG Road – Brigade Rd", "lat": 12.9756, "lng": 77.6066},
    {"label": "Domlur Flyover", "lat": 12.9592, "lng": 77.6480},
    {"label": "Lalbagh Main Gate", "lat": 12.9507, "lng": 77.5848},
    {"label": "Mekhri Circle", "lat": 12.9982, "lng": 77.5921},
]


@router.get("/presets")
def get_route_presets():
    return {"city": "Bengaluru", "waypoints": BENGALURU_PRESETS}


@router.post("/calculate", response_model=RouteComparisonResponse)
async def calculate_routes(payload: RouteQueryRequest, db: Session = Depends(get_db)):
    return await compute_hazard_aware_routes(
        db=db,
        source_lat=payload.source_lat,
        source_lng=payload.source_lng,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        source_label=payload.source_label,
        dest_label=payload.dest_label,
    )
