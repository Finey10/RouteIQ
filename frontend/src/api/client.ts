import type {
  AIDetectionResponse,
  AccidentZone,
  AgentActivityLog,
  AgentHazardDetail,
  AgentOverview,
  AgentRecommendation,
  AgentRun,
  AgentToolDefinition,
  HazardCategory,
  HazardReport,
  NGOAnalytics,
  NGONotification,
  NGONotificationFeed,
  PartnerDispatch,
  PartnerOrganization,
  PartnerOrgType,
  RepairStatus,
  RoadSegment,
  RouteComparisonResponse,
  RoutePreset,
  SeverityLevel,
  User,
  UserRole,
  VolunteerTaskItem,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export function getStoredToken(): string | null {
  return localStorage.getItem('aegis_token');
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem('aegis_token', token);
  } else {
    localStorage.removeItem('aegis_token');
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      if (typeof errData.detail === 'string') {
        message = errData.detail;
      } else if (Array.isArray(errData.detail)) {
        message = errData.detail.map((d: { msg?: string }) => d.msg).join(', ');
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    city: string;
  }) =>
    request<{ access_token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<User>('/auth/me'),

  updatePreferences: (payload: { name?: string; city?: string; voice_alerts_enabled?: boolean }) =>
    request<User>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Hazards & Segments
  listHazards: (params?: { category?: string; severity?: string; include_resolved?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.severity) q.set('severity', params.severity);
    if (params?.include_resolved !== undefined) {
      q.set('include_resolved', String(params.include_resolved));
    }
    const qs = q.toString();
    return request<HazardReport[]>(`/hazards${qs ? `?${qs}` : ''}`);
  },

  getHazard: (id: number) => request<HazardReport>(`/hazards/${id}`),

  listRoadSegments: () => request<RoadSegment[]>('/hazards/segments'),

  uploadHazardImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ image_url: string }>('/hazards/upload-image', {
      method: 'POST',
      body: form,
    });
  },

  createHazard: (payload: {
    hazard_type: HazardCategory;
    latitude: number;
    longitude: number;
    location_name: string;
    area_name: string;
    description: string;
    notes: string;
    severity: SeverityLevel;
    confidence_score?: number;
    ai_is_simulated?: boolean;
    ai_detections?: unknown[];
    image_url?: string | null;
  }) =>
    request<HazardReport>('/hazards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmHazard: (id: number) =>
    request<HazardReport>(`/hazards/${id}/confirm`, { method: 'POST' }),

  verifyHazard: (id: number, action: 'APPROVE' | 'REJECT' | 'DUPLICATE', notes?: string) =>
    request<HazardReport>(`/hazards/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ action, notes: notes || '' }),
    }),

  transitionHazard: (id: number, target_status: RepairStatus, notes?: string) =>
    request<HazardReport>(`/hazards/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ target_status, notes: notes || '' }),
    }),

  assignVolunteer: (id: number, volunteer_id: number, inspection_notes: string) =>
    request<HazardReport>(`/hazards/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ volunteer_id, inspection_notes }),
    }),

  submitRepairEvidence: (
    id: number,
    payload: { notes: string; image_url?: string | null; mark_resolved?: boolean }
  ) =>
    request<HazardReport>(`/hazards/${id}/evidence`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // AI Detection
  getAIStatus: () =>
    request<{
      yolo_loaded: boolean;
      model_status: string;
      note: string;
      yolo_model_url_configured?: boolean;
      deployment_note?: string;
    }>('/ai/status'),

  detectHazardImage: (file: File, coords?: { latitude: number; longitude: number }) => {
    const form = new FormData();
    form.append('file', file);
    if (coords) {
      form.append('latitude', String(coords.latitude));
      form.append('longitude', String(coords.longitude));
    }
    return request<AIDetectionResponse>('/ai/detect', {
      method: 'POST',
      body: form,
    });
  },

  // Integrations & Anti-Spoof
  checkRoadSnap: (lat: number, lng: number) =>
    request<{
      checked: boolean;
      on_road: boolean;
      snap_distance_m: number | null;
      road_name: string | null;
    }>(`/integrations/road-snap?lat=${lat}&lng=${lng}`),

  testWebhookReport: (payload: {
    channel: 'TELEGRAM' | 'WHATSAPP' | 'DASHCAM';
    sender_handle: string;
    hazard_type: HazardCategory;
    latitude: number;
    longitude: number;
    location_name: string;
    area_name: string;
    message_text: string;
    severity: SeverityLevel;
  }) =>
    request<{
      status: string;
      channel: string;
      hazard_id: number;
      risk_score: number;
      agent_run_id: number;
      agent_recommendation: string | null;
    }>('/integrations/webhook/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Routing
  getRoutePresets: () => request<{ city: string; waypoints: RoutePreset[] }>('/routes/presets'),

  calculateRoutes: (payload: {
    source_lat: number;
    source_lng: number;
    dest_lat: number;
    dest_lng: number;
    source_label: string;
    dest_label: string;
  }) =>
    request<RouteComparisonResponse>('/routes/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Accident Zones
  listAccidentZones: () => request<AccidentZone[]>('/accident-zones'),

  createAccidentZone: (payload: {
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
  }) =>
    request<AccidentZone>('/accident-zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // NGO & Volunteer
  listVolunteers: () => request<User[]>('/ngo/volunteers'),
  getMyTasks: () => request<VolunteerTaskItem[]>('/ngo/my-tasks'),
  getNGOAnalytics: () => request<NGOAnalytics>('/ngo/analytics'),
  listPartners: () => request<PartnerOrganization[]>('/ngo/partners'),
  createPartner: (payload: {
    name: string;
    org_type: PartnerOrgType;
    focus_area: string;
    city: string;
    integration_protocol: 'OPEN311_WEBHOOK' | 'WEBHOOK_JSON' | 'CSR_SPONSOR_PORTAL';
    webhook_url?: string | null;
    open311_service_code?: string;
    contact_email?: string | null;
    notes?: string;
  }) =>
    request<PartnerOrganization>('/ngo/partners', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePartner: (
    partnerId: number,
    payload: { webhook_url?: string | null; is_active?: boolean; notes?: string }
  ) =>
    request<PartnerOrganization>(`/ngo/partners/${partnerId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deletePartner: (partnerId: number) =>
    request<{ deleted: boolean; partner_id: number }>(`/ngo/partners/${partnerId}`, {
      method: 'DELETE',
    }),
  listPartnerDispatches: (limit = 25) =>
    request<PartnerDispatch[]>(`/ngo/partners/dispatches?limit=${limit}`),
  dispatchToPartner: (payload: { partner_id: number; hazard_id: number; notes?: string }) =>
    request<PartnerDispatch>('/ngo/partners/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getNGONotifications: (unreadOnly = false, limit = 25) =>
    request<NGONotificationFeed>(
      `/ngo/notifications?unread_only=${unreadOnly}&limit=${limit}`
    ),
  markNGONotificationRead: (notificationId: number) =>
    request<NGONotification>(`/ngo/notifications/${notificationId}/read`, { method: 'POST' }),
  markAllNGONotificationsRead: () =>
    request<{ marked_read: number }>('/ngo/notifications/read-all', { method: 'POST' }),

  // OSM
  getOSMInfo: () =>
    request<{ attribution: string; coverage_note: string; supported_tags: string[] }>('/osm/info'),

  ingestOSM: () =>
    request<{
      live_overpass: boolean;
      message: string;
      inserted: number;
      skipped_existing: number;
    }>('/osm/ingest', { method: 'POST' }),

  // Admin
  listUsers: () => request<User[]>('/admin/users'),
  updateUserRole: (userId: number, role: UserRole, is_active?: boolean) =>
    request<User>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role, is_active }),
    }),
  getSystemStatus: () =>
    request<{
      environment: string;
      demo_mode: boolean;
      database_dialect: string;
      ai_service: { yolo_loaded: boolean; model_status: string; note: string };
      counts: { users: number; hazards: number; accident_zones: number };
    }>('/admin/system-status'),

  clearDemoData: () =>
    request<{
      deleted_demo_hazards: number;
      deleted_demo_segments: number;
      deleted_demo_zones: number;
    }>('/admin/clear-demo', { method: 'POST' }),

  importDataset: (payload: {
    file: File;
    target_type: 'HAZARDS' | 'ACCIDENT_ZONES';
    data_source_label: string;
    clear_demo: boolean;
  }) => {
    const form = new FormData();
    form.append('file', payload.file);
    form.append('target_type', payload.target_type);
    form.append('data_source_label', payload.data_source_label);
    form.append('clear_demo', String(payload.clear_demo));
    return request<{
      target_type: string;
      filename: string;
      data_source_label: string;
      parsed_records: number;
      inserted: number;
      skipped_duplicates: number;
      skipped_invalid_rows: number;
      cleared_demo?: {
        deleted_demo_hazards: number;
        deleted_demo_segments: number;
        deleted_demo_zones: number;
      } | null;
    }>('/admin/import-dataset', {
      method: 'POST',
      body: form,
    });
  },

  downloadExportedDataset: async (format: 'csv' | 'geojson', includeDemo = true) => {
    const token = getStoredToken();
    const res = await fetch(
      `${API_BASE}/admin/export-dataset?format=${format}&include_demo=${includeDemo}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aegis_road_hazards.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  simulatePartnerResolvedCallback: (payload: {
    hazard_id: number;
    partner_name: string;
    external_ticket_ref?: string;
    repair_notes?: string;
    after_image_url?: string | null;
  }) =>
    request<{
      status: string;
      hazard_id: number;
      repair_status: string;
      agent_run_id: number;
    }>('/integrations/webhook/partner-resolved', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminResolveHazard: (hazardId: number, notes?: string) =>
    request<{
      hazard_id: number;
      repair_status: string;
      risk_score: number;
      map_warning_removed: boolean;
    }>(`/admin/hazards/${hazardId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({
        notes:
          notes ||
          'Admin confirmed road repair completed — hazard warning cleared from active commuter map.',
      }),
    }),

  // Hazard Intelligence Agent
  getAgentTools: () => request<AgentToolDefinition[]>('/agent/tools'),

  getAgentOverview: () => request<AgentOverview>('/agent/overview'),

  getHazardAgentTrace: (hazardId: number) =>
    request<AgentHazardDetail>(`/agent/hazards/${hazardId}`),

  runHazardAgentTriage: (
    hazardId: number,
    options?: { force_vision?: boolean; include_live_osm?: boolean }
  ) =>
    request<AgentRun>(`/agent/hazards/${hazardId}/triage`, {
      method: 'POST',
      body: JSON.stringify(options || { force_vision: false, include_live_osm: false }),
    }),

  runAgentOverdueMonitor: () =>
    request<{
      run_id: number;
      scanned_count: number;
      overdue_count: number;
      overdue_cases: Record<string, unknown>[];
      flagged_recommendation_ids: number[];
    }>('/agent/monitor', { method: 'POST' }),

  listAgentRecommendations: (params?: { status?: string; only_overdue?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.only_overdue) q.set('only_overdue', 'true');
    const qs = q.toString();
    return request<AgentRecommendation[]>(`/agent/recommendations${qs ? `?${qs}` : ''}`);
  },

  decideAgentRecommendation: (
    recId: number,
    payload: {
      decision: 'APPROVE' | 'MODIFY_AND_APPROVE' | 'REJECT';
      volunteer_id?: number;
      severity?: SeverityLevel;
      notes?: string;
    }
  ) =>
    request<AgentRecommendation>(`/agent/recommendations/${recId}/decide`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAgentActivityLogs: (params?: { hazard_id?: number; stage?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.hazard_id !== undefined) q.set('hazard_id', String(params.hazard_id));
    if (params?.stage) q.set('stage', params.stage);
    if (params?.limit !== undefined) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request<AgentActivityLog[]>(`/agent/activity-logs${qs ? `?${qs}` : ''}`);
  },
};
