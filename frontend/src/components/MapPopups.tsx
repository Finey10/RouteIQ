import React from 'react';
import { Link } from 'react-router-dom';
import type { AccidentZone, HazardReport, RoadSegment, RouteAlternative } from '../types';
import { CATEGORY_LABELS, SEVERITY_COLORS, formatStatusLabel } from '../utils/hazardStyles';

export const SegmentPopupContent: React.FC<{ segment: RoadSegment }> = ({ segment }) => (
  <div className="text-xs space-y-1 min-w-[200px]">
    <div className="font-semibold text-slate-900 dark:text-white">{segment.name}</div>
    <div className="text-orange-700 dark:text-orange-300 font-semibold">
      Corridor Risk: {segment.risk_score.toFixed(0)}/100 ({segment.hazard_count} hazards)
    </div>
    {segment.risk_factors?.reasons?.map((r, i) => (
      <div key={i} className="text-slate-700 dark:text-slate-300 text-[11px]">
        • {r}
      </div>
    ))}
    {segment.is_demo && (
      <div className="text-[10px] text-amber-700 dark:text-amber-300 pt-1">DEMO CORRIDOR OVERLAY</div>
    )}
  </div>
);

export const ZonePopupContent: React.FC<{ zone: AccidentZone }> = ({ zone }) => (
  <div className="text-xs space-y-1.5 min-w-[220px]">
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-slate-900 dark:text-white">{zone.name}</span>
      {zone.is_demo && (
        <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold">
          DEMO
        </span>
      )}
    </div>
    <div className="text-red-700 dark:text-red-300 font-medium">
      Accident-Prone Zone • {zone.risk_level} ({zone.incident_count_recorded} recorded)
    </div>
    <p className="text-slate-700 dark:text-slate-300 text-[11px]">{zone.historical_summary}</p>
    <div className="text-[10px] text-slate-500 dark:text-slate-400">
      Source: {zone.data_source}
      <br />
      Updated: {new Date(zone.last_updated).toLocaleDateString()}
    </div>
  </div>
);

export const RoutePopupContent: React.FC<{ route: RouteAlternative }> = ({ route }) => (
  <div className="text-xs space-y-1">
    <div className="font-semibold text-slate-900 dark:text-white">{route.label}</div>
    <div className="text-slate-700 dark:text-slate-200">
      {(route.distance_meters / 1000).toFixed(2)} km •{' '}
      {Math.round(route.duration_seconds / 60)} min
    </div>
    <div className="text-amber-700 dark:text-amber-300">
      {route.hazard_count} reported hazard(s) along route
    </div>
  </div>
);

export const HazardPopupContent: React.FC<{ hazard: HazardReport }> = ({ hazard }) => {
  const sev = SEVERITY_COLORS[hazard.severity];
  return (
    <div className="text-xs space-y-1.5 min-w-[220px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900 dark:text-white">
          {CATEGORY_LABELS[hazard.hazard_type]}
        </span>
        <span className="font-bold text-slate-900 dark:text-slate-100">
          {hazard.risk_score.toFixed(0)}/100
        </span>
      </div>
      <div className="text-slate-700 dark:text-slate-300 font-medium">
        {hazard.location_name || hazard.area_name}
      </div>
      {hazard.description && (
        <p className="text-slate-600 dark:text-slate-400 text-[11px] leading-snug">
          {hazard.description}
        </p>
      )}
      <div className="flex flex-wrap gap-1 pt-0.5">
        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${sev.badge}`}>
          {hazard.severity}
        </span>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          {formatStatusLabel(hazard.repair_status)}
        </span>
        {hazard.is_demo && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
            DEMO
          </span>
        )}
      </div>
      <div className="pt-1">
        <Link
          to={`/hazards/${hazard.id}`}
          className="text-pink-600 dark:text-pink-400 hover:underline font-medium"
        >
          Inspect Hazard &amp; Risk Breakdown →
        </Link>
      </div>
    </div>
  );
};
