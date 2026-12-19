import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu, ExternalLink, Info, RefreshCw, Sparkles, Youtube } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CategoryText, ReviewStatusText, formatUtc } from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { BullyingCategory, DetectionRecord } from '../types/cybershield';

const CATEGORIES: ('All' | BullyingCategory)[] = [
  'All',
  'Non-bullying',
  'Insulting Language',
  'Harassment',
  'Threatening Language',
  'Hate-related Language',
];

export default function DetectionResultsPage() {
  const { systemStatus } = useAuth();
  const [results, setResults] = useState<DetectionRecord[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'All' | BullyingCategory>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // YouTube Video URL Automatic Detection
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [ytFetching, setYtFetching] = useState(false);
  const [activeYtScanId, setActiveYtScanId] = useState<number | null>(null);
  const [ytMessage, setYtMessage] = useState('');
  const [ytWarning, setYtWarning] = useState<string | null>(null);

  // Interactive Sandbox
  const [sandboxText, setSandboxText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [sandboxOut, setSandboxOut] = useState<{
    category: string;
    confidence: number;
    is_flagged: boolean;
    model_version: string;
    inference_mode: string;
    rationale: string;
    detected_at: string;
    disclaimer: string;
  } | null>(null);

  const loadResults = useCallback(() => {
    setLoading(true);
    api
      .get<{ results: DetectionRecord[] }>('/detection/results', {
        params: categoryFilter !== 'All' ? { category: categoryFilter } : {},
      })
      .then((res) => setResults(res.data.results))
      .catch((err) => setError(extractApiError(err)))
      .finally(() => setLoading(false));
  }, [categoryFilter]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  useEffect(() => {
    if (!activeYtScanId) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.get<{
          scan: {
            id: number;
            video_id: string;
            total_fetched: number;
            flagged_count: number;
            pages_fetched?: number;
            status?: string;
            partial_warning?: string | null;
          };
          is_processing?: boolean;
        }>(`/youtube/scans/${activeYtScanId}`);
        if (cancelled) return;
        const sc = res.data.scan;
        const stillProcessing = Boolean(res.data.is_processing || sc.status === 'processing');
        const pages = sc.pages_fetched ?? 1;
        setYtMessage(
          stillProcessing
            ? `Fetching remaining comment pages for video ${sc.video_id}... ${sc.total_fetched} comment(s) analyzed across ${pages} page(s) so far (${sc.flagged_count} flagged & hashed on ledger).`
            : `Analyzed ${sc.total_fetched} accessible comment(s) across ${pages} page(s) for video ${sc.video_id}. Flagged ${sc.flagged_count} item(s) as digital evidence and registered SHA-256 hashes on ledger.`
        );
        setYtWarning(sc.partial_warning ?? null);
        loadResults();
        if (!stillProcessing) {
          setActiveYtScanId(null);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeYtScanId, loadResults]);

  const handleYouTubeDetectAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrl.trim()) return;
    setError('');
    setYtMessage('');
    setYtWarning(null);
    setActiveYtScanId(null);
    setYtFetching(true);
    try {
      const res = await api.post<{
        scan: {
          id: number;
          video_id: string;
          total_fetched: number;
          flagged_count: number;
          pages_fetched?: number;
          status?: string;
          partial_warning?: string | null;
        };
        pages_fetched: number;
        partial_warning: string | null;
        is_processing?: boolean;
      }>('/youtube/fetch', {
        video_input: youtubeUrl.trim(),
      });
      const sc = res.data.scan;
      const stillProcessing = Boolean(res.data.is_processing || sc.status === 'processing');
      const pages = sc.pages_fetched ?? res.data.pages_fetched ?? 1;
      setYtMessage(
        stillProcessing
          ? `Initial ${sc.total_fetched} comment(s) analyzed for video ${sc.video_id} (${sc.flagged_count} flagged). Continuing full pagination across remaining pages...`
          : `Analyzed ${sc.total_fetched} accessible comment(s) across ${pages} page(s) for video ${sc.video_id}. Flagged ${sc.flagged_count} item(s) as digital evidence and registered SHA-256 hashes on ledger.`
      );
      setYtWarning(sc.partial_warning ?? res.data.partial_warning ?? null);
      if (stillProcessing) {
        setActiveYtScanId(sc.id);
      }
      loadResults();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setYtFetching(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAnalyzing(true);
    try {
      const res = await api.post('/detection/analyze', { text: sandboxText });
      setSandboxOut(res.data);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <AppShell title="AI Detection Results & Analyzer" breadcrumb="AI Engine / Detection Results">
      <div className="space-y-8">
        {/* Honest Demo Mode Disclosure */}
        <div className="glass-surface rounded-xl p-4 flex items-start gap-3">
          <Info className="h-5 w-5 text-blue-400 mt-0.5 shrink-0" />
          <div className="text-sm text-slate-300 space-y-1">
            <p className="font-medium text-slate-100">
              Active Classifier Mode:{' '}
              {systemStatus?.ai_mode === 'gemini-assisted-demo'
                ? 'Gemini API Demo Classifier (Fine-tuned PyTorch BERT offline)'
                : 'Local Heuristic Demo Classifier (Fine-tuned PyTorch BERT offline)'}
            </p>
            <p className="text-xs text-slate-400">
              Production BERT training and TF-IDF baseline scripts reside in{' '}
              <span className="font-mono text-slate-300">CyberShield-AI/ai_model/</span>. AI
              outputs are moderation indicators requiring human review and never prove wrongdoing.
            </p>
          </div>
        </div>

        {/* YouTube Video URL Automatic Detection */}
        <section className="glass-surface rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Youtube className="h-4 w-4 text-red-400" />
            <h2 className="text-base font-semibold text-slate-100">
              YouTube Video Comment Auto-Detection
            </h2>
          </div>
          <form onSubmit={handleYouTubeDetectAll} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="Paste YouTube video URL (e.g. https://www.youtube.com/watch?v=...) or 11-char ID"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={ytFetching}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${ytFetching ? 'animate-spin' : ''}`} />
              <span>{ytFetching ? 'Fetching & Detecting...' : 'Detect All Comments'}</span>
            </button>
          </form>
          <p className="text-xs text-slate-400">
            Fetches all accessible comments and replies across all YouTube Data API v3 pages,
            classifies every comment, creates SHA-256 evidence for flagged items, and registers hashes
            on Ganache / Demo Ledger.
          </p>
          {ytMessage && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
              {ytMessage}
            </div>
          )}
          {ytWarning && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
              {ytWarning}
            </div>
          )}
        </section>

        {/* Interactive Classification Sandbox */}
        <section className="glass-surface rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-400" />
            <h2 className="text-base font-semibold text-slate-100">Interactive Comment Classifier</h2>
          </div>

          <form onSubmit={handleAnalyze} className="space-y-3">
            <textarea
              required
              minLength={2}
              rows={3}
              value={sandboxText}
              onChange={(e) => setSandboxText(e.target.value)}
              placeholder="Paste or type a sample comment to evaluate across the 5 cyberbullying classes..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSandboxText('If you enter the campus lab tomorrow I will smash your laptop.')
                  }
                  className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Threat Example
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSandboxText('Your research methodology section is well structured and reproducible.')
                  }
                  className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Non-bullying Example
                </button>
              </div>
              <button
                type="submit"
                disabled={analyzing}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                <span>{analyzing ? 'Analyzing...' : 'Analyze Text'}</span>
              </button>
            </div>
          </form>

          {sandboxOut && (
            <div className="rounded-lg border border-slate-700/80 bg-slate-900/70 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CategoryText category={sandboxOut.category} />
                <span className="font-mono text-xs tabular-nums text-slate-300">
                  Confidence: {(sandboxOut.confidence * 100).toFixed(2)}% · {sandboxOut.model_version}
                </span>
              </div>
              <p className="text-sm text-slate-300">{sandboxOut.rationale}</p>
              <p className="text-xs text-amber-300">{sandboxOut.disclaimer}</p>
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Filter Bar + Table */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="glass-surface rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Comment &amp; Author</th>
                  <th className="py-3 px-4 font-medium">Predicted Category</th>
                  <th className="py-3 px-4 font-medium text-right">Confidence</th>
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Review Status</th>
                  <th className="py-3 px-4 font-medium">Model &amp; Case</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      Loading detection logs...
                    </td>
                  </tr>
                ) : results.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      No analyzed comments found for this category.
                    </td>
                  </tr>
                ) : (
                  results.map((r) => (
                    <tr
                      key={`${r.source || 'platform'}-${r.id}`}
                      className="hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="text-slate-100 line-clamp-2">{r.original_comment}</p>
                        <p className="mt-1 text-xs text-slate-400 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-blue-400">
                            {r.source === 'youtube' ? r.public_username : `@${r.public_username}`}
                          </span>
                          <span>·</span>
                          {r.source === 'youtube' && r.video_id ? (
                            <a
                              href={r.video_url || `https://www.youtube.com/watch?v=${r.video_id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-slate-300 hover:text-blue-300 hover:underline"
                            >
                              <span>YouTube ({r.video_id})</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <Link to={`/posts/${r.post_id}`} className="hover:underline">
                              Post #{r.post_id}
                            </Link>
                          )}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <CategoryText category={r.category} />
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                        {(r.confidence * 100).toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatUtc(r.detected_at)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <ReviewStatusText status={r.review_status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <p className="font-mono text-slate-300">{r.model_version}</p>
                        {r.case_id && (
                          <Link
                            to={`/evidence/${r.case_id}`}
                            className="font-mono text-blue-400 hover:underline"
                          >
                            {r.case_id}
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
