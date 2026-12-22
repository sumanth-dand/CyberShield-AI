import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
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
import { api, extractApiError } from '../lib/api';
import type { YouTubeCommentRecord, YouTubeScanRecord } from '../types/cybershield';

interface BreakdownCounts {
  total: number;
  harmful: number;
  nonBullying: number;
  insulting: number;
  harassment: number;
  threatening: number;
  hateRelated: number;
}

const SAMPLE_DEMO_COUNTS: BreakdownCounts = {
  total: 240,
  harmful: 32,
  nonBullying: 208,
  insulting: 12,
  harassment: 10,
  threatening: 6,
  hateRelated: 4,
};

function computeCountsFromComments(comments: YouTubeCommentRecord[]): BreakdownCounts {
  let harmful = 0;
  let nonBullying = 0;
  let insulting = 0;
  let harassment = 0;
  let threatening = 0;
  let hateRelated = 0;

  for (const c of comments) {
    const cat = c.ai_category;
    if (cat === 'Normal' || c.is_harmful === 0) {
      nonBullying += 1;
      continue;
    }

    harmful += 1;
    if (cat === 'Insulting' || cat === 'Toxic') {
      insulting += 1;
    } else if (cat === 'Harassment' || cat === 'Cyberbullying') {
      harassment += 1;
    } else if (cat === 'Threatening') {
      threatening += 1;
    } else if (cat === 'Hate Speech') {
      hateRelated += 1;
    }
  }

  return {
    total: comments.length,
    harmful,
    nonBullying,
    insulting,
    harassment,
    threatening,
    hateRelated,
  };
}

export function YouTubeAnalysisSection() {
  const [videoUrl, setVideoUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState<string | null>(null);

  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [activeScan, setActiveScan] = useState<YouTubeScanRecord | null>(null);
  const [liveComments, setLiveComments] = useState<YouTubeCommentRecord[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Poll background full-pagination scan when initial batch returns status === 'processing'
  useEffect(() => {
    if (!isProcessing || !activeScan?.id) return;
    let cancelled = false;
    const scanId = activeScan.id;

    const timer = window.setInterval(async () => {
      try {
        const res = await api.get<{
          scan: YouTubeScanRecord;
          comments: YouTubeCommentRecord[];
          is_processing?: boolean;
        }>(`/youtube/scans/${scanId}`);
        if (cancelled) return;
        const sc = res.data.scan;
        setActiveScan(sc);
        setLiveComments(res.data.comments);
        setWarning(sc.partial_warning ?? null);
        const stillProcessing = Boolean(res.data.is_processing || sc.status === 'processing');
        setIsProcessing(stillProcessing);
      } catch {
        // Keep displaying current retrieved results if a single poll fails transiently
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isProcessing, activeScan?.id]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = videoUrl.trim();
    if (!trimmed) {
      setError('Please enter a valid YouTube video URL or 11-character video ID.');
      return;
    }

    setLoading(true);
    setError('');
    setWarning(null);
    setIsProcessing(false);

    try {
      const res = await api.post<{
        scan: YouTubeScanRecord;
        comments: YouTubeCommentRecord[];
        partial_warning?: string | null;
        is_processing?: boolean;
      }>('/youtube/fetch', {
        video_input: trimmed,
      });

      const sc = res.data.scan;
      setMode('live');
      setActiveScan(sc);
      setLiveComments(res.data.comments || []);
      setWarning(res.data.partial_warning || sc.partial_warning || null);
      setIsProcessing(Boolean(res.data.is_processing || sc.status === 'processing'));
    } catch (err) {
      // Never substitute fake live results on API failure
      setError(extractApiError(err, 'Unable to analyze comments for this YouTube video.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetToDemo = () => {
    setMode('demo');
    setActiveScan(null);
    setLiveComments([]);
    setIsProcessing(false);
    setError('');
    setWarning(null);
  };

  const counts = useMemo<BreakdownCounts>(() => {
    if (mode === 'live') {
      return computeCountsFromComments(liveComments);
    }
    return SAMPLE_DEMO_COUNTS;
  }, [mode, liveComments]);

  const chartData = useMemo(
    () => [
      { label: 'Non-bullying', count: counts.nonBullying, fill: '#10b981' },
      { label: 'Insulting', count: counts.insulting, fill: '#f59e0b' },
      { label: 'Harassment', count: counts.harassment, fill: '#f97316' },
      { label: 'Threatening', count: counts.threatening, fill: '#ef4444' },
      { label: 'Hate-related', count: counts.hateRelated, fill: '#8b5cf6' },
    ],
    [counts]
  );

  const flaggedExamples = useMemo(
    () => liveComments.filter((c) => c.is_harmful === 1).slice(0, 3),
    [liveComments]
  );

  const categoryBreakdownCards = [
    {
      label: 'Insulting language',
      value: counts.insulting,
      barColor: 'bg-amber-400',
      textColor: 'text-amber-300',
    },
    {
      label: 'Harassment',
      value: counts.harassment,
      barColor: 'bg-orange-400',
      textColor: 'text-orange-300',
    },
    {
      label: 'Threatening language',
      value: counts.threatening,
      barColor: 'bg-red-400',
      textColor: 'text-red-300',
    },
    {
      label: 'Hate-related language',
      value: counts.hateRelated,
      barColor: 'bg-violet-400',
      textColor: 'text-violet-300',
    },
  ];

  const harmfulPct = counts.total > 0 ? ((counts.harmful / counts.total) * 100).toFixed(1) : '0.0';
  const safePct = counts.total > 0 ? ((counts.nonBullying / counts.total) * 100).toFixed(1) : '0.0';

  return (
    <section
      id="youtube-analysis"
      className="scroll-mt-20 relative border-t border-slate-800/70 bg-[#0A1326]/70 py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-6">
        {/* Section Heading */}
        <div className="mx-auto max-w-3xl text-center space-y-3 mb-12">
          <p className="text-xs font-semibold tracking-[0.14em] text-blue-400">
            YOUTUBE COMMENT ANALYSIS
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
            Analyze YouTube Comments with AI
          </h2>
          <p className="text-lg font-medium text-slate-200">
            Discover harmful interactions and help create safer YouTube communities.
          </p>
          <p className="text-base text-slate-400 leading-relaxed">
            Enter a YouTube video link and let CyberShield AI analyze accessible comments to
            identify potentially harmful language.
          </p>
        </div>

        {/* Prominent Analysis Card */}
        <div className="glass-surface mx-auto max-w-6xl rounded-3xl p-6 sm:p-8 lg:p-10 shadow-[0_24px_70px_-28px_rgba(0,0,0,0.75)] space-y-8">
          {/* URL Input Form */}
          <form onSubmit={handleAnalyze} className="space-y-3">
            <label
              htmlFor="landing-youtube-url"
              className="flex items-center gap-2 text-sm font-medium text-slate-200"
            >
              <Youtube className="h-4.5 w-4.5 text-red-400 shrink-0" />
              <span>YouTube Video URL or Video ID</span>
            </label>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Youtube className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-red-400/90" />
                <input
                  id="landing-youtube-url"
                  type="text"
                  required
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or paste an 11-character ID"
                  className="w-full min-h-[52px] rounded-xl border border-slate-700/90 bg-[#080F1F]/90 pl-12 pr-4 py-3 text-sm sm:text-base text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_-10px_rgba(59,130,246,0.7)] hover:from-blue-400 hover:to-violet-400 disabled:opacity-65 disabled:cursor-not-allowed transition-all duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Analyzing Comments...</span>
                  </>
                ) : (
                  <>
                    <BarChart3 className="h-4.5 w-4.5" />
                    <span>Analyze Comments</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Connected to the official YouTube Data API v3 through our backend server. API keys
                never leave the server.
              </span>
              {mode === 'live' && (
                <button
                  type="button"
                  onClick={handleResetToDemo}
                  className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Show sample demonstration</span>
                </button>
              )}
            </div>
          </form>

          {/* Loading / Error / Warning Messages */}
          {loading && (
            <div className="rounded-xl border border-blue-500/35 bg-blue-950/35 px-4 py-3.5 flex items-center gap-3 text-sm text-blue-100">
              <Loader2 className="h-4.5 w-4.5 animate-spin text-blue-400 shrink-0" />
              <span>
                Fetching publicly accessible comments from YouTube and running AI classification...
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3.5 flex items-start gap-3 text-sm text-red-200">
              <AlertTriangle className="h-4.5 w-4.5 text-red-400 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium text-red-100">Analysis could not be completed</p>
                <p className="text-xs sm:text-sm text-red-200/90">{error}</p>
              </div>
            </div>
          )}

          {warning && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-4 py-3 text-xs sm:text-sm text-amber-200">
              {warning}
            </div>
          )}

          {/* Results Dashboard */}
          <div className="space-y-6 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base sm:text-lg font-semibold text-white">
                    {mode === 'demo'
                      ? 'Sample Analysis Dashboard'
                      : `Live Analysis Result · Video ${activeScan?.video_id}`}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      mode === 'demo' ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    <span aria-hidden="true">·</span>
                    <span>
                      {mode === 'demo'
                        ? 'Demonstration Data Only'
                        : isProcessing
                          ? `Scanning remaining pages (${activeScan?.pages_fetched ?? 1} fetched so far)...`
                          : `Completed across ${activeScan?.pages_fetched ?? 1} page(s)`}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {mode === 'demo'
                    ? 'Illustrative preview showing how comments are organized. Paste a real YouTube link above to run live analysis.'
                    : 'Real results returned by the backend YouTube Data API v3 and classification pipeline. Flagged comments are preserved with SHA-256 hashes.'}
                </p>
              </div>

              {mode === 'live' && (
                <Link
                  to="/youtube"
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
                >
                  <span>Inspect full comment feed</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            {/* 3 Primary Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-[#0B1428]/90 border border-slate-800/90 p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Total comments analyzed</span>
                  <MessageSquare className="h-4 w-4 text-blue-400" />
                </div>
                <p className="text-3xl font-bold tabular-nums text-white">{counts.total}</p>
                <p className="text-xs text-slate-500">
                  {mode === 'demo' ? 'Sample dataset' : 'Accessible comments & replies'}
                </p>
              </div>

              <div className="rounded-2xl bg-[#0B1428]/90 border border-slate-800/90 p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Potentially harmful comments</span>
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                </div>
                <p className="text-3xl font-bold tabular-nums text-amber-400">{counts.harmful}</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {harmfulPct}% flagged for human review
                </p>
              </div>

              <div className="rounded-2xl bg-[#0B1428]/90 border border-slate-800/90 p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Non-bullying comments</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="text-3xl font-bold tabular-nums text-emerald-400">
                  {counts.nonBullying}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {safePct}% classified as benign
                </p>
              </div>
            </div>

            {/* Category Breakdown + Distribution Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
                {categoryBreakdownCards.map((item) => {
                  const pct = counts.total > 0 ? Math.min(100, (item.value / Math.max(counts.harmful, 1)) * 100) : 0;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl bg-[#0B1428]/80 border border-slate-800/80 px-4 py-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-200 font-medium">{item.label}</span>
                        <span className={`font-mono font-semibold tabular-nums ${item.textColor}`}>
                          {item.value}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${item.barColor} transition-all duration-300`}
                          style={{ width: `${item.value === 0 ? 0 : Math.max(6, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-7 rounded-2xl bg-[#0B1428]/85 border border-slate-800/80 p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Category Breakdown</h4>
                    <p className="text-xs text-slate-400">
                      Counts across non-bullying and flagged language categories
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                    <span>{mode === 'demo' ? 'Sample Preview' : 'Live Scan'}</span>
                  </span>
                </div>

                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      margin={{ top: 8, right: 12, left: -18, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#94A3B8', fontSize: 11 }}
                        interval={0}
                      />
                      <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                      <Tooltip
                        cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          borderColor: '#334155',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: '#F8FAFC',
                        }}
                      />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                        {chartData.map((entry) => (
                          <Cell key={entry.label} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Live Flagged Preview Rows (only shown after a real scan) */}
            {mode === 'live' && flaggedExamples.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">
                    Recent Flagged Comments (Preserved for Human Review)
                  </h4>
                  <Link to="/evidence" className="text-xs text-blue-400 hover:underline">
                    Open Evidence Vault
                  </Link>
                </div>
                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#0B1428]/70">
                  {flaggedExamples.map((c) => (
                    <div key={c.youtube_comment_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                      <div className="min-w-0 space-y-1">
                        <p className="text-slate-100 line-clamp-2">{c.comment_text}</p>
                        <p className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{c.author_display_name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-medium">{c.ai_category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {(c.confidence * 100).toFixed(1)}%
                          </span>
                        </p>
                      </div>
                      {c.case_id && (
                        <Link
                          to={`/evidence/${c.case_id}`}
                          className="font-mono text-xs text-blue-400 hover:underline shrink-0"
                        >
                          {c.case_id}
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
