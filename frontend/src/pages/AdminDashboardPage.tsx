import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Database,
  Download,
  FileUp,
  Globe,
  Plus,
  Radio,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { AccidentZone, HazardReport, SeverityLevel, User, UserRole } from '../types';
import { CATEGORY_LABELS, formatStatusLabel } from '../utils/hazardStyles';

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [resolveNotice, setResolveNotice] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [sysStatus, setSysStatus] = useState<{
    environment: string;
    demo_mode: boolean;
    database_dialect: string;
    ai_service: { yolo_loaded: boolean; model_status: string; note: string };
    counts: { users: number; hazards: number; accident_zones: number };
  } | null>(null);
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
  const [error, setError] = useState<string | null>(null);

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
      const sorted = [...haz].sort((a, b) => {
        const aReady = a.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' ? 0 : 1;
        const bReady = b.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' ? 0 : 1;
        return aReady - bReady || b.risk_score - a.risk_score;
      });
      setHazards(sorted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console');
    }
  }, [authorized]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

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
        `${res.channel} ingested Hazard #${res.hazard_id} (Risk ${res.risk_score}/100) → Agent Run #${res.agent_run_id}: ${res.agent_recommendation}`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook test failed');
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleClearDemo = async () => {
    setError(null);
    setImportStatus(null);
    try {
      const res = await api.clearDemoData();
      setImportStatus(
        `Cleared DEMO records: ${res.deleted_demo_hazards} hazards, ${res.deleted_demo_segments} segments, ${res.deleted_demo_zones} zones.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear demo data');
    }
  };

  const handleImportDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setError('Select a .csv, .geojson, or .json dataset file first.');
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
          `(parsed ${res.parsed_records}, skipped ${res.skipped_duplicates} duplicates, ${res.skipped_invalid_rows} invalid).`
      );
      setImportFile(null);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset import failed');
    } finally {
      setImportLoading(false);
    }
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleSimulatePartnerFix = async (hazardId: number) => {
    setResolvingId(hazardId);
    setError(null);
    setResolveNotice(null);
    try {
      const res = await api.simulatePartnerResolvedCallback({
        hazard_id: hazardId,
        partner_name: 'Civic / Partner NGO Crew',
        external_ticket_ref: `AEGIS-NGO-${String(hazardId).padStart(4, '0')}`,
        repair_notes: 'Asphalt patched and levelled; submitted via two-way partner callback.',
      });
      setResolveNotice(
        `Partner reported Hazard #${res.hazard_id} fixed (${res.repair_status}). Click "Confirm Fixed & Remove Warning" to clear it from the map.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Partner callback simulation failed');
    } finally {
      setResolvingId(null);
    }
  };

  const handleConfirmRoadFixed = async (hazardId: number) => {
    setResolvingId(hazardId);
    setError(null);
    setResolveNotice(null);
    try {
      const res = await api.adminResolveHazard(hazardId);
      setResolveNotice(
        `Confirmed Hazard #${res.hazard_id} fixed! Risk score set to ${res.risk_score.toFixed(1)} and warning removed from the active Commuter Map.`
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm road repair');
    } finally {
      setResolvingId(null);
    }
  };

  if (!authorized) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-pink-600 dark:text-pink-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Administrator Console</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Admin role required to manage users, OpenStreetMap ingestion, and system settings.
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

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-pink-600 dark:text-pink-400" />
          System Administration &amp; Data Sources
        </h1>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* System Health & OSM Ingestion */}
        <div className="grid md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              Platform Diagnostics
            </h2>
            {sysStatus && (
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-600 dark:text-slate-400">Database Dialect</div>
                  <div className="font-semibold text-slate-900 dark:text-white uppercase">
                    {sysStatus.database_dialect}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-600 dark:text-slate-400">AI Model State</div>
                  <div className="font-semibold text-amber-700 dark:text-amber-300">
                    {sysStatus.ai_service.model_status}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-600 dark:text-slate-400">Total Users</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{sysStatus.counts.users}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-600 dark:text-slate-400">Hazards / Zones</div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {sysStatus.counts.hazards} / {sysStatus.counts.accident_zones}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              OpenStreetMap Overpass Data Ingestion
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Imports public <code className="text-slate-800 dark:text-slate-200">traffic_calming</code> and rough{' '}
              <code className="text-slate-800 dark:text-slate-200">surface</code> tags from OpenStreetMap for
              Bengaluru. Coverage is partial and attributed to OpenStreetMap contributors.
            </p>
            <button
              onClick={handleIngestOSM}
              disabled={osmLoading}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              {osmLoading ? 'Querying Overpass API...' : 'Sync Bengaluru OSM Features'}
            </button>
            {osmStatus && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs text-pink-700 dark:text-pink-300">
                {osmStatus}
              </div>
            )}
          </div>
        </div>

        {/* Multi-Channel Bot / Dashcam Webhook Simulator */}
        <div className="rounded-2xl border border-slate-800 bg-[#131922] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-sky-400" />
                Telegram / WhatsApp / Dashcam Webhook Intake
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Simulate an external bot or fleet dashcam posting to{' '}
                <code className="text-slate-200">POST /api/integrations/webhook/report</code>{' '}
                (runs OSRM road-snap + Aegis Hazard Intelligence Agent).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(['TELEGRAM', 'WHATSAPP', 'DASHCAM'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  disabled={webhookLoading}
                  onClick={() => handleTestWebhook(ch)}
                  className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-xs font-semibold disabled:opacity-50"
                >
                  Simulate {ch}
                </button>
              ))}
            </div>
          </div>
          {webhookStatus && (
            <div className="p-2.5 rounded-lg bg-[#0d1117] border border-emerald-500/30 text-xs text-emerald-300">
              {webhookStatus}
            </div>
          )}
        </div>

        {/* Real Data CSV / GeoJSON Importer (Round 2) */}
        <form
          onSubmit={handleImportDataset}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Real Data CSV / GeoJSON Importer (Round 2)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Import real online exports from{' '}
                <code className="text-slate-800 dark:text-slate-200">overpass-turbo.eu</code>{' '}
                (GeoJSON), <code className="text-slate-800 dark:text-slate-200">data.opencity.in</code>{' '}
                (BBMP Pothole CSV), or <code className="text-slate-800 dark:text-slate-200">data.gov.in</code>{' '}
                (Accident Blackspots CSV). All imported records are marked <strong className="text-emerald-600 dark:text-emerald-400">Real Data (is_demo=false)</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear DEMO Data
            </button>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Dataset File (.csv, .geojson, .json)
              </label>
              <input
                type="file"
                accept=".csv,.geojson,.json"
                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Import Target
              </label>
              <select
                value={importTarget}
                onChange={(e) => setImportTarget(e.target.value as 'HAZARDS' | 'ACCIDENT_ZONES')}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              >
                <option value="HAZARDS">Road Hazards (Map Markers)</option>
                <option value="ACCIDENT_ZONES">Historical Accident Zones</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Source Citation Label
              </label>
              <input
                type="text"
                required
                value={importSource}
                onChange={(e) => setImportSource(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={clearDemoOnImport}
                onChange={(e) => setClearDemoOnImport(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Replace/Clear seeded DEMO markers when importing
            </label>
            <button
              type="submit"
              disabled={importLoading || !importFile}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              {importLoading ? 'Importing Dataset...' : 'Import Real Dataset'}
            </button>
          </div>

          {importStatus && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {importStatus}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Export collected mobile snap photos, GPS coordinates &amp; YOLO confidence scores:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => api.downloadExportedDataset('csv').catch((e) => setError(String(e)))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  api.downloadExportedDataset('geojson').catch((e) => setError(String(e)))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-xs font-semibold text-pink-700 dark:text-pink-300"
              >
                <Download className="w-3.5 h-3.5" />
                Export GeoJSON
              </button>
            </div>
          </div>
        </form>

        {/* Road Repair Confirmation & Map Warning Removal */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Road Repair Confirmation &amp; Map Warning Removal ({hazards.length} active)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Partner NGOs notify Aegis via{' '}
                <code className="text-slate-800 dark:text-slate-200">
                  POST /api/integrations/webhook/partner-resolved
                </code>
                . Confirming here sets risk to 0 and clears the warning from the Commuter Map.
              </p>
            </div>
          </div>

          {resolveNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200">
              {resolveNotice}
            </div>
          )}

          {hazards.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
              All active road hazards have been marked RESOLVED and cleared from the map.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {hazards.slice(0, 8).map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 bg-slate-50/70 dark:bg-[#0b1122]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                      <span>
                        #{h.id} • {CATEGORY_LABELS[h.hazard_type]} — {h.location_name}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          h.repair_status === 'REPAIR_EVIDENCE_SUBMITTED'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {formatStatusLabel(h.repair_status)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      Risk {h.risk_score.toFixed(0)}/100 • {h.area_name}
                      {h.confidence_score !== null && h.confidence_score !== undefined
                        ? ` • AI ${Math.round(h.confidence_score * 100)}%`
                        : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {h.repair_status !== 'REPAIR_EVIDENCE_SUBMITTED' && (
                      <button
                        type="button"
                        disabled={resolvingId === h.id}
                        onClick={() => handleSimulatePartnerFix(h.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-800 dark:text-sky-200 text-[11px] font-semibold disabled:opacity-50"
                      >
                        Simulate Partner Fix Callback
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={resolvingId === h.id}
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

        {/* User Role Management */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-pink-600 dark:text-pink-400" />
            User &amp; Role Access Control ({users.length})
          </div>
          <div className="divide-y divide-slate-800">
            {users.map((u) => (
              <div key={u.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">{u.name}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {u.email} • {u.city}
                  </div>
                </div>
                <select
                  value={u.role}
                  disabled={u.id === user?.id}
                  onChange={(e) => handleRoleUpdate(u.id, e.target.value as UserRole)}
                  className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white disabled:opacity-50"
                >
                  <option value="COMMUTER">COMMUTER</option>
                  <option value="VOLUNTEER">VOLUNTEER</option>
                  <option value="NGO_COORDINATOR">NGO_COORDINATOR</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Accident-Prone Zones Management */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Registered Accident-Prone Zones ({zones.length})
            </h2>
            <div className="space-y-2.5">
              {zones.map((z) => (
                <div
                  key={z.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                    <span>{z.name}</span>
                    {z.is_demo && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">
                        DEMO SAMPLE
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{z.historical_summary}</p>
                  <div className="text-[11px] text-slate-500">Source: {z.data_source}</div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateZone}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              Add Accident Zone (Source-Backed / Demo)
            </h2>
            <input
              type="text"
              required
              placeholder="Zone name"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.0001"
                value={zoneLat}
                onChange={(e) => setZoneLat(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="number"
                step="0.0001"
                value={zoneLng}
                onChange={(e) => setZoneLng(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <input
              type="text"
              required
              placeholder="Data source attribution"
              value={zoneSource}
              onChange={(e) => setZoneSource(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <textarea
              rows={2}
              required
              placeholder="Historical summary"
              value={zoneSummary}
              onChange={(e) => setZoneSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold"
            >
              Register Zone
            </button>
          </form>
        </div>
      </div>
    </Layout>
  );
};
