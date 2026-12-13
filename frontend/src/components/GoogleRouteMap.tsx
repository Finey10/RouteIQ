import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleF,
  GoogleMap,
  InfoWindowF,
  MarkerF,
  PolylineF,
  useJsApiLoader,
} from '@react-google-maps/api';
import type { AccidentZone, HazardReport, RoadSegment, RouteAlternative } from '../types';
import {
  createHazardDataUri,
  simulatedRiderDataUri,
  userLocationDataUri,
} from '../utils/hazardStyles';
import {
  HazardPopupContent,
  RoutePopupContent,
  SegmentPopupContent,
  ZonePopupContent,
} from './MapPopups';

export interface GoogleRouteMapProps {
  apiKey: string;
  hazards: HazardReport[];
  segments: RoadSegment[];
  accidentZones: AccidentZone[];
  routes: RouteAlternative[];
  selectedRouteIndex: number;
  onSelectRoute?: (index: number) => void;
  userPosition?: [number, number] | null;
  simulatedRiderPosition?: [number, number] | null;
  pickMode: boolean;
  pickedPoint?: [number, number] | null;
  onMapPick?: (lat: number, lng: number) => void;
  center: [number, number];
  zoom: number;
  isDark?: boolean;
  onFallback: (reason: string) => void;
}

type ActiveInfo =
  | { kind: 'hazard'; hazard: HazardReport; position: google.maps.LatLngLiteral }
  | { kind: 'segment'; segment: RoadSegment; position: google.maps.LatLngLiteral }
  | { kind: 'zone'; zone: AccidentZone; position: google.maps.LatLngLiteral }
  | { kind: 'route'; route: RouteAlternative; position: google.maps.LatLngLiteral }
  | { kind: 'user'; position: google.maps.LatLngLiteral }
  | { kind: 'rider'; position: google.maps.LatLngLiteral }
  | { kind: 'picked'; position: google.maps.LatLngLiteral };

const DARK_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#0f141c' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0f141c' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8b9ab0' }] },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748b' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#111b1d' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#0f172a' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#94a3b8' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#293548' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#e2e8f0' }],
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#182232' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#090d14' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#475569' }],
  },
];

const CONTAINER_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
};

function toLatLng(point: [number, number]): google.maps.LatLngLiteral {
  return { lat: point[0], lng: point[1] };
}

function getMidpoint(coords: [number, number][]): google.maps.LatLngLiteral {
  if (coords.length === 0) return { lat: 12.953, lng: 77.624 };
  return toLatLng(coords[Math.floor(coords.length / 2)]);
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

export const GoogleRouteMap: React.FC<GoogleRouteMapProps> = ({
  apiKey,
  hazards,
  segments,
  accidentZones,
  routes,
  selectedRouteIndex,
  onSelectRoute,
  userPosition,
  simulatedRiderPosition,
  pickMode,
  pickedPoint,
  onMapPick,
  center,
  zoom,
  isDark = true,
  onFallback,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'routeiq-google-maps-script',
    googleMapsApiKey: apiKey,
  });

  const mapRef = useRef<google.maps.Map | null>(null);
  const [activeInfo, setActiveInfo] = useState<ActiveInfo | null>(null);

  // Capture initial center/zoom once so user dragging isn't reset on unrelated re-renders.
  const initialCenter = useMemo(() => toLatLng(center), []);
  const initialZoom = useMemo(() => zoom, []);

  useEffect(() => {
    if (loadError) {
      onFallback('Google Maps could not be loaded. Using OpenStreetMap/Leaflet fallback.');
    }
  }, [loadError, onFallback]);

  useEffect(() => {
    const previousHandler = window.gm_authFailure;
    window.gm_authFailure = () => {
      onFallback('Google Maps API key authentication failed. Using OpenStreetMap/Leaflet fallback.');
    };
    return () => {
      window.gm_authFailure = previousHandler;
    };
  }, [onFallback]);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.panTo(toLatLng(center));
    mapRef.current.setZoom(zoom);
  }, [center[0], center[1], zoom]);

  const handleMapLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
  }, []);

  const handleMapUnmount = useCallback(() => {
    mapRef.current = null;
  }, []);

  const handleMapClick = useCallback(
    (e: google.maps.MapMouseEvent) => {
      setActiveInfo(null);
      if (pickMode && onMapPick && e.latLng) {
        onMapPick(Number(e.latLng.lat().toFixed(6)), Number(e.latLng.lng().toFixed(6)));
      }
    },
    [pickMode, onMapPick]
  );

  const mapOptions = useMemo<google.maps.MapOptions>(
    () => ({
      styles: isDark ? DARK_MAP_STYLES : undefined,
      disableDefaultUI: false,
      zoomControl: true,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      backgroundColor: isDark ? '#0b1122' : '#e2e8f0',
      clickableIcons: !pickMode,
    }),
    [isDark, pickMode]
  );

  if (!isLoaded) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0d1117] text-xs text-slate-400">
        Loading Google Maps...
      </div>
    );
  }

  const hazardIconSize = new google.maps.Size(32, 32);
  const hazardIconAnchor = new google.maps.Point(16, 16);
  const userIconSize = new google.maps.Size(28, 28);
  const userIconAnchor = new google.maps.Point(14, 14);

  return (
    <GoogleMap
      mapContainerStyle={CONTAINER_STYLE}
      center={initialCenter}
      zoom={initialZoom}
      options={mapOptions}
      onLoad={handleMapLoad}
      onUnmount={handleMapUnmount}
      onClick={handleMapClick}
    >
      {/* Dangerous Road Segment Overlays */}
      {segments.map((seg) => {
        const color = seg.risk_score >= 70 ? '#ef4444' : '#f97316';
        return (
          <PolylineF
            key={`g-seg-${seg.id}`}
            path={seg.geometry.map(toLatLng)}
            options={{
              strokeColor: color,
              strokeOpacity: 0,
              strokeWeight: 7,
              zIndex: 5,
              icons: [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeOpacity: 0.7,
                    strokeColor: color,
                    scale: 3.5,
                  },
                  offset: '0',
                  repeat: '16px',
                },
              ],
            }}
            onClick={(e) =>
              setActiveInfo({
                kind: 'segment',
                segment: seg,
                position: e.latLng ? e.latLng.toJSON() : getMidpoint(seg.geometry),
              })
            }
          />
        );
      })}

      {/* Accident-Prone Zones */}
      {accidentZones.map((zone) => {
        const color =
          zone.risk_level === 'HIGH' || zone.risk_level === 'CRITICAL' ? '#ef4444' : '#f97316';
        return (
          <CircleF
            key={`g-zone-${zone.id}`}
            center={{ lat: zone.latitude, lng: zone.longitude }}
            radius={zone.radius_meters}
            options={{
              strokeColor: color,
              strokeOpacity: 0.85,
              strokeWeight: 1.5,
              fillColor: color,
              fillOpacity: 0.14,
              zIndex: 3,
              clickable: true,
            }}
            onClick={() =>
              setActiveInfo({
                kind: 'zone',
                zone,
                position: { lat: zone.latitude, lng: zone.longitude },
              })
            }
          />
        );
      })}

      {/* Navigation Routes */}
      {routes.map((rt) => {
        const selected = rt.route_index === selectedRouteIndex;
        return (
          <PolylineF
            key={`g-rt-${rt.route_index}`}
            path={rt.geometry.map(toLatLng)}
            options={{
              strokeColor: selected ? '#38bdf8' : '#64748b',
              strokeWeight: selected ? 6 : 4,
              strokeOpacity: selected ? 0.92 : 0.55,
              zIndex: selected ? 20 : 10,
              clickable: true,
            }}
            onClick={(e) => {
              onSelectRoute?.(rt.route_index);
              setActiveInfo({
                kind: 'route',
                route: rt,
                position: e.latLng ? e.latLng.toJSON() : getMidpoint(rt.geometry),
              });
            }}
          />
        );
      })}

      {/* Hazard Markers */}
      {hazards.map((h) => (
        <MarkerF
          key={`g-haz-${h.id}`}
          position={{ lat: h.latitude, lng: h.longitude }}
          icon={{
            url: createHazardDataUri(h.hazard_type, h.severity, h.repair_status),
            scaledSize: hazardIconSize,
            anchor: hazardIconAnchor,
          }}
          zIndex={30}
          onClick={() =>
            setActiveInfo({
              kind: 'hazard',
              hazard: h,
              position: { lat: h.latitude, lng: h.longitude },
            })
          }
        />
      ))}

      {/* User GPS Marker */}
      {userPosition && (
        <MarkerF
          position={toLatLng(userPosition)}
          icon={{
            url: userLocationDataUri,
            scaledSize: userIconSize,
            anchor: userIconAnchor,
          }}
          zIndex={40}
          onClick={() =>
            setActiveInfo({
              kind: 'user',
              position: toLatLng(userPosition),
            })
          }
        />
      )}

      {/* Simulated Ride Marker */}
      {simulatedRiderPosition && (
        <MarkerF
          position={toLatLng(simulatedRiderPosition)}
          icon={{
            url: simulatedRiderDataUri,
            scaledSize: hazardIconSize,
            anchor: hazardIconAnchor,
          }}
          zIndex={45}
          onClick={() =>
            setActiveInfo({
              kind: 'rider',
              position: toLatLng(simulatedRiderPosition),
            })
          }
        />
      )}

      {/* Picked Coordinate Pin */}
      {pickedPoint && (
        <MarkerF
          position={toLatLng(pickedPoint)}
          icon={{
            url: userLocationDataUri,
            scaledSize: userIconSize,
            anchor: userIconAnchor,
          }}
          zIndex={40}
          onClick={() =>
            setActiveInfo({
              kind: 'picked',
              position: toLatLng(pickedPoint),
            })
          }
        />
      )}

      {/* Active InfoWindow */}
      {activeInfo && (
        <InfoWindowF
          position={activeInfo.position}
          onCloseClick={() => setActiveInfo(null)}
        >
          <div>
            {activeInfo.kind === 'hazard' && <HazardPopupContent hazard={activeInfo.hazard} />}
            {activeInfo.kind === 'segment' && <SegmentPopupContent segment={activeInfo.segment} />}
            {activeInfo.kind === 'zone' && <ZonePopupContent zone={activeInfo.zone} />}
            {activeInfo.kind === 'route' && <RoutePopupContent route={activeInfo.route} />}
            {activeInfo.kind === 'user' && (
              <div className="text-xs text-slate-900 dark:text-slate-100">Your current location</div>
            )}
            {activeInfo.kind === 'rider' && (
              <div className="text-xs text-slate-900 dark:text-slate-100">Simulated Rider Position</div>
            )}
            {activeInfo.kind === 'picked' && pickedPoint && (
              <div className="text-xs text-slate-900 dark:text-slate-100">
                Selected Pin: {pickedPoint[0].toFixed(5)}, {pickedPoint[1].toFixed(5)}
              </div>
            )}
          </div>
        </InfoWindowF>
      )}
    </GoogleMap>
  );
};
