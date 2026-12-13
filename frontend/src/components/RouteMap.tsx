import React, { useEffect, useState } from 'react';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { Link } from 'react-router-dom';
import { Layers, LocateFixed } from 'lucide-react';
import type { AccidentZone, HazardReport, RoadSegment, RouteAlternative } from '../types';
import {
  CATEGORY_LABELS,
  SEVERITY_COLORS,
  createHazardDivIcon,
  formatStatusLabel,
  simulatedRiderIcon,
  userLocationIcon,
} from '../utils/hazardStyles';

interface RouteMapProps {
  hazards: HazardReport[];
  segments?: RoadSegment[];
  accidentZones?: AccidentZone[];
  routes?: RouteAlternative[];
  selectedRouteIndex?: number;
  onSelectRoute?: (index: number) => void;
  userPosition?: [number, number] | null;
  simulatedRiderPosition?: [number, number] | null;
  onLocateMe?: () => void;
  pickMode?: boolean;
  pickedPoint?: [number, number] | null;
  onMapPick?: (lat: number, lng: number) => void;
  center?: [number, number];
  zoom?: number;
  showLegend?: boolean;
}

const MapController: React.FC<{ center?: [number, number]; zoom?: number }> = ({
  center,
  zoom,
}) => {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom ?? map.getZoom(), { animate: true });
    }
  }, [center, zoom, map]);
  return null;
};

const MapClickHandler: React.FC<{
  enabled: boolean;
  onPick?: (lat: number, lng: number) => void;
}> = ({ enabled, onPick }) => {
  useMapEvents({
    click(e) {
      if (enabled && onPick) {
        onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    },
  });
  return null;
};

export const RouteMap: React.FC<RouteMapProps> = ({
  hazards,
  segments = [],
  accidentZones = [],
  routes = [],
  selectedRouteIndex = 0,
  onSelectRoute,
  userPosition,
  simulatedRiderPosition,
  onLocateMe,
  pickMode = false,
  pickedPoint,
  onMapPick,
  center = [12.953, 77.624],
  zoom = 13,
  showLegend = true,
}) => {
  const [legendOpen, setLegendOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  return (
    <div className="relative w-full h-full">
      <MapContainer
        center={center}
        zoom={zoom}
        className="w-full h-full z-10"
        zoomControl={true}
      >
        <MapController center={center} zoom={zoom} />
        <MapClickHandler enabled={pickMode} onPick={onMapPick} />

        {/* OpenStreetMap Standard Tiles styled for dark midnight navigation */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* Dangerous Road Segment Overlays */}
        {segments.map((seg) => {
          const color = seg.risk_score >= 70 ? '#ef4444' : '#f97316';
          return (
            <Polyline
              key={`seg-${seg.id}`}
              positions={seg.geometry}
              pathOptions={{
                color,
                weight: 7,
                opacity: 0.55,
                dashArray: '8 6',
              }}
            >
              <Popup>
                <div className="text-xs space-y-1 min-w-[200px]">
                  <div className="font-semibold text-slate-900 dark:text-white">{seg.name}</div>
                  <div className="text-orange-700 dark:text-orange-300 font-semibold">
                    Corridor Risk: {seg.risk_score.toFixed(0)}/100 ({seg.hazard_count} hazards)
                  </div>
                  {seg.risk_factors?.reasons?.map((r, i) => (
                    <div key={i} className="text-slate-700 dark:text-slate-300 text-[11px]">
                      • {r}
                    </div>
                  ))}
                  {seg.is_demo && (
                    <div className="text-[10px] text-amber-700 dark:text-amber-300 pt-1">DEMO CORRIDOR OVERLAY</div>
                  )}
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {/* Accident-Prone Zones (Explicitly labelled DEMO / source-backed) */}
        {accidentZones.map((zone) => {
          const color = zone.risk_level === 'HIGH' || zone.risk_level === 'CRITICAL' ? '#ef4444' : '#f97316';
          return (
            <Circle
              key={`zone-${zone.id}`}
              center={[zone.latitude, zone.longitude]}
              radius={zone.radius_meters}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.14,
                weight: 1.5,
                dashArray: '4 4',
              }}
            >
              <Popup>
                <div className="text-xs space-y-1.5 min-w-[220px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{zone.name}</span>
                    {zone.is_demo && (
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold">
                        DEMO
                      </span>
                    )}
                  </div>
                  <div className="text-red-700 dark:text-red-300 font-medium">
                    Accident-Prone Zone • {zone.risk_level} ({zone.incident_count_recorded} recorded)
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 text-[11px]">{zone.historical_summary}</p>
                  <div className="text-[10px] text-slate-600 dark:text-slate-400">
                    Source: {zone.data_source}
                    <br />
                    Updated: {new Date(zone.last_updated).toLocaleDateString()}
                  </div>
                </div>
              </Popup>
            </Circle>
          );
        })}

        {/* Navigation Routes */}
        {routes.map((rt) => {
          const selected = rt.route_index === selectedRouteIndex;
          return (
            <Polyline
              key={`rt-${rt.route_index}`}
              positions={rt.geometry}
              pathOptions={{
                color: selected ? '#38bdf8' : '#64748b',
                weight: selected ? 6 : 4,
                opacity: selected ? 0.92 : 0.55,
              }}
              eventHandlers={{
                click: () => onSelectRoute && onSelectRoute(rt.route_index),
              }}
            >
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">{rt.label}</div>
                  <div>
                    {(rt.distance_meters / 1000).toFixed(2)} km •{' '}
                    {Math.round(rt.duration_seconds / 60)} min
                  </div>
                  <div className="text-amber-700 dark:text-amber-300">
                    {rt.hazard_count} reported hazard(s) along route
                  </div>
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {/* Hazard Markers */}
        {hazards.map((h) => {
          const sev = SEVERITY_COLORS[h.severity];
          return (
            <Marker
              key={`haz-${h.id}`}
              position={[h.latitude, h.longitude]}
              icon={createHazardDivIcon(h.hazard_type, h.severity, h.repair_status)}
            >
              <Popup>
                <div className="text-xs space-y-1.5 min-w-[220px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {CATEGORY_LABELS[h.hazard_type]}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {h.risk_score.toFixed(0)}/100
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 font-medium">{h.location_name || h.area_name}</div>
                  {h.description && (
                    <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-snug">{h.description}</p>
                  )}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${sev.badge}`}>
                      {h.severity}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {formatStatusLabel(h.repair_status)}
                    </span>
                    {h.is_demo && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        DEMO
                      </span>
                    )}
                  </div>
                  <div className="pt-1">
                    <Link
                      to={`/hazards/${h.id}`}
                      className="text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:text-pink-300 font-medium underline"
                    >
                      Inspect Hazard & Risk Breakdown →
                    </Link>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* User GPS Marker */}
        {userPosition && (
          <Marker position={userPosition} icon={userLocationIcon}>
            <Popup>Your current location</Popup>
          </Marker>
        )}

        {/* Simulated Ride Marker */}
        {simulatedRiderPosition && (
          <Marker position={simulatedRiderPosition} icon={simulatedRiderIcon}>
            <Popup>Simulated Rider Position</Popup>
          </Marker>
        )}

        {/* Picked Coordinate Pin */}
        {pickedPoint && (
          <Marker position={pickedPoint} icon={userLocationIcon}>
            <Popup>
              Selected Pin: {pickedPoint[0].toFixed(5)}, {pickedPoint[1].toFixed(5)}
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {/* Locate Me Button */}
      {onLocateMe && (
        <button
          onClick={onLocateMe}
          title="Center on my GPS location"
          className="absolute top-3 right-3 md:top-auto md:bottom-24 z-30 min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:bg-slate-800 shadow-lg transition-colors flex items-center justify-center"
        >
          <LocateFixed className="w-4 h-4 text-pink-600 dark:text-pink-400" />
        </button>
      )}

      {/* Map Legend */}
      {showLegend && (
        <div className="absolute top-16 right-3 md:top-auto md:bottom-4 z-30">
          {!legendOpen ? (
            <button
              onClick={() => setLegendOpen(true)}
              className="flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 shadow-lg"
            >
              <Layers className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
              Legend
            </button>
          ) : (
            <div className="w-60 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-slate-300/90 dark:border-slate-700/90 p-3 shadow-xl text-[11px] space-y-2 backdrop-blur">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
                  Hazard & Map Legend
                </span>
                <button
                  onClick={() => setLegendOpen(false)}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white text-xs"
                >
                  Hide
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                  High / Critical
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" />
                  Medium Risk
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-yellow-500 inline-block" />
                  Caution
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  Resolved
                </div>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-1.5 space-y-1 text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-1 bg-sky-400 inline-block rounded" />
                  Selected Route (OSRM/OSM)
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-1 border-b-2 border-dashed border-red-500 inline-block" />
                  High-Risk Corridor Segment
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full border border-red-400 bg-red-500/20 inline-block" />
                  Accident Zone (DEMO Data)
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
