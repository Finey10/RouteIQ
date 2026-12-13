import L from 'leaflet';
import type { HazardCategory, RepairStatus, SeverityLevel } from '../types';

export const CATEGORY_LABELS: Record<HazardCategory, string> = {
  POTHOLE: 'Pothole',
  SPEED_BREAKER: 'Speed Breaker',
  WATERLOGGING: 'Waterlogging',
  DAMAGED_ROAD: 'Damaged Road',
  BROKEN_SURFACE: 'Broken Surface',
};

export const SEVERITY_COLORS: Record<SeverityLevel, { hex: string; badge: string; label: string }> = {
  CRITICAL: {
    hex: '#ef4444',
    badge: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-300 dark:border-red-500/30',
    label: 'Critical Risk',
  },
  HIGH: {
    hex: '#ef4444',
    badge: 'bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-300 dark:border-red-500/30',
    label: 'High Risk',
  },
  MEDIUM: {
    hex: '#f97316',
    badge: 'bg-orange-100 dark:bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-300 dark:border-orange-500/30',
    label: 'Medium Risk',
  },
  LOW: {
    hex: '#eab308',
    badge: 'bg-amber-100 dark:bg-yellow-500/15 text-amber-800 dark:text-yellow-300 border-amber-300 dark:border-yellow-500/30',
    label: 'Caution',
  },
};

export const STATUS_LIFECYCLE: RepairStatus[] = [
  'NEW_REPORT',
  'AI_ANALYSED',
  'PENDING_VERIFICATION',
  'VERIFIED',
  'INSPECTION_ASSIGNED',
  'REPAIR_IN_PROGRESS',
  'REPAIR_EVIDENCE_SUBMITTED',
  'RESOLVED',
];

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

export function getMarkerColor(severity: SeverityLevel, repairStatus: RepairStatus): string {
  if (repairStatus === 'RESOLVED') return '#22c55e';
  if (repairStatus === 'REJECTED' || repairStatus === 'DUPLICATE') return '#64748b';
  return SEVERITY_COLORS[severity]?.hex || '#f97316';
}

function categoryGlyph(category: HazardCategory): string {
  switch (category) {
    case 'POTHOLE':
      return `<circle cx="12" cy="13" r="4.5" fill="none" stroke="white" stroke-width="2"/><path d="M6 15c2-4 10-4 12 0" stroke="white" stroke-width="1.8" fill="none"/>`;
    case 'SPEED_BREAKER':
      return `<path d="M4 16h3l2.5-5h5L17 16h3" stroke="white" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'WATERLOGGING':
      return `<path d="M5 13c1.5-1.5 3-1.5 4.5 0s3 1.5 4.5 0 3-1.5 4.5 0M5 16.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0" stroke="white" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
    case 'DAMAGED_ROAD':
      return `<path d="M12 5l2 5-3 3 2 6" stroke="white" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'BROKEN_SURFACE':
    default:
      return `<path d="M7 7l4 3-2 4 5 3M16 7l-2 4" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  }
}

export function createHazardDivIcon(category: HazardCategory, severity: SeverityLevel, repairStatus: RepairStatus) {
  const color = getMarkerColor(severity, repairStatus);
  const resolved = repairStatus === 'RESOLVED';
  const html = `
    <div style="
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      background: ${color};
      border: 2px solid #090c10;
      box-shadow: 0 3px 10px rgba(0,0,0,0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: ${resolved ? '0.78' : '1'};
    ">
      <svg width="18" height="18" viewBox="0 0 24 24">${
        resolved
          ? '<path d="M6 12.5l4 4 8-8" stroke="white" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
          : categoryGlyph(category)
      }</svg>
    </div>
  `;
  return L.divIcon({
    html,
    className: 'aegis-hazard-marker',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

export const userLocationIcon = L.divIcon({
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#3b82f6;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(59,130,246,0.28);"></div>`,
  className: 'aegis-user-marker',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

export const simulatedRiderIcon = L.divIcon({
  html: `<div style="width:22px;height:22px;border-radius:9999px;background:#f59e0b;border:3px solid #ffffff;box-shadow:0 0 0 8px rgba(245,158,11,0.35);"></div>`,
  className: 'aegis-rider-marker',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});
