export type UserRole = 'COMMUTER' | 'VOLUNTEER' | 'NGO_COORDINATOR' | 'ADMIN';

export type HazardCategory =
  | 'POTHOLE'
  | 'SPEED_BREAKER'
  | 'WATERLOGGING'
  | 'DAMAGED_ROAD'
  | 'BROKEN_SURFACE';

export type SeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type RepairStatus =
  | 'NEW_REPORT'
  | 'AI_ANALYSED'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'INSPECTION_ASSIGNED'
  | 'REPAIR_IN_PROGRESS'
  | 'REPAIR_EVIDENCE_SUBMITTED'
  | 'RESOLVED'
  | 'REJECTED'
  | 'DUPLICATE';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  city: string;
  is_active: boolean;
  voice_alerts_enabled: boolean;
  created_at: string;
}

export interface RiskBreakdown {
  score: number;
  level: string;
  severity_points: number;
  frequency_points: number;
  verification_points: number;
  recency_multiplier: number;
  exposure_bonus: number;
  reasons: string[];
  disclaimer: string;
}

export interface VolunteerAssignment {
  id: number;
  hazard_id: number;
  volunteer_id: number;
  volunteer_name?: string | null;
  assigned_by?: number | null;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';
  inspection_notes: string;
  assigned_at: string;
  completed_at?: string | null;
}

export interface RepairEvidence {
  id: number;
  hazard_id: number;
  submitted_by?: number | null;
  image_url?: string | null;
  notes: string;
  submitted_at: string;
}

export interface DetectionBox {
  label: string;
  confidence: number;
  bbox: number[];
  normalized_bbox: number[];
}

export interface AIDetectionResponse {
  model_status: 'YOLO_LIVE' | 'FALLBACK_SIMULATED';
  is_simulated: boolean;
  disclaimer: string;
  suggested_category: HazardCategory;
  suggested_severity: SeverityLevel;
  confidence_score: number;
  detections: DetectionBox[];
  image_width: number;
  image_height: number;
  processing_ms: number;
  opencv_metrics: Record<string, number>;
}

export interface HazardReport {
  id: number;
  reporter_id?: number | null;
  reporter_name?: string | null;
  hazard_type: HazardCategory;
  latitude: number;
  longitude: number;
  location_name: string;
  area_name: string;
  description: string;
  notes: string;
  severity: SeverityLevel;
  confidence_score?: number | null;
  ai_is_simulated: boolean;
  ai_detections?: DetectionBox[] | null;
  verification_status: string;
  repair_status: RepairStatus;
  image_url?: string | null;
  data_source: 'USER_REPORT' | 'OSM_IMPORT' | 'DEMO_SAMPLE';
  osm_id?: string | null;
  is_demo: boolean;
  road_exposure_weight: number;
  report_count: number;
  risk_score: number;
  risk_breakdown?: RiskBreakdown | null;
  created_at: string;
  updated_at: string;
  assignments: VolunteerAssignment[];
  repair_evidence: RepairEvidence[];
}

export interface RoadSegment {
  id: number;
  name: string;
  area_name: string;
  geometry: [number, number][];
  risk_score: number;
  hazard_count: number;
  risk_factors?: {
    risk_score: number;
    hazard_count: number;
    status_label: string;
    reasons: string[];
  } | null;
  exposure_level: string;
  is_demo: boolean;
  updated_at: string;
}

export interface AccidentZone {
  id: number;
  name: string;
  area_name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  risk_level: SeverityLevel;
  historical_summary: string;
  incident_count_recorded: number;
  data_source: string;
  is_demo: boolean;
  last_updated: string;
}

export interface RouteHazardSummary {
  id: number;
  hazard_type: HazardCategory;
  severity: SeverityLevel;
  latitude: number;
  longitude: number;
  location_name: string;
  risk_score: number;
  distance_from_route_m: number;
  distance_along_route_m: number;
  voice_prompt: string;
  is_demo: boolean;
}

export interface RouteAlternative {
  route_index: number;
  label: string;
  provider: string;
  is_fallback: boolean;
  distance_meters: number;
  duration_seconds: number;
  geometry: [number, number][];
  hazard_count: number;
  high_risk_count: number;
  route_risk_score: number;
  hazards_on_route: RouteHazardSummary[];
  accident_zones_near_route: number;
  comparison_note: string;
}

export interface RouteComparisonResponse {
  source_label: string;
  dest_label: string;
  provider_note: string;
  routes: RouteAlternative[];
}

export interface RoutePreset {
  label: string;
  lat: number;
  lng: number;
}

export interface NGOAnalytics {
  total_reports: number;
  verified_hazards: number;
  pending_verification: number;
  active_hotspots: number;
  hazards_resolved: number;
  in_progress_repairs: number;
  reports_by_category: { name: string; count: number }[];
  reports_by_severity: { name: string; count: number }[];
  reports_by_area: { name: string; count: number }[];
  reports_by_status: { name: string; count: number }[];
}

export interface VolunteerTaskItem {
  assignment: VolunteerAssignment;
  hazard: {
    id: number;
    hazard_type: HazardCategory;
    location_name: string;
    area_name: string;
    latitude: number;
    longitude: number;
    severity: SeverityLevel;
    repair_status: RepairStatus;
    risk_score: number;
    description: string;
    image_url?: string | null;
    is_demo: boolean;
  } | null;
}
