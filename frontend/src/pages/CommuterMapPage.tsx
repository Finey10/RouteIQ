import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  Navigation,
  Play,
  Plus,
  Radio,
  Route as RouteIcon,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../api/client';
import { HazardCard } from '../components/HazardCard';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import type {
  AccidentZone,
  HazardCategory,
  HazardReport,
  RoadSegment,
  RouteComparisonResponse,
  RoutePreset,
} from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS } from '../utils/hazardStyles';
import { haversineMeters, voiceAlerts } from '../utils/voice';

function promptForCategory(cat: HazardCategory): string {
  switch (cat) {
    case 'POTHOLE':
      return 'Warning. Pothole reported ahead.';
    case 'SPEED_BREAKER':
      return 'Caution. Speed breaker ahead.';
    case 'WATERLOGGING':
      return 'Caution. Waterlogging reported ahead.';
    case 'DAMAGED_ROAD':
      return 'Warning. Damaged road surface ahead.';
    default:
      return 'Caution. Road hazard reported ahead.';
  }
}

export const CommuterMapPage: React.FC = () => {
  const { user } = useAuth();
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [segments, setSegments] = useState<RoadSegment[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [presets, setPresets] = useState<RoutePreset[]>([]);

  const [sourceIdx, setSourceIdx] = useState<number>(0);
  const [destIdx, setDestIdx] = useState<number>(2);
  const [routeResult, setRouteResult] = useState<RouteComparisonResponse | null>(null);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [showResolved, setShowResolved] = useState<boolean>(true);
  const [showZones, setShowZones] = useState<boolean>(true);
  const [showSegments, setShowSegments] = useState<boolean>(true);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(voiceAlerts.isEnabled());
  const [spokenIds, setSpokenIds] = useState<number[]>([]);
  const [lastAnnouncement, setLastAnnouncement] = useState<string | null>(null);

  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [liveRideActive, setLiveRideActive] = useState<boolean>(false);
  const watchIdRef = useRef<number | null>(null);

  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.953, 77.624]);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [hazData, segData, zoneData, presetData] = await Promise.all([
        api.listHazards({ include_resolved: true }),
        api.listRoadSegments(),
        api.listAccidentZones(),
        api.getRoutePresets(),
      ]);
      setHazards(hazData);
      setSegments(segData);
      setZones(zoneData);
      setPresets(presetData.waypoints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map data');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Clean up GPS watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const checkProximityAlerts = useCallback(
    (lat: number, lng: number) => {
      const activeHazards = hazards.filter(
        (h) => !['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(h.repair_status)
      );
      for (const h of activeHazards) {
        const dist = haversineMeters(lat, lng, h.latitude, h.longitude);
        if (dist <= 150) {
          const prompt = promptForCategory(h.hazard_type);
          const fired = voiceAlerts.speakHazard(h.id, prompt);
          if (fired) {
            setSpokenIds((prev) => (prev.includes(h.id) ? prev : [...prev, h.id]));
            setLastAnnouncement(
              `Live GPS Alert (${Math.round(dist)}m): "${prompt}" — ${h.location_name}`
            );
          }
        }
      }
    },
    [hazards]
  );

  const toggleLiveRide = () => {
    if (liveRideActive) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      setLiveRideActive(false);
      setLastAnnouncement('Live GPS ride alerts paused.');
      return;
    }

    // Unlock SpeechSynthesis directly inside user gesture for iOS Safari / Android Chrome
    setVoiceEnabled(true);
    voiceAlerts.resetSession();
    voiceAlerts.unlockAndConfirm('Live voice hazard alerts active.');
    setSpokenIds([]);
    setLastAnnouncement('Voice alerts unlocked. Listening to GPS proximity (150m radius)...');

    if (!navigator.geolocation) {
      setError('GPS unavailable in this browser. Use "Simulate Next Alert" below.');
      return;
    }

    setError(null);
    setLiveRideActive(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(coords);
        setMapCenter(coords);
        checkProximityAlerts(coords[0], coords[1]);
      },
      () => {
        setLiveRideActive(false);
        setError('Location permission denied or unavailable. Ensure HTTPS is enabled on mobile.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(coords);
        setMapCenter(coords);
      },
      () => {
        setError('Location permission denied or unavailable. Showing Bengaluru demo map.');
      }
    );
  };

  const handleCalculateRoute = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (presets.length < 2) return;
    const src = presets[sourceIdx];
    const dst = presets[destIdx];
    if (!src || !dst || sourceIdx === destIdx) {
      setError('Please select two distinct waypoints for source and destination.');
      return;
    }
    setError(null);
    setRouteLoading(true);
    voiceAlerts.resetSession();
    setSpokenIds([]);
    setLastAnnouncement(null);

    try {
      const res = await api.calculateRoutes({
        source_lat: src.lat,
        source_lng: src.lng,
        dest_lat: dst.lat,
        dest_lng: dst.lng,
        source_label: src.label,
        dest_label: dst.label,
      });
      setRouteResult(res);
      setSelectedRouteIdx(0);
      if (res.routes[0]?.geometry?.[0]) {
        setMapCenter(res.routes[0].geometry[0]);
      }
      // On phones, collapse sheet briefly or show results cleanly; keep open if user wants route selection
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileSheetOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Route calculation failed');
    } finally {
      setRouteLoading(false);
    }
  };

  const activeRoute = routeResult?.routes.find((r) => r.route_index === selectedRouteIdx) || null;

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (next) {
      voiceAlerts.unlockAndConfirm('Voice alerts enabled.');
    } else {
      voiceAlerts.setEnabled(false);
    }
  };

  const triggerNextVoiceAlert = () => {
    if (!activeRoute || activeRoute.hazards_on_route.length === 0) {
      const msg = 'No reported hazards on the currently selected route.';
      setLastAnnouncement(msg);
      voiceAlerts.speakRaw(msg);
      return;
    }

    const nextHazard = activeRoute.hazards_on_route.find((h) => !spokenIds.includes(h.id));
    if (!nextHazard) {
      setLastAnnouncement('All hazards along this route have already been announced (deduplicated).');
      return;
    }

    const fired = voiceAlerts.speakHazard(nextHazard.id, nextHazard.voice_prompt);
    setSpokenIds((prev) => [...prev, nextHazard.id]);
    setLastAnnouncement(
      fired
        ? `Spoken: "${nextHazard.voice_prompt}" (${nextHazard.location_name})`
        : `Logged alert: "${nextHazard.voice_prompt}" (voice muted)`
    );
    setMapCenter([nextHazard.latitude, nextHazard.longitude]);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(false);
    }
  };

  const triggerMultiAlertSummary = () => {
    if (!activeRoute) return;
    if (activeRoute.hazards_on_route.length > 1) {
      const msg = `Caution. Multiple road hazards reported ahead. ${activeRoute.hazards_on_route.length} hazards along ${activeRoute.label}.`;
      setLastAnnouncement(msg);
      voiceAlerts.speakRaw(msg);
    } else if (activeRoute.hazards_on_route.length === 1) {
      triggerNextVoiceAlert();
    } else {
      const msg = 'No reported hazards along this corridor. Ride attentively.';
      setLastAnnouncement(msg);
      voiceAlerts.speakRaw(msg);
    }
  };

  const handleConfirmHazard = async (id: number) => {
    if (!user) {
      setError('Sign in to confirm hazards on the road.');
      return;
    }
    setConfirmingId(id);
    try {
      const updated = await api.confirmHazard(id);
      setHazards((prev) => prev.map((h) => (h.id === id ? updated : h)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm hazard');
    } finally {
      setConfirmingId(null);
    }
  };

  const filteredHazards = useMemo(() => {
    return hazards.filter((h) => {
      if (!showResolved && h.repair_status === 'RESOLVED') return false;
      if (categoryFilter !== 'ALL' && h.hazard_type !== categoryFilter) return false;
      return true;
    });
  }, [hazards, categoryFilter, showResolved]);

  const panelBody = (
    <div className="p-4 space-y-4">
      {/* Live Ride Voice Unlock Banner (ideal for phones) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleLiveRide}
          className={`flex-1 min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
            liveRideActive
              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
              : 'bg-pink-600/20 hover:bg-pink-600/30 border-pink-500/40 text-pink-700 dark:text-pink-300'
          }`}
        >
          <Radio className={`w-4 h-4 ${liveRideActive ? 'animate-pulse text-emerald-600 dark:text-emerald-400' : ''}`} />
          {liveRideActive ? 'Live GPS Ride Alerts Active' : 'Start Live Ride Alerts (GPS + Voice)'}
        </button>
      </div>

      {/* Route Planner */}
      <form
        onSubmit={handleCalculateRoute}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
            Route Navigation
          </span>
          <Link
            to="/report"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:text-amber-200 min-h-[32px]"
          >
            <Plus className="w-3.5 h-3.5" />
            Report Hazard
          </Link>
        </div>

        <div className="space-y-2">
          <div>
            <label className="text-[11px] text-slate-600 dark:text-slate-400">Source (Bengaluru Demo)</label>
            <select
              value={sourceIdx}
              onChange={(e) => setSourceIdx(Number(e.target.value))}
              className="w-full mt-0.5 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm md:text-xs text-slate-900 dark:text-white"
            >
              {presets.map((p, idx) => (
                <option key={p.label} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] text-slate-600 dark:text-slate-400">Destination</label>
            <select
              value={destIdx}
              onChange={(e) => setDestIdx(Number(e.target.value))}
              className="w-full mt-0.5 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm md:text-xs text-slate-900 dark:text-white"
            >
              {presets.map((p, idx) => (
                <option key={p.label} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={routeLoading}
            className="flex-1 min-h-[44px] py-2 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {routeLoading ? 'Analysing Corridor...' : 'Find Hazard-Aware Routes'}
          </button>
          <button
            type="button"
            onClick={toggleVoice}
            title={voiceEnabled ? 'Mute voice alerts' : 'Enable voice alerts'}
            className={`min-w-[44px] min-h-[44px] p-2 rounded-lg border text-xs flex items-center justify-center ${
              voiceEnabled
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Route Alternatives & Voice Alert Simulator */}
      {routeResult && (
        <div className="space-y-3">
          <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-white dark:bg-[#121a2f] rounded-lg p-2.5 border border-slate-200 dark:border-slate-800">
            {routeResult.provider_note}
          </div>

          <div className="space-y-2">
            {routeResult.routes.map((rt) => {
              const selected = rt.route_index === selectedRouteIdx;
              return (
                <button
                  key={rt.route_index}
                  onClick={() => {
                    setSelectedRouteIdx(rt.route_index);
                    voiceAlerts.resetSession();
                    setSpokenIds([]);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selected
                      ? 'bg-pink-500/10 border-pink-500/50'
                      : 'bg-white dark:bg-[#121a2f] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <RouteIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
                      {rt.label}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {(rt.distance_meters / 1000).toFixed(1)} km •{' '}
                      {Math.round(rt.duration_seconds / 60)} min
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px]">
                    <span
                      className={
                        rt.hazard_count > 0 ? 'text-amber-700 dark:text-amber-300 font-medium' : 'text-slate-600 dark:text-slate-400'
                      }
                    >
                      {rt.hazard_count} reported hazard(s) • Risk {rt.route_risk_score}/100
                    </span>
                    {rt.accident_zones_near_route > 0 && (
                      <span className="text-red-600 dark:text-red-400">
                        {rt.accident_zones_near_route} accident zone(s)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">{rt.comparison_note}</div>
                </button>
              );
            })}
          </div>

          {activeRoute && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Ahead-on-Route Voice Warnings
                </span>
                <span className="text-[10px] text-slate-600 dark:text-slate-400">
                  {spokenIds.length}/{activeRoute.hazards_on_route.length} alerted
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={triggerNextVoiceAlert}
                  className="flex-1 min-h-[40px] flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium"
                >
                  <Play className="w-3.5 h-3.5" />
                  Simulate Next Alert
                </button>
                <button
                  type="button"
                  onClick={triggerMultiAlertSummary}
                  className="min-h-[40px] py-1.5 px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium"
                >
                  Summary
                </button>
              </div>

              {lastAnnouncement && (
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-[11px] text-pink-700 dark:text-pink-300">
                  {lastAnnouncement}
                </div>
              )}

              {activeRoute.hazards_on_route.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {activeRoute.hazards_on_route.map((hz) => {
                    const alerted = spokenIds.includes(hz.id);
                    return (
                      <div
                        key={hz.id}
                        className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                          alerted
                            ? 'bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                            : 'bg-slate-50 dark:bg-[#0b1122] border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {CATEGORY_LABELS[hz.hazard_type]} • {hz.location_name}
                          </div>
                          <div className="text-[10px] text-slate-600 dark:text-slate-400">
                            {(hz.distance_along_route_m / 1000).toFixed(2)} km ahead
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] ${
                            SEVERITY_COLORS[hz.severity].badge
                          }`}
                        >
                          {hz.severity}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Map Layer Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            Map Layers ({filteredHazards.length})
          </span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2 py-1.5 rounded bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Categories</option>
            <option value="POTHOLE">Potholes</option>
            <option value="SPEED_BREAKER">Speed Breakers</option>
            <option value="WATERLOGGING">Waterlogging</option>
            <option value="DAMAGED_ROAD">Damaged Roads</option>
            <option value="BROKEN_SURFACE">Broken Surfaces</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showSegments}
              onChange={(e) => setShowSegments(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Risk Corridors
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Accident Zones
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Resolved
          </label>
        </div>
      </div>

      {/* Hazard List Cards */}
      <div className="space-y-3">
        {filteredHazards.slice(0, 8).map((h) => (
          <HazardCard
            key={h.id}
            hazard={h}
            compact
            onConfirm={handleConfirmHazard}
            confirmLoading={confirmingId === h.id}
          />
        ))}
      </div>
    </div>
  );

  return (
    <Layout fullHeight>
      <div className="relative h-full flex flex-col lg:flex-row overflow-hidden">
        {/* Desktop Left Navigation & Hazard Intelligence Drawer */}
        <aside className="hidden lg:flex w-[410px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1122] flex-col h-full overflow-y-auto">
          {panelBody}
        </aside>

        {/* Central Full-Screen Interactive Map */}
        <section className="flex-1 relative h-full w-full">
          <RouteMap
            hazards={filteredHazards}
            segments={showSegments ? segments : []}
            accidentZones={showZones ? zones : []}
            routes={routeResult?.routes || []}
            selectedRouteIndex={selectedRouteIdx}
            onSelectRoute={setSelectedRouteIdx}
            userPosition={userPos}
            onLocateMe={handleLocateMe}
            center={mapCenter}
          />

          {/* Top Floating Transparency Strip (desktop) */}
          <div className="hidden md:flex items-center gap-3 absolute top-3 left-14 z-30 px-3.5 py-2 rounded-xl bg-white dark:bg-[#121a2f]/90 border border-slate-300 dark:border-slate-700/80 backdrop-blur text-[11px] text-slate-700 dark:text-slate-300 shadow-lg">
            <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Road-condition risk ≠ accident probability
            </span>
            <span className="text-slate-600">|</span>
            <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
              <ShieldAlert className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
              OSM coverage is partial
            </span>
            <span className="text-slate-600">|</span>
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Bengaluru Demo Seed Active
            </span>
          </div>

          {/* Mobile Quick Floating Voice Announcement Chip */}
          {lastAnnouncement && !mobileSheetOpen && (
            <div className="lg:hidden absolute top-3 left-14 right-16 z-30 px-3 py-2 rounded-xl bg-white/95 dark:bg-[#121a2f]/95 border border-pink-500/40 text-[11px] text-pink-800 dark:text-pink-200 shadow-lg truncate">
              {lastAnnouncement}
            </div>
          )}

          {/* Mobile Collapsible Bottom Sheet */}
          <div
            className={`lg:hidden absolute inset-x-0 bottom-0 z-40 rounded-t-2xl border-t border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b1122]/95 backdrop-blur shadow-2xl flex flex-col transition-all duration-200 ${
              mobileSheetOpen ? 'max-h-[76dvh]' : 'h-16'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileSheetOpen((v) => !v)}
              className="w-full shrink-0 px-4 h-16 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/30 flex items-center justify-center shrink-0">
                  <Navigation className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {activeRoute
                      ? `${activeRoute.label} • ${activeRoute.hazard_count} hazard(s)`
                      : `Route Planner & ${filteredHazards.length} Hazards`}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    {mobileSheetOpen ? 'Tap to return to full map' : 'Tap to plan route or trigger voice alerts'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-pink-600 dark:text-pink-400">
                {mobileSheetOpen ? (
                  <ChevronDown className="w-5 h-5" />
                ) : (
                  <ChevronUp className="w-5 h-5" />
                )}
              </div>
            </button>

            {mobileSheetOpen && (
              <div className="flex-1 overflow-y-auto border-t border-slate-200 dark:border-slate-800">{panelBody}</div>
            )}
          </div>
        </section>
      </div>
    </Layout>
  );
};
