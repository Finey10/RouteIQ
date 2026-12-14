import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileUp,
  Globe,
  Plus,
  Radio,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { AccidentZone, HazardReport, SeverityLevel, User, UserRole } from '../types';
import { CATEGORY_LABELS, formatStatusLabel } from '../utils/hazardStyles';

const PENDING_STATUSES = new Set(['NEW_REPORT', 'AI_ANALYSED', 'PENDING_VERIFICATION']);

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [sysStatus, setSysStatus] = useState<{
    environment: string;
    demo_mode: boolean;
    database_dialect: string;
    ai_service: { yolo_loaded: boolean; model_status: string; note: string };
    counts: { users: number; hazards: number; accident_zones: number };
  } | null>(null);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Collapsible Dataset & System Tools Drawer
  const [toolsOpen, setToolsOpen] = useState(false);
  const [osmStatus, setOsmStatus] = useState<string | null>(null);
  const [osmLoading, setOsmLoading] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<string | null>(null);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [importTarget, setImportTarget] = useState<'HAZARDS' | 'ACCIDENT_ZONES'>('HAZARDS');
  const [importSource, setImportSource] = useState('OpenStreetMap Overpass Turbo / OpenCity.in');
  const [clearDemoOnImport, setClearDemoOnImport] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState('');
  const [zoneLat, setZoneLat] = useState(12.94);
  const [zoneLng, setZoneLng] = useState(77.61);
  const [zoneSummary, setZoneSummary] = useState('');
  const [zoneSource, setZoneSource] = useState('DEMO SAMPLE DATASET');

  const authorized = user?.role === 'ADMIN';

  const loadAdminData = useCallback(async () => {
    if (!authorized) return;
    try {
      const [u, z, sys, haz] = await Promise.all([
        api.listUsers(),
        api.listAccidentZones(),
        api.getSystemStatus(),
        api.listHazards({ include_resolved: false }),
      ]);
      setUsers(u);
      setZones(z);
      setSysStatus(sys);
      setHazards(haz);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console');
    }
  }, [authorized]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleReviewDecision = async (
    hazardId: number,
    action: 'APPROVE' | 'REJECT' | 'DUPLICATE'
  ) => {
    setBusyId(hazardId);
    setError(null);
    setNotice(null);
    try {
      const noteMap = {
        APPROVE: 'Confirmed valid by Admin and forwarded to NGO Ops.',
        REJECT: 'Rejected by Admin as invalid / non-hazard.',
        DUPLICATE: 'Marked duplicate by Admin.',
      };
      await api.verifyHazard(hazardId, action, noteMap[action]);
      setNotice(
        action === 'APPROVE'
          ? `Hazard #${hazardId} verified and sent to NGO Ops.`
          : action === 'REJECT'
          ? `Hazard #${hazardId} rejected and removed from active map.`
          : `Hazard #${hazardId} marked as duplicate.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review decision failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulatePartnerFix = async (hazardId: number) => {
    setBusyId(hazardId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.simulatePartnerResolvedCallback({
        hazard_id: hazardId,
        partner_name: 'Civic / Partner NGO Crew',
        external_ticket_ref: `AEGIS-NGO-${String(hazardId).padStart(4, '0')}`,
        repair_notes: 'Asphalt patched and levelled; submitted via two-way partner callback.',
      });
      setNotice(
        `Partner NGO reported Hazard #${res.hazard_id} fixed. Click "Confirm Fixed & Remove Warning" to clear it from the map.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Partner callback simulation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRoadFixed = async (hazardId: number) => {
    setBusyId(hazardId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminResolveHazard(hazardId);
      setNotice(
        `Confirmed Hazard #${res.hazard_id} fixed! Risk score set to ${res.risk_score.toFixed(1)} and warning removed from the Commuter Map.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm road repair');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleUpdate = async (userId: number, role: UserRole) => {
    try {
      await api.updateUserRole(userId, role);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    }
  };

  const handleIngestOSM = async () => {
    setOsmLoading(true);
    setOsmStatus(null);
    try {
      const res = await api.ingestOSM();
      setOsmStatus(`${res.message} (Inserted: ${res.inserted}, Skipped: ${res.skipped_existing})`);
      await loadAdminData();
    } catch (err) {
      setOsmStatus(err instanceof Error ? err.message : 'OSM ingestion failed');
    } finally {
      setOsmLoading(false);
    }
  };

  const handleTestWebhook = async (channel: 'TELEGRAM' | 'WHATSAPP' | 'DASHCAM') => {
    setWebhookLoading(true);
    setWebhookStatus(null);
    setError(null);
    try {
      const res = await api.testWebhookReport({
        channel,
        sender_handle: channel === 'DASHCAM' ? 'dashcam_blr_09' : '@blr_commuter_bot',
        hazard_type: channel === 'DASHCAM' ? 'DAMAGED_ROAD' : 'POTHOLE',
        latitude: 12.9612,
        longitude: 77.6387,
        location_name: `${channel} Report — Domlur Inner Ring`,
        area_name: 'Domlur',
        message_text: `Automated ${channel} hazard alert forwarded to Aegis Agent pipeline.`,
        severity: 'HIGH',
      });
      setWebhookStatus(
        `${res.channel} ingested Hazard #${res.hazard_id} (Risk ${res.risk_score}/100) → Agent Run #${res.agent_run_id}`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook simulation failed');
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleImportDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setError('Select a .csv or .geojson file to import.');
      return;
    }
    setImportLoading(true);
    setImportStatus(null);
    setError(null);
    try {
      const res = await api.importDataset({
        file: importFile,
        target_type: importTarget,
        data_source_label: importSource,
        clear_demo: clearDemoOnImport,
      });
      setImportStatus(
        `Imported ${res.inserted} real ${res.target_type.toLowerCase()} record(s) from ${res.filename} ` +
          `(parsed ${res.parsed_records}, skipped ${res.skipped_duplicates} duplicates).`
      );
      setImportFile(null);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset import failed');
    } finally {
      setImportLoading(false);
    }
  };

  const handleLoadRealBengaluruCsv = async () => {
    setImportLoading(true);
    setImportStatus(null);
    setError(null);
    try {
      const resp = await fetch('/datasets/bengaluru_osm_real_hazards.csv');
      if (!resp.ok) throw new Error('Could not load bundled Bengaluru OSM CSV');
      const blob = await resp.blob();
      const csvFile = new File([blob], 'bengaluru_osm_real_hazards.csv', { type: 'text/csv' });
      const res = await api.importDataset({
        file: csvFile,
        target_type: 'HAZARDS',
        data_source_label: 'OpenStreetMap Overpass (Bengaluru Live)',
        clear_demo: clearDemoOnImport,
      });
      setImportStatus(
        `Loaded ${res.inserted} real Bengaluru OpenStreetMap hazard(s) from ${res.filename} ` +
          `(${res.skipped_duplicates} already imported).`
      );
      setNotice(`Imported ${res.inserted} real Bengaluru OSM road hazards onto the live map.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import Bengaluru OSM CSV');
    } finally {
      setImportLoading(false);
    }
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createAccidentZone({
        name: zoneName,
        area_name: 'Bengaluru',
        latitude: zoneLat,
        longitude: zoneLng,
        radius_meters: 220,
        risk_level: 'HIGH' as SeverityLevel,
        historical_summary: zoneSummary,
        incident_count_recorded: 5,
        data_source: zoneSource,
        is_demo: true,
      });
      setZoneName('');
      setZoneSummary('');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create zone');
    }
  };

  if (!authorized) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-pink-600 dark:text-pink-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Admin Triage &amp; Control</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Admin role required to confirm reports before sending to NGOs and clear fixed road warnings.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-sm font-semibold"
          >
            Sign In as Admin Demo
          </Link>
        </div>
      </Layout>
    );
  }

  const actionableHazards = hazards.filter((h) => h.hazard_type !== 'SPEED_BREAKER');
  const incomingReports = actionableHazards.filter((h) => PENDING_STATUSES.has(h.repair_status));
  const sentToNgoHazards = actionableHazards
    .filter((h) => !PENDING_STATUSES.has(h.repair_status))
    .sort((a, b) => {
      const aReady = a.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' ? 0 : 1;
      const bReady = b.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' ? 0 : 1;
      return aReady - bReady || b.risk_score - a.risk_score;
    });
  const fixReadyCount = sentToNgoHazards.filter(
    (h) => h.repair_status === 'REPAIR_EVIDENCE_SUBMITTED'
  ).length;

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        {/* Clean Header + Export Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              Admin Gatekeeper Console
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Review incoming snaps before sending to NGOs, and confirm fixes to clear map warnings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => api.downloadExportedDataset('csv').catch((e) => setError(String(e)))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#121a2f] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => api.downloadExportedDataset('geojson').catch((e) => setError(String(e)))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-xs font-semibold text-pink-700 dark:text-pink-300"
            >
              <Download className="w-3.5 h-3.5" />
              Export GeoJSON
            </button>
          </div>
        </div>

        {/* 4 Essential KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">Needs Admin Review</div>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
              {incomingReports.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">Active / Sent to NGO</div>
            <div className="text-2xl font-bold text-pink-600 dark:text-pink-400 mt-1 tabular-nums">
              {sentToNgoHazards.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">Fix Ready to Clear</div>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {fixReadyCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">AI Vision Mode</div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-2">
              {sysStatus?.ai_service.model_status || 'LOADING'}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200">
            {notice}
          </div>
        )}

        {/* SECTION 1: Incoming Reports — Admin Confirms Whether to Send to NGO */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                Step 1 · Incoming Reports: Approve to Send to NGO ({incomingReports.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Confirm real hazards to forward into the NGO Ops &amp; Partner queue, or reject false reports.
              </p>
            </div>
          </div>

          {incomingReports.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              All incoming reports have been reviewed.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {incomingReports.map((h) => (
                <div
                  key={h.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {h.image_url && (
                      <img
                        src={h.image_url}
                        alt={h.location_name}
                        className="w-16 h-16 rounded-xl object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/hazards/${h.id}`}
                          className="font-semibold text-sm text-slate-900 dark:text-white hover:text-pink-600 dark:hover:text-pink-400"
                        >
                          #{h.id} • {CATEGORY_LABELS[h.hazard_type]} — {h.location_name}
                        </Link>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-700 dark:text-orange-300">
                          Risk {h.risk_score.toFixed(0)}/100
                        </span>
                        {h.confidence_score !== null && h.confidence_score !== undefined && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {h.ai_is_simulated ? 'OpenCV' : 'YOLO'} {Math.round(h.confidence_score * 100)}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                        {h.description}
                      </p>
                      <div className="text-[11px] text-slate-500">
                        {h.area_name} • {h.latitude.toFixed(4)}, {h.longitude.toFixed(4)}
                        {h.is_demo && ' • DEMO'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === h.id}
                      onClick={() => handleReviewDecision(h.id, 'APPROVE')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Confirm &amp; Send to NGO
                    </button>
                    <button
                      type="button"
                      disabled={busyId === h.id}
                      onClick={() => handleReviewDecision(h.id, 'DUPLICATE')}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 disabled:opacity-50"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={busyId === h.id}
                      onClick={() => handleReviewDecision(h.id, 'REJECT')}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300 disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* SECTION 2: Sent to NGO / Active — Confirm Fixed & Clear Map Warning */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Step 2 · Sent to NGO / Active Hazards: Confirm Fixed &amp; Remove Warning (
              {sentToNgoHazards.length})
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Once NGOs/Govt complete repair, confirm below to set risk to 0 and remove the warning pin from the map.
            </p>
          </div>

          {sentToNgoHazards.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No active hazards awaiting repair closure.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {sentToNgoHazards.map((h) => (
                <div
                  key={h.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {h.image_url && (
                      <img
                        src={h.image_url}
                        alt={h.location_name}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <Link to={`/hazards/${h.id}`} className="hover:text-pink-600 dark:hover:text-pink-400">
                          #{h.id} • {CATEGORY_LABELS[h.hazard_type]} — {h.location_name}
                        </Link>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            h.repair_status === 'REPAIR_EVIDENCE_SUBMITTED'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-pink-500/15 text-pink-700 dark:text-pink-300'
                          }`}
                        >
                          {formatStatusLabel(h.repair_status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Risk {h.risk_score.toFixed(0)}/100 • {h.area_name}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {h.repair_status !== 'REPAIR_EVIDENCE_SUBMITTED' && (
                      <button
                        type="button"
                        disabled={busyId === h.id}
                        onClick={() => handleSimulatePartnerFix(h.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11px] font-semibold disabled:opacity-50"
                      >
                        Simulate Partner Fix
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === h.id}
                      onClick={() => handleConfirmRoadFixed(h.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold disabled:opacity-50"
                    >
                      Confirm Fixed &amp; Remove Warning
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* SECTION 3: Collapsible Dataset & System Tools (kept out of primary view) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
          <button
            type="button"
            onClick={() => setToolsOpen((prev) => !prev)}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Settings2 className="w-4 h-4 text-slate-500" />
              Dataset Import, OSM Sync, Webhook Simulator &amp; User Roles
            </div>
            {toolsOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {toolsOpen && (
            <div className="p-5 border-t border-slate-200 dark:border-slate-800 space-y-6">
              {/* OSM Sync + Webhook Test */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-500" />
                    OpenStreetMap Overpass Sync
                  </h3>
                  <button
                    type="button"
                    onClick={handleIngestOSM}
                    disabled={osmLoading}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {osmLoading ? 'Syncing OSM...' : 'Sync Bengaluru OSM Features'}
                  </button>
                  {osmStatus && (
                    <div className="text-[11px] text-pink-700 dark:text-pink-300">{osmStatus}</div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 text-sky-500" />
                    Test Telegram / WhatsApp / Dashcam Intake
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {(['TELEGRAM', 'WHATSAPP', 'DASHCAM'] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        disabled={webhookLoading}
                        onClick={() => handleTestWebhook(ch)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11px] font-semibold"
                      >
                        Simulate {ch}
                      </button>
                    ))}
                  </div>
                  {webhookStatus && (
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{webhookStatus}</div>
                  )}
                </div>
              </div>

              {/* CSV / GeoJSON Importer */}
              <form
                onSubmit={handleImportDataset}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileUp className="w-3.5 h-3.5 text-emerald-500" />
                    Import Real CSV / GeoJSON Dataset
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={importLoading}
                      onClick={handleLoadRealBengaluruCsv}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-pink-700 dark:text-pink-300 text-[11px] font-semibold disabled:opacity-50"
                    >
                      Load Real Bengaluru OSM CSV (23 Roads)
                    </button>
                    <a
                      href="/datasets/bengaluru_osm_real_hazards.csv"
                      download="bengaluru_osm_real_hazards.csv"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-medium hover:underline"
                    >
                      <Download className="w-3 h-3" />
                      Download CSV
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.clearDemoData();
                        setImportStatus(`Cleared ${res.deleted_demo_hazards} demo hazard(s).`);
                        await loadAdminData();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-red-700 dark:text-red-300 text-[11px] font-semibold"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear Demo Seed
                    </button>
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <select
                    value={importTarget}
                    onChange={(e) => setImportTarget(e.target.value as 'HAZARDS' | 'ACCIDENT_ZONES')}
                    className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="HAZARDS">Road Hazards</option>
                    <option value="ACCIDENT_ZONES">Accident Zones</option>
                  </select>
                  <input
                    type="text"
                    value={importSource}
                    onChange={(e) => setImportSource(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="file"
                    accept=".csv,.geojson,.json"
                    onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                    className="text-xs text-slate-700 dark:text-slate-300"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={clearDemoOnImport}
                      onChange={(e) => setClearDemoOnImport(e.target.checked)}
                    />
                    Clear DEMO markers on import
                  </label>
                  <button
                    type="submit"
                    disabled={importLoading || !importFile}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {importLoading ? 'Importing...' : 'Import Dataset'}
                  </button>
                </div>
                {importStatus && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{importStatus}</div>
                )}
              </form>

              {/* User Roles + Accident Zones */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-pink-500" />
                    User Access Roles ({users.length})
                  </h3>
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {users.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 truncate">
                          <span className="font-medium text-slate-900 dark:text-white">{u.name}</span>{' '}
                          <span className="text-slate-500">({u.email})</span>
                        </div>
                        <select
                          value={u.role}
                          disabled={u.id === user?.id}
                          onChange={(e) => handleRoleUpdate(u.id, e.target.value as UserRole)}
                          className="px-2 py-1 rounded bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white disabled:opacity-50"
                        >
                          <option value="COMMUTER">COMMUTER</option>
                          <option value="NGO_COORDINATOR">NGO_COORDINATOR</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={handleCreateZone}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-pink-500" />
                    Add Accident Zone ({zones.length} total)
                  </h3>
                  <input
                    type="text"
                    required
                    placeholder="Zone name"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.0001"
                      value={zoneLat}
                      onChange={(e) => setZoneLat(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                    />
                    <input
                      type="number"
                      step="0.0001"
                      value={zoneLng}
                      onChange={(e) => setZoneLng(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Historical summary"
                    value={zoneSummary}
                    onChange={(e) => setZoneSummary(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Data source label"
                    value={zoneSource}
                    onChange={(e) => setZoneSource(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 text-white text-xs font-semibold"
                  >
                    Save Accident Zone
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};
