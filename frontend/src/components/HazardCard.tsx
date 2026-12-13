import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  ThumbsUp,
  Users,
} from 'lucide-react';
import type { HazardReport } from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS, formatStatusLabel } from '../utils/hazardStyles';

interface HazardCardProps {
  hazard: HazardReport;
  onConfirm?: (id: number) => void;
  confirmLoading?: boolean;
  compact?: boolean;
}

export const HazardCard: React.FC<HazardCardProps> = ({
  hazard,
  onConfirm,
  confirmLoading = false,
  compact = false,
}) => {
  const sevStyle = SEVERITY_COLORS[hazard.severity];
  const isResolved = hazard.repair_status === 'RESOLVED';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-4 flex flex-col gap-3 hover:border-slate-300 dark:border-slate-700 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {CATEGORY_LABELS[hazard.hazard_type]}
            </span>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                isResolved
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : sevStyle.badge
              }`}
            >
              {isResolved ? 'Resolved' : sevStyle.label}
            </span>
            {hazard.is_demo && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                DEMO
              </span>
            )}
            {hazard.data_source === 'OSM_IMPORT' && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-pink-500/10 text-pink-700 dark:text-pink-300 border border-pink-500/25">
                OSM
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 truncate">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            <span className="truncate">{hazard.location_name || hazard.area_name}</span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div
            className={`text-sm font-bold tabular-nums px-2 py-0.5 rounded-lg border ${
              isResolved
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                : hazard.risk_score >= 70
                ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                : hazard.risk_score >= 45
                ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30'
                : 'bg-yellow-500/15 text-amber-800 dark:text-yellow-300 border-yellow-500/30'
            }`}
          >
            {hazard.risk_score.toFixed(0)}/100
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Risk Score</div>
        </div>
      </div>

      {!compact && hazard.description && (
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-2">{hazard.description}</p>
      )}

      {!compact && hazard.image_url && (
        <img
          src={hazard.image_url}
          alt={hazard.location_name}
          className="w-full h-32 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
        />
      )}

      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0b1122] rounded-lg p-2.5 border border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0" />
          <span className="truncate">{formatStatusLabel(hazard.verification_status)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
          <span>{hazard.report_count} report(s)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
          <span>{new Date(hazard.created_at).toLocaleDateString()}</span>
        </div>
        <div className="truncate font-medium text-slate-700 dark:text-slate-300">
          {formatStatusLabel(hazard.repair_status)}
        </div>
      </div>

      {!compact && hazard.agent_summary && (
        <div className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0b1122] border border-pink-500/25 text-pink-700 dark:text-pink-300">
          <span className="truncate">
            Agent:{' '}
            {hazard.agent_summary.pending_recommendation_type
              ? formatStatusLabel(hazard.agent_summary.pending_recommendation_type)
              : formatStatusLabel(hazard.agent_summary.run_status)}
          </span>
          {hazard.agent_summary.is_overdue_flag && (
            <span className="text-[10px] font-bold text-red-600 dark:text-red-400 shrink-0">OVERDUE</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        {onConfirm ? (
          <button
            onClick={() => onConfirm(hazard.id)}
            disabled={confirmLoading}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 disabled:opacity-50 transition-colors"
          >
            <ThumbsUp className="w-3.5 h-3.5" />
            Confirm Still There
          </button>
        ) : (
          <span />
        )}
        <Link
          to={`/hazards/${hazard.id}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:text-pink-300"
        >
          Details & Risk Breakdown
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
};
