import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, Languages, Settings as SettingsIcon, Volume2 } from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_OPTIONS, type LanguageCode } from '../i18n/translations';
import { voiceAlerts } from '../utils/voice';

export const SettingsPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const [name, setName] = useState(user?.name || '');
  const [city, setCity] = useState(user?.city || 'Bengaluru');
  const [voiceEnabled, setVoiceEnabled] = useState(
    user ? user.voice_alerts_enabled : voiceAlerts.isEnabled()
  );
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    voiceAlerts.setEnabled(voiceEnabled);
    if (!user) {
      setSavedMsg(t.settings.savedLocal);
      return;
    }
    try {
      await api.updatePreferences({
        name,
        city,
        voice_alerts_enabled: voiceEnabled,
      });
      await refreshUser();
      setSavedMsg(t.settings.savedServer);
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-sky-400" />
          {t.settings.pageTitle}
        </h1>

        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-800 bg-[#131922] p-6 space-y-4"
        >
          {user ? (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0d1117] border border-slate-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Primary City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0d1117] border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>
              <div className="text-xs text-slate-400">
                Signed in as <span className="text-white font-medium">{user.email}</span> (Role:{' '}
                <span className="text-sky-400 font-semibold">{user.role}</span>)
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-400 flex items-center justify-between">
              <span>Sign in to persist your profile and alert preferences across devices.</span>
              <Link to="/auth" className="text-sky-400 font-semibold underline">
                Sign In
              </Link>
            </div>
          )}

          <div className="border-t border-slate-800 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label className="text-sm font-medium text-slate-200 flex items-center gap-2">
                  <Languages className="w-4 h-4 text-sky-400" />
                  {t.settings.languageLabel}
                </label>
                <p className="text-xs text-slate-400 mt-0.5">{t.settings.languageHelp}</p>
              </div>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="px-3 py-2 rounded-xl bg-[#0d1117] border border-slate-700 text-sm text-white"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel} ({opt.label})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="rounded border-slate-700"
              />
              {t.settings.enableVoice}
            </label>

            <button
              type="button"
              onClick={() => {
                voiceAlerts.setEnabled(true);
                voiceAlerts.speakRaw(t.voice.sampleAlert);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
            >
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              {t.settings.testVoice}
            </button>
          </div>

          {savedMsg && <div className="text-xs text-emerald-400">{savedMsg}</div>}

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold"
          >
            {t.settings.savePreferences}
          </button>
        </form>

        <div className="rounded-2xl border border-slate-800 bg-[#131922] p-5 space-y-2.5 text-xs text-slate-400">
          <div className="font-semibold text-white flex items-center gap-1.5">
            <Info className="w-4 h-4 text-sky-400" />
            Data Transparency &amp; Limitations
          </div>
          <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
            <li>
              <strong>Routing &amp; Map Data:</strong> Powered by OpenStreetMap and OSRM. Speed
              breakers and road surfaces imported from OSM are incomplete and depend on public tags.
            </li>
            <li>
              <strong>Road Risk Score (0–100):</strong> Reflects reported hazard severity,
              confirmations, verification strength, and recency. It is never an accident probability,
              and roads with 0 reports are unverified rather than guaranteed safe.
            </li>
            <li>
              <strong>Accident-Prone Zones:</strong> Seeded Bengaluru zones are clearly labelled{' '}
              <em>DEMO SAMPLE</em> until an official government/police dataset is connected.
            </li>
            <li>
              <strong>AI Detection:</strong> Uses YOLOv8 when custom pothole weights are configured;
              otherwise runs OpenCV surface heuristics in a clearly labelled simulated fallback mode.
            </li>
          </ul>
        </div>
      </div>
    </Layout>
  );
};
