import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CornerDownRight,
  Download,
  ExternalLink,
  FileJson,
  FileWarning,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Youtube,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '../components/AppShell';
import {
  CategoryText,
  SeverityText,
  YouTubeComplaintStatusText,
  formatUtc,
} from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { YouTubeCommentRecord, YouTubeScanRecord } from '../types/cybershield';

const CATEGORY_COLORS: Record<string, string> = {
  Normal: '#10b981',
  Insulting: '#f59e0b',
  Toxic: '#eab308',
  Harassment: '#f97316',
  Cyberbullying: '#ea580c',
  Threatening: '#ef4444',
  'Hate Speech': '#f43f5e',
};

const SEVERITY_COLORS: Record<string, string> = {
  Low: '#10b981',
  Medium: '#f59e0b',
  High: '#f97316',
  Critical: '#ef4444',
};

export default function YouTubeAnalyzerPage() {
  const { user, refreshSystemStatus } = useAuth();

  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [retentionDays, setRetentionDays] = useState<number>(30);
  const [connectionInfo, setConnectionInfo] = useState<{
    connected: boolean;
    message: string;
  } | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  const [videoInput, setVideoInput] = useState('');
  const [fetching, setFetching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [partialWarning, setPartialWarning] = useState<string | null>(null);

  const [scans, setScans] = useState<YouTubeScanRecord[]>([]);
  const [activeScan, setActiveScan] = useState<YouTubeScanRecord | null>(null);
  const [comments, setComments] = useState<YouTubeCommentRecord[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'harmful' | 'high_risk'>('all');

  const [complaintCaseId, setComplaintCaseId] = useState<string | null>(null);
  const [complaintReason, setComplaintReason] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  const loadInitialState = useCallback(async () => {
    try {
      const [statusRes, scansRes] = await Promise.all([
        api.get<{ configured: boolean; retention_days: number }>('/youtube/status'),
        api.get<{ scans: YouTubeScanRecord[] }>('/youtube/scans'),
      ]);
      setApiConfigured(statusRes.data.configured);
      setRetentionDays(statusRes.data.retention_days);
      setScans(scansRes.data.scans);

      if (scansRes.data.scans.length > 0) {
        const latest = scansRes.data.scans[0];
        const detail = await api.get<{
          scan: YouTubeScanRecord;
          comments: YouTubeCommentRecord[];
        }>(`/youtube/scans/${latest.id}`);
        setActiveScan(detail.data.scan);
        setComments(detail.data.comments);
        setNextPageToken(detail.data.scan.next_page_token);
        setVideoInput(detail.data.scan.video_url);
      }
    } catch (err) {
      setError(extractApiError(err));
    }
  }, []);

  useEffect(() => {
    loadInitialState();
  }, [loadInitialState]);

  useEffect(() => {
    if (!activeScan || activeScan.status !== 'processing') return;
    let cancelled = false;
    const scanId = activeScan.id;
    const timer = window.setInterval(async () => {
      try {
        const detail = await api.get<{
          scan: YouTubeScanRecord;
          comments: YouTubeCommentRecord[];
          is_processing?: boolean;
        }>(`/youtube/scans/${scanId}`);
        if (cancelled) return;
        const sc = detail.data.scan;
        const stillProcessing = Boolean(detail.data.is_processing || sc.status === 'processing');
        setActiveScan(sc);
        setComments(detail.data.comments);
        setScans((prev) => [sc, ...prev.filter((s) => s.id !== sc.id)]);
        setPartialWarning(sc.partial_warning ?? null);
        setActionMsg(
          stillProcessing
            ? `Streaming remaining comment pages for ${sc.video_id}... ${sc.total_fetched} comment(s) analyzed across ${sc.pages_fetched ?? 1} page(s) (${sc.flagged_count} flagged & anchored).`
            : `Completed scan for ${sc.video_id}: analyzed ${sc.total_fetched} accessible comment(s) across ${sc.pages_fetched ?? 1} page(s) (${sc.flagged_count} flagged & registered on ledger).`
        );
      } catch {
        // Keep polling unless scan was deleted or unmounted
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeScan?.id, activeScan?.status]);

  const handleConnectYouTube = async () => {
    setTestingConn(true);
    setError('');
    setActionMsg('');
    try {
      const res = await api.post<{
        connected: boolean;
        endpoint: string;
        tested_video_id: string;
        sample_count: number;
      }>('/youtube/test-connection', {
        video_input: videoInput.trim() || undefined,
      });
      setApiConfigured(true);
      setConnectionInfo({
        connected: res.data.connected,
        message: `Connected to YouTube Data API v3 (${res.data.endpoint}) — verified live response for video ${res.data.tested_video_id}.`,
      });
      refreshSystemStatus();
    } catch (err) {
      const msg = extractApiError(err);
      setConnectionInfo({
        connected: false,
        message: msg,
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleFetchComments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoInput.trim()) return;
    setFetching(true);
    setError('');
    setActionMsg('');
    setPartialWarning(null);
    try {
      const res = await api.post<{
        scan: YouTubeScanRecord;
        comments: YouTubeCommentRecord[];
        next_page_token: string | null;
        pages_fetched?: number;
        partial_warning?: string | null;
        is_processing?: boolean;
      }>('/youtube/fetch', {
        video_input: videoInput.trim(),
      });
      const stillProcessing = Boolean(res.data.is_processing || res.data.scan.status === 'processing');
      setActiveScan(res.data.scan);
      setComments(res.data.comments);
      setNextPageToken(res.data.next_page_token);
      setPartialWarning(res.data.partial_warning || res.data.scan.partial_warning || null);
      setScans((prev) => [res.data.scan, ...prev.filter((s) => s.id !== res.data.scan.id)]);
      setActionMsg(
        stillProcessing
          ? `Analyzed initial ${res.data.comments.length} comment(s) from ${res.data.scan.video_id} (${res.data.scan.flagged_count} flagged). Continuing full pagination in background...`
          : `Analyzed ${res.data.comments.length} accessible comment(s) across ${
              res.data.pages_fetched ?? res.data.scan.pages_fetched ?? 1
            } page(s) from ${res.data.scan.video_id} (${res.data.scan.flagged_count} flagged & registered on ledger).`
      );
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setFetching(false);
    }
  };

  const handleLoadNextPage = async () => {
    if (!activeScan || !nextPageToken) return;
    setLoadingMore(true);
    setError('');
    try {
      const res = await api.post<{
        scan: YouTubeScanRecord;
        comments: YouTubeCommentRecord[];
        next_page_token: string | null;
      }>('/youtube/fetch', {
        video_input: activeScan.video_id,
        page_token: nextPageToken,
        max_results: 25,
      });
      setActiveScan(res.data.scan);
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.youtube_comment_id));
        const merged = [...prev];
        for (const item of res.data.comments) {
          if (!seen.has(item.youtube_comment_id)) {
            merged.push(item);
          }
        }
        return merged;
      });
      setNextPageToken(res.data.next_page_token);
      setScans((prev) => [res.data.scan, ...prev.filter((s) => s.id !== res.data.scan.id)]);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSelectScan = async (scanId: number) => {
    setError('');
    setActionMsg('');
    try {
      const detail = await api.get<{
        scan: YouTubeScanRecord;
        comments: YouTubeCommentRecord[];
      }>(`/youtube/scans/${scanId}`);
      setActiveScan(detail.data.scan);
      setComments(detail.data.comments);
      setNextPageToken(detail.data.scan.next_page_token);
      setVideoInput(detail.data.scan.video_url);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleDeleteScan = async (scanId: number) => {
    setError('');
    try {
      await api.delete(`/youtube/scans/${scanId}`);
      const remaining = scans.filter((s) => s.id !== scanId);
      setScans(remaining);
      if (remaining.length > 0) {
        await handleSelectScan(remaining[0].id);
      } else {
        setActiveScan(null);
        setComments([]);
        setNextPageToken(null);
      }
      setActionMsg(`Purged scan #${scanId} and associated comments under data retention controls.`);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleExportFile = async (caseId: string, format: 'pdf' | 'json') => {
    setError('');
    try {
      const res = await api.get(`/youtube/evidence/${caseId}/${format}`, {
        responseType: 'blob',
      });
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

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaintCaseId) return;
    setSubmittingComplaint(true);
    setError('');
    try {
      const res = await api.post<{
        complaint: {
          complaint_id: string;
          case_id: string;
          status: YouTubeCommentRecord['complaint_status'];
          tx_hash: string;
          block_number: number;
          chain_mode: string;
        };
      }>('/youtube/complaints', {
        case_id: complaintCaseId,
        reason: complaintReason.trim(),
      });

      const created = res.data.complaint;
      setComments((prev) =>
        prev.map((c) =>
          c.case_id === created.case_id
            ? {
                ...c,
                complaint_id: created.complaint_id,
                complaint_status: created.status,
                tx_hash: created.tx_hash,
                block_number: created.block_number,
                chain_mode: created.chain_mode,
              }
            : c
        )
      );
      setActionMsg(
        `Complaint ${created.complaint_id} submitted and SHA-256 hash anchored on ${
          created.chain_mode === 'ganache-live' ? 'Ganache Live RPC' : 'Demo Ledger'
        } (Block #${created.block_number}).`
      );
      setComplaintCaseId(null);
      setComplaintReason('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const stats = useMemo(() => {
    const total = comments.length;
    const harmful = comments.filter((c) => c.is_harmful === 1).length;
    const highRisk = comments.filter(
      (c) => c.severity === 'High' || c.severity === 'Critical'
    ).length;
    const normal = comments.filter((c) => c.ai_category === 'Normal').length;
    return { total, harmful, highRisk, normal };
  }, [comments]);

  const categoryChartData = useMemo(() => {
    const categories = [
      'Normal',
      'Insulting',
      'Toxic',
      'Harassment',
      'Cyberbullying',
      'Threatening',
      'Hate Speech',
    ];
    return categories.map((cat) => ({
      name: cat,
      count: comments.filter((c) => c.ai_category === cat).length,
    }));
  }, [comments]);

  const severityChartData = useMemo(() => {
    const levels = ['Low', 'Medium', 'High', 'Critical'];
    return levels.map((lvl) => ({
      name: lvl,
      count: comments.filter((c) => c.severity === lvl).length,
    }));
  }, [comments]);

  const filteredComments = useMemo(() => {
    if (filterMode === 'harmful') return comments.filter((c) => c.is_harmful === 1);
    if (filterMode === 'high_risk')
      return comments.filter((c) => c.severity === 'High' || c.severity === 'Critical');
    return comments;
  }, [comments, filterMode]);

  return (
    <AppShell
      title="YouTube Comment SOC Analyzer"
      breadcrumb="YouTube Data API v3 / AI Triage & Evidence"
      action={
        <button
          type="button"
          onClick={handleConnectYouTube}
          disabled={testingConn}
          className="inline-flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3.5 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/30 disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          <Link2 className={`h-3.5 w-3.5 ${testingConn ? 'animate-spin' : ''}`} />
          <span>{testingConn ? 'Checking API...' : 'Connect YouTube API'}</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* API Configuration & Security Notice */}
        <div className="glass-surface rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Youtube className="h-5 w-5 text-red-400 mt-0.5 shrink-0" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-sm font-semibold text-slate-100">
                  Authorized YouTube Data API v3 Ingestion
                </h2>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-mono ${
                    apiConfigured ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {apiConfigured ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>YOUTUBE_API_KEY configured (server-side)</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>YOUTUBE_API_KEY missing in server Secrets</span>
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Calls{' '}
                <code className="font-mono text-slate-300">
                  https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies
                </code>{' '}
                exclusively from the backend. No HTML scraping, no frontend API keys. Retention window:{' '}
                <span className="font-mono text-slate-300">{retentionDays} days</span>.
              </p>
            </div>
          </div>

          <Link
            to="/complaints"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
          >
            <FileWarning className="h-3.5 w-3.5" />
            <span>View YouTube Complaints</span>
          </Link>
        </div>

        {connectionInfo && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              connectionInfo.connected
                ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
            }`}
          >
            {connectionInfo.message}
          </div>
        )}

        {/* Video URL / ID Input Form */}
        <form onSubmit={handleFetchComments} className="glass-surface rounded-xl p-5 space-y-3">
          <label htmlFor="yt-video-input" className="block text-xs font-medium text-slate-300">
            YouTube Video URL or 11-Character Video ID
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="yt-video-input"
                type="text"
                required
                value={videoInput}
                onChange={(e) => setVideoInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ or dQw4w9WgXcQ"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={fetching}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${fetching ? 'animate-spin' : ''}`} />
              <span>{fetching ? 'Fetching & Analyzing...' : 'Fetch Comments'}</span>
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Supports standard watch URLs, <span className="font-mono">youtu.be/</span> short links,
            Shorts URLs, and raw 11-character IDs. Negative sentiment without personal attacks is
            preserved as <span className="text-emerald-400 font-medium">Normal</span>.
          </p>
        </form>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {actionMsg && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
            {actionMsg}
          </div>
        )}

        {partialWarning && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
            {partialWarning}
          </div>
        )}

        {/* 4 SOC KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-surface rounded-xl p-5">
            <p className="text-xs text-slate-400">Total Comments Analyzed</p>
            <p className="mt-2 text-3xl font-bold text-slate-50 tabular-nums">{stats.total}</p>
            <p className="mt-1 text-xs text-slate-500 font-mono">
              {activeScan ? `Video: ${activeScan.video_id}` : 'No active scan'}
            </p>
          </div>

          <div className="glass-surface rounded-xl p-5">
            <p className="text-xs text-slate-400">Harmful / Bullying Detected</p>
            <p className="mt-2 text-3xl font-bold text-amber-400 tabular-nums">{stats.harmful}</p>
            <p className="mt-1 text-xs text-slate-500">Auto-preserved as SHA-256 evidence</p>
          </div>

          <div className="glass-surface rounded-xl p-5">
            <p className="text-xs text-slate-400">High-Risk Comments</p>
            <p className="mt-2 text-3xl font-bold text-red-400 tabular-nums">{stats.highRisk}</p>
            <p className="mt-1 text-xs text-slate-500">Severity: High or Critical</p>
          </div>

          <div className="glass-surface rounded-xl p-5">
            <p className="text-xs text-slate-400">Normal Comments</p>
            <p className="mt-2 text-3xl font-bold text-emerald-400 tabular-nums">{stats.normal}</p>
            <p className="mt-1 text-xs text-slate-500">Includes benign negative opinions</p>
          </div>
        </div>

        {/* Charts Row */}
        {comments.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-surface rounded-xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  7-Class AI Prediction Distribution
                </h3>
                <p className="text-xs text-slate-400">
                  Classification breakdown across fetched comments and replies
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categoryChartData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                    />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {categoryChartData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={CATEGORY_COLORS[entry.name] || '#3b82f6'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-surface rounded-xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Risk Severity Distribution
                </h3>
                <p className="text-xs text-slate-400">
                  SOC triage tiers across Low, Medium, High, and Critical comments
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={severityChartData}
                    margin={{ top: 8, right: 12, left: -16, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {severityChartData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={SEVERITY_COLORS[entry.name] || '#6366f1'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Recent Scans Bar & Filter Controls */}
        <div className="glass-surface rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {scans.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="scan-select" className="text-xs text-slate-400">
                  Recent Scan:
                </label>
                <select
                  id="scan-select"
                  value={activeScan?.id ?? ''}
                  onChange={(e) => handleSelectScan(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {scans.map((s) => (
                    <option key={s.id} value={s.id}>
                      #{s.id} · {s.video_id} ({s.flagged_count}/{s.total_fetched} flagged)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeScan && user && (
              <button
                type="button"
                onClick={() => handleDeleteScan(activeScan.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-red-500/40 hover:text-red-300 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Purge Scan</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {(
              [
                ['all', `All (${stats.total})`],
                ['harmful', `Flagged (${stats.harmful})`],
                ['high_risk', `High Risk (${stats.highRisk})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  filterMode === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Comments Feed */}
        {filteredComments.length === 0 ? (
          <div className="glass-surface rounded-xl p-10 text-center space-y-3">
            <ShieldAlert className="h-8 w-8 text-slate-400 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-200">
              {comments.length === 0
                ? 'No YouTube comments analyzed yet'
                : 'No comments match the selected filter'}
            </h3>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Enter a public YouTube video URL or ID above and click{' '}
              <span className="text-slate-200 font-medium">Fetch Comments</span> to run 7-class AI
              cyberbullying analysis and SHA-256 digital evidence collection.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredComments.map((c) => (
              <div key={c.youtube_comment_id} className="glass-surface rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {c.parent_comment_id && (
                      <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                        <CornerDownRight className="h-3.5 w-3.5" />
                        <span>Reply</span>
                      </span>
                    )}
                    {c.author_channel_url ? (
                      <a
                        href={c.author_channel_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-slate-100 hover:text-blue-300 inline-flex items-center gap-1"
                      >
                        <span>{c.author_display_name}</span>
                        <ExternalLink className="h-3 w-3 text-slate-400" />
                      </a>
                    ) : (
                      <span className="font-semibold text-slate-100">
                        {c.author_display_name}
                      </span>
                    )}
                    {c.author_channel_id && (
                      <span className="font-mono text-slate-500">
                        ({c.author_channel_id})
                      </span>
                    )}
                    <span className="text-slate-600">·</span>
                    <span className="font-mono text-slate-400">ID: {c.youtube_comment_id}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{formatUtc(c.published_at)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <CategoryText category={c.ai_category} />
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {(c.confidence * 100).toFixed(1)}%
                    </span>
                    <SeverityText severity={c.severity} />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-sm text-slate-100 whitespace-pre-wrap">
                  {c.comment_text}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <p>
                    <span className="text-slate-300 font-medium">AI Rationale:</span> {c.reason}
                  </p>
                  <a
                    href={c.video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-blue-400 hover:underline shrink-0"
                  >
                    <span>{c.video_url}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {c.is_harmful === 1 && c.case_id && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-slate-400">
                        <Link
                          to={`/evidence/${c.case_id}`}
                          className="text-blue-400 font-semibold hover:underline"
                        >
                          {c.case_id}
                        </Link>
                        {c.sha256_hash && (
                          <span>· SHA-256: {c.sha256_hash.slice(0, 20)}...</span>
                        )}
                        {c.tx_hash && (
                          <span className="text-emerald-400">
                            · Block #{c.block_number} ({c.chain_mode})
                          </span>
                        )}
                        {c.complaint_id && c.complaint_status && (
                          <>
                            <span>· {c.complaint_id}</span>
                            <YouTubeComplaintStatusText status={c.complaint_status} />
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportFile(c.case_id!, 'json')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                        >
                          <FileJson className="h-3.5 w-3.5 text-blue-400" />
                          <span>Export JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportFile(c.case_id!, 'pdf')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                        >
                          <Download className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Export PDF</span>
                        </button>
                        {!c.complaint_id && (
                          <button
                            type="button"
                            onClick={() => {
                              setComplaintCaseId(
                                complaintCaseId === c.case_id ? null : c.case_id
                              );
                              setComplaintReason('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                          >
                            <FileWarning className="h-3.5 w-3.5" />
                            <span>Submit Complaint</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {complaintCaseId === c.case_id && (
                      <form
                        onSubmit={handleSubmitComplaint}
                        className="rounded-lg border border-blue-500/30 bg-slate-950/80 p-4 space-y-3"
                      >
                        {!user ? (
                          <p className="text-xs text-amber-300">
                            Please{' '}
                            <Link to="/login" className="underline font-semibold">
                              sign in
                            </Link>{' '}
                            to submit a complaint and register the SHA-256 hash on the blockchain.
                          </p>
                        ) : (
                          <>
                            <label className="block text-xs font-medium text-slate-200">
                              Complaint Description for Case {c.case_id} (anchors SHA-256 hash on{' '}
                              Ganache / Demo Ledger — never auto-reports to YouTube or police)
                            </label>
                            <textarea
                              rows={2}
                              required
                              minLength={8}
                              value={complaintReason}
                              onChange={(e) => setComplaintReason(e.target.value)}
                              placeholder="Describe why this YouTube comment violates harassment or threat policies..."
                              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setComplaintCaseId(null)}
                                className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={submittingComplaint}
                                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                              >
                                {submittingComplaint
                                  ? 'Anchoring Hash...'
                                  : 'Register Complaint & Anchor Hash'}
                              </button>
                            </div>
                          </>
                        )}
                      </form>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {nextPageToken && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleLoadNextPage}
              disabled={loadingMore}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`h-4 w-4 ${loadingMore ? 'animate-spin' : ''}`} />
              <span>{loadingMore ? 'Loading Next Page...' : 'Load Next Page of Comments'}</span>
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
