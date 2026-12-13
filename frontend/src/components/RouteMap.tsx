import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { Layers, LocateFixed, Map as MapIcon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import type { AccidentZone, HazardReport, RoadSegment, RouteAlternative } from '../types';
import {
  createHazardDivIcon,
  simulatedRiderIcon,
  userLocationIcon,
} from '../utils/hazardStyles';
import { GoogleRouteMap } from './GoogleRouteMap';
import {
  HazardPopupContent,
  RoutePopupContent,
  SegmentPopupContent,
  ZonePopupContent,
} from './MapPopups';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const MAPTILER_API_KEY = (import.meta.env.VITE_MAPTILER_API_KEY || '').trim();

type MapMode = 'google' | 'streets' | 'satellite' | 'dark';

interface LeafletTileConfig {
  id: string;
  url: string;
  attribution: string;
  tileSize: number;
  zoomOffset: number;
  maxZoom: number;
}

const MAPTILER_ATTRIBUTION =
  '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function getTileConfig(mode: Exclude<MapMode, 'google'>): LeafletTileConfig {
  if (MAPTILER_API_KEY) {
    switch (mode) {
      case 'streets':
        return {
          id: 'maptiler-streets',
          url: `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_API_KEY}`,
          attribution: MAPTILER_ATTRIBUTION,
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 22,
        };
      case 'satellite':
        return {
          id: 'maptiler-satellite',
          url: `https://api.maptiler.com/maps/hybrid/{z}/{x}/{y}.jpg?key=${MAPTILER_API_KEY}`,
          attribution: MAPTILER_ATTRIBUTION,
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 22,
        };
      case 'dark':
        return {
          id: 'maptiler-dark',
          url: `https://api.maptiler.com/maps/streets-v2-dark/{z}/{x}/{y}.png?key=${MAPTILER_API_KEY}`,
          attribution: MAPTILER_ATTRIBUTION,
          tileSize: 512,
          zoomOffset: -1,
          maxZoom: 22,
        };
    }
  }

  // Keyless fallback layers so Streets, Satellite, and Dark always work even without an API key
  switch (mode) {
    case 'streets':
      return {
        id: 'osm-streets',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        tileSize: 256,
        zoomOffset: 0,
        maxZoom: 19,
      };
    case 'satellite':
      return {
        id: 'esri-satellite',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
        tileSize: 256,
        zoomOffset: 0,
        maxZoom: 19,
      };
    case 'dark':
    default:
      return {
        id: 'osm-dark',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        tileSize: 256,
        zoomOffset: 0,
        maxZoom: 19,
      };
  }
}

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
  const { resolvedTheme } = useTheme();
  const isNight = resolvedTheme === 'night';

  const [legendOpen, setLegendOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [userPickedMode, setUserPickedMode] = useState<MapMode | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  const defaultMode: MapMode = useMemo(() => {
    if (GOOGLE_MAPS_API_KEY && !fallbackReason) return 'google';
    return isNight ? 'dark' : 'streets';
  }, [fallbackReason, isNight]);

  const activeMode: MapMode =
    userPickedMode && !(userPickedMode === 'google' && fallbackReason)
      ? userPickedMode
      : defaultMode;

  const handleGoogleFallback = useCallback((reason: string) => {
    setFallbackReason(reason);
    setUserPickedMode(null);
  }, []);

  const availableOptions = useMemo(() => {
    const options: { id: MapMode; label: string }[] = [];
    if (GOOGLE_MAPS_API_KEY && !fallbackReason) {
      options.push({ id: 'google', label: 'Google' });
    }
    options.push({ id: 'streets', label: 'Streets' });
    options.push({ id: 'satellite', label: 'Satellite' });
    options.push({ id: 'dark', label: 'Dark' });
    return options;
  }, [fallbackReason]);

  const useGoogleMaps = Boolean(GOOGLE_MAPS_API_KEY) && activeMode === 'google' && !fallbackReason;
  const activeTileConfig = useMemo(
    () => getTileConfig(activeMode === 'google' ? (isNight ? 'dark' : 'streets') : activeMode),
    [activeMode, isNight]
  );

  return (
    <div className="relative w-full h-full">
      {useGoogleMaps ? (
        <GoogleRouteMap
          apiKey={GOOGLE_MAPS_API_KEY}
          hazards={hazards}
          segments={segments}
          accidentZones={accidentZones}
          routes={routes}
          selectedRouteIndex={selectedRouteIndex}
          onSelectRoute={onSelectRoute}
          userPosition={userPosition}
          simulatedRiderPosition={simulatedRiderPosition}
          pickMode={pickMode}
          pickedPoint={pickedPoint}
          onMapPick={onMapPick}
          center={center}
          zoom={zoom}
          isDark={isNight}
          onFallback={handleGoogleFallback}
        />
      ) : (
        <MapContainer
          center={center}
          zoom={zoom}
          className={`w-full h-full z-10 ${
            activeTileConfig.id === 'osm-dark' ? 'aegis-dark-tiles' : ''
          }`}
          zoomControl={true}
        >
          <MapController center={center} zoom={zoom} />
          <MapClickHandler enabled={pickMode} onPick={onMapPick} />

          <TileLayer
            key={activeTileConfig.id}
            attribution={activeTileConfig.attribution}
            url={activeTileConfig.url}
            tileSize={activeTileConfig.tileSize}
            zoomOffset={activeTileConfig.zoomOffset}
            maxZoom={activeTileConfig.maxZoom}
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
                  <SegmentPopupContent segment={seg} />
                </Popup>
              </Polyline>
            );
          })}

          {/* Accident-Prone Zones (Explicitly labelled DEMO / source-backed) */}
          {accidentZones.map((zone) => {
            const color =
              zone.risk_level === 'HIGH' || zone.risk_level === 'CRITICAL' ? '#ef4444' : '#f97316';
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
                  <ZonePopupContent zone={zone} />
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
                  <RoutePopupContent route={rt} />
                </Popup>
              </Polyline>
            );
          })}

          {/* Hazard Markers */}
          {hazards.map((h) => (
            <Marker
              key={`haz-${h.id}`}
              position={[h.latitude, h.longitude]}
              icon={createHazardDivIcon(h.hazard_type, h.severity, h.repair_status)}
            >
              <Popup>
                <HazardPopupContent hazard={h} />
              </Popup>
            </Marker>
          ))}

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
      )}

      {/* Map Style / Provider Switcher */}
      <div className="absolute top-3 right-16 md:right-3 z-40 flex items-center gap-1 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-slate-300 dark:border-slate-700/80 p-1 shadow-lg backdrop-blur text-[11px]">
        <MapIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 ml-1.5 mr-0.5" />
        {availableOptions.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setUserPickedMode(opt.id)}
            className={`px-2 py-1 rounded-lg font-medium transition-colors ${
              activeMode === opt.id
                ? 'bg-pink-600 text-white'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Fallback Notice */}
      {fallbackReason && (
        <div className="absolute top-14 right-3 z-40 max-w-xs flex items-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 shadow-lg backdrop-blur">
          <span>{fallbackReason}</span>
          <button
            type="button"
            onClick={() => setFallbackReason(null)}
            className="text-amber-700 dark:text-amber-300 hover:text-slate-900 dark:hover:text-white font-semibold"
          >
            ×
          </button>
        </div>
      )}

      {/* Locate Me Button */}
      {onLocateMe && (
        <button
          onClick={onLocateMe}
          title="Center on my GPS location"
          className={`absolute top-3 right-3 md:top-auto ${
            showLegend ? 'md:bottom-24' : 'md:bottom-4'
          } z-30 min-w-[44px] min-h-[44px] p-2.5 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-lg transition-colors flex items-center justify-center`}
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
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs"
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
