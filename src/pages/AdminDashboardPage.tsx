import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Download,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CategoryText, ReviewStatusText, formatUtc } from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { AuditLogEntry, EvidenceRecord } from '../types/cybershield';

interface DashboardResponse {
  counts: {
    total_users: number;
    total_posts: number;
    total_comments_analyzed: number;
    total_flagged_comments: number;
    pending_cases: number;
    approved_cases: number;
    rejected_cases: number;
    blockchain_records: number;
  };
  categoryBreakdown: { category: string; count: number }[];
  recentActivity: {
    id: number;
    category: string;
    confidence: number;
    is_flagged: number;
    review_status: string;
    detected_at: string;
    content: string;
    username: string;
    case_id: string | null;
    source?: 'platform' | 'youtube';
  }[];
  auditLogs: AuditLogEntry[];
}

export default function AdminDashboardPage() {
  const { user, claimAdmin, loginAdmin } = useAuth();
  const [adminStatus, setAdminStatus] = useState<{ configured: boolean; source: string } | null>(null);
  const [passcode, setPasscode] = useState('');

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [cases, setCases] = useState<EvidenceRecord[]>([]);
  const [selectedCase, setSelectedCase] = useState<EvidenceRecord | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .get<{ configured: boolean; source: string }>('/auth/admin-status')
      .then((res) => setAdminStatus(res.data))
      .catch(() => {});
  }, []);

  const loadSocData = useCallback(async () => {
    if (user?.role !== 'admin') return;
    setLoading(true);
    setError('');
    try {
      const [dashRes, casesRes] = await Promise.all([
        api.get<DashboardResponse>('/admin/dashboard'),
        api.get<{ cases: EvidenceRecord[] }>('/admin/cases'),
      ]);
      setDashboard(dashRes.data);
      setCases(casesRes.data.cases);
      setSelectedCase((prev) => {
        if (prev) {
          const refreshed = casesRes.data.cases.find((item) => item.case_id === prev.case_id);
          if (refreshed) return refreshed;
        }
        return casesRes.data.cases.length > 0 ? casesRes.data.cases[0] : null;
      });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    loadSocData();
  }, [loadSocData]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (adminStatus?.source === 'unclaimed') {
        await claimAdmin(passcode);
      } else {
        await loginAdmin(passcode);
      }
      setPasscode('');
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selectedCase) return;
    setError('');
    setStatusMsg('');
    try {
      await api.post(`/admin/cases/${selectedCase.case_id}/review`, {
        decision,
        notes: reviewNotes,
      });
      setStatusMsg(`Case ${selectedCase.case_id} marked as ${decision} and logged to audit trail.`);
      setReviewNotes('');
      await loadSocData();
      const updated = await api.get<{ evidence: EvidenceRecord }>(`/evidence/${selectedCase.case_id}`);
      setSelectedCase(updated.data.evidence);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleVerifyHash = async (caseId: string) => {
    setVerifyMsg('');
    try {
      const endpoint = caseId.toUpperCase().startsWith('YT-')
        ? `/youtube/evidence/${caseId}/verify`
        : `/evidence/${caseId}/verify`;
      const res = await api.post<{
        hash_matches: boolean;
        blockchain_verified: boolean;
        recomputed_hash: string;
      }>(endpoint);
      setVerifyMsg(
        res.data.hash_matches && res.data.blockchain_verified
          ? `Verified: SHA-256 (${res.data.recomputed_hash.slice(0, 16)}...) matches ledger anchor.`
          : 'Integrity mismatch detected!'
      );
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const downloadPdf = async (caseId: string) => {
    try {
      const endpoint = caseId.toUpperCase().startsWith('YT-')
        ? `/youtube/evidence/${caseId}/pdf`
        : `/complaints/${caseId}/pdf`;
      const res = await api.get(endpoint, { responseType: 'blob' });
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

  if (user?.role !== 'admin') {
    return (
      <AppShell title="SOC Administrator Dashboard" breadcrumb="Security Operations / Access Gate">
        <div className="glass-surface rounded-xl p-6 sm:p-8 max-w-lg space-y-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-indigo-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-slate-50">
                {adminStatus?.source === 'unclaimed'
                  ? 'First-Run SOC Administrator Setup'
                  : 'SOC Moderator Authentication Required'}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {adminStatus?.source === 'unclaimed'
                  ? 'Set the initial SOC administrator passcode (minimum 6 characters) to unlock case reviews, audit logs, and evidence verification.'
                  : 'Enter your SOC administrator passcode to access flagged case reviews and audit logs.'}
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleAdminAuth} className="space-y-4">
            <input
              type="password"
              required
              minLength={6}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter SOC passcode (min 6 chars)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {adminStatus?.source === 'unclaimed'
                  ? 'Claim SOC Admin & Open Dashboard'
                  : 'Unlock SOC Dashboard'}
              </span>
            </button>
          </form>
        </div>
      </AppShell>
    );
  }

  const c = dashboard?.counts;

  return (
    <AppShell
      title="Security Operations Center"
      breadcrumb="Security Operations / Admin Dashboard"
      action={
        <button
          type="button"
          onClick={loadSocData}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      }
    >
      <div className="space-y-8">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
            {statusMsg}
          </div>
        )}

        {/* 8 KPI Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Registered Users', val: c?.total_users ?? 0 },
            { label: 'Total Posts', val: c?.total_posts ?? 0 },
            { label: 'Comments Analyzed', val: c?.total_comments_analyzed ?? 0 },
            { label: 'Flagged Comments', val: c?.total_flagged_comments ?? 0 },
            { label: 'Awaiting Review', val: c?.pending_cases ?? 0 },
            { label: 'Approved Cases', val: c?.approved_cases ?? 0 },
            { label: 'Rejected Cases', val: c?.rejected_cases ?? 0 },
            { label: 'Blockchain Records', val: c?.blockchain_records ?? 0 },
          ].map((kpi) => (
            <div key={kpi.label} className="glass-surface rounded-xl p-4">
              <p className="text-xs text-slate-400">{kpi.label}</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-50">
                {kpi.val}
              </p>
            </div>
          ))}
        </div>

        {/* Category Chart + Case Review Queue */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 glass-surface rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-100">Detections by Category</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard?.categoryBreakdown || []} margin={{ left: -16, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-300">Recent Detection Activity</p>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(dashboard?.recentActivity || []).map((act) => (
                  <div
                    key={`${act.source || 'plat'}-${act.id}`}
                    className="text-xs flex items-center justify-between gap-2 py-1"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-blue-400">
                        {act.source === 'youtube' ? act.username : `@${act.username}`}
                      </span>
                      <span className="text-slate-400">
                        {' '}
                        · {act.category}
                        {act.source === 'youtube' ? ' (YouTube)' : ''}
                      </span>
                      <p className="text-slate-300 truncate">{act.content}</p>
                    </div>
                    <ReviewStatusText status={act.review_status} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Case Review Workbench */}
          <div className="lg:col-span-7 glass-surface rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">Flagged Case Review Queue</h2>
                <p className="text-xs text-slate-400">
                  Human approval is required before affected users can export PDF evidence reports.
                </p>
              </div>
              <select
                value={selectedCase?.case_id || ''}
                onChange={(e) => {
                  const found = cases.find((cs) => cs.case_id === e.target.value) || null;
                  setSelectedCase(found);
                  setVerifyMsg('');
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-100"
              >
                {cases.map((cs) => (
                  <option key={cs.case_id} value={cs.case_id}>
                    {cs.case_id} ({cs.review_status})
                  </option>
                ))}
              </select>
            </div>

            {selectedCase ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-blue-400">
                      {selectedCase.case_id}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-200">@{selectedCase.public_username}</span>
                    <span className="text-slate-500">·</span>
                    <CategoryText category={selectedCase.category} />
                  </div>
                  <ReviewStatusText status={selectedCase.review_status} />
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-sm text-slate-100">
                  {selectedCase.comment_snapshot}
                </div>

                <div className="text-xs font-mono text-slate-400 space-y-1 break-all">
                  <p>SHA-256: {selectedCase.sha256_hash}</p>
                  <p>Tx Hash: {selectedCase.tx_hash || 'Pending / Not anchored'}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleVerifyHash(selectedCase.case_id)}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Verify SHA-256 & Chain
                  </button>
                  <Link
                    to={`/evidence/${selectedCase.case_id}`}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Open Full Evidence
                  </Link>
                  {selectedCase.review_status === 'approved' && (
                    <button
                      type="button"
                      onClick={() => downloadPdf(selectedCase.case_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Generate PDF Report</span>
                    </button>
                  )}
                </div>

                {verifyMsg && (
                  <p className="text-xs font-mono text-emerald-300">{verifyMsg}</p>
                )}

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <label className="block text-xs font-medium text-slate-300">
                    SOC Review Justification Notes (recorded in Audit Log)
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Document evidence assessment or false-positive reasoning..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleDecision('approved')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve Case</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('rejected')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject (False Positive)</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-400">No flagged cases currently in queue.</p>
            )}
          </div>
        </div>

        {/* Immutable Audit Log */}
        <section className="glass-surface rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">SOC Audit Trail</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Actor</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Target</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(dashboard?.auditLogs || []).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatUtc(log.created_at)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-blue-400 whitespace-nowrap">
                      @{log.actor_username}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-200 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {log.target_id}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
