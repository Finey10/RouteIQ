import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import type { AIDetectionResponse, HazardCategory, SeverityLevel } from '../types';
import { compressImageForMobile } from '../utils/imageCompress';

export const ReportHazardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const preloadedAI = (location.state as { aiResult?: AIDetectionResponse } | null)?.aiResult;

  const [category, setCategory] = useState<HazardCategory>(
    preloadedAI?.suggested_category || 'POTHOLE'
  );
  const [severity, setSeverity] = useState<SeverityLevel>(
    preloadedAI?.suggested_severity || 'MEDIUM'
  );
  const [latitude, setLatitude] = useState<number>(12.9352);
  const [longitude, setLongitude] = useState<number>(77.6245);
  const [locationName, setLocationName] = useState('');
  const [areaName, setAreaName] = useState('Koramangala');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIDetectionResponse | null>(preloadedAI || null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser. Click the map to place a pin.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
      },
      () => {
        setError('Could not retrieve GPS fix. Please click on the map to pick coordinates.');
      }
    );
  };

  const processSelectedFile = async (rawFile: File) => {
    if (!user) {
      setError('Please sign in first to upload road photos and submit reports.');
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      const file = await compressImageForMobile(rawFile);
      const [uploadRes, detectRes] = await Promise.all([
        api.uploadHazardImage(file),
        api.detectHazardImage(file, { latitude, longitude }),
      ]);
      setImageUrl(uploadRes.image_url);
      setAiResult(detectRes);
      setCategory(detectRes.suggested_category);
      setSeverity(detectRes.suggested_severity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload/AI analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    await processSelectedFile(rawFile);
  };

  const handleUseSamplePhoto = async (
    samplePath: string,
    filename: string,
    hintCategory: HazardCategory
  ) => {
    try {
      const res = await fetch(samplePath);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'image/png' });
      await processSelectedFile(file);
      setCategory(hintCategory);
    } catch {
      setError('Could not load sample road photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError('Please sign in to submit a hazard report.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const created = await api.createHazard({
        hazard_type: category,
        latitude,
        longitude,
        location_name: locationName || `${areaName} Corridor`,
        area_name: areaName,
        description,
        notes,
        severity,
        confidence_score: aiResult?.confidence_score,
        ai_is_simulated: aiResult?.is_simulated ?? false,
        ai_detections: aiResult?.detections,
        image_url: imageUrl,
      });
      navigate(`/hazards/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit hazard report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        {/* Mandatory Road Safety Reminder */}
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="text-xs text-red-200 space-y-1">
            <div className="font-semibold text-sm text-slate-900 dark:text-white">
              Rider Safety Policy: Never capture photos while driving or riding
            </div>
            <p>
              Only photograph and submit road hazards when safely parked off the carriageway, as a
              passenger, or as a pedestrian.
            </p>
          </div>
        </div>

        {!user && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-center justify-between gap-4 text-xs">
            <span className="text-amber-900 dark:text-amber-200">
              Sign in (or use 1-click Commuter Demo) to submit reports and run image uploads.
            </span>
            <Link
              to="/auth"
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold shrink-0"
            >
              Sign In
            </Link>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-6 space-y-4"
          >
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              Report a Road Hazard
            </h1>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {/* Image Upload + Inline AI Review */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1122] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                  Optional Road Photo &amp; AI Pre-Check
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-h-[40px] inline-flex items-center px-3 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-xs font-semibold text-white cursor-pointer">
                    {analyzing ? 'Analysing...' : 'Take Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <label className="min-h-[40px] inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white cursor-pointer">
                    Gallery
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {aiResult && (
                <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs space-y-1">
                  <div className="flex items-center justify-between font-semibold text-amber-900 dark:text-amber-200">
                    <span>
                      AI Suggestion: {aiResult.suggested_category} ({aiResult.suggested_severity})
                    </span>
                    <span>{(aiResult.confidence_score * 100).toFixed(0)}% conf</span>
                  </div>
                  <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80">{aiResult.disclaimer}</p>
                  {aiResult.exif_audit?.spoof_flags && aiResult.exif_audit.spoof_flags.length > 0 && (
                    <p className="text-[11px] text-red-700 dark:text-red-300 font-medium">
                      Metadata check: {aiResult.exif_audit.spoof_flags.join('; ')}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] text-slate-400">Demo samples:</span>
                <button
                  type="button"
                  onClick={() =>
                    handleUseSamplePhoto('/samples/pothole_sample.png', 'pothole_sample.png', 'POTHOLE')
                  }
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
                >
                  Pothole
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUseSamplePhoto(
                      '/samples/waterlogging_sample.png',
                      'waterlogging_sample.png',
                      'WATERLOGGING'
                    )
                  }
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
                >
                  Waterlogging
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUseSamplePhoto(
                      '/samples/damaged_road_sample.png',
                      'damaged_road_sample.png',
                      'DAMAGED_ROAD'
                    )
                  }
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
                >
                  Damaged Road
                </button>
              </div>

              {imageUrl && (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Photo uploaded and attached to report.
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Hazard Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as HazardCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                >
                  <option value="POTHOLE">Pothole</option>
                  <option value="WATERLOGGING">Waterlogging</option>
                  <option value="DAMAGED_ROAD">Damaged Road</option>
                  <option value="BROKEN_SURFACE">Broken Surface</option>
                  <option value="SPEED_BREAKER">Unmarked / Dangerous Speed Bump (Caution Info)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                >
                  <option value="LOW">Low (Caution)</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Road / Landmark Name
                </label>
                <input
                  type="text"
                  required
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="e.g. 100ft Rd near Metro"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Locality / Area
                </label>
                <input
                  type="text"
                  required
                  value={areaName}
                  onChange={(e) => setAreaName(e.target.value)}
                  placeholder="e.g. Indiranagar"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Latitude</label>
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Longitude</label>
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleUseGPS}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:text-pink-300"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              Use My Browser GPS Coordinates
            </button>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe lane position, depth, visibility at night, or drainage blockage..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Optional Location / Reference Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Near bus stop pole #14"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !user}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white font-semibold text-sm disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Submitting Hazard Report...' : 'Submit Hazard Report'}
            </button>
          </form>

          {/* Interactive Map Pin Picker */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden flex flex-col min-h-[460px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                Click anywhere on the map to set exact hazard coordinates
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-400">
                {latitude.toFixed(4)}, {longitude.toFixed(4)}
              </span>
            </div>
            <div className="flex-1">
              <RouteMap
                hazards={[]}
                pickMode
                pickedPoint={[latitude, longitude]}
                onMapPick={(lat, lng) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
                center={[latitude, longitude]}
                zoom={14}
                showLegend={false}
              />
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
};
