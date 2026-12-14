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
import {
  Activity,
  Bell,
  Bot,
  Building2,
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  Globe2,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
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
  NGONotification,
  PartnerDispatch,
  PartnerOrganization,
  PartnerOrgType,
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
  const [partners, setPartners] = useState<PartnerOrganization[]>([]);
  const [dispatches, setDispatches] = useState<PartnerDispatch[]>([]);
  const [showAddPartner, setShowAddPartner] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState('');
  const [newPartnerType, setNewPartnerType] = useState<PartnerOrgType>('NGO');
  const [newPartnerFocus, setNewPartnerFocus] = useState('Blackspot Audit & Corridor Remediation');
  const [newPartnerProtocol, setNewPartnerProtocol] = useState<
    'OPEN311_WEBHOOK' | 'WEBHOOK_JSON' | 'CSR_SPONSOR_PORTAL'
  >('OPEN311_WEBHOOK');
  const [newPartnerWebhook, setNewPartnerWebhook] = useState('');
  const [editingWebhookId, setEditingWebhookId] = useState<number | null>(null);
  const [webhookDraft, setWebhookDraft] = useState('');
  const [dispatchPartnerId, setDispatchPartnerId] = useState<number>(0);
  const [dispatchHazardId, setDispatchHazardId] = useState<number>(0);
  const [dispatchNote, setDispatchNote] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [partnerNotice, setPartnerNotice] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NGONotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const authorized = user && ['NGO_COORDINATOR', 'ADMIN'].includes(user.role);

  const loadAll = useCallback(async () => {
    if (!authorized) return;
    try {
      const [an, haz, vols, agentOv, partnerList, dispatchList, notifFeed] = await Promise.all([
        api.getNGOAnalytics(),
        api.listHazards({ include_resolved: true }),
        api.listVolunteers(),
        api.getAgentOverview(),
        api.listPartners(),
        api.listPartnerDispatches(20),
        api.getNGONotifications(false, 12),
      ]);
      setAnalytics(an);
      setHazards(haz);
      setVolunteers(vols);
      setAgentOverview(agentOv);
      setPartners(partnerList);
      setDispatches(dispatchList);
      setNotifications(notifFeed.notifications);
      setUnreadCount(notifFeed.unread_count);
      setDispatchPartnerId((prev) => prev || partnerList[0]?.id || 0);
      setDispatchHazardId(
        (prev) => prev || haz.find((h) => h.hazard_type !== 'SPEED_BREAKER')?.id || haz[0]?.id || 0
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load NGO dashboard');
    }
  }, [authorized]);

  useEffect(() => {
    loadAll();
    if (!authorized) return;
    const timer = window.setInterval(loadAll, 10000);
    return () => window.clearInterval(timer);
  }, [loadAll, authorized]);

  const handleMarkNotifRead = async (notifId: number) => {
    try {
      await api.markNGONotificationRead(notifId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notification read');
    }
  };

  const handleMarkAllNotifsRead = async () => {
    try {
      await api.markAllNGONotificationsRead();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear notifications');
    }
  };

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

  const handleAddPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartnerName.trim()) return;
    setError(null);
    setPartnerNotice(null);
    try {
      const created = await api.createPartner({
        name: newPartnerName.trim(),
        org_type: newPartnerType,
        focus_area: newPartnerFocus.trim() || 'Road Safety & Maintenance',
        city: 'Bengaluru',
        integration_protocol: newPartnerProtocol,
        webhook_url: newPartnerWebhook.trim() || null,
      });
      setNewPartnerName('');
      setNewPartnerWebhook('');
      setShowAddPartner(false);
      setDispatchPartnerId(created.id);
      setPartnerNotice(`Added partner connector "${created.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register partner organization');
    }
  };

  const handleSavePartnerWebhook = async (partnerId: number) => {
    setError(null);
    setPartnerNotice(null);
    try {
      await api.updatePartner(partnerId, {
        webhook_url: webhookDraft.trim() || null,
      });
      setEditingWebhookId(null);
      setWebhookDraft('');
      setPartnerNotice('Updated partner webhook endpoint.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update partner webhook');
    }
  };

  const handleDeletePartner = async (partnerId: number) => {
    setError(null);
    try {
      await api.deletePartner(partnerId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete partner connector');
    }
  };

  const handleDispatchPartner = async () => {
    const targetPartner = dispatchPartnerId || partners[0]?.id;
    const targetHazard = dispatchHazardId || hazards[0]?.id;
    if (!targetPartner || !targetHazard) {
      setError('Select both a Partner Organization and a Hazard Report to escalate.');
      return;
    }
    setDispatching(true);
    setError(null);
    setPartnerNotice(null);
    try {
      const res = await api.dispatchToPartner({
        partner_id: targetPartner,
        hazard_id: targetHazard,
        notes: dispatchNote.trim(),
      });
      setDispatchNote('');
      setPartnerNotice(
        `Ticket ${res.external_ticket_ref} logged for ${res.partner_name} (${res.delivery_status}${
          res.http_status ? ` • HTTP ${res.http_status}` : ''
        }).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Partner escalation failed');
    } finally {
      setDispatching(false);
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

  const repairableHazards = hazards.filter((h) => h.hazard_type !== 'SPEED_BREAKER');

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
              Verify incoming commuter reports, run AI triage, monitor hotspots, and escalate repair
              work orders to partner NGOs, CSR sponsors, or civic agencies.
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

        {/* Live Volunteer & Field Alerts Inbox */}
        {notifications.length > 0 && (
          <div className="rounded-2xl border border-pink-500/30 bg-white dark:bg-[#121a2f] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Field &amp; Hazard Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllNotifsRead}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-pink-600 dark:text-pink-400 hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>
            <div className="grid md:grid-cols-2 gap-2.5">
              {notifications.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                    n.is_read
                      ? 'bg-slate-50 dark:bg-[#0b1122] border-slate-200 dark:border-slate-800 opacity-75'
                      : 'bg-pink-50/80 dark:bg-pink-500/10 border-pink-300 dark:border-pink-500/35'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                      <span className="truncate">{n.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {n.message}
                    </p>
                    <div className="flex items-center gap-3 text-[10px] text-slate-500">
                      <span>{n.actor_name}</span>
                      {n.hazard_id && (
                        <Link
                          to={`/hazards/${n.hazard_id}`}
                          className="font-semibold text-pink-600 dark:text-pink-400 hover:underline"
                        >
                          Inspect #{n.hazard_id} →
                        </Link>
                      )}
                    </div>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotifRead(n.id)}
                      className="shrink-0 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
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

        {/* Aegis Hazard Intelligence Agent — Human-in-the-Loop Queue */}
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
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Hazard Verification &amp; Maintenance Queue ({repairableHazards.length})
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Speed bumps (OSM info cues) are excluded from road-repair escalation
            </span>
          </div>

          <div className="divide-y divide-slate-800">
            {repairableHazards.map((h) => {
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

        {/* Partner NGOs & Corporate CSR Federation Bridge */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                External NGO Federation &amp; Corporate CSR Bridge
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Connect Aegis to major road-safety NGOs, civic portals, or Corporate CSR sponsors via
                Open311 GeoReport v2 feeds and authenticated webhook escalations.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/ngo/open311/requests.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open311 Feed
              </a>
              <a
                href="/api/ngo/partner-feed.geojson"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Partner GeoJSON
              </a>
              <button
                type="button"
                onClick={() => setShowAddPartner((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                Add NGO / CSR Partner
              </button>
            </div>
          </div>

          {partnerNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200">
              {partnerNotice}
            </div>
          )}

          {showAddPartner && (
            <form
              onSubmit={handleAddPartner}
              className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Organization / CSR Company Name
                </label>
                <input
                  type="text"
                  required
                  value={newPartnerName}
                  onChange={(e) => setNewPartnerName(e.target.value)}
                  placeholder="e.g. Acme Logistics CSR Road Fund"
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Partner Type
                </label>
                <select
                  value={newPartnerType}
                  onChange={(e) => setNewPartnerType(e.target.value as PartnerOrgType)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  <option value="NGO">Road Safety / Civic NGO</option>
                  <option value="CORPORATE_CSR">Corporate CSR Partner Company</option>
                  <option value="CIVIC_AGENCY">Municipal / Civic Agency</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Integration Protocol
                </label>
                <select
                  value={newPartnerProtocol}
                  onChange={(e) =>
                    setNewPartnerProtocol(
                      e.target.value as 'OPEN311_WEBHOOK' | 'WEBHOOK_JSON' | 'CSR_SPONSOR_PORTAL'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  <option value="OPEN311_WEBHOOK">Open311 + Webhook JSON</option>
                  <option value="WEBHOOK_JSON">Slack / Discord / n8n Webhook</option>
                  <option value="CSR_SPONSOR_PORTAL">CSR Impact Sponsor Feed</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Focus Area / Mandate
                </label>
                <input
                  type="text"
                  value={newPartnerFocus}
                  onChange={(e) => setNewPartnerFocus(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Outbound Webhook URL (optional — leave blank for local audit ticket log)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={newPartnerWebhook}
                    onChange={(e) => setNewPartnerWebhook(e.target.value)}
                    placeholder="https://hooks.slack.com/... or https://webhook.site/..."
                    className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                  >
                    Save Partner
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Partner Connectors Cards */}
          <div className="grid md:grid-cols-3 gap-3">
            {partners.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0" />
                      <span>{p.name}</span>
                    </div>
                    {!p.is_template && (
                      <button
                        type="button"
                        onClick={() => handleDeletePartner(p.id)}
                        className="text-slate-400 hover:text-red-500 p-0.5"
                        title="Remove partner"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        p.org_type === 'CORPORATE_CSR'
                          ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                          : p.org_type === 'CIVIC_AGENCY'
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {p.org_type}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        p.webhook_url
                          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {p.webhook_url ? 'Live Webhook Set' : p.is_template ? 'Template (Dry-Run)' : 'Audit Log Mode'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">{p.focus_area}</div>
                </div>

                {editingWebhookId === p.id ? (
                  <div className="flex gap-1.5 pt-1">
                    <input
                      type="url"
                      value={webhookDraft}
                      onChange={(e) => setWebhookDraft(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleSavePartnerWebhook(p.id)}
                      className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingWebhookId(null)}
                      className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWebhookId(p.id);
                      setWebhookDraft(p.webhook_url || '');
                    }}
                    className="text-left text-[11px] font-medium text-pink-600 dark:text-pink-400 hover:underline pt-1"
                  >
                    {p.webhook_url ? 'Edit live webhook endpoint' : '+ Attach live NGO/CSR webhook URL'}
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Escalate Hazard to Partner Bar */}
          {partners.length > 0 && repairableHazards.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Escalate Hazard Ticket to Partner NGO / CSR Company
              </div>
              <div className="grid sm:grid-cols-12 gap-2.5">
                <select
                  value={dispatchHazardId || repairableHazards[0]?.id}
                  onChange={(e) => setDispatchHazardId(Number(e.target.value))}
                  className="sm:col-span-4 px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  {repairableHazards.map((h) => (
                    <option key={h.id} value={h.id}>
                      #{h.id} • {h.location_name} (Risk {h.risk_score.toFixed(0)})
                    </option>
                  ))}
                </select>
                <select
                  value={dispatchPartnerId || partners[0]?.id}
                  onChange={(e) => setDispatchPartnerId(Number(e.target.value))}
                  className="sm:col-span-4 px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.org_type})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={dispatchNote}
                  onChange={(e) => setDispatchNote(e.target.value)}
                  placeholder="Optional CSR / escalation note"
                  className="sm:col-span-2 px-3 py-2 rounded-lg bg-white dark:bg-[#121a2f] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleDispatchPartner}
                  disabled={dispatching}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {dispatching ? 'Sending...' : 'Escalate'}
                </button>
              </div>
            </div>
          )}

          {/* Partner Dispatch Audit Log */}
          {dispatches.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recent Partner Escalation &amp; CSR Audit Log ({dispatches.length})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {dispatches.slice(0, 8).map((d) => (
                  <div
                    key={d.id}
                    className="px-3.5 py-2.5 bg-slate-50/60 dark:bg-[#0b1122]/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {d.external_ticket_ref} → {d.partner_name}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Hazard #{d.hazard_id} ({d.hazard_location}) • {d.notes}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        d.delivery_status === 'DELIVERED_WEBHOOK'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : d.delivery_status === 'WEBHOOK_FAILED'
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {d.delivery_status}
                      {d.http_status ? ` (${d.http_status})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};
