import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Camera, Cpu, Info, Upload } from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import type { AIDetectionResponse } from '../types';
import { CATEGORY_LABELS } from '../utils/hazardStyles';
import { compressImageForMobile } from '../utils/imageCompress';

export const AIDetectionPage: React.FC = () => {
  const navigate = useNavigate();
  const [aiStatus, setAiStatus] = useState<{
    yolo_loaded: boolean;
    model_status: string;
    note: string;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<AIDetectionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    api.getAIStatus().then(setAiStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (!previewUrl || !result || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      result.detections.forEach((det) => {
        const [x1, y1, x2, y2] = det.bbox;
        const w = x2 - x1;
        const h = y2 - y1;
        ctx.strokeStyle = result.is_simulated ? '#f59e0b' : '#ef4444';
        ctx.lineWidth = Math.max(2, img.width * 0.004);
        ctx.strokeRect(x1, y1, w, h);

        const label = `${det.label} ${(det.confidence * 100).toFixed(0)}%`;
        ctx.font = `600 ${Math.max(13, Math.round(img.width * 0.022))}px Inter, sans-serif`;
        const textWidth = ctx.measureText(label).width;
        const boxHeight = Math.max(22, Math.round(img.width * 0.032));
        ctx.fillStyle = result.is_simulated ? 'rgba(245, 158, 11, 0.9)' : 'rgba(239, 68, 68, 0.9)';
        ctx.fillRect(x1, Math.max(0, y1 - boxHeight), textWidth + 12, boxHeight);
        ctx.fillStyle = '#0a0f1e';
        ctx.fillText(label, x1 + 6, Math.max(16, y1 - 6));
      });
    };
    img.src = previewUrl;
  }, [previewUrl, result]);

  const runAnalysisOnFile = async (rawFile: File) => {
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const file = await compressImageForMobile(rawFile);
      setPreviewUrl(URL.createObjectURL(file));
      const res = await api.detectHazardImage(file);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    await runAnalysisOnFile(rawFile);
  };

  const handleLoadSample = async (samplePath: string, filename: string) => {
    try {
      const res = await fetch(samplePath);
      const blob = await res.blob();
      const file = new File([blob], filename, { type: 'image/png' });
      await runAnalysisOnFile(file);
    } catch {
      setError('Could not load sample road image.');
    }
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              AI Road Hazard Detection Lab
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              YOLO + OpenCV pothole &amp; road-surface inspection pipeline with transparent model state.
            </p>
          </div>
          {aiStatus && (
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                aiStatus.yolo_loaded
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
              }`}
            >
              {aiStatus.yolo_loaded ? 'YOLO LIVE MODEL' : 'OPENCV EDGE MODE (SIMULATED)'}
            </span>
          )}
        </div>

        {aiStatus && !aiStatus.yolo_loaded && (
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-4 text-xs text-slate-700 dark:text-sky-200 flex gap-3">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-300" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white mb-0.5">
                OpenCV Road-Surface Heuristic Active (Transparent Simulated Fallback)
              </div>
              <p className="leading-relaxed">
                Inspecting uploaded road photos via server-side OpenCV contour, roughness, and edge
                analysis. Detections are transparently flagged as simulated and always require
                human review before dispatch; custom YOLOv8 pothole weights can be attached via{' '}
                <code className="px-1 py-0.5 rounded bg-slate-900/10 dark:bg-black/40">
                  YOLO_MODEL_PATH
                </code>{' '}
                on high-RAM hosts.
              </p>
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4">
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 bg-slate-50 dark:bg-[#0b1122] flex flex-col items-center justify-center gap-3 text-center">
              <Upload className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              <div className="space-y-1">
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Capture or upload a road surface photo
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Runs server-side OpenCV texture analysis &amp; YOLO inference if configured
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <label className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-xs font-semibold text-white cursor-pointer">
                  <Camera className="w-4 h-4" />
                  Take Photo (Camera)
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                <label className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Choose from Gallery
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 w-full flex flex-wrap items-center justify-center gap-2">
                <span className="text-[11px] text-slate-600 dark:text-slate-400">1-Click Offline Samples:</span>
                <button
                  type="button"
                  onClick={() => handleLoadSample('/samples/pothole_sample.png', 'pothole_sample.png')}
                  className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-700 dark:text-red-300 text-[11px] font-medium"
                >
                  Pothole Sample
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLoadSample('/samples/waterlogging_sample.png', 'waterlogging_sample.png')
                  }
                  className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-medium"
                >
                  Waterlogging Sample
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLoadSample('/samples/damaged_road_sample.png', 'damaged_road_sample.png')
                  }
                  className="px-2.5 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/30 text-orange-700 dark:text-orange-300 text-[11px] font-medium"
                >
                  Damaged Road Sample
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {loading && (
              <div className="py-8 text-center text-sm text-pink-600 dark:text-pink-400 animate-pulse">
                Running OpenCV &amp; YOLO road hazard detection...
              </div>
            )}

            {previewUrl && result && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>Annotated Detection Canvas</span>
                  <span>
                    {result.image_width}×{result.image_height}px • {result.processing_ms} ms
                  </span>
                </div>
                <canvas
                  ref={canvasRef}
                  className="w-full max-h-[380px] object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-black"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              Detection Output &amp; Metrics
            </h2>

            {!result ? (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Upload a road photo on the left to inspect candidate bounding boxes, confidence
                scores, OpenCV surface roughness metrics, and suggested hazard classification.
              </p>
            ) : (
              <div className="space-y-4 text-xs">
                <div
                  className={`p-3 rounded-xl border ${
                    result.is_simulated
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <div className="font-semibold mb-1">{result.model_status}</div>
                  <p className="leading-relaxed opacity-90">{result.disclaimer}</p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-600 dark:text-slate-400">Suggested Type</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {CATEGORY_LABELS[result.suggested_category]}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-600 dark:text-slate-400">Top Confidence</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {(result.confidence_score * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    Detected Regions ({result.detections.length})
                  </div>
                  {result.detections.map((d, i) => (
                    <div
                      key={i}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                    >
                      <span className="text-slate-800 dark:text-slate-200">{d.label}</span>
                      <span className="font-mono text-pink-600 dark:text-pink-400">
                        {(d.confidence * 100).toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">OpenCV Surface Metrics</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <div className="p-2 rounded bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                      Roughness: {result.opencv_metrics.texture_roughness}
                    </div>
                    <div className="p-2 rounded bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                      Edge density: {result.opencv_metrics.edge_density}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/report', { state: { aiResult: result } })}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white font-semibold"
                >
                  Review &amp; Submit as Hazard Report
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
};
