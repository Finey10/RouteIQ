import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Camera,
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

export const Layout: React.FC<{ children: React.ReactNode; fullHeight?: boolean }> = ({
  children,
  fullHeight = false,
}) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/map', label: 'Commuter Map', icon: MapIcon, show: true },
    { to: '/report', label: 'Report Hazard', icon: AlertTriangle, show: true },
    { to: '/ai-detect', label: 'AI Detection', icon: Camera, show: true },
    {
      to: '/volunteer',
      label: 'Volunteer',
      icon: Wrench,
      show: !user || ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/ngo',
      label: 'NGO Ops',
      icon: Users,
      show: !user || ['NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/agent',
      label: 'Agent AI',
      icon: Bot,
      show: !user || ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role),
    },
    {
      to: '/admin',
      label: 'Admin',
      icon: ShieldCheck,
      show: user?.role === 'ADMIN',
    },
    { to: '/settings', label: 'Settings', icon: Settings, show: true },
  ];

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  const mobileTabs = [
    { to: '/map', label: 'Map', icon: MapIcon },
    { to: '/report', label: 'Report', icon: AlertTriangle },
    { to: '/ai-detect', label: 'AI Scan', icon: Camera },
    user?.role === 'NGO_COORDINATOR' || user?.role === 'ADMIN'
      ? { to: '/ngo', label: 'NGO Ops', icon: Users }
      : { to: '/agent', label: 'Agent AI', icon: Bot },
    user
      ? { to: '/settings', label: 'Settings', icon: Settings }
      : { to: '/auth', label: 'Sign In', icon: LogIn },
  ];

  return (
    <div
      className={`${
        fullHeight ? 'h-[100dvh] flex flex-col overflow-hidden' : 'min-h-[100dvh] flex flex-col'
      } bg-[#090c10] text-slate-100`}
    >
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
                  Demo Mode
                </span>
              </div>
              <p className="text-[10px] text-slate-400 leading-none hidden sm:block">
                Know the road before you ride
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
                Sign out
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in / Demo Roles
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

      <main
        className={
          fullHeight ? 'flex-1 min-h-0 overflow-hidden' : 'flex-1 pb-20 lg:pb-0'
        }
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className={`lg:hidden ${
          fullHeight ? 'shrink-0' : 'fixed bottom-0 inset-x-0'
        } z-50 border-t border-slate-800 bg-[#0d1117]/95 backdrop-blur pb-safe`}
      >
        <div className="grid grid-cols-5 h-16">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="leading-none">{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
