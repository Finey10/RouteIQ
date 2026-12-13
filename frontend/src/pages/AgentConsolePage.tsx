import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Bot,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { AgentRecommendationCard } from '../components/AgentRecommendationCard';
import { CORE_AGENT_STAGES } from '../components/AgentPipelineTimeline';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { AgentActivityLog, AgentOverview, SeverityLevel, User } from '../types';
import { CATEGORY_LABELS, formatStatusLabel } from '../utils/hazardStyles';

export const AgentConsolePage: React.FC = () => {
  const { user } = useAuth();
  const [overview, setOverview] = useState<AgentOverview | null>(null);
  const [volunteers, setVolunteers] = useState<User[]>([]);
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);
  const [busyRecId, setBusyRecId] = useState<number | null>(null);
  const [monitoring, setMonitoring] = useState(false);
  const [monitorBanner, setMonitorBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canView = user && ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role);
  const canApprove = Boolean(user && ['NGO_COORDINATOR', 'ADMIN'].includes(user.role));

  const loadAll = useCallback(async () => {
    if (!canView) return;
    setError(null);
    try {
      const ovPromise = api.getAgentOverview();
      const volPromise = canApprove ? api.listVolunteers() : Promise.resolve([]);
      const [ov, vols] = await Promise.all([ovPromise, volPromise]);
      setOverview(ov);
      setVolunteers(vols);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Hazard Intelligence Agent console');
    }
  }, [canView, canApprove]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunMonitor = async () => {
    if (!canApprove) return;
    setMonitoring(true);
    setError(null);
    setMonitorBanner(null);
    try {
      const res = await api.runAgentOverdueMonitor();
      setMonitorBanner(
        `Monitor sweep #${res.run_id} scanned ${res.scanned_count} open hazard(s) and flagged ${res.overdue_count} overdue SLA case(s).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Overdue monitoring sweep failed');
    } finally {
      setMonitoring(false);
    }
  };

  const handleDecide = async (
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
      setError(err instanceof Error ? err.message : 'Failed to record human approval decision');
    } finally {
      setBusyRecId(null);
    }
  };

  const runActivitiesByRunId = useMemo(() => {
    const map = new Map<number, AgentActivityLog[]>();
    if (!overview) return map;
    for (const run of overview.recent_runs) {
      map.set(run.id, run.activities || []);
    }
    return map;
  }, [overview]);

  const filteredLogs = useMemo(() => {
    if (!overview) return [];
    if (stageFilter === 'ALL') return overview.recent_activities;
    return overview.recent_activities.filter((a) => a.stage === stageFilter);
  }, [overview, stageFilter]);

  if (!canView) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <Bot className="w-10 h-10 text-pink-600 dark:text-pink-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">RouteIQ Hazard Intelligence Agent</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in as an NGO Coordinator, Administrator, or Volunteer to inspect agent orchestration
            logs, SLA monitoring, and human-in-the-loop approvals.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-sm font-semibold"
          >
            Sign In / Switch Demo Role
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <Bot className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              RouteIQ Hazard Intelligence Agent
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Tool-calling orchestration for AI vision triage, duplicate detection, road risk scoring,
              volunteer matching, SLA monitoring, and human-in-the-loop approvals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            {canApprove && (
              <button
                type="button"
                onClick={handleRunMonitor}
                disabled={monitoring}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5" />
                {monitoring ? 'Scanning Open Hazards...' : 'Run Overdue Monitor Sweep'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {monitorBanner && (
          <div className="p-3 rounded-xl bg-pink-500/15 border border-pink-500/30 text-xs text-pink-800 dark:text-pink-200">
            {monitorBanner}
          </div>
        )}

        {/* KPI Grid */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Agent Runs', val: overview.total_runs, color: 'text-slate-900 dark:text-white' },
              { label: 'Tool Calls Logged', val: overview.total_tool_calls, color: 'text-pink-600 dark:text-pink-400' },
              {
                label: 'Pending Human Approval',
                val: overview.pending_approvals_count,
                color: 'text-amber-700 dark:text-amber-300',
              },
              {
                label: 'Overdue SLA Flags',
                val: overview.overdue_count,
                color: overview.overdue_count > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400',
              },
              {
                label: 'Duplicate Candidates',
                val: overview.duplicate_alerts_count,
                color: 'text-orange-600 dark:text-orange-400',
              },
              {
                label: 'Human Decisions Made',
                val: overview.approved_actions_count + overview.rejected_actions_count,
                color: 'text-emerald-600 dark:text-emerald-400',
              },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4">
                <div className="text-[11px] text-slate-600 dark:text-slate-400">{kpi.label}</div>
                <div className={`text-2xl font-bold mt-1 tabular-nums ${kpi.color}`}>{kpi.val}</div>
              </div>
            ))}
          </div>
        )}

        {/* Human-in-the-Loop Pending Approvals Queue */}
        {overview && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Prepared Agent Actions Awaiting Human Approval ({overview.pending_recommendations.length})
              </h2>
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                Sensitive actions never execute without authorized coordinator sign-off
              </span>
            </div>

            {overview.pending_recommendations.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-6 text-center text-xs text-slate-600 dark:text-slate-400">
                All agent recommendations have been reviewed. Submit a new hazard or run triage on any report to see prepared actions.
              </div>
            ) : (
              <div className="space-y-4">
                {overview.pending_recommendations.map((rec) => (
                  <AgentRecommendationCard
                    key={rec.id}
                    recommendation={rec}
                    volunteers={volunteers}
                    activities={runActivitiesByRunId.get(rec.run_id) || []}
                    canApprove={canApprove}
                    busy={busyRecId === rec.id}
                    onDecide={handleDecide}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Overdue SLA Monitoring & Registered Tools */}
        {overview && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 text-red-600 dark:text-red-400" />
                  SLA Overdue Monitoring ({overview.overdue_hazards.length})
                </h2>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Critical 12h • High 24h • Medium 48h • Low 72h
                </span>
              </div>

              {overview.overdue_hazards.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No open hazards currently exceed their stage SLA window.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview.overdue_hazards.map((item) => (
                    <div
                      key={item.hazard_id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-red-500/30 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <Link
                          to={`/hazards/${item.hazard_id}`}
                          className="font-semibold text-slate-900 dark:text-white hover:text-pink-600 dark:text-pink-400"
                        >
                          #{item.hazard_id} • {CATEGORY_LABELS[item.hazard_type]} — {item.location_name}
                        </Link>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {item.area_name} • {item.severity} • {formatStatusLabel(item.repair_status)} •{' '}
                          <span className="text-red-700 dark:text-red-300 font-medium">
                            {item.overdue_category.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-red-600 dark:text-red-400">+{item.hours_overdue}h overdue</div>
                        <div className="text-[10px] text-slate-500">
                          {item.age_hours}h elapsed / {item.sla_hours}h SLA
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Wrench className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                Registered Orchestration Tools ({overview.registered_tools.length})
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {overview.registered_tools.map((tool) => (
                  <div
                    key={tool.name}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="font-mono font-semibold text-pink-700 dark:text-pink-300">{tool.name}</div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{tool.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Structured Agent Activity Log */}
        {overview && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Structured Agent Activity &amp; Tool Usage Log ({filteredLogs.length})
              </h2>
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">All Stages</option>
                {CORE_AGENT_STAGES.map((s) => (
                  <option key={s.stage} value={s.stage}>
                    {s.label}
                  </option>
                ))}
                <option value="OVERDUE_CHECK_COMPLETED">Overdue SLA Check</option>
                <option value="REPAIR_EVIDENCE_EVALUATED">Repair Evidence Evaluated</option>
                <option value="HUMAN_DECISION_RECORDED">Human Decision Recorded</option>
              </select>
            </div>

            <div className="divide-y divide-slate-800">
              {filteredLogs.map((log) => {
                const isExpanded = expandedLogId === log.id;
                return (
                  <div key={log.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{log.stage_label}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                          {log.step_status}
                        </span>
                        {log.hazard_id && (
                          <Link
                            to={`/hazards/${log.hazard_id}`}
                            className="text-pink-600 dark:text-pink-400 hover:underline font-medium"
                          >
                            Hazard #{log.hazard_id}
                          </Link>
                        )}
                        {log.tool_name && (
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-pink-700 dark:text-pink-300">
                            {log.tool_name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        {log.duration_ms > 0 && (
                          <span className="font-mono">{log.duration_ms.toFixed(1)} ms</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                        {log.tool_output && (
                          <button
                            type="button"
                            onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                            className="inline-flex items-center gap-0.5 text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:text-pink-300"
                          >
                            {isExpanded ? (
                              <>
                                Hide <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                Output <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{log.decision_reason}</p>

                    {isExpanded && log.tool_output && (
                      <pre className="p-3 rounded-xl bg-[#f4f6fb] dark:bg-[#0a0f1e] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
                        {JSON.stringify(log.tool_output, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};
