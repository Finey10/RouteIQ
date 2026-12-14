import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Bot,
  Camera,
  CheckCheck,
  Languages,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Moon,
  Navigation,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../api/client';
import type { NGONotification } from '../types';
import { LANGUAGE_OPTIONS, type LanguageCode } from '../i18n/translations';

export const Layout: React.FC<{ children: React.ReactNode; fullHeight?: boolean }> = ({
  children,
  fullHeight = false,
}) => {
  const { user, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { mode, resolvedTheme, toggleDayNight } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NGONotification[]>([]);

  const isNGOStaff = Boolean(user && ['NGO_COORDINATOR', 'ADMIN'].includes(user.role));

  const fetchNotifications = useCallback(async () => {
    if (!isNGOStaff) {
      setUnreadCount(0);
      setNotifications([]);
      return;
    }
    try {
      const feed = await api.getNGONotifications(false, 12);
      setUnreadCount(feed.unread_count);
      setNotifications(feed.notifications);
    } catch {
      // ignore background poll failures
    }
  }, [isNGOStaff]);

  useEffect(() => {
    fetchNotifications();
    if (!isNGOStaff) return;
    const timer = window.setInterval(fetchNotifications, 10000);
    return () => window.clearInterval(timer);
  }, [fetchNotifications, isNGOStaff, location.pathname]);

  const handleMarkOneRead = async (n: NGONotification) => {
    try {
      if (!n.is_read) {
        await api.markNGONotificationRead(n.id);
        await fetchNotifications();
      }
    } catch {
      // ignore
    }
    setNotifOpen(false);
    navigate(n.hazard_id ? `/hazards/${n.hazard_id}` : '/ngo');
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNGONotificationsRead();
      await fetchNotifications();
    } catch {
      // ignore
    }
  };

  const navItems = [
    { to: '/', label: 'HOME', icon: Navigation, show: true },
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
    path === '/'
      ? location.pathname === '/'
      : location.pathname === path || location.pathname.startsWith(`${path}/`);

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

  const isNight = resolvedTheme === 'night';

  return (
    <div
      className={`${
        fullHeight ? 'h-[100dvh] flex flex-col overflow-hidden' : 'min-h-[100dvh] flex flex-col'
      } bg-[#f4f6fb] dark:bg-[#0a0f1e] text-slate-900 dark:text-slate-100 transition-colors`}
    >
      {/* Floating Pill Header */}
      <header className="shrink-0 z-50 px-3 sm:px-6 pt-3 pb-2">
        <div className="sakura-pill-nav max-w-6xl mx-auto rounded-full px-4 sm:px-5 py-2 flex items-center justify-between gap-2 sm:gap-3">
          <Link to="/" className="flex items-center gap-2 shrink-0 group">
            <span className="w-7 h-7 rounded-full bg-gradient-to-br from-pink-500 to-rose-600 flex items-center justify-center text-white shadow-sm shadow-pink-500/40">
              <Navigation className="w-3.5 h-3.5" />
            </span>
            <span className="font-extrabold tracking-tight text-slate-900 text-sm sm:text-base">
              AEG<span className="text-pink-600">IS</span>
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 xl:gap-1.5">
            {navItems
              .filter((item) => item.show)
              .map((item) => {
                const active = isActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wider transition-all ${
                      active
                        ? 'text-pink-700 bg-white shadow-sm'
                        : 'text-slate-700 hover:text-pink-700 hover:bg-white/60'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Top-Right Language Switcher */}
            <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/85 hover:bg-white text-slate-800 border border-pink-300/60 shadow-sm transition-colors">
              <Languages className="w-3.5 h-3.5 text-pink-600 shrink-0" />
              <select
                aria-label={t.nav.languageLabel}
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="bg-transparent text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code} className="bg-white text-slate-900">
                    {opt.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {/* 1-Tap Day / Night Toggle for Commuters */}
            <button
              type="button"
              onClick={toggleDayNight}
              title={`Theme: ${resolvedTheme.toUpperCase()} (${mode}). Click to switch to ${
                isNight ? 'Daylight' : 'Night'
              } mode.`}
              aria-label={`Switch to ${isNight ? 'Day' : 'Night'} theme`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-white/85 hover:bg-white text-slate-800 border border-pink-300/60 shadow-sm transition-colors"
            >
              {isNight ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Day</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Night</span>
                </>
              )}
            </button>

            {isNGOStaff && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="NGO Notifications"
                  title="Volunteer & Hazard Notifications"
                  className="relative inline-flex items-center justify-center p-1.5 rounded-full bg-white/85 hover:bg-white text-slate-800 border border-pink-300/60 shadow-sm transition-colors"
                >
                  <Bell className="w-3.5 h-3.5 text-pink-600" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121a2f] shadow-2xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        NGO Inbox ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-pink-600 dark:text-pink-400 hover:underline"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          No volunteer or hazard alerts yet.
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleMarkOneRead(n)}
                            className={`w-full text-left px-3.5 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-white/5 ${
                              n.is_read
                                ? 'opacity-70'
                                : 'bg-pink-50/70 dark:bg-pink-500/10'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                {n.title}
                              </span>
                              {!n.is_read && (
                                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                              {n.message}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-1">
                              {n.actor_name} • {new Date(n.created_at).toLocaleTimeString()}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1122] text-center">
                      <Link
                        to="/ngo"
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] font-semibold text-pink-600 dark:text-pink-400 hover:underline"
                      >
                        Open NGO Coordination Queue →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-800 px-2.5 py-1 rounded-full bg-white/75">
                  {user.name} · <span className="text-pink-700">{user.role.replace('_', ' ')}</span>
                </span>
                <button
                  onClick={() => {
                    logout();
                    navigate('/auth');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white shadow-md shadow-pink-500/25 transition-all"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.nav.signOut}
                </button>
              </div>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-bold bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white shadow-md shadow-pink-500/25 transition-all"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.nav.signInDemo}</span>
                <span className="sm:hidden">Sign In</span>
              </Link>
            )}

            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-full bg-white/80 text-slate-800 hover:bg-white transition-colors"
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="lg:hidden mx-3 mb-2 rounded-2xl border border-slate-200 dark:border-pink-500/25 bg-white/95 dark:bg-[#121a2f]/95 backdrop-blur px-4 py-3 space-y-1 z-40 shadow-xl">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium ${
                    isActive(item.to)
                      ? 'bg-pink-50 dark:bg-pink-500/20 text-pink-700 dark:text-pink-200 border border-pink-200 dark:border-pink-500/30'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4 text-pink-600 dark:text-pink-400" />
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
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <ShieldAlert className="w-4 h-4" />
              {t.nav.signOut} ({user.role})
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
        } z-50 border-t border-slate-200 dark:border-pink-500/20 bg-white/95 dark:bg-[#0b1122]/95 backdrop-blur pb-safe`}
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
                  active
                    ? 'text-pink-600 dark:text-pink-400'
                    : 'text-slate-600 dark:text-slate-400 hover:text-pink-600 dark:hover:text-pink-200'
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
