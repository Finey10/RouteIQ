import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types';

const DEMO_ACCOUNTS: {
  role: UserRole;
  label: string;
  email: string;
  password: string;
  desc: string;
  redirect: string;
}[] = [
  {
    role: 'COMMUTER',
    label: 'Commuter Demo',
    email: 'commuter@routeiq.demo',
    password: 'RouteIQ@123',
    desc: 'Navigate routes, hear voice alerts, confirm hazards & submit reports.',
    redirect: '/map',
  },
  {
    role: 'VOLUNTEER',
    label: 'Volunteer Demo',
    email: 'volunteer@routeiq.demo',
    password: 'RouteIQ@123',
    desc: 'View assigned repairs, update field status & submit repair evidence.',
    redirect: '/volunteer',
  },
  {
    role: 'NGO_COORDINATOR',
    label: 'NGO Coordinator Demo',
    email: 'ngo@routeiq.demo',
    password: 'RouteIQ@123',
    desc: 'Verify incoming reports, assign volunteers & view city analytics.',
    redirect: '/ngo',
  },
  {
    role: 'ADMIN',
    label: 'Administrator Demo',
    email: 'admin@routeiq.demo',
    password: 'RouteIQ@123',
    desc: 'Manage user roles, ingest OSM tags & configure accident zones.',
    redirect: '/admin',
  },
];

export const AuthPage: React.FC = () => {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [role, setRole] = useState<UserRole>('COMMUTER');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user =
        mode === 'login'
          ? await login(email, password)
          : await register({ name, email, password, role, city });
      if (user.role === 'NGO_COORDINATOR') navigate('/ngo');
      else if (user.role === 'VOLUNTEER') navigate('/volunteer');
      else if (user.role === 'ADMIN') navigate('/admin');
      else navigate('/map');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(acc.email, acc.password);
      navigate(acc.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-10 grid lg:grid-cols-12 gap-8">
        {/* Login / Signup Card */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' ? 'Sign in to RouteIQ' : 'Create RouteIQ Account'}
            </h1>
            <div className="inline-flex rounded-lg bg-slate-50 dark:bg-[#0b1122] p-1 border border-slate-200 dark:border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`px-3 py-1 rounded-md font-medium ${
                  mode === 'login' ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`px-3 py-1 rounded-md font-medium ${
                  mode === 'signup' ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign Up
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Deborah Lalnuntluangi"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
              />
            </div>

            {mode === 'signup' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-pink-500"
                  >
                    <option value="COMMUTER">Commuter</option>
                    <option value="VOLUNTEER">Volunteer</option>
                    <option value="NGO_COORDINATOR">NGO Coordinator</option>
                  </select>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white font-semibold text-sm disabled:opacity-50 transition-colors"
            >
              {mode === 'login' ? (
                <>
                  <KeyRound className="w-4 h-4" />
                  Sign In
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  Create Account
                </>
              )}
            </button>
          </form>
        </div>

        {/* Hackathon 1-Click Demo Role Switcher */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold text-sm">
              <ShieldCheck className="w-4 h-4" />
              Hackathon Demo Mode — 1-Click Role Access
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              Use any seeded Bengaluru demo account below to test role-based dashboards and full
              end-to-end verification &amp; repair workflows immediately.
            </p>
            <div className="space-y-2.5 pt-1">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(acc)}
                  className="w-full text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] hover:border-pink-500/50 hover:bg-slate-800/70 transition-all flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-pink-600 dark:text-pink-400" />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{acc.label}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{acc.desc}</p>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">{acc.email}</div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-pink-600 dark:text-pink-400">Launch →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
};
