import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  SkipForward,
  Wrench,
} from 'lucide-react';
import type { AgentActivityLog } from '../types';

export const CORE_AGENT_STAGES: { stage: string; label: string }[] = [
  { stage: 'REPORT_RECEIVED', label: 'Report received' },
  { stage: 'IMAGE_ANALYSED', label: 'Image analysed' },
  { stage: 'DUPLICATE_CHECK_COMPLETED', label: 'Duplicate check completed' },
  { stage: 'SEVERITY_EVALUATED', label: 'Severity evaluated' },
  { stage: 'VOLUNTEER_RECOMMENDATION_GENERATED', label: 'Volunteer recommendation generated' },
  { stage: 'HUMAN_VERIFICATION_PENDING', label: 'Human verification pending' },
];

interface AgentPipelineTimelineProps {
  activities: AgentActivityLog[];
  compact?: boolean;
  showToolPayloads?: boolean;
}

function statusBadgeStyle(stepStatus: string): string {
  switch (stepStatus) {
    case 'COMPLETED':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'FLAGGED':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35';
    case 'PENDING_HUMAN':
      return 'bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/35';
    case 'SKIPPED':
      return 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700';
    case 'FAILED':
      return 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30';
    default:
      return 'bg-slate-100 dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-800';
  }
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case 'COMPLETED':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'FLAGGED':
      return <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'PENDING_HUMAN':
      return <Clock className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0" />;
    case 'SKIPPED':
      return <SkipForward className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />;
    default:
      return <Clock className="w-4 h-4 text-slate-600 shrink-0" />;
  }
}

export const AgentPipelineTimeline: React.FC<AgentPipelineTimelineProps> = ({
  activities,
  compact = false,
  showToolPayloads = true,
}) => {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const byStage = new Map<string, AgentActivityLog>();
  for (const act of activities) {
    byStage.set(act.stage, act);
  }

  // Always show the 6 canonical stages in order, then any extra follow-up stages (e.g., HUMAN_DECISION_RECORDED)
  const coreStageSet = new Set(CORE_AGENT_STAGES.map((s) => s.stage));
  const extraActivities = activities.filter((a) => !coreStageSet.has(a.stage));
  const hasHumanDecision = activities.some((a) => a.stage === 'HUMAN_DECISION_RECORDED');

  if (compact) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
        {CORE_AGENT_STAGES.map((item) => {
          const entry = byStage.get(item.stage);
          const status = entry
            ? item.stage === 'HUMAN_VERIFICATION_PENDING' && hasHumanDecision
              ? 'COMPLETED'
              : entry.step_status
            : 'NOT_RUN';

          return (
            <div
              key={item.stage}
              title={entry?.decision_reason || 'Not executed'}
              className={`px-2 py-1.5 rounded-lg border text-[10px] font-medium flex items-center gap-1.5 ${statusBadgeStyle(
                status
              )}`}
            >
              <StatusIcon status={status} />
              <span className="truncate">{item.label}</span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {CORE_AGENT_STAGES.map((item, idx) => {
        const entry = byStage.get(item.stage);
        const displayStatus = entry
          ? item.stage === 'HUMAN_VERIFICATION_PENDING' && hasHumanDecision
            ? 'COMPLETED'
            : entry.step_status
          : 'NOT_RUN';
        const isExpanded = entry && expandedId === entry.id;

        return (
          <div
            key={item.stage}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1122] p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-center">
                  {idx + 1}
                </span>
                <StatusIcon status={displayStatus} />
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{item.label}</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusBadgeStyle(
                    displayStatus
                  )}`}
                >
                  {displayStatus.replace('_', ' ')}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                {entry?.tool_name && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[10px] text-pink-700 dark:text-pink-300">
                    <Wrench className="w-3 h-3" />
                    {entry.tool_name}
                  </span>
                )}
                {entry && entry.duration_ms > 0 && (
                  <span className="font-mono text-[10px] text-slate-500">
                    {entry.duration_ms.toFixed(1)} ms
                  </span>
                )}
                {showToolPayloads && entry && (entry.tool_output || entry.tool_input) && (
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="inline-flex items-center gap-0.5 text-[11px] text-pink-600 dark:text-pink-400 hover:text-pink-700 dark:text-pink-300"
                  >
                    {isExpanded ? (
                      <>
                        Hide trace <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        Tool trace <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 pl-7 leading-relaxed">
              {entry ? entry.decision_reason : 'Step not yet executed for this hazard.'}
            </p>

            {isExpanded && entry && (
              <div className="ml-7 p-2.5 rounded-lg bg-[#f4f6fb] dark:bg-[#0a0f1e] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto space-y-2">
                {entry.tool_input && (
                  <div>
                    <div className="text-[10px] uppercase text-slate-500 mb-0.5">Tool Input</div>
                    <pre className="whitespace-pre-wrap break-all">
                      {JSON.stringify(entry.tool_input, null, 2)}
                    </pre>
                  </div>
                )}
                {entry.tool_output && (
                  <div>
                    <div className="text-[10px] uppercase text-slate-500 mb-0.5">Tool Output</div>
                    <pre className="whitespace-pre-wrap break-all">
                      {JSON.stringify(entry.tool_output, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {extraActivities.map((entry) => {
        const isExpanded = expandedId === entry.id;
        return (
          <div
            key={entry.id}
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{entry.stage_label}</span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusBadgeStyle(
                    entry.step_status
                  )}`}
                >
                  {entry.step_status.replace('_', ' ')}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-slate-600 dark:text-slate-400">
                <span>{new Date(entry.created_at).toLocaleString()}</span>
                {showToolPayloads && entry.tool_output && (
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="text-pink-600 dark:text-pink-400 hover:underline"
                  >
                    {isExpanded ? 'Hide JSON' : 'Inspect'}
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-800 dark:text-slate-200 pl-6">{entry.decision_reason}</p>
            {isExpanded && entry.tool_output && (
              <pre className="ml-6 p-2 rounded bg-[#f4f6fb] dark:bg-[#0a0f1e] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
                {JSON.stringify(entry.tool_output, null, 2)}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
};
