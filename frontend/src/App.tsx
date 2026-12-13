import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { AIDetectionPage } from './pages/AIDetectionPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AgentConsolePage } from './pages/AgentConsolePage';
import { AuthPage } from './pages/AuthPage';
import { CommuterMapPage } from './pages/CommuterMapPage';
import { HazardDetailPage } from './pages/HazardDetailPage';
import { LandingPage } from './pages/LandingPage';
import { NGODashboardPage } from './pages/NGODashboardPage';
import { ReportHazardPage } from './pages/ReportHazardPage';
import { SettingsPage } from './pages/SettingsPage';
import { VolunteerDashboardPage } from './pages/VolunteerDashboardPage';

export const App: React.FC = () => {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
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
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
};

export default App;
