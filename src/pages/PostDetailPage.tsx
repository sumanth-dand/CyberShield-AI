import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Flag, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CategoryText, ReviewStatusText, formatUtc } from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { CommentItem, PostItem } from '../types/cybershield';

export default function PostDetailPage() {
  const { postId } = useParams<{ postId: string }>();
  const { user } = useAuth();

  const [post, setPost] = useState<PostItem | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastCreatedCaseId, setLastCreatedCaseId] = useState<string | null>(null);

  const [reportingCommentId, setReportingCommentId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportStatusMsg, setReportStatusMsg] = useState('');

  const loadData = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    setError('');
    try {
      const [postRes, commentsRes] = await Promise.all([
        api.get<{ post: PostItem }>(`/posts/${postId}`),
        api.get<{ comments: CommentItem[] }>(`/posts/${postId}/comments`),
      ]);
      setPost(postRes.data.post);
      setComments(commentsRes.data.comments);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postId || !user) return;
    setError('');
    setLastCreatedCaseId(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ comment: CommentItem; evidence: { case_id: string } | null }>(
        '/comments',
        { post_id: Number(postId), content: commentText }
      );
      setComments((prev) => [...prev, res.data.comment]);
      setCommentText('');
      if (res.data.evidence?.case_id) {
        setLastCreatedCaseId(res.data.evidence.case_id);
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingCommentId) return;
    setError('');
    setReportStatusMsg('');
    try {
      const res = await api.post<{ complaint: { case_id: string } }>('/complaints', {
        comment_id: reportingCommentId,
        reason: reportReason,
      });
      setReportStatusMsg(
        `Complaint submitted under Case ${res.data.complaint.case_id} for human SOC review.`
      );
      setReportingCommentId(null);
      setReportReason('');
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <AppShell
      title={post ? post.title : 'Post Thread'}
      breadcrumb={`Simulated Platform / Post #${postId || ''}`}
      action={
        <Link
          to="/feed"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Feed</span>
        </Link>
      }
    >
      {error && (
        <div className="mb-6 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {reportStatusMsg && (
        <div className="mb-6 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {reportStatusMsg}
        </div>
      )}

      {lastCreatedCaseId && (
        <div className="mb-6 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>
            Comment flagged by AI classifier. Digital evidence{' '}
            <strong className="font-mono">{lastCreatedCaseId}</strong> created, SHA-256 hashed, and
            anchored for human review.
          </span>
          <Link
            to={`/evidence/${lastCreatedCaseId}`}
            className="font-medium text-amber-300 underline hover:text-amber-200"
          >
            Inspect Evidence
          </Link>
        </div>
      )}

      {loading ? (
        <div className="glass-surface rounded-xl h-80 animate-pulse bg-slate-900/40" />
      ) : !post ? (
        <div className="glass-surface rounded-xl p-8 text-center text-slate-400">
          Post could not be found.
        </div>
      ) : (
        <div className="space-y-8">
          {/* Post Card */}
          <article className="glass-surface rounded-xl overflow-hidden">
            {post.media_url && post.post_type === 'image' && (
              <div className="max-h-[460px] w-full bg-slate-950 overflow-hidden border-b border-slate-800">
                <img
                  src={post.media_url}
                  alt={post.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[460px] object-cover"
                />
              </div>
            )}

            {post.media_url && post.post_type === 'video' && (
              <div className="aspect-video max-h-[480px] w-full bg-black border-b border-slate-800">
                <video
                  src={post.media_url}
                  controls
                  className="h-full w-full object-contain"
                />
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-semibold text-slate-100">{post.display_name}</span>
                <span className="font-mono text-blue-400">@{post.username}</span>
                <span aria-hidden="true">·</span>
                <span>{formatUtc(post.created_at)}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{post.post_type} post</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-50">{post.title}</h2>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-wrap">
                {post.content}
              </p>
            </div>
          </article>

          {/* Comment Composer */}
          <section className="glass-surface rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-blue-400" />
                <h3 className="text-base font-semibold text-slate-100">
                  Comment Analysis Thread ({comments.length})
                </h3>
              </div>
              <span className="text-xs text-slate-400">
                Comments are scored on submission; flagged items require human review
              </span>
            </div>

            {user ? (
              <form onSubmit={handleCommentSubmit} className="space-y-3">
                <textarea
                  required
                  minLength={2}
                  maxLength={1500}
                  rows={3}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={`Comment as @${user.username}...`}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCommentText(
                          'Great documentation on the SHA-256 canonical JSON structure. Very clean design!'
                        )
                      }
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Insert Benign Sample
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCommentText(
                          'Stop presenting your pathetic garbage here, nobody wants you in this lab and everyone laughs at you.'
                        )
                      }
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Insert Harassment Sample
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
                  >
                    <Send className="h-4 w-4" />
                    <span>{submitting ? 'Analyzing & Posting...' : 'Post Comment'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-300">
                  Sign in or select a simulated user persona to post and analyze comments.
                </p>
                <Link
                  to="/login"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Sign In
                </Link>
              </div>
            )}
          </section>

          {/* Comments List */}
          <section className="space-y-4">
            {comments.map((c) => (
              <div key={c.id} className="glass-surface rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-semibold text-slate-100">{c.display_name}</span>
                    <span className="font-mono text-blue-400">@{c.username}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatUtc(c.created_at)}</span>
                  </div>

                  {c.category && (
                    <div className="flex items-center gap-3">
                      <CategoryText category={c.category} />
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {((c.confidence || 0) * 100).toFixed(1)}%
                      </span>
                      {c.review_status && <ReviewStatusText status={c.review_status} />}
                    </div>
                  )}
                </div>

                <p className="text-sm text-slate-200 leading-relaxed">{c.content}</p>

                {c.rationale && (
                  <p className="text-xs text-slate-400">
                    Indicator note: {c.rationale} · Model: <span className="font-mono">{c.model_version}</span>
                  </p>
                )}

                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  {c.case_id ? (
                    <div className="flex flex-wrap items-center gap-3 text-slate-400 font-mono">
                      <span className="inline-flex items-center gap-1 text-blue-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Case {c.case_id}
                      </span>
                      <span>SHA-256: {c.sha256_hash?.slice(0, 14)}...</span>
                      <Link
                        to={`/evidence/${c.case_id}`}
                        className="text-blue-400 hover:text-blue-300 underline font-sans"
                      >
                        View Evidence
                      </Link>
                    </div>
                  ) : (
                    <span className="text-slate-500">Cleared · No evidence record required</span>
                  )}

                  {user && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportingCommentId(c.id);
                        setReportReason('');
                      }}
                      className="inline-flex items-center gap-1.5 text-slate-400 hover:text-amber-300 transition-colors"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>Report Harmful Content</span>
                    </button>
                  )}
                </div>

                {reportingCommentId === c.id && (
                  <form
                    onSubmit={handleReportSubmit}
                    className="mt-3 rounded-lg border border-slate-700 bg-slate-950/80 p-4 space-y-3"
                  >
                    <label className="block text-xs font-medium text-slate-200">
                      Describe why you are reporting comment #{c.id} for SOC moderation review
                    </label>
                    <textarea
                      required
                      minLength={8}
                      rows={2}
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="Explain the harassment, threat, or harmful context..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReportingCommentId(null)}
                        className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500"
                      >
                        Submit Report
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
    </AppShell>
  );
}
