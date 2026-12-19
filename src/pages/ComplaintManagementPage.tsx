import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, FileJson, FileWarning } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  CategoryText,
  ReviewStatusText,
  SeverityText,
  YouTubeComplaintStatusText,
  formatUtc,
} from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type {
  ComplaintRecord,
  YouTubeComplaintRecord,
  YouTubeComplaintStatus,
  YouTubeEvidenceRecord,
} from '../types/cybershield';

const YT_STATUS_OPTIONS: YouTubeComplaintStatus[] = [
  'Submitted',
  'Under Review',
  'Verified',
  'Resolved',
  'Rejected',
];

export default function ComplaintManagementPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'platform' | 'youtube'>('youtube');

  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [ytComplaints, setYtComplaints] = useState<YouTubeComplaintRecord[]>([]);
  const [ytEvidence, setYtEvidence] = useState<YouTubeEvidenceRecord[]>([]);

  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [newReason, setNewReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<Record<string, YouTubeComplaintStatus>>({});
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [platRes, ytCompRes, ytEvRes] = await Promise.all([
        api.get<{ complaints: ComplaintRecord[] }>('/complaints'),
        api.get<{ complaints: YouTubeComplaintRecord[] }>('/youtube/complaints'),
        api.get<{ evidence: YouTubeEvidenceRecord[] }>('/youtube/evidence'),
      ]);
      setComplaints(platRes.data.complaints);
      setYtComplaints(ytCompRes.data.complaints);
      setYtEvidence(ytEvRes.data.evidence);

      const unsubmitted = ytEvRes.data.evidence.filter((e) => !e.complaint_id);
      if (unsubmitted.length > 0) {
        setSelectedCaseId((prev) =>
          prev && unsubmitted.some((item) => item.case_id === prev) ? prev : unsubmitted[0].case_id
        );
      } else {
        setSelectedCaseId('');
      }

      const sMap: Record<string, YouTubeComplaintStatus> = {};
      const nMap: Record<string, string> = {};
      for (const c of ytCompRes.data.complaints) {
        sMap[c.complaint_id] = c.status;
        nMap[c.complaint_id] = c.reviewer_notes || '';
      }
      setStatusDraft(sMap);
      setNotesDraft(nMap);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [user, loadAll]);

  const handleDownloadPlatformPdf = async (caseId: string) => {
    setError('');
    try {
      const res = await api.get(`/complaints/${caseId}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CyberShield_Evidence_${caseId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleExportYt = async (caseId: string, format: 'pdf' | 'json') => {
    setError('');
    try {
      const res = await api.get(`/youtube/evidence/${caseId}/${format}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CyberShield_YouTube_${caseId}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleSubmitYtComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCaseId) return;
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.post<{ complaint: YouTubeComplaintRecord }>('/youtube/complaints', {
        case_id: selectedCaseId,
        reason: newReason.trim(),
      });
      setSuccessMsg(
        `Registered complaint ${res.data.complaint.complaint_id} and anchored SHA-256 hash on ${
          res.data.complaint.chain_mode === 'ganache-live' ? 'Ganache Live RPC' : 'Demo Ledger'
        }.`
      );
      setNewReason('');
      setSelectedCaseId('');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminStatusUpdate = async (complaintId: string) => {
    setUpdatingId(complaintId);
    setError('');
    setSuccessMsg('');
    try {
      await api.post(`/youtube/complaints/${complaintId}/status`, {
        status: statusDraft[complaintId],
        reviewer_notes: notesDraft[complaintId] || '',
      });
      setSuccessMsg(`Updated ${complaintId} status to ${statusDraft[complaintId]}.`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const unsubmittedEvidence = ytEvidence.filter((e) => !e.complaint_id);

  return (
    <AppShell
      title="Complaint Management & PDF Export"
      breadcrumb="AI & Evidence / Complaints"
      action={
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('youtube')}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              tab === 'youtube' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            YouTube ({ytComplaints.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('platform')}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              tab === 'platform'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Platform ({complaints.length})
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="glass-surface rounded-xl p-4 text-sm text-slate-300">
          Digital evidence records are hashed locally with SHA-256 and anchored to Ganache / Demo
          Ledger when a complaint is registered. CyberShield AI never automatically submits
          complaints to YouTube or law enforcement.
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
            {successMsg}
          </div>
        )}

        {tab === 'youtube' ? (
          <>
            {/* Submit New YouTube Complaint */}
            <div className="glass-surface rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Submit YouTube Cyberbullying Complaint & Anchor Hash
                  </h2>
                  <p className="text-xs text-slate-400">
                    Select a detected harmful YouTube comment to generate a unique complaint ID and
                    register its SHA-256 hash on the blockchain.
                  </p>
                </div>
                <Link to="/youtube" className="text-xs text-blue-400 hover:underline">
                  Scan More YouTube Videos
                </Link>
              </div>

              {!user ? (
                <p className="text-xs text-amber-300">
                  <Link to="/login" className="underline font-semibold">
                    Sign in
                  </Link>{' '}
                  to submit complaints or update complaint review statuses.
                </p>
              ) : unsubmittedEvidence.length === 0 ? (
                <p className="text-xs text-slate-400">
                  All currently detected harmful YouTube evidence cases already have linked
                  complaints, or no YouTube videos have been scanned yet.
                </p>
              ) : (
                <form onSubmit={handleSubmitYtComplaint} className="space-y-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Select Detected Harmful YouTube Evidence
                    </label>
                    <select
                      value={selectedCaseId}
                      onChange={(e) => setSelectedCaseId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {unsubmittedEvidence.map((ev) => (
                        <option key={ev.case_id} value={ev.case_id}>
                          {ev.case_id} · [{ev.ai_category} / {ev.severity}] {ev.channel_display_name} —{' '}
                          {ev.comment_text.slice(0, 80)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Complaint Justification
                    </label>
                    <textarea
                      rows={2}
                      required
                      minLength={8}
                      value={newReason}
                      onChange={(e) => setNewReason(e.target.value)}
                      placeholder="Explain the harmful conduct and evidence context..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      {submitting
                        ? 'Registering Hash...'
                        : 'Submit Complaint & Register on Blockchain'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {loading ? (
              <div className="glass-surface rounded-xl h-48 bg-slate-900/40" />
            ) : ytComplaints.length === 0 ? (
              <div className="glass-surface rounded-xl p-8 text-center space-y-3">
                <FileWarning className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-300">No YouTube complaints submitted yet.</p>
                <Link
                  to="/youtube"
                  className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Open YouTube Analyzer
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {ytComplaints.map((c) => (
                  <div key={c.complaint_id} className="glass-surface rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-blue-400">
                          {c.complaint_id}
                        </span>
                        <span className="text-slate-600">·</span>
                        <Link
                          to={`/evidence/${c.case_id}`}
                          className="font-mono text-slate-300 hover:underline"
                        >
                          {c.case_id}
                        </Link>
                        <span className="text-slate-600">·</span>
                        <CategoryText category={c.ai_category} />
                        <SeverityText severity={c.severity} />
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">
                          Reported by <span className="font-mono">@{c.reporter_username}</span>
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-400">{formatUtc(c.created_at)}</span>
                      </div>
                      <YouTubeComplaintStatusText status={c.status} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-400">Complaint Statement</p>
                        <p className="text-slate-200">{c.reason}</p>
                        {c.reviewer_notes && (
                          <p className="text-xs text-slate-400 pt-1">
                            <span className="text-slate-300 font-medium">SOC Notes:</span>{' '}
                            {c.reviewer_notes}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>YouTube Comment ({c.channel_display_name})</span>
                          <a
                            href={c.video_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-blue-400 hover:underline"
                          >
                            <span>{c.video_id}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <p className="text-slate-300">{c.comment_text}</p>
                      </div>
                    </div>

                    {user?.role === 'admin' && (
                      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 text-xs">
                        <select
                          value={statusDraft[c.complaint_id] || c.status}
                          onChange={(e) =>
                            setStatusDraft((prev) => ({
                              ...prev,
                              [c.complaint_id]: e.target.value as YouTubeComplaintStatus,
                            }))
                          }
                          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-100 focus:border-blue-500 focus:outline-none"
                        >
                          {YT_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={notesDraft[c.complaint_id] ?? ''}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({
                              ...prev,
                              [c.complaint_id]: e.target.value,
                            }))
                          }
                          placeholder="SOC moderator review notes..."
                          className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleAdminStatusUpdate(c.complaint_id)}
                          disabled={updatingId === c.complaint_id}
                          className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 whitespace-nowrap"
                        >
                          {updatingId === c.complaint_id ? 'Saving...' : 'Update Status'}
                        </button>
                      </div>
                    )}

                    <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="font-mono text-slate-400 truncate max-w-xl">
                        SHA-256: {c.sha256_hash.slice(0, 20)}... · Tx: {c.tx_hash.slice(0, 18)}...
                        (Block #{c.block_number})
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/evidence/${c.case_id}`}
                          className="text-blue-400 hover:text-blue-300 mr-2"
                        >
                          Verify Evidence
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleExportYt(c.case_id, 'json')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                        >
                          <FileJson className="h-3.5 w-3.5 text-blue-400" />
                          <span>Export JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportYt(c.case_id, 'pdf')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Export PDF</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : loading ? (
          <div className="glass-surface rounded-xl h-48 bg-slate-900/40" />
        ) : complaints.length === 0 ? (
          <div className="glass-surface rounded-xl p-8 text-center space-y-3">
            <FileWarning className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-300">
              No platform complaints visible for your current account. Report a comment from the
              Social Feed or sign in as the SOC Moderator to view all cases.
            </p>
            <Link
              to="/feed"
              className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Browse Feed
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {complaints.map((c) => (
              <div key={c.id} className="glass-surface rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      to={`/evidence/${c.case_id}`}
                      className="font-mono font-semibold text-blue-400 hover:underline"
                    >
                      {c.case_id}
                    </Link>
                    <span className="text-slate-500">·</span>
                    <CategoryText category={c.category} />
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">
                      Reported by <span className="font-mono">@{c.reporter_username}</span>
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">{formatUtc(c.created_at)}</span>
                  </div>
                  <ReviewStatusText status={c.status} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400">Complaint Statement</p>
                    <p className="text-slate-200">{c.reason}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400">
                      Flagged Comment (@{c.accused_public_username})
                    </p>
                    <p className="text-slate-300">{c.comment_snapshot}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="font-mono text-slate-400 truncate max-w-xl">
                    SHA-256: {c.sha256_hash.slice(0, 20)}... · Tx: {c.tx_hash.slice(0, 18)}...
                  </div>

                  <div className="flex items-center gap-3">
                    <Link
                      to={`/evidence/${c.case_id}`}
                      className="text-blue-400 hover:text-blue-300"
                    >
                      Verify Evidence
                    </Link>
                    {c.status === 'approved' && user && (
                      <button
                        type="button"
                        onClick={() => handleDownloadPlatformPdf(c.case_id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download Evidence PDF</span>
                      </button>
                    )}
                    {c.status === 'approved' && !user && (
                      <Link to="/login" className="text-amber-300 underline">
                        Sign in as reporter/admin to download PDF
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
