import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { CommuterMapPage } from './pages/CommuterMapPage';
import { LandingPage } from './pages/LandingPage';

const AIDetectionPage = lazy(() =>
  import('./pages/AIDetectionPage').then((m) => ({ default: m.AIDetectionPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AgentConsolePage = lazy(() =>
  import('./pages/AgentConsolePage').then((m) => ({ default: m.AgentConsolePage }))
);
const HazardDetailPage = lazy(() =>
  import('./pages/HazardDetailPage').then((m) => ({ default: m.HazardDetailPage }))
);
const NGODashboardPage = lazy(() =>
  import('./pages/NGODashboardPage').then((m) => ({ default: m.NGODashboardPage }))
);
const ReportHazardPage = lazy(() =>
  import('./pages/ReportHazardPage').then((m) => ({ default: m.ReportHazardPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const VolunteerDashboardPage = lazy(() =>
  import('./pages/VolunteerDashboardPage').then((m) => ({ default: m.VolunteerDashboardPage }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#090c10] text-slate-400 flex items-center justify-center text-sm">
    Loading RouteIQ view...
  </div>
);

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/map" element={<CommuterMapPage />} />
            <Route path="/report" element={<ReportHazardPage />} />
            <Route path="/ai-detect" element={<AIDetectionPage />} />
            <Route path="/hazards/:id" element={<HazardDetailPage />} />
            <Route path="/volunteer" element={<VolunteerDashboardPage />} />
            <Route path="/ngo" element={<NGODashboardPage />} />
            <Route path="/agent" element={<AgentConsolePage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
