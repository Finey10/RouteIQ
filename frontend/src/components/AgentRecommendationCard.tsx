import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  Bot,
  Check,
  Clock,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AgentActivityLog,
  AgentRecommendation,
  SeverityLevel,
  User,
} from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS, formatStatusLabel } from '../utils/hazardStyles';
import { AgentPipelineTimeline } from './AgentPipelineTimeline';

interface AgentRecommendationCardProps {
  recommendation: AgentRecommendation;
  volunteers: User[];
  activities?: AgentActivityLog[];
  canApprove: boolean;
  busy?: boolean;
  onDecide: (
    recId: number,
    payload: {
      decision: 'APPROVE' | 'MODIFY_AND_APPROVE' | 'REJECT';
      volunteer_id?: number;
      severity?: SeverityLevel;
      notes?: string;
    }
  ) => Promise<void>;
}

const PRIORITY_BADGE: Record<string, string> = {
  URGENT: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40',
  HIGH: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35',
  MEDIUM: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  LOW: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
};

export const AgentRecommendationCard: React.FC<AgentRecommendationCardProps> = ({
  recommendation,
  volunteers,
  activities = [],
  canApprove,
  busy = false,
  onDecide,
}) => {
  const [selectedVolId, setSelectedVolId] = useState<number | undefined>(
    recommendation.recommended_volunteer_id ?? volunteers[0]?.id
  );
  const [selectedSev, setSelectedSev] = useState<SeverityLevel>(
    (recommendation.suggested_severity as SeverityLevel) ||
      recommendation.hazard_severity ||
      'MEDIUM'
  );
  const [notes, setNotes] = useState('');

  const isPending = recommendation.status === 'PENDING_APPROVAL';
  const supportsVolunteer = [
    'APPROVE_AND_ASSIGN_VOLUNTEER',
    'REQUEST_FIELD_VERIFICATION',
    'ESCALATE_OVERDUE',
  ].includes(recommendation.recommendation_type);

  const hasOverride =
    (supportsVolunteer &&
      selectedVolId !== undefined &&
      selectedVolId !== recommendation.recommended_volunteer_id) ||
    (recommendation.hazard_severity && selectedSev !== recommendation.hazard_severity);

  return (
    <div
      className={`rounded-2xl border p-5 space-y-4 ${
        recommendation.is_overdue_flag
          ? 'border-red-500/45 bg-red-950/10'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f]'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-500/30">
              <Bot className="w-3 h-3" />
              {recommendation.recommendation_type.replace(/_/g, ' ')}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                PRIORITY_BADGE[recommendation.priority] || PRIORITY_BADGE.MEDIUM
              }`}
            >
              {recommendation.priority} PRIORITY
            </span>
            {recommendation.is_overdue_flag && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/20 text-red-700 dark:text-red-300 border border-red-500/40">
                <AlertOctagon className="w-3 h-3" />
                OVERDUE ({recommendation.age_hours?.toFixed(1)}h / {recommendation.sla_hours}h SLA)
              </span>
            )}
            <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
              {(recommendation.confidence * 100).toFixed(0)}% rule confidence
            </span>
          </div>

          <h3 className="text-base font-bold text-slate-900 dark:text-white">{recommendation.title}</h3>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <Link
              to={`/hazards/${recommendation.hazard_id}`}
              className="text-pink-600 dark:text-pink-400 hover:underline font-medium"
            >
              Hazard #{recommendation.hazard_id}
              {recommendation.hazard_type
                ? ` • ${CATEGORY_LABELS[recommendation.hazard_type]}`
                : ''}
            </Link>
            {recommendation.hazard_location && <span>{recommendation.hazard_location}</span>}
            {recommendation.hazard_repair_status && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]">
                {formatStatusLabel(recommendation.hazard_repair_status)}
              </span>
            )}
            {recommendation.hazard_risk_score !== null &&
              recommendation.hazard_risk_score !== undefined && (
                <span className="text-orange-700 dark:text-orange-300 font-semibold">
                  Risk {recommendation.hazard_risk_score.toFixed(0)}/100
                </span>
              )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
              isPending
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                : recommendation.status === 'REJECTED'
                ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
            }`}
          >
            {isPending ? <Clock className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            {formatStatusLabel(recommendation.status)}
          </span>
        </div>
      </div>

      {/* Rationale & Rules */}
      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{recommendation.rationale}</p>

      {recommendation.rules_applied && recommendation.rules_applied.length > 0 && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Explainable Rules Triggered
          </div>
          {recommendation.rules_applied.map((rule, i) => (
            <div key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-pink-700 dark:text-pink-300 shrink-0">
                {rule.rule_id}
              </span>
              <span>{rule.reason}</span>
            </div>
          ))}
        </div>
      )}

      {/* Volunteer & NGO Recommendation Metadata */}
      {(recommendation.recommended_volunteer_name || recommendation.recommended_ngo_name) && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
          {recommendation.recommended_volunteer_name && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Recommended Volunteer:{' '}
                <strong className="text-slate-900 dark:text-white">{recommendation.recommended_volunteer_name}</strong>
              </span>
            </div>
          )}
          {recommendation.recommended_ngo_name && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800">
              <ShieldCheck className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
              <span>
                NGO Reviewer:{' '}
                <strong className="text-slate-900 dark:text-white">{recommendation.recommended_ngo_name}</strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Compact 6-stage Pipeline */}
      {activities.length > 0 && <AgentPipelineTimeline activities={activities} compact />}

      {/* Human-in-the-loop Gate */}
      {isPending ? (
        canApprove ? (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-3">
            <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Human-in-the-Loop Gate: Authorized coordinator approval required to execute
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5">
              {supportsVolunteer && volunteers.length > 0 && (
                <div>
                  <label className="block text-[10px] text-slate-600 dark:text-slate-400 mb-1">
                    Assign Volunteer
                  </label>
                  <select
                    value={selectedVolId || ''}
                    onChange={(e) => setSelectedVolId(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                  >
                    {volunteers.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                        {v.id === recommendation.recommended_volunteer_id ? ' (Agent Pick)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {recommendation.recommendation_type !== 'MARK_DUPLICATE' &&
                recommendation.recommendation_type !== 'APPROVE_RESOLUTION' && (
                  <div>
                    <label className="block text-[10px] text-slate-600 dark:text-slate-400 mb-1">
                      Confirm Severity
                    </label>
                    <select
                      value={selectedSev}
                      onChange={(e) => setSelectedSev(e.target.value as SeverityLevel)}
                      className={`w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs ${
                        SEVERITY_COLORS[selectedSev] ? 'text-slate-900 dark:text-white' : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                )}

              <div className={supportsVolunteer ? 'sm:col-span-1' : 'sm:col-span-2'}>
                <label className="block text-[10px] text-slate-600 dark:text-slate-400 mb-1">
                  Coordinator Decision Note (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add verification or crew notes..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onDecide(recommendation.id, {
                    decision: hasOverride ? 'MODIFY_AND_APPROVE' : 'APPROVE',
                    volunteer_id: supportsVolunteer ? selectedVolId : undefined,
                    severity:
                      recommendation.recommendation_type !== 'MARK_DUPLICATE' &&
                      recommendation.recommendation_type !== 'APPROVE_RESOLUTION'
                        ? selectedSev
                        : undefined,
                    notes,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {hasOverride ? 'Modify & Approve Action' : 'Approve & Execute Action'}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  onDecide(recommendation.id, {
                    decision: 'REJECT',
                    notes: notes || 'Rejected by coordinator review.',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-700 dark:text-red-300 text-xs font-semibold disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
                Reject Recommendation
              </button>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs text-amber-700 dark:text-amber-300">
            Awaiting authorized NGO Coordinator or Administrator approval.
          </div>
        )
      ) : (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs text-slate-600 dark:text-slate-400">
          Decided by <strong className="text-slate-800 dark:text-slate-200">{recommendation.decided_by_name || 'Coordinator'}</strong>
          {recommendation.decided_at &&
            ` on ${new Date(recommendation.decided_at).toLocaleString()}`}
          {recommendation.decision_notes && ` — ${recommendation.decision_notes}`}
        </div>
      )}
    </div>
  );
};
