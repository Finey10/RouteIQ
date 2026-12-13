import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  Map as MapIcon,
  ShieldCheck,
  Users,
  Volume2,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { useLanguage } from '../context/LanguageContext';

export const LandingPage: React.FC = () => {
  const { t } = useLanguage();

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-12 sm:py-16 space-y-16">
        {/* Hero */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/25 text-red-300 text-xs font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t.landing.badge}
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1]">
              {t.landing.heroTitleLead}{' '}
              <span className="text-sky-400">{t.landing.heroTitleAccent}</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              {t.landing.heroSubtitle}
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/map"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm transition-colors"
              >
                <MapIcon className="w-4 h-4" />
                {t.landing.ctaMap}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/ngo"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#131922] hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm transition-colors"
              >
                <Users className="w-4 h-4 text-orange-400" />
                {t.landing.ctaNgo}
              </Link>
              <Link
                to="/agent"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#131922] hover:bg-slate-800 border border-sky-500/40 text-sky-200 font-semibold text-sm transition-colors"
              >
                <Bot className="w-4 h-4 text-sky-400" />
                {t.landing.ctaAgent}
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-transparent hover:bg-slate-800/70 border border-slate-800 text-slate-300 font-medium text-sm transition-colors"
              >
                {t.landing.ctaDemoSwitcher}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#131922] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t.landing.snapshotTitle}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                  {t.landing.demoDataBadge}
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div className="p-3 rounded-xl bg-[#0d1117] border border-red-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">{t.landing.snapshot1Title}</div>
                    <div className="text-xs text-slate-400">{t.landing.snapshot1Sub}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-red-400">92/100</div>
                    <div className="text-[10px] text-slate-500">{t.landing.riskScoreLabel}</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#0d1117] border border-orange-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">{t.landing.snapshot2Title}</div>
                    <div className="text-xs text-slate-400">{t.landing.snapshot2Sub}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-orange-400">80/100</div>
                    <div className="text-[10px] text-slate-500">{t.landing.riskScoreLabel}</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#0d1117] border border-emerald-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">{t.landing.snapshot3Title}</div>
                    <div className="text-xs text-slate-400">{t.landing.snapshot3Sub}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-emerald-400">
                      {t.landing.resolvedBadge}
                    </div>
                    <div className="text-[10px] text-slate-500">{t.landing.zeroRiskLabel}</div>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">{t.landing.disclaimer}</p>
            </div>
          </div>
        </section>

        {/* Core Pillars */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <MapIcon className="w-5 h-5 text-sky-400" />
            <h3 className="font-semibold text-white">{t.landing.pillar1Title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{t.landing.pillar1Desc}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <Volume2 className="w-5 h-5 text-amber-400" />
            <h3 className="font-semibold text-white">{t.landing.pillar2Title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{t.landing.pillar2Desc}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <Camera className="w-5 h-5 text-orange-400" />
            <h3 className="font-semibold text-white">{t.landing.pillar3Title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{t.landing.pillar3Desc}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="font-semibold text-white">{t.landing.pillar4Title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{t.landing.pillar4Desc}</p>
          </div>
        </section>
      </div>
    </Layout>
  );
};
