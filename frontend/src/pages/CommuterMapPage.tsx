import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Filter,
  Navigation,
  Play,
  Plus,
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
import { useLanguage } from '../context/LanguageContext';
import type {
  AccidentZone,
  HazardReport,
  RoadSegment,
  RouteComparisonResponse,
  RoutePreset,
} from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS } from '../utils/hazardStyles';
import { voiceAlerts } from '../utils/voice';

export const CommuterMapPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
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
    voiceAlerts.setEnabled(next);
  };

  const triggerNextVoiceAlert = () => {
    if (!activeRoute || activeRoute.hazards_on_route.length === 0) {
      const msg = t.voice.noHazards;
      setLastAnnouncement(msg);
      voiceAlerts.speakRaw(msg);
      return;
    }

    const nextHazard = activeRoute.hazards_on_route.find((h) => !spokenIds.includes(h.id));
    if (!nextHazard) {
      setLastAnnouncement(t.map.allAlerted);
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
      const msg = t.voice.corridorClear;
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

  return (
    <Layout fullHeight>
      <div className="h-full flex flex-col lg:flex-row overflow-hidden">
        {/* Left Navigation & Hazard Intelligence Drawer */}
        <aside className="w-full lg:w-[410px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0d1117] flex flex-col max-h-[50vh] lg:max-h-full overflow-y-auto">
          <div className="p-4 space-y-4">
            {/* Route Planner */}
            <form
              onSubmit={handleCalculateRoute}
              className="rounded-xl border border-slate-800 bg-[#131922] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-sky-400" />
                  {t.map.routeNavigation}
                </span>
                <Link
                  to="/report"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:text-amber-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.map.reportHazard}
                </Link>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="text-[11px] text-slate-400">{t.map.sourceLabel}</label>
                  <select
                    value={sourceIdx}
                    onChange={(e) => setSourceIdx(Number(e.target.value))}
                    className="w-full mt-0.5 px-2.5 py-2 rounded-lg bg-[#0d1117] border border-slate-700 text-xs text-white"
                  >
                    {presets.map((p, idx) => (
                      <option key={p.label} value={idx}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">{t.map.destinationLabel}</label>
                  <select
                    value={destIdx}
                    onChange={(e) => setDestIdx(Number(e.target.value))}
                    className="w-full mt-0.5 px-2.5 py-2 rounded-lg bg-[#0d1117] border border-slate-700 text-xs text-white"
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
                  className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {routeLoading ? t.map.analysing : t.map.findRoutes}
                </button>
                <button
                  type="button"
                  onClick={toggleVoice}
                  title={voiceEnabled ? 'Mute voice alerts' : 'Enable voice alerts'}
                  className={`p-2 rounded-lg border text-xs ${
                    voiceEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
              </div>
            </form>

            {error && (
              <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-xs">
                {error}
              </div>
            )}

            {/* Route Alternatives & Voice Alert Simulator */}
            {routeResult && (
              <div className="space-y-3">
                <div className="text-[11px] text-slate-400 bg-[#131922] rounded-lg p-2.5 border border-slate-800">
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
                            ? 'bg-sky-500/10 border-sky-500/50'
                            : 'bg-[#131922] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                            <RouteIcon className="w-3.5 h-3.5 text-sky-400" />
                            {rt.label}
                          </span>
                          <span className="text-xs font-semibold text-slate-200">
                            {(rt.distance_meters / 1000).toFixed(1)} km •{' '}
                            {Math.round(rt.duration_seconds / 60)} min
                          </span>
                        </div>
                        <div className="flex items-center justify-between mt-1.5 text-[11px]">
                          <span
                            className={
                              rt.hazard_count > 0 ? 'text-amber-300 font-medium' : 'text-slate-400'
                            }
                          >
                            {rt.hazard_count} reported hazard(s) • Risk {rt.route_risk_score}/100
                          </span>
                          {rt.accident_zones_near_route > 0 && (
                            <span className="text-red-400">
                              {rt.accident_zones_near_route} accident zone(s)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">{rt.comparison_note}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Voice Alert Controls */}
                {activeRoute && (
                  <div className="rounded-xl border border-slate-800 bg-[#131922] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        {t.map.aheadVoiceWarnings}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {spokenIds.length}/{activeRoute.hazards_on_route.length} alerted
                      </span>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={triggerNextVoiceAlert}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {t.map.simulateNextAlert}
                      </button>
                      <button
                        type="button"
                        onClick={triggerMultiAlertSummary}
                        className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium"
                      >
                        {t.map.corridorSummary}
                      </button>
                    </div>

                    {lastAnnouncement && (
                      <div className="p-2 rounded-lg bg-[#0d1117] border border-slate-800 text-[11px] text-sky-300">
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
                                  ? 'bg-slate-900/50 border-slate-800 text-slate-400'
                                  : 'bg-[#0d1117] border-slate-700 text-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-medium truncate">
                                  {CATEGORY_LABELS[hz.hazard_type]} • {hz.location_name}
                                </div>
                                <div className="text-[10px] text-slate-400">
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
            <div className="rounded-xl border border-slate-800 bg-[#131922] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  {t.map.mapLayersTitle} ({filteredHazards.length})
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-[11px] text-slate-200"
                >
                  <option value="ALL">{t.map.allCategories}</option>
                  <option value="POTHOLE">Potholes</option>
                  <option value="SPEED_BREAKER">Speed Breakers</option>
                  <option value="WATERLOGGING">Waterlogging</option>
                  <option value="DAMAGED_ROAD">Damaged Roads</option>
                  <option value="BROKEN_SURFACE">Broken Surfaces</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSegments}
                    onChange={(e) => setShowSegments(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  {t.map.riskCorridors}
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showZones}
                    onChange={(e) => setShowZones(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  {t.map.accidentZones}
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showResolved}
                    onChange={(e) => setShowResolved(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  {t.map.showResolved}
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
        </aside>

        {/* Central Interactive Map */}
        <section className="flex-1 relative min-h-[360px]">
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

          {/* Top Floating Transparency Strip */}
          <div className="hidden xl:flex items-center gap-3 absolute top-3 left-14 z-30 max-w-[calc(100%-17rem)] px-3.5 py-2 rounded-xl bg-[#131922]/90 border border-slate-700/80 backdrop-blur text-[11px] text-slate-300 shadow-lg">
            <span className="flex items-center gap-1 text-amber-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Road-condition risk ≠ accident probability
            </span>
            <span className="text-slate-600">|</span>
            <span className="flex items-center gap-1 text-slate-300">
              <ShieldAlert className="w-3.5 h-3.5 text-sky-400" />
              OSM coverage is partial
            </span>
            <span className="text-slate-600">|</span>
            <span className="flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Bengaluru Demo Seed Active
            </span>
          </div>
        </section>
      </div>
    </Layout>
  );
};
