import type {
  AIDetectionResponse,
  AccidentZone,
  HazardCategory,
  HazardReport,
  NGOAnalytics,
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
  return localStorage.getItem('routeiq_token');
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem('routeiq_token', token);
  } else {
    localStorage.removeItem('routeiq_token');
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
    request<{ yolo_loaded: boolean; model_status: string; note: string }>('/ai/status'),

  detectHazardImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<AIDetectionResponse>('/ai/detect', {
      method: 'POST',
      body: form,
    });
  },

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
};
