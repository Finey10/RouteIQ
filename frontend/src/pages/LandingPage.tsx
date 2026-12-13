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

export const LandingPage: React.FC = () => {
  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-4 py-12 sm:py-16 space-y-16">
        {/* Hero */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/25 text-red-300 text-xs font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              AI-Powered Road Intelligence &amp; Safety Navigation
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1]">
              Know the road <span className="text-sky-400">before you ride.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              RouteIQ combines OpenStreetMap routing, explainable road-condition risk scoring,
              computer vision hazard detection, an autonomous Hazard Intelligence Agent with
              human-in-the-loop approvals, and an NGO repair workflow in one unified platform.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/map"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm transition-colors"
              >
                <MapIcon className="w-4 h-4" />
                Open Commuter Map
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/ngo"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#131922] hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm transition-colors"
              >
                <Users className="w-4 h-4 text-orange-400" />
                NGO &amp; Volunteer Mode
              </Link>
              <Link
                to="/agent"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#131922] hover:bg-slate-800 border border-sky-500/40 text-sky-200 font-semibold text-sm transition-colors"
              >
                <Bot className="w-4 h-4 text-sky-400" />
                Hazard Intelligence Agent
              </Link>
              <Link
                to="/auth"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-transparent hover:bg-slate-800/70 border border-slate-800 text-slate-300 font-medium text-sm transition-colors"
              >
                Demo Role Switcher
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-[#131922] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live Corridor Snapshot • Bengaluru Demo
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                  DEMO DATA
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div className="p-3 rounded-xl bg-[#0d1117] border border-red-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">80 Feet Road, Koramangala</div>
                    <div className="text-xs text-slate-400">Critical Pothole • 6 confirmations</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-red-400">92/100</div>
                    <div className="text-[10px] text-slate-500">Risk Score</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#0d1117] border border-orange-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">Silk Board Service Rd</div>
                    <div className="text-xs text-slate-400">Waterlogging • Inspection Assigned</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-orange-400">80/100</div>
                    <div className="text-[10px] text-slate-500">Risk Score</div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#0d1117] border border-emerald-500/30 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">SV Road Metro Stretch</div>
                    <div className="text-xs text-slate-400">Cold-mix asphalt repair verified</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-emerald-400">RESOLVED</div>
                    <div className="text-[10px] text-slate-500">0 Active Risk</div>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Road-condition scores reflect reported hazard severity, frequency, verification, and
                recency. They do not represent accident probabilities or live traffic speeds.
              </p>
            </div>
          </div>
        </section>

        {/* Core Pillars */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <MapIcon className="w-5 h-5 text-sky-400" />
            <h3 className="font-semibold text-white">Hazard-Aware Routing</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Compare OpenStreetMap/OSRM route alternatives by distance, estimated travel time,
              and known road hazards along the corridor.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <Volume2 className="w-5 h-5 text-amber-400" />
            <h3 className="font-semibold text-white">Hands-Free Voice Warnings</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Configurable browser Speech Synthesis alerts warn riders before potholes and unmarked
              speed breakers without repeating alerts.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <Camera className="w-5 h-5 text-orange-400" />
            <h3 className="font-semibold text-white">YOLO + OpenCV Analysis</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Modular computer-vision service detects potholes with bounding boxes and transparently
              falls back to labelled simulation when weights are absent.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131922] p-5 space-y-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="font-semibold text-white">8-Stage NGO Workflow</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              From commuter report and AI triage to NGO verification, volunteer inspection
              assignment, repair evidence, and resolution.
            </p>
          </div>
        </section>
      </div>
    </Layout>
  );
};
