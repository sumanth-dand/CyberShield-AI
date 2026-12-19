import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Youtube,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { formatUtc } from '../components/CategoryLabel';
import { api, extractApiError } from '../lib/api';
import type { PostItem } from '../types/cybershield';

export default function HomeFeedPage() {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'text' | 'video' | 'image'>('all');
  const [search, setSearch] = useState('');

  const [ytUrl, setYtUrl] = useState('');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState('');
  const [ytSummary, setYtSummary] = useState<{
    scan_id: number;
    video_id: string;
    total: number;
    flagged: number;
    pages: number;
    processing: boolean;
    warning: string | null;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .get<{ posts: PostItem[] }>('/posts')
      .then((res) => setPosts(res.data.posts))
      .catch((err) => setError(extractApiError(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!ytSummary?.processing || !ytSummary.scan_id) return;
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
        }>(`/youtube/scans/${ytSummary.scan_id}`);
        if (cancelled) return;
        const sc = res.data.scan;
        const stillProcessing = Boolean(res.data.is_processing || sc.status === 'processing');
        setYtSummary({
          scan_id: sc.id,
          video_id: sc.video_id,
          total: sc.total_fetched,
          flagged: sc.flagged_count,
          pages: sc.pages_fetched ?? 1,
          processing: stillProcessing,
          warning: sc.partial_warning ?? null,
        });
      } catch {
        // Keep current summary if transient poll fails
      }
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [ytSummary?.processing, ytSummary?.scan_id]);

  const handleYouTubeScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim()) return;
    setYtLoading(true);
    setYtError('');
    setYtSummary(null);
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
      }>('/youtube/fetch', { video_input: ytUrl.trim() });
      const sc = res.data.scan;
      setYtSummary({
        scan_id: sc.id,
        video_id: sc.video_id,
        total: sc.total_fetched,
        flagged: sc.flagged_count,
        pages: sc.pages_fetched ?? res.data.pages_fetched ?? 1,
        processing: Boolean(res.data.is_processing || sc.status === 'processing'),
        warning: sc.partial_warning ?? res.data.partial_warning ?? null,
      });
    } catch (err) {
      setYtError(extractApiError(err));
    } finally {
      setYtLoading(false);
    }
  };

  const filtered = useMemo(() => {
    return posts.filter((p) => {
      if (filterType !== 'all' && p.post_type !== filterType) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [posts, filterType, search]);

  return (
    <AppShell
      title="Social Media Home Feed"
      breadcrumb="Simulated Platform / Feed"
      action={
        <Link
          to="/create-post"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Post</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Simple YouTube Video URL Automatic Comment Detection Bar */}
        <form onSubmit={handleYouTubeScan} className="glass-surface rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200 shrink-0">
              <Youtube className="h-4 w-4 text-red-400" />
              <span>YouTube URL Auto-Detect</span>
            </div>
            <input
              type="text"
              required
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder="Paste a YouTube video URL to fetch and analyze all accessible comments..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={ytLoading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${ytLoading ? 'animate-spin' : ''}`} />
              <span>{ytLoading ? 'Fetching & Analyzing...' : 'Analyze All Comments'}</span>
            </button>
          </div>
          {ytError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2 text-xs text-red-200">
              {ytError}
            </div>
          )}
          {ytSummary && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span>
                  Video <span className="font-mono font-semibold">{ytSummary.video_id}</span>:
                  analyzed {ytSummary.total} comment(s) across {ytSummary.pages} page(s);{' '}
                  {ytSummary.flagged} flagged &amp; hashed on ledger.
                  {ytSummary.processing && (
                    <span className="ml-1 text-blue-300">
                      (Scanning remaining pages in background...)
                    </span>
                  )}
                </span>
                {ytSummary.warning && (
                  <p className="mt-1 text-amber-300">{ytSummary.warning}</p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link to="/detections" className="font-medium text-blue-300 hover:underline">
                  View Results
                </Link>
                <Link to="/youtube" className="font-medium text-blue-300 hover:underline">
                  Open YouTube View
                </Link>
              </div>
            </div>
          )}
        </form>

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-900/90 p-1 border border-slate-800 self-start">
            {(['all', 'text', 'image', 'video'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  filterType === t
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search posts or @username..."
              className="w-full rounded-lg border border-slate-800 bg-slate-900/70 pl-9 pr-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="glass-surface rounded-xl h-72 animate-pulse bg-slate-900/40" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-surface rounded-xl p-10 text-center space-y-3">
            <p className="text-base font-medium text-slate-200">No posts match your current filter</p>
            <p className="text-sm text-slate-400">
              Adjust your search query or publish a new text or video post to test live comment analysis.
            </p>
            <Link
              to="/create-post"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
            >
              Create First Post
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filtered.map((post) => (
              <article
                key={post.id}
                className="glass-surface rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {post.media_url && post.post_type === 'image' && (
                    <div className="aspect-video w-full bg-slate-900 overflow-hidden border-b border-slate-800/80">
                      <img
                        src={post.media_url}
                        alt={post.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  {post.media_url && post.post_type === 'video' && (
                    <div className="aspect-video w-full bg-black border-b border-slate-800/80">
                      <video
                        src={post.media_url}
                        controls
                        preload="metadata"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}

                  <div className="p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-medium text-slate-200">{post.display_name}</span>
                      <span className="font-mono">@{post.username}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatUtc(post.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 capitalize">
                        {post.post_type === 'video' && <Film className="h-3.5 w-3.5" />}
                        {post.post_type === 'image' && <ImageIcon className="h-3.5 w-3.5" />}
                        {post.post_type}
                      </span>
                    </div>

                    <h2 className="text-lg font-semibold text-slate-50 leading-snug">
                      <Link to={`/posts/${post.id}`} className="hover:text-blue-300 transition-colors">
                        {post.title}
                      </Link>
                    </h2>
                    <p className="text-sm text-slate-300 leading-relaxed line-clamp-3">
                      {post.content}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>{post.comment_count} comments</span>
                    </span>
                    {post.flagged_count > 0 && (
                      <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>{post.flagged_count} flagged</span>
                      </span>
                    )}
                  </div>

                  <Link
                    to={`/posts/${post.id}`}
                    className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                  >
                    <span>Open Thread</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
