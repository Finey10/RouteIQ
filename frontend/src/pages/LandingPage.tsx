import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Users,
  Volume2,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { Hyperspeed } from '../components/Hyperspeed';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import type {
  AccidentZone,
  HazardReport,
  RoadSegment,
  RouteAlternative,
} from '../types';

const LIFECYCLE_STEPS = [
  {
    step: '01',
    title: 'Rider submits report',
    meta: '80 Feet Rd · GPS pin + photo',
    state: 'done' as const,
  },
  {
    step: '02',
    title: 'AI vision check',
    meta: 'Pothole detected · 89% confidence',
    state: 'done' as const,
  },
  {
    step: '03',
    title: 'NGO verification',
    meta: 'Confirmed by Meera NGO Lead',
    state: 'done' as const,
  },
  {
    step: '04',
    title: 'Volunteer field inspection',
    meta: 'Assigned to Vikram · In progress',
    state: 'active' as const,
  },
  {
    step: '05',
    title: 'Repair evidence uploaded',
    meta: 'Cold-mix patch photo required',
    state: 'pending' as const,
  },
  {
    step: '06',
    title: 'Corridor risk cleared',
    meta: 'Active hazard score drops to 0',
    state: 'pending' as const,
  },
];

const TAIL_COLORS = ['#d856bf', '#6750a2', '#c247ac'];
const HEAD_COLORS = ['#03b3c3', '#0e5ea5', '#324555'];
const POLE_COLORS = ['#03b3c3'];

const RISK_FACTORS = [
  { label: 'Severity (Critical)', value: '95%', width: 'w-[95%]', bar: 'bg-rose-500' },
  { label: 'Rider confirmations (6)', value: '88%', width: 'w-[88%]', bar: 'bg-pink-500' },
  { label: 'NGO verified weight', value: '100%', width: 'w-full', bar: 'bg-pink-400' },
  { label: 'Recency (14h ago · 30d decay)', value: '96%', width: 'w-[96%]', bar: 'bg-pink-300' },
];

export const LandingPage: React.FC = () => {
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [segments, setSegments] = useState<RoadSegment[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [routes, setRoutes] = useState<RouteAlternative[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [routeTitle, setRouteTitle] = useState('Bengaluru Live Corridor');
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.953, 77.624]);
  const [mapLoading, setMapLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadHeroMap = async () => {
      try {
        const [hazData, segData, zoneData, presetData] = await Promise.all([
          api.listHazards({ include_resolved: true }),
          api.listRoadSegments(),
          api.listAccidentZones(),
          api.getRoutePresets(),
        ]);
        if (!active) return;
        setHazards(hazData);
        setSegments(segData);
        setZones(zoneData);

        const waypoints = presetData.waypoints;
        if (waypoints.length >= 2) {
          const src = waypoints[0];
          const dst = waypoints[Math.min(2, waypoints.length - 1)];
          setRouteTitle(`${src.label} → ${dst.label}`);
          const calculated = await api.calculateRoutes({
            source_lat: src.lat,
            source_lng: src.lng,
            dest_lat: dst.lat,
            dest_lng: dst.lng,
            source_label: src.label,
            dest_label: dst.label,
          });
          if (!active) return;
          setRoutes(calculated.routes);
          setSelectedRouteIdx(calculated.routes[0]?.route_index ?? 0);
          setMapCenter([(src.lat + dst.lat) / 2, (src.lng + dst.lng) / 2]);
        }
      } catch {
        // Keep map functional with whatever layers loaded
      } finally {
        if (active) setMapLoading(false);
      }
    };
    loadHeroMap();
    return () => {
      active = false;
    };
  }, []);

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(coords);
        setMapCenter(coords);
      },
      () => {
        // Ignore if location permission is denied or unavailable
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  const activeHazardCount = hazards.filter((h) => h.repair_status !== 'RESOLVED').length;

  return (
    <Layout>
      <div className="overflow-x-hidden">
        {/* 1. Hero Section with Hyperspeed Highway Background */}
        <section className="relative w-full min-h-[600px] overflow-hidden flex items-center dark:bg-[#05070f]">
          {/* Interactive Hyperspeed Background Layer */}
          <div className="absolute inset-0 z-0 pointer-events-none">
            <Hyperspeed
              curve="winding"
              curvature={1}
              speed={1}
              boost={3}
              fov={90}
              boostFov={130}
              lanes={3}
              roadWidth={10}
              medianWidth={2}
              density={40}
              trailLength={1}
              lightSize={1}
              poles={20}
              dust={100}
              glow={0.6}
              reflections={0.5}
              roadOpacity={0.1}
              steer={0.35}
              tailColors={TAIL_COLORS}
              headColors={HEAD_COLORS}
              poleColors={POLE_COLORS}
              interactive
              roadColor="#08080a"
              lineColor="#25252d"
            />
            {/* Minimal edge fade so Hyperspeed stays vivid across the hero */}
            <div className="absolute inset-0 bg-[#f4f6fb]/25 dark:bg-gradient-to-b dark:from-transparent dark:via-transparent dark:to-[#0a0f1e]/85" />
          </div>

          <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12">
            <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5 rounded-2xl p-6 sm:p-7 bg-white/80 dark:bg-[#0a0f1e]/45 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-xl">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-pink-700 dark:text-pink-300">
                <span className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-pulse" />
                Bengaluru Road Safety · Live Map
              </div>

              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
                Know the road <span className="text-pink-600 dark:text-pink-400">before you ride.</span>
              </h1>

              <p className="text-base sm:text-lg font-medium text-slate-700 dark:text-pink-200/90">
                Spot potholes, waterlogging, and unmarked speed breakers ahead of time.
              </p>

              <p className="font-mono text-xs sm:text-sm text-slate-600 dark:text-slate-300/90 leading-relaxed max-w-xl">
                Aegis brings OpenStreetMap routes, rider hazard reports, and photo checks into
                one map—giving two-wheeler commuters timely voice alerts and helping local NGOs
                verify and track real repairs.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/map"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white font-bold text-sm shadow-md shadow-pink-500/25 dark:shadow-pink-950/50 transition-all"
                >
                  <MapIcon className="w-4 h-4" />
                  Open Full Map &amp; GPS Ride
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  to="/report"
                  title="Report a hazard"
                  className="w-10 h-10 rounded-full bg-white dark:bg-[#121a2f] border border-slate-200 dark:border-white/10 hover:border-pink-400 hover:bg-pink-50 dark:hover:bg-pink-500/10 flex items-center justify-center text-pink-600 dark:text-pink-300 shadow-sm transition-colors"
                >
                  <AlertTriangle className="w-4 h-4" />
                </Link>
                <Link
                  to="/ai-detect"
                  title="Analyze road photo"
                  className="w-10 h-10 rounded-full bg-white dark:bg-[#121a2f] border border-slate-200 dark:border-white/10 hover:border-pink-400 hover:bg-pink-50 dark:hover:bg-pink-500/10 flex items-center justify-center text-pink-600 dark:text-pink-300 shadow-sm transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </Link>
                <Link
                  to="/agent"
                  title="Hazard Agent console"
                  className="w-10 h-10 rounded-full bg-white dark:bg-[#121a2f] border border-slate-200 dark:border-white/10 hover:border-pink-400 hover:bg-pink-50 dark:hover:bg-pink-500/10 flex items-center justify-center text-pink-600 dark:text-pink-300 shadow-sm transition-colors"
                >
                  <Bot className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Right: Live Interactive Leaflet Tracking Map */}
            <div className="lg:col-span-6">
              <div className="sakura-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Navigation className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0" />
                    <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {routeTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-400/25">
                      {mapLoading ? 'Loading…' : `${activeHazardCount} active hazards`}
                    </span>
                    <button
                      type="button"
                      onClick={handleLocateMe}
                      title="Center on my GPS location"
                      className="p-1.5 rounded-full bg-slate-100 dark:bg-[#0b1122] border border-slate-200 dark:border-white/10 hover:border-pink-400 text-pink-600 dark:text-pink-300 transition-colors"
                    >
                      <LocateFixed className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Real Interactive Leaflet Map */}
                <div className="relative h-64 sm:h-72 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-slate-200 dark:bg-[#0b1122]">
                  <RouteMap
                    hazards={hazards}
                    segments={segments}
                    accidentZones={zones}
                    routes={routes}
                    selectedRouteIndex={selectedRouteIdx}
                    onSelectRoute={setSelectedRouteIdx}
                    userPosition={userPos}
                    onLocateMe={handleLocateMe}
                    center={mapCenter}
                    zoom={12}
                    showLegend={false}
                  />
                </div>

                {/* Live Calculated Route Comparison Buttons */}
                {routes.length > 0 ? (
                  <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                    {routes.slice(0, 2).map((rt) => {
                      const active = rt.route_index === selectedRouteIdx;
                      return (
                        <button
                          key={rt.route_index}
                          type="button"
                          onClick={() => setSelectedRouteIdx(rt.route_index)}
                          className={`text-left rounded-xl bg-slate-50 dark:bg-[#0b1122] p-3 space-y-1 transition-all border ${
                            active
                              ? 'border-pink-500 dark:border-pink-400/60 ring-1 ring-pink-500/25'
                              : 'border-slate-200 dark:border-white/[0.08] hover:border-pink-400/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {rt.label}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                rt.hazard_count === 0
                                  ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : active
                                  ? 'bg-pink-100 dark:bg-pink-500/20 text-pink-700 dark:text-pink-300'
                                  : 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {rt.hazard_count} hazards
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {(rt.distance_meters / 1000).toFixed(1)} km ·{' '}
                            {Math.round(rt.duration_seconds / 60)} min · Risk{' '}
                            <span className="text-pink-600 dark:text-pink-300 font-semibold">
                              {rt.route_risk_score}/100
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400 px-1">
                    <span>Click any marker on the map to inspect hazard risk &amp; details.</span>
                    <Link
                      to="/map"
                      className="text-pink-600 dark:text-pink-400 hover:underline font-semibold"
                    >
                      Full Controls →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* 2. Full-Width Magenta Tech / Capability Ribbon */}
        <section className="sakura-ribbon border-y border-white/10 py-3.5">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center text-center">
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-pink-50">
              <MapIcon className="w-4 h-4 text-pink-200" />
              <span>OSRM + Overpass</span>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-pink-50">
              <Camera className="w-4 h-4 text-pink-200" />
              <span>YOLOv8 + OpenCV</span>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-pink-50">
              <ShieldAlert className="w-4 h-4 text-pink-200" />
              <span>Risk Engine (0–100)</span>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-pink-50">
              <Wrench className="w-4 h-4 text-pink-200" />
              <span>NGO Repair Ops</span>
            </div>
          </div>
        </section>

        {/* 3. About Section (Left Copy + 2x2 Stats | Center Risk Score Card | Right 2 Philosophy Cards) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="grid lg:grid-cols-12 gap-8 items-center">
            {/* Left: Copy & 2x2 Stats */}
            <div className="lg:col-span-4 space-y-5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-pink-700 dark:text-pink-300/80">
                  Why we built Aegis
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Built for real streets
                </h2>
              </div>

              <p className="font-mono text-xs sm:text-sm text-slate-600 dark:text-slate-300/90 leading-relaxed">
                Most navigation apps optimize for minutes saved, not whether a dark service road
                has a knee-deep pothole or standing water. Aegis scores road condition clearly
                and gives local teams a trackable way to close the fix.
              </p>

              <div className="grid grid-cols-2 gap-x-6 gap-y-5 pt-1">
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-pink-600 dark:text-pink-400">
                    0–100
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Transparent Risk Score
                  </div>
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-pink-600 dark:text-pink-400">
                    8 Stages
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Report to Repair Proof
                  </div>
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-pink-600 dark:text-pink-400">
                    30 Days
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Recency Decay Half-Life
                  </div>
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-pink-600 dark:text-pink-400">
                    Day &amp; Night
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Adaptive High-Contrast UI
                  </div>
                </div>
              </div>
            </div>

            {/* Center: Authentic Risk Score Breakdown Card */}
            <div className="lg:col-span-4">
              <div className="sakura-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-pink-700 dark:text-pink-300">
                      Explainable Score Breakdown
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                      80 Feet Road, Koramangala
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-2xl font-extrabold text-pink-600 dark:text-pink-400 leading-none">
                      92
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      / 100
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {RISK_FACTORS.map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                        <span className="font-mono text-pink-700 dark:text-pink-300 font-semibold">
                          {item.value}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#0b1122] overflow-hidden">
                        <div className={`h-full rounded-full ${item.bar} ${item.width}`} />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-200 dark:border-white/[0.06]">
                  Scores summarize road-condition reports and verification—not accident probability.
                </p>
              </div>
            </div>

            {/* Right: Two Stacked Cards */}
            <div className="lg:col-span-4 space-y-4">
              <div className="sakura-card rounded-2xl p-5 space-y-2 transition-colors">
                <h3 className="text-sm font-bold text-pink-700 dark:text-pink-300">
                  Honest by design
                </h3>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-300/85 leading-relaxed">
                  Streets with no reports are never marked &ldquo;safe.&rdquo; When custom YOLO
                  weights are absent, our vision fallback clearly labels results as simulated—and
                  we always remind riders never to shoot photos while moving.
                </p>
              </div>
              <div className="sakura-card rounded-2xl p-5 space-y-2 transition-colors">
                <h3 className="text-sm font-bold text-pink-700 dark:text-pink-300">
                  Closed-loop accountability
                </h3>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-300/85 leading-relaxed">
                  Community reports do not just sit on a map. Field volunteers inspect the location,
                  NGO coordinators assign repairs, and before/after photo evidence closes the issue.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. 3-Column Card Grid: Live Corridors */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Live Bengaluru corridors
            </h2>
            <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
              Sample locations pre-loaded in the demo dataset across the city
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            <div className="sakura-card rounded-2xl p-5 flex flex-col justify-between gap-5 transition-all">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    80 Feet Road, Koramangala
                  </h3>
                  <span className="text-sm font-extrabold text-pink-600 dark:text-pink-400 shrink-0">
                    92/100
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Deep pothole near Sony World signal affecting the left two-wheeler lane · 6
                  confirmations.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Pothole
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Verified
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Critical
                  </span>
                </div>
              </div>
              <Link
                to="/map"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:hover:text-pink-300 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                View on Commuter Map →
              </Link>
            </div>

            <div className="sakura-card rounded-2xl p-5 flex flex-col justify-between gap-5 transition-all">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    Silk Board Service Rd
                  </h3>
                  <span className="text-sm font-extrabold text-pink-600 dark:text-pink-400 shrink-0">
                    80/100
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Standing rainwater hiding uneven tarmac beside the bus bay · inspection assigned.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Waterlogging
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Assigned
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    NGO Ops
                  </span>
                </div>
              </div>
              <Link
                to="/ngo"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:hover:text-pink-300 transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                Open NGO Operations →
              </Link>
            </div>

            <div className="sakura-card rounded-2xl p-5 flex flex-col justify-between gap-5 transition-all">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    SV Road Metro Stretch
                  </h3>
                  <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0">
                    RESOLVED
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Cold-mix asphalt patch completed and verified with post-repair photo evidence.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Resolved
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Evidence
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-pink-50 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-400/20 text-pink-700 dark:text-pink-200">
                    Agent AI
                  </span>
                </div>
              </div>
              <Link
                to="/agent"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:hover:text-pink-300 transition-colors"
              >
                <Bot className="w-3.5 h-3.5" />
                Open Agent AI Console →
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Bottom Split Showcase (Left Lifecycle Timeline | Right Stacked Module Cards) */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-20">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            {/* Left: Tactile Repair Lifecycle Card */}
            <div className="lg:col-span-5">
              <div className="sakura-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-pink-700 dark:text-pink-300">
                    Field Lifecycle Tracker
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Ticket #104
                  </span>
                </div>

                <div className="space-y-3">
                  {LIFECYCLE_STEPS.map((item) => (
                    <div key={item.step} className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold ${
                          item.state === 'done'
                            ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-500/30'
                            : item.state === 'active'
                            ? 'bg-pink-100 dark:bg-pink-500/20 text-pink-700 dark:text-pink-300 border border-pink-400 dark:border-pink-400/50'
                            : 'bg-slate-100 dark:bg-[#0b1122] text-slate-500 border border-slate-200 dark:border-white/10'
                        }`}
                      >
                        {item.state === 'done' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : item.state === 'active' ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : (
                          item.step
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-xs font-semibold ${
                            item.state === 'pending'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {item.title}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                          {item.meta}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Stacked Module Cards */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-pink-700 dark:text-pink-300/80">
                  Under the hood
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  From street report to verified repair
                </h2>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                  Every step stays visible to commuters, volunteers, and NGO coordinators
                </p>
              </div>

              <div className="space-y-3.5">
                <Link
                  to="/map"
                  className="block sakura-card rounded-2xl p-5 space-y-1.5 transition-all"
                >
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    Hazard-Aware OSRM Routing &amp; Voice Warnings
                  </div>
                  <div className="text-xs font-semibold text-pink-600 dark:text-pink-400">
                    Commuter Navigation · Corridor Comparison
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600 dark:text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> Hands-Free Speech Alerts
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> Safer Alternate Corridors
                    </span>
                  </div>
                </Link>

                <Link
                  to="/agent"
                  className="block sakura-card rounded-2xl p-5 space-y-1.5 transition-all"
                >
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    Hazard Intelligence Agent with Human Approval
                  </div>
                  <div className="text-xs font-semibold text-pink-600 dark:text-pink-400">
                    Triage &amp; Dispatch · Full Tool Audit Log
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600 dark:text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Bot className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> Multi-Step Check Pipeline
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> NGO Sign-Off Required
                    </span>
                  </div>
                </Link>

                <Link
                  to="/ai-detect"
                  className="block sakura-card rounded-2xl p-5 space-y-1.5 transition-all"
                >
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    YOLOv8 + OpenCV Vision &amp; Repair Proof
                  </div>
                  <div className="text-xs font-semibold text-pink-600 dark:text-pink-400">
                    Road Image Scan · Transparent Simulation Label
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600 dark:text-slate-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> Bounding-Box Detection
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300" /> Photo Repair Evidence
                    </span>
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </Layout>
  );
};
