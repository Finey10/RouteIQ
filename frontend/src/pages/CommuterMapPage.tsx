import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  Loader2,
  MapPin,
  Navigation,
  Play,
  Plus,
  Radio,
  Route as RouteIcon,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { HazardCard } from '../components/HazardCard';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import type {
  AccidentZone,
  HazardCategory,
  HazardReport,
  RoadSegment,
  RouteComparisonResponse,
  RoutePreset,
} from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS } from '../utils/hazardStyles';
import { compressImageForMobile } from '../utils/imageCompress';
import { haversineMeters, voiceAlerts } from '../utils/voice';

interface NominatimHit {
  display_name: string;
  lat: string;
  lon: string;
}

function promptForCategory(cat: HazardCategory): string {
  switch (cat) {
    case 'POTHOLE':
      return 'Warning. Pothole reported ahead.';
    case 'SPEED_BREAKER':
      return 'Caution. Unmarked speed bump ahead.';
    case 'WATERLOGGING':
      return 'Caution. Waterlogging reported ahead.';
    case 'DAMAGED_ROAD':
      return 'Warning. Damaged road surface ahead.';
    default:
      return 'Caution. Road hazard reported ahead.';
  }
}

export const CommuterMapPage: React.FC = () => {
  const { user, login } = useAuth();
  const { t } = useLanguage();
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [segments, setSegments] = useState<RoadSegment[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [presets, setPresets] = useState<RoutePreset[]>([]);

  // Source & Destination points (preset, Nominatim search, or map click)
  const [sourcePoint, setSourcePoint] = useState<RoutePreset>({
    label: 'Silk Board Junction',
    lat: 12.9177,
    lng: 77.6238,
  });
  const [destPoint, setDestPoint] = useState<RoutePreset>({
    label: 'Indiranagar 100ft Rd',
    lat: 12.9719,
    lng: 77.6412,
  });

  // Nominatim search state
  const [searchTarget, setSearchTarget] = useState<'source' | 'dest' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimHit[]>([]);
  const [searching, setSearching] = useState(false);

  // Map pick mode for custom route endpoints
  const [mapPickTarget, setMapPickTarget] = useState<'source' | 'dest' | null>(null);

  const [routeResult, setRouteResult] = useState<RouteComparisonResponse | null>(null);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [showResolved, setShowResolved] = useState<boolean>(false);
  const [showZones, setShowZones] = useState<boolean>(true);
  const [showSegments, setShowSegments] = useState<boolean>(true);
  const [quorumOnlyVoice, setQuorumOnlyVoice] = useState<boolean>(false);
  const [realDataOnly, setRealDataOnly] = useState<boolean>(false);

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(voiceAlerts.isEnabled());
  const [spokenIds, setSpokenIds] = useState<number[]>([]);
  const [lastAnnouncement, setLastAnnouncement] = useState<string | null>(null);

  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [liveRideActive, setLiveRideActive] = useState<boolean>(false);
  const watchIdRef = useRef<number | null>(null);

  // Animated simulated ride state
  const [simPlaying, setSimPlaying] = useState<boolean>(false);
  const [simProgressPct, setSimProgressPct] = useState<number>(0);
  const [simRiderPos, setSimRiderPos] = useState<[number, number] | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([12.953, 77.624]);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  // 1-Tap Mobile Hazard Snap ("One click can save your life")
  const snapInputRef = useRef<HTMLInputElement | null>(null);
  const dashcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const dashcamStreamRef = useRef<MediaStream | null>(null);
  const [dashcamActive, setDashcamActive] = useState<boolean>(false);
  const [dashcamStarting, setDashcamStarting] = useState<boolean>(false);
  const [snapBusy, setSnapBusy] = useState<boolean>(false);
  const [snapCard, setSnapCard] = useState<{
    status: 'pinned' | 'low_confidence' | 'auth_prompt';
    title: string;
    message: string;
    confidencePct?: number;
    isSimulated?: boolean;
    hazardId?: number;
    imageUrl?: string;
    lat?: number;
    lng?: number;
    speedAdvisory?: boolean;
  } | null>(null);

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
      if (presetData.waypoints.length >= 3) {
        setSourcePoint(presetData.waypoints[0]);
        setDestPoint(presetData.waypoints[2]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map data');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stopSimRide = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (simTimerRef.current !== null) {
        window.clearInterval(simTimerRef.current);
      }
    };
  }, []);

  const passesQuorum = useCallback(
    (h: HazardReport) => {
      if (!quorumOnlyVoice) return true;
      return h.verification_status === 'VERIFIED' || h.report_count >= 2;
    },
    [quorumOnlyVoice]
  );

  const checkProximityAlerts = useCallback(
    (lat: number, lng: number, radiusMeters = 150) => {
      const activeHazards = hazards.filter(
        (h) =>
          !['RESOLVED', 'REJECTED', 'DUPLICATE'].includes(h.repair_status) && passesQuorum(h)
      );
      for (const h of activeHazards) {
        const dist = haversineMeters(lat, lng, h.latitude, h.longitude);
        if (dist <= radiusMeters) {
          const prompt = promptForCategory(h.hazard_type);
          const fired = voiceAlerts.speakHazard(h.id, prompt);
          if (fired) {
            setSpokenIds((prev) => (prev.includes(h.id) ? prev : [...prev, h.id]));
            setLastAnnouncement(
              `Alert (${Math.round(dist)}m): "${prompt}" — ${h.location_name}`
            );
          }
        }
      }
    },
    [hazards, passesQuorum]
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

    stopSimRide();
    setVoiceEnabled(true);
    voiceAlerts.resetSession();
    voiceAlerts.unlockAndConfirm('Live voice hazard alerts active.');
    setSpokenIds([]);
    setLastAnnouncement('Voice alerts unlocked. Listening to GPS proximity (150m radius)...');

    if (!navigator.geolocation) {
      setError('GPS unavailable in this browser. Use "Play Simulated Ride" after finding a route.');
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

  const handleNominatimSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !searchTarget) return;
    setSearching(true);
    setError(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=4&countrycodes=in&q=${encodeURIComponent(
        searchQuery.trim()
      )}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Geocoding service unavailable');
      const data = (await resp.json()) as NominatimHit[];
      setSearchResults(data);
      if (data.length === 0) {
        setError('No OpenStreetMap matches found for that search.');
      }
    } catch {
      setError('Nominatim search offline or rate-limited. Use Bengaluru presets or Pick on Map.');
    } finally {
      setSearching(false);
    }
  };

  const handleCalculateRoute = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (
      Math.abs(sourcePoint.lat - destPoint.lat) < 0.0002 &&
      Math.abs(sourcePoint.lng - destPoint.lng) < 0.0002
    ) {
      setError('Please select two distinct points for source and destination.');
      return;
    }
    stopSimRide();
    setError(null);
    setRouteLoading(true);
    voiceAlerts.resetSession();
    setSpokenIds([]);
    setLastAnnouncement(null);
    setSimRiderPos(null);
    setSimProgressPct(0);

    try {
      const res = await api.calculateRoutes({
        source_lat: sourcePoint.lat,
        source_lng: sourcePoint.lng,
        dest_lat: destPoint.lat,
        dest_lng: destPoint.lng,
        source_label: sourcePoint.label,
        dest_label: destPoint.label,
      });
      setRouteResult(res);
      const bestIdx = res.recommended_route_index ?? res.routes[0]?.route_index ?? 0;
      setSelectedRouteIdx(bestIdx);
      const chosenRt = res.routes.find((r) => r.route_index === bestIdx) || res.routes[0];
      if (chosenRt?.geometry?.[0]) {
        setMapCenter(chosenRt.geometry[0]);
      }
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

  const startSimulatedRide = () => {
    if (!activeRoute || activeRoute.geometry.length < 2) return;
    if (simPlaying) {
      stopSimRide();
      return;
    }

    // Unlock audio on user tap
    setVoiceEnabled(true);
    voiceAlerts.resetSession();
    voiceAlerts.unlockAndConfirm(`Starting simulated ride along ${activeRoute.label}.`);
    setSpokenIds([]);
    setSimPlaying(true);

    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileSheetOpen(false);
    }

    // Densify polyline into ~55 smooth steps
    const raw = activeRoute.geometry;
    const path: [number, number][] = [];
    const targetSteps = 55;
    const totalSegs = raw.length - 1;
    for (let i = 0; i <= targetSteps; i++) {
      const tGlobal = (i / targetSteps) * totalSegs;
      const idx = Math.min(totalSegs - 1, Math.floor(tGlobal));
      const localT = tGlobal - idx;
      const [aLat, aLng] = raw[idx];
      const [bLat, bLng] = raw[idx + 1];
      path.push([aLat + (bLat - aLat) * localT, aLng + (bLng - aLng) * localT]);
    }

    let step = 0;
    setSimRiderPos(path[0]);
    setSimProgressPct(0);

    simTimerRef.current = window.setInterval(() => {
      step += 1;
      if (step >= path.length) {
        stopSimRide();
        setSimProgressPct(100);
        setLastAnnouncement(`Simulated ride complete: ${activeRoute.label}.`);
        return;
      }
      const pos = path[step];
      setSimRiderPos(pos);
      setMapCenter(pos);
      setSimProgressPct(Math.round((step / (path.length - 1)) * 100));
      checkProximityAlerts(pos[0], pos[1], 180);
    }, 220);
  };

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

  const resolveSnapLocation = (): Promise<{ lat: number; lng: number; speedAdvisory: boolean }> =>
    new Promise((resolve) => {
      if (!navigator.geolocation) {
        const fallback = userPos || mapCenter;
        resolve({ lat: fallback[0], lng: fallback[1], speedAdvisory: false });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const movingFast = Boolean(pos.coords.speed && pos.coords.speed > 4.2);
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            speedAdvisory: movingFast,
          });
        },
        () => {
          const fallback = userPos || mapCenter;
          resolve({ lat: fallback[0], lng: fallback[1], speedAdvisory: false });
        },
        { enableHighAccuracy: true, timeout: 4500, maximumAge: 10000 }
      );
    });

  const stopDashcam = useCallback(() => {
    if (dashcamStreamRef.current) {
      dashcamStreamRef.current.getTracks().forEach((track) => track.stop());
      dashcamStreamRef.current = null;
    }
    if (dashcamVideoRef.current) {
      dashcamVideoRef.current.srcObject = null;
    }
    setDashcamActive(false);
  }, []);

  useEffect(() => {
    return () => {
      if (dashcamStreamRef.current) {
        dashcamStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (dashcamActive && dashcamVideoRef.current && dashcamStreamRef.current) {
      dashcamVideoRef.current.srcObject = dashcamStreamRef.current;
      dashcamVideoRef.current.play().catch(() => {});
    }
  }, [dashcamActive]);

  const captureDashcamFrame = async () => {
    const video = dashcamVideoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      snapInputRef.current?.click();
      return;
    }
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      snapInputRef.current?.click();
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
    );
    if (!blob) {
      snapInputRef.current?.click();
      return;
    }
    const frameFile = new File([blob], `dashcam_${Date.now()}.jpg`, { type: 'image/jpeg' });
    await handleOneTapSnapFile(frameFile);
  };

  const startDashcam = async (): Promise<boolean> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return false;
    }
    setDashcamStarting(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      dashcamStreamRef.current = stream;
      setDashcamActive(true);
      return true;
    } catch {
      return false;
    } finally {
      setDashcamStarting(false);
    }
  };

  const handleToggleDashcam = async () => {
    if (dashcamActive) {
      stopDashcam();
      return;
    }
    const ok = await startDashcam();
    if (!ok) {
      setError('In-app live Dashcam needs camera permission on HTTPS/localhost — opened standard camera picker.');
      snapInputRef.current?.click();
    }
  };

  const handleOneTapSnapClick = async () => {
    setError(null);
    if (!user) {
      setSnapCard({
        status: 'auth_prompt',
        title: '1-Tap Sign In & Dashcam Snap',
        message:
          'Sign in with 1 tap as Commuter so your YOLO-verified road photo is pinned on the live map and saved for Admin & NGO review.',
      });
      return;
    }
    if (dashcamActive) {
      await captureDashcamFrame();
      return;
    }
    const ok = await startDashcam();
    if (ok) {
      setSnapCard({
        status: 'pinned',
        title: 'In-App Dashcam Live on Map',
        message:
          'Mount phone facing the road. Tap "1-Tap Snap" (or tap the video preview) anytime to grab a frame in 50ms without leaving the map!',
      });
    } else {
      snapInputRef.current?.click();
    }
  };

  const handleQuickDemoSignInAndSnap = async () => {
    setError(null);
    try {
      await login('commuter@aegis.demo', 'Aegis@123');
      setSnapCard(null);
      const ok = await startDashcam();
      if (!ok) {
        window.setTimeout(() => snapInputRef.current?.click(), 80);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick sign-in failed');
    }
  };

  const handleOneTapSnapFile = async (file: File) => {
    setSnapBusy(true);
    setError(null);
    setSnapCard(null);
    try {
      const [coords, compressed] = await Promise.all([
        resolveSnapLocation(),
        compressImageForMobile(file),
      ]);
      const [uploadRes, detectRes] = await Promise.all([
        api.uploadHazardImage(compressed),
        api.detectHazardImage(compressed, { latitude: coords.lat, longitude: coords.lng }),
      ]);

      const pct = Math.round(detectRes.confidence_score * 100);
      const passedYolo =
        detectRes.detections.length > 0 &&
        (detectRes.is_simulated
          ? detectRes.confidence_score >= 0.55
          : detectRes.confidence_score >= 0.35);

      if (!passedYolo) {
        setSnapCard({
          status: 'low_confidence',
          title: 'Not Confirmed as a Road Pothole',
          message: `AI accuracy check returned ${pct}% (${detectRes.model_status}). Auto-pinning skipped so non-road photos don't pollute the map.`,
          confidencePct: pct,
          isSimulated: detectRes.is_simulated,
          imageUrl: uploadRes.image_url,
          lat: coords.lat,
          lng: coords.lng,
          speedAdvisory: coords.speedAdvisory,
        });
        return;
      }

      const safetyNote = coords.speedAdvisory
        ? '1-Tap Mobile Snap (Moving GPS speed detected — capture safely as passenger/parked only).'
        : '1-Tap Mobile Snap ("One click can save your life" • Passenger/parked capture).';
      const engineLabel = detectRes.is_simulated ? 'OpenCV Surface Scan (Simulated)' : 'YOLO-verified';

      const created = await api.createHazard({
        hazard_type: detectRes.suggested_category,
        latitude: coords.lat,
        longitude: coords.lng,
        location_name: `1-Tap Snap (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
        area_name: 'Mobile Field Capture',
        description: `${engineLabel} ${CATEGORY_LABELS[detectRes.suggested_category]} (${pct}% confidence, ${detectRes.model_status}). Saved for Admin & NGO export.`,
        notes: safetyNote,
        severity: detectRes.suggested_severity,
        confidence_score: detectRes.confidence_score,
        ai_is_simulated: detectRes.is_simulated,
        ai_detections: detectRes.detections,
        image_url: uploadRes.image_url,
      });

      await loadData();
      setUserPos([coords.lat, coords.lng]);
      setMapCenter([coords.lat, coords.lng]);
      setMobileSheetOpen(false);
      if (voiceEnabled) {
        voiceAlerts.speakRaw('Hazard verified and pinned to map.');
      }
      setSnapCard({
        status: 'pinned',
        title: `${CATEGORY_LABELS[created.hazard_type]} Pinned (#${created.id})`,
        message: `AI accuracy ${pct}% (${detectRes.model_status}) at [${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}]. Saved to map & Admin dataset.`,
        confidencePct: pct,
        isSimulated: detectRes.is_simulated,
        hazardId: created.id,
        imageUrl: uploadRes.image_url,
        lat: coords.lat,
        lng: coords.lng,
        speedAdvisory: coords.speedAdvisory,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '1-Tap Snap capture failed');
    } finally {
      setSnapBusy(false);
      if (snapInputRef.current) snapInputRef.current.value = '';
    }
  };

  const filteredHazards = useMemo(() => {
    return hazards.filter((h) => {
      if (realDataOnly && h.is_demo) return false;
      if (!showResolved && h.repair_status === 'RESOLVED') return false;
      if (categoryFilter !== 'ALL' && h.hazard_type !== categoryFilter) return false;
      return true;
    });
  }, [hazards, categoryFilter, showResolved, realDataOnly]);

  const filteredSegments = useMemo(
    () => (realDataOnly ? segments.filter((s) => !s.is_demo) : segments),
    [segments, realDataOnly]
  );

  const filteredZones = useMemo(
    () => (realDataOnly ? zones.filter((z) => !z.is_demo) : zones),
    [zones, realDataOnly]
  );

  const panelBody = (
    <div className="p-4 space-y-4">
      {/* Live Ride Voice Unlock Banner */}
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

      {/* 1-Tap Hazard Snap Card ("One click can save your life") */}
      <div className="rounded-xl border border-rose-500/30 bg-gradient-to-br from-rose-500/10 to-pink-500/5 p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              In-App Dashcam · 1-Tap Snap
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              One click can save your life · Never leaves the map screen
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={dashcamStarting}
            onClick={handleToggleDashcam}
            className={`flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
              dashcamActive
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-800 dark:text-emerald-200'
                : 'bg-white dark:bg-[#121a2f] border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-pink-500/50'
            }`}
          >
            {dashcamActive ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
            {dashcamStarting ? 'Starting...' : dashcamActive ? 'Stop Dashcam' : 'Live Dashcam'}
          </button>
          <button
            type="button"
            disabled={snapBusy || dashcamStarting}
            onClick={handleOneTapSnapClick}
            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
          >
            {snapBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            {snapBusy ? 'Scanning...' : dashcamActive ? 'Grab Frame' : '1-Tap Snap'}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="text-amber-800 dark:text-amber-300">
            Mounted Dashcam / Passenger / Parked use only.
          </span>
          <button
            type="button"
            onClick={() => snapInputRef.current?.click()}
            className="shrink-0 text-pink-600 dark:text-pink-400 hover:underline font-medium"
          >
            Upload File
          </button>
        </div>
      </div>

      {/* Route Planner */}
      <form
        onSubmit={handleCalculateRoute}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
            {t.map.routeNavigation}
          </span>
          <Link
            to="/report"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:text-amber-200 min-h-[32px]"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.map.reportHazard}
          </Link>
        </div>

        {/* Source Selector + Search/Map Pick */}
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-slate-600 dark:text-slate-400">Source</label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSearchTarget(searchTarget === 'source' ? null : 'source');
                    setSearchResults([]);
                  }}
                  className="text-pink-600 dark:text-pink-400 hover:underline flex items-center gap-0.5"
                >
                  <Search className="w-3 h-3" /> Search
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMapPickTarget(mapPickTarget === 'source' ? null : 'source');
                    if (window.innerWidth < 1024) setMobileSheetOpen(false);
                  }}
                  className={`flex items-center gap-0.5 ${
                    mapPickTarget === 'source'
                      ? 'text-amber-600 dark:text-amber-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MapPin className="w-3 h-3" /> Pick
                </button>
              </div>
            </div>
            <select
              value={presets.find((p) => p.label === sourcePoint.label) ? sourcePoint.label : '__custom__'}
              onChange={(e) => {
                const found = presets.find((p) => p.label === e.target.value);
                if (found) setSourcePoint(found);
              }}
              className="w-full mt-0.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm md:text-xs text-slate-900 dark:text-white"
            >
              {presets.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
              {!presets.find((p) => p.label === sourcePoint.label) && (
                <option value="__custom__">{sourcePoint.label}</option>
              )}
            </select>
          </div>

          {/* Destination Selector + Search/Map Pick */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-slate-600 dark:text-slate-400">Destination</label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSearchTarget(searchTarget === 'dest' ? null : 'dest');
                    setSearchResults([]);
                  }}
                  className="text-pink-600 dark:text-pink-400 hover:underline flex items-center gap-0.5"
                >
                  <Search className="w-3 h-3" /> Search
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMapPickTarget(mapPickTarget === 'dest' ? null : 'dest');
                    if (window.innerWidth < 1024) setMobileSheetOpen(false);
                  }}
                  className={`flex items-center gap-0.5 ${
                    mapPickTarget === 'dest'
                      ? 'text-amber-600 dark:text-amber-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MapPin className="w-3 h-3" /> Pick
                </button>
              </div>
            </div>
            <select
              value={presets.find((p) => p.label === destPoint.label) ? destPoint.label : '__custom__'}
              onChange={(e) => {
                const found = presets.find((p) => p.label === e.target.value);
                if (found) setDestPoint(found);
              }}
              className="w-full mt-0.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm md:text-xs text-slate-900 dark:text-white"
            >
              {presets.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
              {!presets.find((p) => p.label === destPoint.label) && (
                <option value="__custom__">{destPoint.label}</option>
              )}
            </select>
          </div>
        </div>

        {/* Inline Nominatim Address Search */}
        {searchTarget && (
          <div className="p-2.5 rounded-lg bg-[#0d1117] border border-sky-500/30 space-y-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleNominatimSearch(e);
                  }
                }}
                placeholder={`Search OSM place for ${searchTarget}...`}
                className="flex-1 px-2.5 py-1.5 rounded bg-[#131922] border border-slate-700 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleNominatimSearch}
                disabled={searching}
                className="px-3 py-1.5 rounded bg-sky-600 text-white text-xs font-semibold"
              >
                {searching ? '...' : 'Go'}
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {searchResults.map((hit, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const chosen: RoutePreset = {
                        label: hit.display_name.split(',')[0],
                        lat: Number(hit.lat),
                        lng: Number(hit.lon),
                      };
                      if (searchTarget === 'source') setSourcePoint(chosen);
                      else setDestPoint(chosen);
                      setMapCenter([chosen.lat, chosen.lng]);
                      setSearchTarget(null);
                      setSearchResults([]);
                    }}
                    className="w-full text-left p-1.5 rounded hover:bg-slate-800 text-[11px] text-slate-200 truncate"
                  >
                    {hit.display_name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={routeLoading}
            className="flex-1 min-h-[44px] py-2 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {routeLoading ? t.map.analysing : t.map.findRoutes}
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

      {/* Route Alternatives & Ride Simulator */}
      {routeResult && (
        <div className="space-y-3">
          <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-white dark:bg-[#121a2f] rounded-lg p-2.5 border border-slate-200 dark:border-slate-800">
            {routeResult.provider_note}
          </div>

          {/* Quick 1-Tap Path Mode Selector: Optimal / Safest / Fastest */}
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  key: 'optimal',
                  label: 'Most Optimal',
                  match: routeResult.routes.find((r) => r.is_optimal) || routeResult.routes[0],
                },
                {
                  key: 'safest',
                  label: 'Safest',
                  match: routeResult.routes.find((r) => r.is_safest) || routeResult.routes[0],
                },
                {
                  key: 'fastest',
                  label: 'Fastest',
                  match: routeResult.routes.find((r) => r.is_fastest) || routeResult.routes[0],
                },
              ] as const
            ).map((btn) => {
              const isSelected = btn.match && btn.match.route_index === selectedRouteIdx;
              return (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => {
                    if (!btn.match) return;
                    stopSimRide();
                    setSelectedRouteIdx(btn.match.route_index);
                    voiceAlerts.resetSession();
                    setSpokenIds([]);
                    setSimRiderPos(null);
                  }}
                  className={`py-2 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                    isSelected
                      ? 'bg-pink-600 border-pink-500 text-white'
                      : 'bg-white dark:bg-[#121a2f] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-pink-400/50'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            {routeResult.routes.map((rt) => {
              const selected = rt.route_index === selectedRouteIdx;
              return (
                <button
                  key={rt.route_index}
                  onClick={() => {
                    stopSimRide();
                    setSelectedRouteIdx(rt.route_index);
                    voiceAlerts.resetSession();
                    setSpokenIds([]);
                    setSimRiderPos(null);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selected
                      ? 'bg-pink-500/10 border-pink-500/50'
                      : 'bg-white dark:bg-[#121a2f] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0 truncate">
                      <RouteIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0" />
                      <span className="truncate">{rt.label}</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                      {(rt.distance_meters / 1000).toFixed(1)} km •{' '}
                      {Math.round(rt.duration_seconds / 60)} min
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {rt.is_optimal && (
                      <span className="px-1.5 py-0.5 rounded bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-500/30 text-[10px] font-bold">
                        OPTIMAL
                      </span>
                    )}
                    {rt.is_safest && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                        SAFEST
                      </span>
                    )}
                    {rt.is_fastest && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] font-bold">
                        FASTEST
                      </span>
                    )}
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
                  {t.map.aheadVoiceWarnings}
                </span>
                <span className="text-[10px] text-slate-600 dark:text-slate-400">
                  {spokenIds.length}/{activeRoute.hazards_on_route.length} alerted
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={startSimulatedRide}
                  className={`flex-1 min-h-[40px] flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-xs font-semibold ${
                    simPlaying
                      ? 'bg-red-500/20 border-red-500/40 text-red-700 dark:text-red-300'
                      : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                  }`}
                >
                  {simPlaying ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      Stop Ride ({simProgressPct}%)
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Play Simulated Ride
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={triggerNextVoiceAlert}
                  className="min-h-[40px] py-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium"
                >
                  Step Alert
                </button>
              </div>

              {simPlaying && (
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-200"
                    style={{ width: `${simProgressPct}%` }}
                  />
                </div>
              )}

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

      {/* Map Layer & Anti-Spoof Quorum Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            {t.map.mapLayersTitle} ({filteredHazards.length})
          </span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2 py-1.5 rounded bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">{t.map.allCategories}</option>
            <option value="POTHOLE">Potholes</option>
            <option value="WATERLOGGING">Waterlogging</option>
            <option value="DAMAGED_ROAD">Damaged Roads</option>
            <option value="BROKEN_SURFACE">Broken Surfaces</option>
            <option value="SPEED_BREAKER">Unmarked Bumps (OSM Info)</option>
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
            {t.map.riskCorridors}
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            {t.map.accidentZones}
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            {t.map.showResolved}
          </label>
          <label
            className="flex items-center gap-1.5 cursor-pointer text-sky-300"
            title="Only speak voice warnings for verified or 2+ confirmed hazards"
          >
            <input
              type="checkbox"
              checked={quorumOnlyVoice}
              onChange={(e) => setQuorumOnlyVoice(e.target.checked)}
              className="rounded border-slate-700"
            />
            Quorum Voice Filter (2+ / Verified)
          </label>
          <label
            className="flex items-center gap-1.5 cursor-pointer text-emerald-700 dark:text-emerald-300"
            title="Hide seeded DEMO pins and show only real imported/community/OSM data"
          >
            <input
              type="checkbox"
              checked={realDataOnly}
              onChange={(e) => setRealDataOnly(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Real Data Only (Hide Demo)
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
            segments={showSegments ? filteredSegments : []}
            accidentZones={showZones ? filteredZones : []}
            routes={routeResult?.routes || []}
            selectedRouteIndex={selectedRouteIdx}
            onSelectRoute={setSelectedRouteIdx}
            userPosition={userPos}
            simulatedRiderPosition={simRiderPos}
            onLocateMe={handleLocateMe}
            pickMode={mapPickTarget !== null}
            onMapPick={(lat, lng) => {
              if (mapPickTarget === 'source') {
                setSourcePoint({
                  label: `Pinned Start (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
                  lat,
                  lng,
                });
              } else if (mapPickTarget === 'dest') {
                setDestPoint({
                  label: `Pinned End (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
                  lat,
                  lng,
                });
              }
              setMapPickTarget(null);
              if (window.innerWidth < 1024) setMobileSheetOpen(true);
            }}
            center={mapCenter}
          />

          {/* Pick-on-map helper banner */}
          {mapPickTarget && (
            <div className="absolute top-3 left-14 right-16 z-30 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold shadow-lg flex items-center justify-between">
              <span>Tap anywhere on the map to set {mapPickTarget.toUpperCase()}</span>
              <button
                type="button"
                onClick={() => setMapPickTarget(null)}
                className="underline ml-2"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Top Floating Transparency Strip (desktop) */}
          {!mapPickTarget && (
            <div className="hidden xl:flex items-center gap-3 absolute top-3 left-14 z-30 max-w-[calc(100%-17rem)] px-3.5 py-2 rounded-xl bg-white/90 dark:bg-[#121a2f]/90 border border-slate-300 dark:border-slate-700/80 backdrop-blur text-[11px] text-slate-700 dark:text-slate-300 shadow-lg">
              <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                Road-condition risk ≠ accident probability
              </span>
              <span className="text-slate-400 dark:text-slate-600">|</span>
              <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                <ShieldAlert className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
                OSM coverage is partial
              </span>
              <span className="text-slate-400 dark:text-slate-600">|</span>
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Bengaluru Demo Seed Active
              </span>
            </div>
          )}

          {/* Hidden Rear-Camera File Input for 1-Tap Mobile Hazard Snap */}
          <input
            ref={snapInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleOneTapSnapFile(f);
            }}
          />

          {/* In-App Live Dashcam Mini-Preview (Never leaves the map!) */}
          {dashcamActive && !mapPickTarget && (
            <div className="absolute bottom-20 left-3 lg:bottom-5 lg:left-4 z-40 w-36 sm:w-44 rounded-xl overflow-hidden border-2 border-pink-500/80 bg-black shadow-2xl">
              <div className="relative">
                <video
                  ref={dashcamVideoRef}
                  autoPlay
                  playsInline
                  muted
                  onClick={() => !snapBusy && handleOneTapSnapClick()}
                  className="w-full h-24 sm:h-28 object-cover cursor-pointer"
                />
                <div className="absolute top-1.5 left-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  DASHCAM
                </div>
                <button
                  type="button"
                  onClick={stopDashcam}
                  title="Close in-app dashcam"
                  className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-rose-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                disabled={snapBusy}
                onClick={handleOneTapSnapClick}
                className="w-full py-1.5 bg-gradient-to-r from-pink-500 to-rose-600 text-white text-[10px] font-bold tracking-wide disabled:opacity-60"
              >
                {snapBusy ? 'SCANNING...' : 'TAP TO SNAP FRAME'}
              </button>
            </div>
          )}

          {/* Floating Mobile 1-Tap Camera Snap Button */}
          {!mobileSheetOpen && !mapPickTarget && (
            <button
              type="button"
              disabled={snapBusy || dashcamStarting}
              onClick={handleOneTapSnapClick}
              title="One click can save your life — capture frame directly on the map"
              className="lg:hidden absolute right-3 bottom-20 z-40 min-h-[48px] px-4 py-2.5 rounded-full bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-bold shadow-xl shadow-rose-900/40 border border-white/25 flex items-center gap-2 disabled:opacity-60"
            >
              {snapBusy || dashcamStarting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>
                {snapBusy
                  ? 'YOLO Scanning...'
                  : dashcamStarting
                  ? 'Opening...'
                  : dashcamActive
                  ? '1-Tap Snap'
                  : 'Start Dashcam'}
              </span>
            </button>
          )}

          {/* 1-Tap Snap Status / Result Card */}
          {snapCard && (
            <div className="absolute bottom-20 lg:bottom-5 left-3 right-3 lg:left-auto lg:right-4 lg:w-96 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#121a2f]/95 backdrop-blur p-3.5 shadow-2xl space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  {snapCard.imageUrl && (
                    <img
                      src={snapCard.imageUrl}
                      alt="Captured road hazard"
                      className="w-14 h-14 rounded-lg object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          snapCard.status === 'pinned'
                            ? 'bg-emerald-500'
                            : snapCard.status === 'low_confidence'
                            ? 'bg-amber-500'
                            : 'bg-pink-500'
                        }`}
                      />
                      <span className="truncate">{snapCard.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                      {snapCard.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSnapCard(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-0.5 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {snapCard.speedAdvisory && (
                <div className="text-[10px] px-2 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200">
                  Moving speed detected — always let a passenger capture or pull over safely.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                {snapCard.status === 'auth_prompt' && (
                  <button
                    type="button"
                    onClick={handleQuickDemoSignInAndSnap}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 text-white text-xs font-semibold"
                  >
                    1-Tap Sign In &amp; Open Camera
                  </button>
                )}
                {snapCard.status === 'low_confidence' && (
                  <Link
                    to="/report"
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
                  >
                    Review Manually →
                  </Link>
                )}
                {snapCard.hazardId && (
                  <Link
                    to={`/hazards/${snapCard.hazardId}`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    View Saved Pin #{snapCard.hazardId} →
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Mobile Quick Floating Voice Announcement Chip */}
          {lastAnnouncement && !mobileSheetOpen && !mapPickTarget && (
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
                    {simPlaying
                      ? `Simulated Ride • ${simProgressPct}%`
                      : activeRoute
                      ? `${activeRoute.label} • ${activeRoute.hazard_count} hazard(s)`
                      : `Route Planner & ${filteredHazards.length} Hazards`}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    {mobileSheetOpen
                      ? 'Tap to return to full map'
                      : 'Tap to plan route, play ride, or trigger alerts'}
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
