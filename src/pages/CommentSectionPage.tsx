import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag, Send } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CategoryText, ReviewStatusText, formatUtc } from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { CommentItem, PostItem } from '../types/cybershield';

export default function CommentSectionPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<number | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .get<{ posts: PostItem[] }>('/posts')
      .then((res) => {
        setPosts(res.data.posts);
        if (res.data.posts.length > 0) {
          setSelectedPostId(res.data.posts[0].id);
        }
      })
      .catch((err) => setError(extractApiError(err)));
  }, []);

  useEffect(() => {
    if (!selectedPostId) return;
    api
      .get<{ comments: CommentItem[] }>(`/posts/${selectedPostId}/comments`)
      .then((res) => setComments(res.data.comments))
      .catch((err) => setError(extractApiError(err)));
  }, [selectedPostId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPostId || !user) return;
    setError('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      const res = await api.post<{ comment: CommentItem; evidence: { case_id: string } | null }>(
        '/comments',
        { post_id: selectedPostId, content }
      );
      setComments((prev) => [...prev, res.data.comment]);
      setContent('');
      if (res.data.evidence) {
        setStatusMsg(
          `Flagged as ${res.data.comment.category}. Evidence ${res.data.evidence.case_id} hashed and anchored.`
        );
      } else {
        setStatusMsg(`Analyzed as ${res.data.comment.category}.`);
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickReport = async (commentId: number) => {
    if (!user) return;
    setError('');
    setStatusMsg('');
    try {
      const res = await api.post<{ complaint: { case_id: string } }>('/complaints', {
        comment_id: commentId,
        reason: 'User flagged this comment from the Comment Stream workspace for human review.',
      });
      setStatusMsg(`Complaint logged for Case ${res.data.complaint.case_id}.`);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <AppShell
      title="Comment Section & Live Triage"
      breadcrumb="Simulated Platform / Comment Stream"
    >
      <div className="space-y-6">
        <div className="glass-surface rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-400">Active Post Thread</label>
            <select
              value={selectedPostId || ''}
              onChange={(e) => setSelectedPostId(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {posts.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} — {p.title} (@{p.username})
                </option>
              ))}
            </select>
          </div>
          {selectedPostId && (
            <Link
              to={`/posts/${selectedPostId}`}
              className="text-sm text-blue-400 hover:text-blue-300 whitespace-nowrap"
            >
              Open Full Post View
            </Link>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-lg border border-blue-500/40 bg-blue-950/40 px-4 py-3 text-sm text-blue-200">
            {statusMsg}
          </div>
        )}

        <div className="glass-surface rounded-xl p-5">
          {user ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              <textarea
                required
                minLength={2}
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={`Write a comment on Post #${selectedPostId || ''} as @${user.username}...`}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{submitting ? 'Submitting...' : 'Submit & Analyze'}</span>
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-300">
              <Link to="/login" className="text-blue-400 underline">
                Sign in
              </Link>{' '}
              to submit new comments and test automatic SHA-256 evidence creation.
            </p>
          )}
        </div>

        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.id} className="glass-surface rounded-xl p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-400">
                  <span className="font-semibold text-slate-100">@{c.username}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatUtc(c.created_at)}</span>
                </div>
                <div className="flex items-center gap-3">
                  {c.category && <CategoryText category={c.category} />}
                  {c.confidence !== null && (
                    <span className="font-mono tabular-nums text-slate-400">
                      {(c.confidence * 100).toFixed(1)}%
                    </span>
                  )}
                  {c.review_status && <ReviewStatusText status={c.review_status} />}
                </div>
              </div>
              <p className="text-sm text-slate-200">{c.content}</p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
                {c.case_id ? (
                  <Link to={`/evidence/${c.case_id}`} className="font-mono text-blue-400 hover:underline">
                    Evidence Case {c.case_id}
                  </Link>
                ) : (
                  <span className="text-slate-500">No evidence case generated</span>
                )}
                {user && (
                  <button
                    type="button"
                    onClick={() => handleQuickReport(c.id)}
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-amber-300"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Report</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
