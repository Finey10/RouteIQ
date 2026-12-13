"""
Route Navigation & Hazard-Aware Route Comparison Service.

Uses OSRM (OpenStreetMap-based routing) when reachable, and provides a clear
offline fallback corridor if the public OSRM server is unavailable.
Never fabricates real-time traffic speeds or delays.
"""

import math
from typing import Any, Dict, List, Tuple
import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import AccidentZone, HazardCategory, HazardReport, RepairStatus
from ..schemas import RouteAlternativeOut, RouteComparisonResponse, RouteHazardSummary

settings = get_settings()

EARTH_RADIUS_M = 6371000.0


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _point_to_segment_distance_m(
    p_lat: float,
    p_lng: float,
    a_lat: float,
    a_lng: float,
    b_lat: float,
    b_lng: float,
) -> float:
    """Approximate planar projection in local meters for short street segments."""
    mean_lat = math.radians((a_lat + b_lat) / 2.0)
    kx = 111320.0 * math.cos(mean_lat)
    ky = 110540.0

    ax, ay = a_lng * kx, a_lat * ky
    bx, by = b_lng * kx, b_lat * ky
    px, py = p_lng * kx, p_lat * ky

    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    seg_len_sq = vx * vx + vy * vy
    if seg_len_sq <= 1e-6:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / seg_len_sq))
    proj_x = ax + t * vx
    proj_y = ay + t * vy
    return math.hypot(px - proj_x, py - proj_y)


def _voice_prompt_for_hazard(category: HazardCategory) -> str:
    mapping = {
        HazardCategory.POTHOLE: "Warning. Pothole reported ahead.",
        HazardCategory.SPEED_BREAKER: "Caution. Speed breaker ahead.",
        HazardCategory.WATERLOGGING: "Caution. Waterlogging reported ahead.",
        HazardCategory.DAMAGED_ROAD: "Warning. Damaged road surface ahead.",
        HazardCategory.BROKEN_SURFACE: "Caution. Broken road surface ahead.",
    }
    return mapping.get(category, "Caution. Road hazard reported ahead.")


def _match_hazards_to_polyline(
    coords_lat_lng: List[List[float]],
    active_hazards: List[HazardReport],
    accident_zones: List[AccidentZone],
    buffer_meters: float = 85.0,
) -> Tuple[List[RouteHazardSummary], int]:
    if len(coords_lat_lng) < 2:
        return [], 0

    # Precompute cumulative distance along route vertices
    cum_dist = [0.0]
    for i in range(1, len(coords_lat_lng)):
        d = haversine_meters(
            coords_lat_lng[i - 1][0],
            coords_lat_lng[i - 1][1],
            coords_lat_lng[i][0],
            coords_lat_lng[i][1],
        )
        cum_dist.append(cum_dist[-1] + d)

    matched: List[RouteHazardSummary] = []
    for h in active_hazards:
        best_dist = float("inf")
        best_along = 0.0
        for i in range(len(coords_lat_lng) - 1):
            a_lat, a_lng = coords_lat_lng[i]
            b_lat, b_lng = coords_lat_lng[i + 1]
            d = _point_to_segment_distance_m(h.latitude, h.longitude, a_lat, a_lng, b_lat, b_lng)
            if d < best_dist:
                best_dist = d
                best_along = cum_dist[i] + haversine_meters(a_lat, a_lng, h.latitude, h.longitude)

        if best_dist <= buffer_meters:
            matched.append(
                RouteHazardSummary(
                    id=h.id,
                    hazard_type=h.hazard_type,
                    severity=h.severity,
                    latitude=h.latitude,
                    longitude=h.longitude,
                    location_name=h.location_name or h.area_name,
                    risk_score=h.risk_score,
                    distance_from_route_m=round(best_dist, 1),
                    distance_along_route_m=round(best_along, 1),
                    voice_prompt=_voice_prompt_for_hazard(h.hazard_type),
                    is_demo=h.is_demo,
                )
            )

    matched.sort(key=lambda item: item.distance_along_route_m)

    zone_hits = 0
    for z in accident_zones:
        for i in range(len(coords_lat_lng) - 1):
            d = _point_to_segment_distance_m(
                z.latitude,
                z.longitude,
                coords_lat_lng[i][0],
                coords_lat_lng[i][1],
                coords_lat_lng[i + 1][0],
                coords_lat_lng[i + 1][1],
            )
            if d <= max(120.0, float(z.radius_meters)):
                zone_hits += 1
                break

    return matched, zone_hits


def _build_fallback_routes(
    src_lat: float,
    src_lng: float,
    dst_lat: float,
    dst_lng: float,
) -> List[Dict[str, Any]]:
    """Deterministic fallback routes when public OSRM is unreachable."""
    mid_lat = (src_lat + dst_lat) / 2.0
    mid_lng = (src_lng + dst_lng) / 2.0
    dlat = dst_lat - src_lat
    dlng = dst_lng - src_lng

    direct_dist = haversine_meters(src_lat, src_lng, dst_lat, dst_lng) * 1.18
    # Route A: slight northern arc
    route_a = [
        [src_lat, src_lng],
        [src_lat + dlat * 0.33 + dlng * 0.08, src_lng + dlng * 0.33 - dlat * 0.08],
        [mid_lat + dlng * 0.06, mid_lng - dlat * 0.06],
        [src_lat + dlat * 0.72 + dlng * 0.04, src_lng + dlng * 0.72 - dlat * 0.04],
        [dst_lat, dst_lng],
    ]
    # Route B: southern bypass arc
    route_b = [
        [src_lat, src_lng],
        [src_lat + dlat * 0.28 - dlng * 0.14, src_lng + dlng * 0.28 + dlat * 0.14],
        [mid_lat - dlng * 0.16, mid_lng + dlat * 0.16],
        [src_lat + dlat * 0.75 - dlng * 0.10, src_lng + dlng * 0.75 + dlat * 0.10],
        [dst_lat, dst_lng],
    ]

    return [
        {
            "geometry": route_a,
            "distance": max(300.0, direct_dist),
            "duration": max(60.0, direct_dist / 7.5),
            "provider": "RouteIQ Offline Corridor Fallback",
            "is_fallback": True,
        },
        {
            "geometry": route_b,
            "distance": max(350.0, direct_dist * 1.16),
            "duration": max(75.0, (direct_dist * 1.16) / 7.5),
            "provider": "RouteIQ Offline Corridor Fallback",
            "is_fallback": True,
        },
    ]


async def compute_hazard_aware_routes(
    db: Session,
    source_lat: float,
    source_lng: float,
    dest_lat: float,
    dest_lng: float,
    source_label: str,
    dest_label: str,
) -> RouteComparisonResponse:
    raw_routes: List[Dict[str, Any]] = []
    provider_note = (
        "Routes fetched from OpenStreetMap/OSRM (static road network travel estimate; "
        "no live traffic data is fabricated)."
    )

    osrm_url = (
        f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/"
        f"{source_lng},{source_lat};{dest_lng},{dest_lat}"
        "?alternatives=true&overview=full&geometries=geojson"
    )
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(osrm_url, headers={"User-Agent": settings.osm_user_agent})
            resp.raise_for_status()
            data = resp.json()
            for r in data.get("routes", [])[:3]:
                # GeoJSON is [lng, lat]; Leaflet uses [lat, lng]
                coords = [[pt[1], pt[0]] for pt in r["geometry"]["coordinates"]]
                raw_routes.append(
                    {
                        "geometry": coords,
                        "distance": float(r["distance"]),
                        "duration": float(r["duration"]),
                        "provider": "OSRM (OpenStreetMap)",
                        "is_fallback": False,
                    }
                )
    except Exception:
        raw_routes = []

    if not raw_routes:
        raw_routes = _build_fallback_routes(source_lat, source_lng, dest_lat, dest_lng)
        provider_note = (
            "Public OSRM routing server unavailable or offline; showing illustrative fallback "
            "corridor geometry with real hazard proximity matching."
        )

    active_hazards = (
        db.query(HazardReport)
        .filter(
            HazardReport.repair_status.notin_(
                [RepairStatus.RESOLVED, RepairStatus.REJECTED, RepairStatus.DUPLICATE]
            )
        )
        .all()
    )
    accident_zones = db.query(AccidentZone).all()

    evaluated: List[RouteAlternativeOut] = []
    for idx, r in enumerate(raw_routes):
        matched_hazards, zone_hits = _match_hazards_to_polyline(
            r["geometry"], active_hazards, accident_zones
        )
        high_risk = sum(1 for h in matched_hazards if h.risk_score >= 70.0)
        if matched_hazards:
            avg_score = sum(h.risk_score for h in matched_hazards) / len(matched_hazards)
            route_risk = round(min(100.0, avg_score * 0.75 + len(matched_hazards) * 6.5), 1)
        else:
            route_risk = 0.0

        evaluated.append(
            RouteAlternativeOut(
                route_index=idx,
                label="Primary Route" if idx == 0 else f"Alternative Route {idx}",
                provider=r["provider"],
                is_fallback=r["is_fallback"],
                distance_meters=round(r["distance"], 1),
                duration_seconds=round(r["duration"], 1),
                geometry=r["geometry"],
                hazard_count=len(matched_hazards),
                high_risk_count=high_risk,
                route_risk_score=route_risk,
                hazards_on_route=matched_hazards,
                accident_zones_near_route=zone_hits,
                comparison_note="",
            )
        )

    # Add illustrative comparison notes between routes
    if len(evaluated) > 1:
        min_hazards = min(rt.hazard_count for rt in evaluated)
        for rt in evaluated:
            if rt.hazard_count == min_hazards:
                rt.comparison_note = f"Lower reported hazards ({rt.hazard_count} reported along corridor)"
            else:
                diff = rt.hazard_count - min_hazards
                rt.comparison_note = f"{diff} more reported hazard(s) than cleanest alternative"
    elif evaluated:
        rt = evaluated[0]
        rt.comparison_note = (
            f"{rt.hazard_count} reported hazard(s) detected along this route"
            if rt.hazard_count > 0
            else "No reported hazards along route (coverage unverified)"
        )

    return RouteComparisonResponse(
        source_label=source_label,
        dest_label=dest_label,
        provider_note=provider_note,
        routes=evaluated,
    )
