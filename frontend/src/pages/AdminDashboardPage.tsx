import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, Globe, Plus, Server, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { AccidentZone, SeverityLevel, User, UserRole } from '../types';

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [zones, setZones] = useState<AccidentZone[]>([]);
  const [sysStatus, setSysStatus] = useState<{
    environment: string;
    demo_mode: boolean;
    database_dialect: string;
    ai_service: { yolo_loaded: boolean; model_status: string; note: string };
    counts: { users: number; hazards: number; accident_zones: number };
  } | null>(null);
  const [osmStatus, setOsmStatus] = useState<string | null>(null);
  const [osmLoading, setOsmLoading] = useState(false);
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
      const [u, z, sys] = await Promise.all([
        api.listUsers(),
        api.listAccidentZones(),
        api.getSystemStatus(),
      ]);
      setUsers(u);
      setZones(z);
      setSysStatus(sys);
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
