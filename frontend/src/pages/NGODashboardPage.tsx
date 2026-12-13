import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Bot, Check, Copy, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { AgentPipelineTimeline } from '../components/AgentPipelineTimeline';
import { AgentRecommendationCard } from '../components/AgentRecommendationCard';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import type {
  AgentActivityLog,
  AgentOverview,
  HazardReport,
  NGOAnalytics,
  RepairStatus,
  SeverityLevel,
  User,
} from '../types';
import { CATEGORY_LABELS, formatStatusLabel } from '../utils/hazardStyles';

const CHART_COLORS = ['#38bdf8', '#f97316', '#ef4444', '#eab308', '#22c55e', '#a855f7'];

export const NGODashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<NGOAnalytics | null>(null);
  const [hazards, setHazards] = useState<HazardReport[]>([]);
  const [volunteers, setVolunteers] = useState<User[]>([]);
  const [agentOverview, setAgentOverview] = useState<AgentOverview | null>(null);
  const [selectedVol, setSelectedVol] = useState<Record<number, number>>({});
  const [assignNote, setAssignNote] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [busyRecId, setBusyRecId] = useState<number | null>(null);
  const [monitoring, setMonitoring] = useState(false);
  const [monitorMsg, setMonitorMsg] = useState<string | null>(null);

  const authorized = user && ['NGO_COORDINATOR', 'ADMIN'].includes(user.role);

  const loadAll = useCallback(async () => {
    if (!authorized) return;
    try {
      const [an, haz, vols, agentOv] = await Promise.all([
        api.getNGOAnalytics(),
        api.listHazards({ include_resolved: true }),
        api.listVolunteers(),
        api.getAgentOverview(),
      ]);
      setAnalytics(an);
      setHazards(haz);
      setVolunteers(vols);
      setAgentOverview(agentOv);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load NGO dashboard');
    }
  }, [authorized]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleVerify = async (id: number, action: 'APPROVE' | 'REJECT' | 'DUPLICATE') => {
    setBusyId(id);
    setError(null);
    try {
      await api.verifyHazard(id, action, `Coordinator action: ${action}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssign = async (hazardId: number) => {
    const volId = selectedVol[hazardId] || volunteers[0]?.id;
    if (!volId) {
      setError('No active volunteer available to assign.');
      return;
    }
    setBusyId(hazardId);
    setError(null);
    try {
      await api.assignVolunteer(
        hazardId,
        volId,
        assignNote[hazardId] || 'Inspect site and log repair progress.'
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Volunteer assignment failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (hazardId: number, target: RepairStatus) => {
    setBusyId(hazardId);
    setError(null);
    try {
      await api.transitionHazard(hazardId, target, 'Updated by NGO coordinator');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunOverdueSweep = async () => {
    setMonitoring(true);
    setError(null);
    setMonitorMsg(null);
    try {
      const res = await api.runAgentOverdueMonitor();
      setMonitorMsg(
        `Agent SLA monitor scanned ${res.scanned_count} active report(s) and flagged ${res.overdue_count} overdue case(s).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Overdue monitoring sweep failed');
    } finally {
      setMonitoring(false);
    }
  };

  const handleAgentDecision = async (
    recId: number,
    payload: {
      decision: 'APPROVE' | 'MODIFY_AND_APPROVE' | 'REJECT';
      volunteer_id?: number;
      severity?: SeverityLevel;
      notes?: string;
    }
  ) => {
    setBusyRecId(recId);
    setError(null);
    try {
      await api.decideAgentRecommendation(recId, payload);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent approval action failed');
    } finally {
      setBusyRecId(null);
    }
  };

  if (!authorized) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <Users className="w-10 h-10 text-pink-600 dark:text-pink-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">NGO Coordinator Dashboard</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in with an NGO Coordinator or Administrator account to verify reports, assign
            volunteers, and view hotspot analytics.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-sm font-semibold"
          >
            Sign In / Switch to NGO Demo
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              NGO &amp; Maintenance Coordination Dashboard
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Verify reports, dispatch volunteer crews, monitor hotspots, and close repair loops.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRunOverdueSweep}
              disabled={monitoring}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-pink-500/35 bg-pink-500/15 hover:bg-pink-500/25 text-xs font-semibold text-pink-800 dark:text-pink-200 disabled:opacity-50"
            >
              <Activity className="w-3.5 h-3.5" />
              {monitoring ? 'Monitoring...' : 'Run Overdue SLA Check'}
            </button>
            <Link
              to="/agent"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-xs font-semibold text-white"
            >
              <Bot className="w-3.5 h-3.5" />
              Full Agent Console
            </Link>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {monitorMsg && (
          <div className="p-3 rounded-xl bg-pink-500/15 border border-pink-500/30 text-xs text-pink-800 dark:text-pink-200">
            {monitorMsg}
          </div>
        )}

        {/* KPI Grid */}
        {analytics && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Reports', val: analytics.total_reports, color: 'text-slate-900 dark:text-white' },
              { label: 'Verified Hazards', val: analytics.verified_hazards, color: 'text-pink-600 dark:text-pink-400' },
              {
                label: 'Pending Verification',
                val: analytics.pending_verification,
                color: 'text-amber-700 dark:text-amber-300',
              },
              { label: 'Active Hotspots', val: analytics.active_hotspots, color: 'text-red-600 dark:text-red-400' },
              {
                label: 'In Repair Pipeline',
                val: analytics.in_progress_repairs,
                color: 'text-orange-600 dark:text-orange-400',
              },
              {
                label: 'Hazards Resolved',
                val: analytics.hazards_resolved,
                color: 'text-emerald-600 dark:text-emerald-400',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4"
              >
                <div className="text-[11px] text-slate-600 dark:text-slate-400">{kpi.label}</div>
                <div className={`text-2xl font-bold mt-1 tabular-nums ${kpi.color}`}>{kpi.val}</div>
              </div>
            ))}
          </div>
        )}

        {/* Analytics Charts & Hotspot Map */}
        {analytics && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Reports by Category
              </h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.reports_by_category}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0b1122',
                        borderColor: '#334155',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Reports by Severity &amp; Area
              </h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.reports_by_severity}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={70}
                      label
                    >
                      {analytics.reports_by_severity.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0b1122',
                        borderColor: '#334155',
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden flex flex-col min-h-[260px]">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Geographic Hotspot Distribution
              </div>
              <div className="flex-1">
                <RouteMap hazards={hazards} showLegend={false} zoom={12} />
              </div>
            </div>
          </div>
        )}

        {/* RouteIQ Hazard Intelligence Agent — Human-in-the-Loop Queue */}
        {agentOverview && (
          <div className="rounded-2xl border border-pink-500/30 bg-[#111824] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bot className="w-5 h-5 text-pink-600 dark:text-pink-400" />
                  Hazard Intelligence Agent — Prepared Recommendations
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {agentOverview.total_runs} orchestration run(s) • {agentOverview.total_tool_calls} tool call(s) •{' '}
                  {agentOverview.pending_approvals_count} pending human approval •{' '}
                  <span className={agentOverview.overdue_count > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                    {agentOverview.overdue_count} overdue SLA flag(s)
                  </span>
                </p>
              </div>
              <Link to="/agent" className="text-xs font-semibold text-pink-600 dark:text-pink-400 hover:underline">
                View Full Activity Log &amp; Tools →
              </Link>
            </div>

            {agentOverview.pending_recommendations.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1122] p-4 text-xs text-slate-600 dark:text-slate-400">
                No agent recommendations awaiting approval right now.
              </div>
            ) : (
              <div className="space-y-4">
                {agentOverview.pending_recommendations.map((rec) => {
                  const matchingRun = agentOverview.recent_runs.find((r) => r.id === rec.run_id);
                  const acts: AgentActivityLog[] =
                    matchingRun?.activities ||
                    hazards.find((h) => h.id === rec.hazard_id)?.agent_summary?.stages ||
                    [];
                  return (
                    <AgentRecommendationCard
                      key={rec.id}
                      recommendation={rec}
                      volunteers={volunteers}
                      activities={acts}
                      canApprove={Boolean(authorized)}
                      busy={busyRecId === rec.id}
                      onDecide={handleAgentDecision}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Verification & Dispatch Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Hazard Verification &amp; Maintenance Queue ({hazards.length})
            </h2>
          </div>

          <div className="divide-y divide-slate-800">
            {hazards.map((h) => {
              const isPending = [
                'NEW_REPORT',
                'AI_ANALYSED',
                'PENDING_VERIFICATION',
              ].includes(h.repair_status);

              return (
                <div
                  key={h.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/hazards/${h.id}`}
                        className="font-semibold text-sm text-slate-900 dark:text-white hover:text-pink-600 dark:text-pink-400"
                      >
                        #{h.id} • {CATEGORY_LABELS[h.hazard_type]} — {h.location_name}
                      </Link>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium">
                        {formatStatusLabel(h.repair_status)}
                      </span>
                      <span className="text-[11px] font-bold text-orange-700 dark:text-orange-300">
                        Risk {h.risk_score.toFixed(0)}
                      </span>
                      {h.is_demo && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          DEMO
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">{h.description}</p>
                    <div className="text-[11px] text-slate-500">
                      Area: {h.area_name} • Severity: {h.severity} • Reports: {h.report_count}
                      {h.agent_summary?.recommended_volunteer_name && (
                        <> • Agent pick: <span className="text-pink-700 dark:text-pink-300">{h.agent_summary.recommended_volunteer_name}</span></>
                      )}
                      {h.agent_summary?.is_overdue_flag && (
                        <> • <span className="text-red-600 dark:text-red-400 font-semibold">OVERDUE SLA</span></>
                      )}
                    </div>
                    {h.agent_summary && h.agent_summary.stages.length > 0 && (
                      <div className="pt-1.5">
                        <AgentPipelineTimeline activities={h.agent_summary.stages} compact />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPending && (
                      <>
                        <button
                          onClick={() => handleVerify(h.id, 'APPROVE')}
                          disabled={busyId === h.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Verify
                        </button>
                        <button
                          onClick={() => handleVerify(h.id, 'DUPLICATE')}
                          disabled={busyId === h.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Duplicate
                        </button>
                        <button
                          onClick={() => handleVerify(h.id, 'REJECT')}
                          disabled={busyId === h.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-700 dark:text-red-300 text-xs"
                        >
                          <X className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}

                    {(h.repair_status === 'VERIFIED' || isPending) && volunteers.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={selectedVol[h.id] || volunteers[0]?.id}
                          onChange={(e) =>
                            setSelectedVol((prev) => ({
                              ...prev,
                              [h.id]: Number(e.target.value),
                            }))
                          }
                          className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
                        >
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Task note"
                          value={assignNote[h.id] || ''}
                          onChange={(e) =>
                            setAssignNote((prev) => ({ ...prev, [h.id]: e.target.value }))
                          }
                          className="w-28 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white hidden xl:block"
                        />
                        <button
                          onClick={() => handleAssign(h.id)}
                          disabled={busyId === h.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-medium"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Assign
                        </button>
                      </div>
                    )}

                    {h.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' && (
                      <button
                        onClick={() => handleStatusChange(h.id, 'RESOLVED')}
                        disabled={busyId === h.id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                      >
                        Approve &amp; Mark Resolved
                      </button>
                    )}

                    {h.repair_status === 'INSPECTION_ASSIGNED' && (
                      <button
                        onClick={() => handleStatusChange(h.id, 'REPAIR_IN_PROGRESS')}
                        disabled={busyId === h.id}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
                      >
                        Start Repair
                      </button>
                    )}

                    {h.repair_status === 'REPAIR_IN_PROGRESS' && (
                      <button
                        onClick={() => handleStatusChange(h.id, 'RESOLVED')}
                        disabled={busyId === h.id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Layout>
  );
};
