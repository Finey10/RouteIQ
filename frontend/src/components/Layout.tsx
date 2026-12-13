import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Camera,
  Languages,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Navigation,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_OPTIONS, type LanguageCode } from '../i18n/translations';

export const Layout: React.FC<{ children: React.ReactNode; fullHeight?: boolean }> = ({
  children,
  fullHeight = false,
}) => {
  const { user, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/map', label: t.nav.commuterMap, icon: MapIcon, show: true },
    { to: '/report', label: t.nav.reportHazard, icon: AlertTriangle, show: true },
    { to: '/ai-detect', label: t.nav.aiDetection, icon: Camera, show: true },
    {
      to: '/volunteer',
      label: t.nav.volunteer,
      icon: Wrench,
      show: !user || ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/ngo',
      label: t.nav.ngoOps,
      icon: Users,
      show: !user || ['NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/agent',
      label: t.nav.agentAi,
      icon: Bot,
      show: !user || ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/admin',
      label: t.nav.admin,
      icon: ShieldCheck,
      show: user?.role === 'ADMIN',
    },
    { to: '/settings', label: t.nav.settings, icon: Settings, show: true },
  ];

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <div className={`${fullHeight ? 'h-screen flex flex-col overflow-hidden' : 'min-h-screen flex flex-col'} bg-[#090c10] text-slate-100`}>
      <header className="h-14 shrink-0 border-b border-slate-800/90 bg-[#0d1117]/95 backdrop-blur px-4 flex items-center justify-between z-50">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-base">RouteIQ</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  {t.nav.demoMode}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-none hidden sm:block">
                {t.nav.tagline}
              </p>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {navItems
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                const active = isActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-slate-800 text-white border border-slate-700'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </Link>
                );
              })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#131922] border border-slate-700/80">
            <Languages className="w-3.5 h-3.5 text-sky-400" />
            <select
              aria-label={t.nav.languageLabel}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} className="bg-[#0d1117] text-slate-100">
                  {opt.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          {user ? (
            <div className="hidden sm:flex items-center gap-2.5">
              <div className="text-right">
                <div className="text-xs font-medium text-slate-200 leading-tight">{user.name}</div>
                <div className="text-[10px] font-semibold text-sky-400 uppercase tracking-wide">
                  {user.role.replace('_', ' ')}
                </div>
              </div>
              <button
                onClick={() => {
                  logout();
                  navigate('/auth');
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t.nav.signOut}
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              {t.nav.signInDemo}
            </Link>
          )}

          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="lg:hidden border-b border-slate-800 bg-[#0d1117] px-4 py-3 space-y-1 z-40">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium ${
                    isActive(item.to)
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          {user && (
            <button
              onClick={() => {
                logout();
                setMobileOpen(false);
                navigate('/auth');
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-red-400 hover:bg-slate-800/60"
            >
              <ShieldAlert className="w-4 h-4" />
              Sign out ({user.role})
            </button>
          )}
        </div>
      )}

      <main className={fullHeight ? 'flex-1 min-h-0 overflow-hidden' : 'flex-1'}>{children}</main>
    </div>
  );
};
