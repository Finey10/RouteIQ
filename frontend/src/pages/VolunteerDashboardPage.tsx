import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, MapPin, Upload, Wrench } from 'lucide-react';
import { api } from '../api/client';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type { VolunteerTaskItem } from '../types';
import { CATEGORY_LABELS, formatStatusLabel } from '../utils/hazardStyles';

export const VolunteerDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<VolunteerTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notesByHazard, setNotesByHazard] = useState<Record<number, string>>({});
  const [imageByHazard, setImageByHazard] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const authorized = user && ['VOLUNTEER', 'NGO_COORDINATOR', 'ADMIN'].includes(user.role);

  const loadTasks = useCallback(async () => {
    if (!authorized) {
      setLoading(false);
      return;
    }
    try {
      const data = await api.getMyTasks();
      setTasks(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assigned tasks');
    } finally {
      setLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleStartRepair = async (hazardId: number) => {
    setBusyId(hazardId);
    setError(null);
    setNotice(null);
    try {
      await api.transitionHazard(
        hazardId,
        'REPAIR_IN_PROGRESS',
        notesByHazard[hazardId] || 'Volunteer crew on site.'
      );
      setNotice(`Hazard #${hazardId} marked In Progress — NGO Coordinator notified!`);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status');
    } finally {
      setBusyId(null);
    }
  };

  const handleEvidenceUpload = async (hazardId: number, file: File) => {
    try {
      const res = await api.uploadHazardImage(file);
      setImageByHazard((prev) => ({ ...prev, [hazardId]: res.image_url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence image upload failed');
    }
  };

  const handleSubmitEvidence = async (hazardId: number) => {
    const notes = (notesByHazard[hazardId] || '').trim();
    if (notes.length < 3) {
      setError('Please enter brief inspection/repair notes before submitting evidence.');
      return;
    }
    setBusyId(hazardId);
    setError(null);
    setNotice(null);
    try {
      await api.submitRepairEvidence(hazardId, {
        notes,
        image_url: imageByHazard[hazardId] || null,
        mark_resolved: false,
      });
      setNotice(
        `Repair evidence submitted for #${hazardId} — NGO Coordinator received an alert to approve & resolve!`
      );
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit repair evidence');
    } finally {
      setBusyId(null);
    }
  };

  if (!authorized) {
    return (
      <Layout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <Wrench className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Volunteer Field Dashboard</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in with a Volunteer, NGO Coordinator, or Admin account to inspect assigned tasks
            and submit repair evidence.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-600 hover:to-rose-700 text-white text-sm font-semibold"
          >
            Sign In / Switch to Volunteer Demo
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            Volunteer Field Operations
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect assigned hazards, update field repair status, and upload completion evidence.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {notice && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200 font-medium">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-600 dark:text-slate-400">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-8 text-center text-sm text-slate-600 dark:text-slate-400">
            No hazards are currently assigned to your volunteer queue.
          </div>
        ) : (
          <div className="space-y-4">
            {tasks.map(({ assignment, hazard }) => {
              if (!hazard) return null;
              const isDone =
                hazard.repair_status === 'REPAIR_EVIDENCE_SUBMITTED' ||
                hazard.repair_status === 'RESOLVED';

              return (
                <div
                  key={assignment.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121a2f] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-slate-900 dark:text-white">
                          {CATEGORY_LABELS[hazard.hazard_type]} — {hazard.location_name}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-500/30">
                          {formatStatusLabel(hazard.repair_status)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mt-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {hazard.area_name} • Assigned to{' '}
                        {assignment.volunteer_name || `Volunteer #${assignment.volunteer_id}`}
                      </div>
                    </div>
                    <Link
                      to={`/hazards/${hazard.id}`}
                      className="text-xs font-medium text-pink-600 dark:text-pink-400 hover:underline"
                    >
                      View Hazard #{hazard.id} →
                    </Link>
                  </div>

                  {assignment.inspection_notes && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Coordinator Briefing: </span>
                      {assignment.inspection_notes}
                    </div>
                  )}

                  {!isDone ? (
                    <div className="space-y-3 pt-1">
                      <textarea
                        rows={2}
                        placeholder="Enter inspection findings or repair work completed..."
                        value={notesByHazard[hazard.id] || ''}
                        onChange={(e) =>
                          setNotesByHazard((prev) => ({ ...prev, [hazard.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0b1122] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        {hazard.repair_status === 'INSPECTION_ASSIGNED' && (
                          <button
                            onClick={() => handleStartRepair(hazard.id)}
                            disabled={busyId === hazard.id}
                            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
                          >
                            Mark Repair In Progress
                          </button>
                        )}
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          {imageByHazard[hazard.id] ? 'Photo Attached' : 'Attach Repair Photo'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleEvidenceUpload(hazard.id, f);
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          onClick={() => handleSubmitEvidence(hazard.id)}
                          disabled={busyId === hazard.id}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                        >
                          Submit Repair Evidence
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4" />
                      Evidence submitted ({formatStatusLabel(hazard.repair_status)})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
};
