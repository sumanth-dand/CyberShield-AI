import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText, MessageSquare, User as UserIcon } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CategoryText, ReviewStatusText, formatUtc } from '../components/CategoryLabel';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';

interface ProfileData {
  user: {
    id: number;
    username: string;
    display_name: string;
    role: string;
    bio: string;
    avatar_url: string;
    created_at: string;
  };
  posts: { id: number; title: string; post_type: string; created_at: string }[];
  comments: {
    id: number;
    post_id: number;
    post_title: string;
    content: string;
    created_at: string;
    category: string | null;
    confidence: number | null;
    review_status: string | null;
    case_id: string | null;
  }[];
  complaints: {
    id: number;
    case_id: string;
    reason: string;
    status: string;
    category: string;
    created_at: string;
  }[];
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api
      .get<ProfileData>('/profile/me')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractApiError(err)));
  }, [user]);

  const downloadPdf = async (caseId: string) => {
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

  return (
    <AppShell title="User Profile" breadcrumb="Simulated Platform / Profile">
      {!user ? (
        <div className="glass-surface rounded-xl p-8 max-w-xl space-y-4">
          <p className="text-sm text-slate-300">
            Sign in to view your simulated profile, authored posts, own comment detection history,
            and complaint statuses.
          </p>
          <Link
            to="/login"
            className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {/* Profile Header */}
          <section className="glass-surface rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.display_name}
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-xl object-cover border border-slate-700 shrink-0"
              />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                <UserIcon className="h-7 w-7 text-slate-400" />
              </div>
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-50">{user.display_name}</h2>
                <span className="font-mono text-sm text-blue-400">@{user.username}</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-xs text-slate-400 uppercase">{user.role}</span>
              </div>
              <p className="text-sm text-slate-300">{user.bio || 'Simulated platform participant.'}</p>
              <p className="text-xs text-slate-500">Joined {formatUtc(user.created_at)}</p>
            </div>
          </section>

          {/* My Comments & AI Status */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-400" />
              <h3 className="text-base font-semibold text-slate-100">
                My Comments ({data?.comments.length ?? 0})
              </h3>
            </div>
            <div className="glass-surface rounded-xl overflow-hidden divide-y divide-slate-800/80">
              {!data || data.comments.length === 0 ? (
                <p className="p-6 text-sm text-slate-400">You have not posted any comments yet.</p>
              ) : (
                data.comments.map((c) => (
                  <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <Link
                        to={`/posts/${c.post_id}`}
                        className="text-xs text-blue-400 hover:underline"
                      >
                        On Post #{c.post_id}: {c.post_title}
                      </Link>
                      <p className="text-sm text-slate-200">{c.content}</p>
                      <p className="text-xs text-slate-500">{formatUtc(c.created_at)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {c.category && <CategoryText category={c.category} />}
                      {c.review_status && <ReviewStatusText status={c.review_status} />}
                      {c.case_id && (
                        <Link
                          to={`/evidence/${c.case_id}`}
                          className="font-mono text-xs text-blue-400 hover:underline"
                        >
                          {c.case_id}
                        </Link>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* My Posts & Complaints */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-400" />
                <h3 className="text-base font-semibold text-slate-100">
                  My Posts ({data?.posts.length ?? 0})
                </h3>
              </div>
              <div className="glass-surface rounded-xl divide-y divide-slate-800/80">
                {!data || data.posts.length === 0 ? (
                  <p className="p-5 text-sm text-slate-400">No posts authored yet.</p>
                ) : (
                  data.posts.map((p) => (
                    <Link
                      key={p.id}
                      to={`/posts/${p.id}`}
                      className="block p-4 hover:bg-slate-800/40 transition-colors"
                    >
                      <p className="text-sm font-medium text-slate-100">{p.title}</p>
                      <p className="mt-1 text-xs text-slate-400 capitalize">
                        {p.post_type} · {formatUtc(p.created_at)}
                      </p>
                    </Link>
                  ))
                )}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-base font-semibold text-slate-100">
                Submitted Complaints ({data?.complaints.length ?? 0})
              </h3>
              <div className="glass-surface rounded-xl divide-y divide-slate-800/80">
                {!data || data.complaints.length === 0 ? (
                  <p className="p-5 text-sm text-slate-400">No complaints submitted yet.</p>
                ) : (
                  data.complaints.map((comp) => (
                    <div key={comp.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-blue-400">{comp.case_id}</span>
                          <span aria-hidden="true">·</span>
                          <ReviewStatusText status={comp.status} />
                        </div>
                        <p className="text-sm text-slate-200 truncate">{comp.reason}</p>
                      </div>
                      {comp.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => downloadPdf(comp.case_id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30 shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
