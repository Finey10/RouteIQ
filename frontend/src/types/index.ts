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
  exif_audit?: {
    has_exif: boolean;
    exif_lat?: number | null;
    exif_lng?: number | null;
    exif_timestamp?: string | null;
    gps_mismatch_m?: number | null;
    spoof_flags: string[];
  } | null;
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
  agent_summary?: AgentHazardSummary | null;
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
  route_badge?: 'OPTIMAL' | 'SAFEST' | 'FASTEST' | 'ALTERNATIVE';
  is_optimal?: boolean;
  is_safest?: boolean;
  is_fastest?: boolean;
  optimal_score?: number;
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
  recommended_route_index?: number;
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

export interface AgentActivityLog {
  id: number;
  run_id: number;
  hazard_id?: number | null;
  step_order: number;
  stage: string;
  stage_label: string;
  step_status: 'COMPLETED' | 'SKIPPED' | 'FLAGGED' | 'PENDING_HUMAN' | 'FAILED' | string;
  tool_name?: string | null;
  tool_input?: Record<string, unknown> | null;
  tool_output?: Record<string, unknown> | null;
  decision_reason: string;
  duration_ms: number;
  created_at: string;
}

export interface AgentRuleTrace {
  rule_id: string;
  matched?: boolean;
  outcome?: string;
  reason: string;
}

export interface AgentRecommendation {
  id: number;
  run_id: number;
  hazard_id: number;
  hazard_location?: string | null;
  hazard_area?: string | null;
  hazard_type?: HazardCategory | null;
  hazard_severity?: SeverityLevel | null;
  hazard_repair_status?: RepairStatus | null;
  hazard_risk_score?: number | null;
  recommendation_type: string;
  title: string;
  rationale: string;
  confidence: number;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | string;
  recommended_volunteer_id?: number | null;
  recommended_volunteer_name?: string | null;
  recommended_ngo_id?: number | null;
  recommended_ngo_name?: string | null;
  duplicate_of_hazard_id?: number | null;
  suggested_severity?: SeverityLevel | null;
  suggested_repair_status?: RepairStatus | null;
  prepared_payload?: Record<string, unknown> | null;
  rules_applied?: AgentRuleTrace[] | null;
  requires_human_approval: boolean;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'MODIFIED_APPROVED' | 'REJECTED' | 'SUPERSEDED' | string;
  decided_by?: number | null;
  decided_by_name?: string | null;
  decision_notes: string;
  decided_at?: string | null;
  is_overdue_flag: boolean;
  sla_hours?: number | null;
  age_hours?: number | null;
  created_at: string;
}

export interface AgentRun {
  id: number;
  hazard_id?: number | null;
  trigger_type: string;
  status: string;
  final_action_recommended?: string | null;
  decision_summary: string;
  rules_triggered?: AgentRuleTrace[] | null;
  context_snapshot?: Record<string, unknown> | null;
  started_at: string;
  completed_at?: string | null;
  activities: AgentActivityLog[];
  recommendations: AgentRecommendation[];
}

export interface AgentHazardSummary {
  latest_run_id: number;
  run_status: string;
  final_action_recommended?: string | null;
  decision_summary: string;
  pending_recommendation_id?: number | null;
  pending_recommendation_type?: string | null;
  recommended_volunteer_name?: string | null;
  is_overdue_flag: boolean;
  stages: AgentActivityLog[];
}

export interface AgentHazardDetail {
  hazard_id: number;
  latest_run?: AgentRun | null;
  runs: AgentRun[];
  pending_recommendation?: AgentRecommendation | null;
  recommendation_history: AgentRecommendation[];
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface OverdueHazard {
  hazard_id: number;
  location_name: string;
  area_name: string;
  hazard_type: HazardCategory;
  severity: SeverityLevel;
  repair_status: RepairStatus;
  age_hours: number;
  sla_hours: number;
  hours_overdue: number;
  overdue_category: string;
  recommendation_id?: number | null;
}

export interface AgentOverview {
  total_runs: number;
  total_tool_calls: number;
  pending_approvals_count: number;
  overdue_count: number;
  duplicate_alerts_count: number;
  approved_actions_count: number;
  rejected_actions_count: number;
  pending_recommendations: AgentRecommendation[];
  overdue_hazards: OverdueHazard[];
  recent_runs: AgentRun[];
  recent_activities: AgentActivityLog[];
  registered_tools: AgentToolDefinition[];
}

export type PartnerOrgType = 'NGO' | 'CORPORATE_CSR' | 'CIVIC_AGENCY';

export interface PartnerOrganization {
  id: number;
  name: string;
  org_type: PartnerOrgType;
  focus_area: string;
  city: string;
  integration_protocol: 'OPEN311_WEBHOOK' | 'WEBHOOK_JSON' | 'CSR_SPONSOR_PORTAL' | string;
  webhook_url?: string | null;
  open311_service_code: string;
  contact_email?: string | null;
  notes: string;
  is_template: boolean;
  is_active: boolean;
  created_at: string;
}

export interface PartnerDispatch {
  id: number;
  partner_id: number;
  partner_name: string;
  partner_type: PartnerOrgType;
  hazard_id: number;
  hazard_location: string;
  hazard_area: string;
  external_ticket_ref: string;
  delivery_status: string;
  http_status?: number | null;
  notes: string;
  created_at: string;
}

export interface NGONotification {
  id: number;
  hazard_id?: number | null;
  actor_user_id?: number | null;
  actor_name: string;
  actor_role: string;
  event_type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface NGONotificationFeed {
  unread_count: number;
  notifications: NGONotification[];
}
