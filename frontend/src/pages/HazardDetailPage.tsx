import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ThumbsUp,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import { AgentPipelineTimeline } from '../components/AgentPipelineTimeline';
import { AgentRecommendationCard } from '../components/AgentRecommendationCard';
import { Layout } from '../components/Layout';
import { RouteMap } from '../components/RouteMap';
import { useAuth } from '../context/AuthContext';
import type { AgentHazardDetail, HazardReport, SeverityLevel, User } from '../types';
import {
  CATEGORY_LABELS,
  SEVERITY_COLORS,
  STATUS_LIFECYCLE,
  formatStatusLabel,
} from '../utils/hazardStyles';

export const HazardDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [hazard, setHazard] = useState<HazardReport | null>(null);
  const [agentDetail, setAgentDetail] = useState<AgentHazardDetail | null>(null);
  const [volunteers, setVolunteers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [busyRecId, setBusyRecId] = useState<number | null>(null);

  const canApprove = Boolean(user && ['NGO_COORDINATOR', 'ADMIN'].includes(user.role));

  const loadHazard = useCallback(async () => {
    if (!id) return;
    const hid = Number(id);
    try {
      const [data, trace] = await Promise.all([
        api.getHazard(hid),
        api.getHazardAgentTrace(hid).catch(() => null),
      ]);
      setHazard(data);
      setAgentDetail(trace);
      if (canApprove) {
        api.listVolunteers().then(setVolunteers).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load hazard details');
    } finally {
      setLoading(false);
    }
  }, [id, canApprove]);

  useEffect(() => {
    loadHazard();
  }, [loadHazard]);

  const handleConfirm = async () => {
    if (!hazard || !user) return;
    setConfirming(true);
    setError(null);
    try {
      const updated = await api.confirmHazard(hazard.id);
      setHazard(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm hazard');
    } finally {
      setConfirming(false);
    }
  };

  const handleRerunTriage = async () => {
    if (!hazard || !canApprove) return;
    setTriaging(true);
    setError(null);
    try {
      await api.runHazardAgentTriage(hazard.id, { force_vision: true, include_live_osm: false });
      await loadHazard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent triage failed');
    } finally {
      setTriaging(false);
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
      await loadHazard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval decision failed');
    } finally {
      setBusyRecId(null);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 py-12 text-sm text-slate-600 dark:text-slate-400">
          Loading hazard intelligence...
        </div>
      </Layout>
    );
  }

  if (!hazard) {
    return (
      <Layout>
        <div className="max-w-5xl mx-auto px-4 py-12 space-y-4">
          <p className="text-red-600 dark:text-red-400 text-sm">{error || 'Hazard not found.'}</p>
          <Link to="/map" className="text-pink-600 dark:text-pink-400 text-sm underline">
            Return to Commuter Map
          </Link>
        </div>
      </Layout>
    );
  }

  const sev = SEVERITY_COLORS[hazard.severity];
  const currentStageIdx = STATUS_LIFECYCLE.indexOf(hazard.repair_status);

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Commuter Map
          </Link>
          <div className="flex items-center gap-2">
            {hazard.is_demo && (
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                DEMO SEED DATA
              </span>
            )}
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${sev.badge}`}>
              {sev.label}
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Header Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-6 grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-pink-600 dark:text-pink-400">
                Hazard #{hazard.id} • {CATEGORY_LABELS[hazard.hazard_type]}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{hazard.location_name}</h1>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 mt-2">
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {hazard.area_name} ({hazard.latitude.toFixed(5)}, {hazard.longitude.toFixed(5)})
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Reported {new Date(hazard.created_at).toLocaleString()}
                </span>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {hazard.description || 'No description provided.'}
            </p>

            {hazard.notes && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line">
                <span className="font-semibold text-slate-800 dark:text-slate-200">Notes &amp; Audit Log:</span>
                {'\n'}
                {hazard.notes}
              </div>
            )}

            {hazard.image_url && (
              <div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Submitted Road Photo</div>
                <img
                  src={hazard.image_url}
                  alt={hazard.location_name}
                  className="max-h-64 rounded-xl border border-slate-200 dark:border-slate-800 object-cover"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <button
                  onClick={handleConfirm}
                  disabled={confirming}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Confirm Still There ({hazard.report_count})
                </button>
              ) : (
                <Link
                  to="/auth"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  Sign in to confirm hazard ({hazard.report_count} reports)
                </Link>
              )}
              {hazard.confidence_score !== null && hazard.confidence_score !== undefined && (
                <span className="text-xs px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  AI Confidence: {(hazard.confidence_score * 100).toFixed(0)}%{' '}
                  {hazard.ai_is_simulated ? '(Simulated Fallback)' : '(YOLO)'}
                </span>
              )}
            </div>
          </div>

          {/* Mini Map */}
          <div className="lg:col-span-5 h-72 lg:h-auto min-h-[260px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <RouteMap
              hazards={[hazard]}
              center={[hazard.latitude, hazard.longitude]}
              zoom={15}
              showLegend={false}
            />
          </div>
        </div>

        {/* Lifecycle Stepper */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              Maintenance &amp; Verification Lifecycle
            </h2>
            <span className="text-xs font-semibold text-pink-600 dark:text-pink-400">
              Current: {formatStatusLabel(hazard.repair_status)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {STATUS_LIFECYCLE.map((stage, idx) => {
              const reached = currentStageIdx >= idx;
              const isCurrent = hazard.repair_status === stage;
              return (
                <div
                  key={stage}
                  className={`p-2.5 rounded-xl border text-[10px] font-semibold text-center ${
                    isCurrent
                      ? 'bg-pink-500/20 border-pink-400 text-slate-900 dark:text-white'
                      : reached
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-[#0b1122] border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {formatStatusLabel(stage)}
                </div>
              );
            })}
          </div>
        </div>

        {/* Aegis Hazard Intelligence Agent Orchestration Trace */}
        <div className="rounded-2xl border border-pink-500/30 bg-white dark:bg-[#111824] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Bot className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                Aegis Hazard Intelligence Agent Trace
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {agentDetail?.latest_run
                  ? `Run #${agentDetail.latest_run.id} (${agentDetail.latest_run.trigger_type.replace(/_/g, ' ')}) • ${agentDetail.latest_run.status.replace(/_/g, ' ')}`
                  : 'No agent orchestration run recorded yet for this hazard.'}
              </p>
            </div>
            {canApprove && (
              <button
                type="button"
                onClick={handleRerunTriage}
                disabled={triaging}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${triaging ? 'animate-spin' : ''}`} />
                {triaging ? 'Running Tools...' : 'Run Agent Triage'}
              </button>
            )}
          </div>

          {agentDetail?.pending_recommendation && (
            <AgentRecommendationCard
              recommendation={agentDetail.pending_recommendation}
              volunteers={volunteers}
              activities={[]}
              canApprove={canApprove}
              busy={busyRecId === agentDetail.pending_recommendation.id}
              onDecide={handleAgentDecision}
            />
          )}

          {agentDetail?.latest_run && (
            <AgentPipelineTimeline activities={agentDetail.latest_run.activities} />
          )}
        </div>

        {/* Explainable Risk Breakdown & Repair Evidence */}
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                Explainable Road-Condition Risk Score
              </h2>
              <span className="text-lg font-bold text-slate-900 dark:text-white">
                {hazard.risk_score.toFixed(1)} / 100
              </span>
            </div>

            {hazard.risk_breakdown && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">Severity Weight</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {hazard.risk_breakdown.severity_points} pts
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">Confirmation Bonus</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      +{hazard.risk_breakdown.frequency_points} pts
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">Verification Strength</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      +{hazard.risk_breakdown.verification_points} pts
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">Recency Multiplier</span>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {hazard.risk_breakdown.recency_multiplier}x
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Why this score:</div>
                  {hazard.risk_breakdown.reasons.map((r, i) => (
                    <div key={i} className="text-slate-700 dark:text-slate-300 flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0 mt-0.5" />
                      <span>{r}</span>
                    </div>
                  ))}
                </div>

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex gap-2">
                  <Info className="w-4 h-4 shrink-0 text-slate-600 dark:text-slate-400" />
                  <span>{hazard.risk_breakdown.disclaimer}</span>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Volunteer Assignments &amp; Repair Evidence
            </h2>

            {hazard.assignments.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">No volunteer assigned yet.</p>
            ) : (
              <div className="space-y-2">
                {hazard.assignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span>{a.volunteer_name || `Volunteer #${a.volunteer_id}`}</span>
                      <span className="text-pink-600 dark:text-pink-400">{a.status}</span>
                    </div>
                    {a.inspection_notes && (
                      <p className="text-slate-600 dark:text-slate-400">{a.inspection_notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Repair Evidence Submissions ({hazard.repair_evidence.length})
              </div>
              {hazard.repair_evidence.length === 0 ? (
                <p className="text-xs text-slate-500">No repair evidence uploaded yet.</p>
              ) : (
                hazard.repair_evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-emerald-500/25 text-xs space-y-2"
                  >
                    <p className="text-slate-800 dark:text-slate-200">{ev.notes}</p>
                    {ev.image_url && (
                      <img
                        src={ev.image_url}
                        alt="Repair evidence"
                        className="max-h-36 rounded-lg border border-slate-200 dark:border-slate-800"
                      />
                    )}
                    <div className="text-[10px] text-slate-500">
                      Submitted {new Date(ev.submitted_at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
};
