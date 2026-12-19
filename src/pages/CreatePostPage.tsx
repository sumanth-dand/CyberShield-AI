import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileUp, Send, Shield } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';
import type { PostItem } from '../types/cybershield';

const ALLOWED_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'image/jpeg',
  'image/png',
  'image/webp',
];
const MAX_BYTES = 25 * 1024 * 1024;

export default function CreatePostPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const selected = e.target.files?.[0] || null;
    if (!selected) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(selected.type)) {
      setError('Unsupported file format. Allowed: MP4, WebM, MOV, JPG, PNG, WebP.');
      setFile(null);
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File exceeds the 25 MB upload limit.');
      setFile(null);
      return;
    }
    setFile(selected);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError('');
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('content', content);
      if (file) {
        formData.append('media', file);
      }
      const res = await api.post<{ post: PostItem }>('/posts', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      navigate(`/posts/${res.data.post.id}`);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Create Text or Video Post" breadcrumb="Simulated Platform / Create Post">
      {!user ? (
        <div className="glass-surface rounded-xl p-8 max-w-xl space-y-4">
          <div className="flex items-center gap-2 text-slate-100 font-semibold">
            <Shield className="h-5 w-5 text-blue-400" />
            <span>Sign In Required</span>
          </div>
          <p className="text-sm text-slate-300">
            Please sign in or enter a simulated persona before publishing text or video posts.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
          >
            Go to Sign In
          </Link>
        </div>
      ) : (
        <div className="glass-surface rounded-xl p-6 sm:p-8 max-w-2xl">
          <div className="pb-5 border-b border-slate-800">
            <h2 className="text-lg font-semibold text-slate-50">
              Publish as @{user.username}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Supported media uploads are validated for MIME type and capped at 25 MB. All incoming
              comments on your post will be analyzed automatically.
            </p>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">Post Title</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Demo Video: Testing Smart Contract Verification"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Post Body / Research Context
              </label>
              <textarea
                required
                minLength={5}
                maxLength={3000}
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write your post text..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Optional Video or Image Attachment (MP4, WebM, MOV, JPG, PNG, WebP · Max 25 MB)
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-dashed border-slate-700 bg-slate-950/50 px-4 py-4 hover:border-blue-500/60 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <FileUp className="h-5 w-5 text-blue-400 shrink-0" />
                  <span className="text-sm text-slate-300 truncate">
                    {file
                      ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`
                      : 'Choose a video or image file from your device'}
                  </span>
                </div>
                <input
                  type="file"
                  accept=".mp4,.webm,.mov,.jpg,.jpeg,.png,.webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Link
                to="/feed"
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Publishing...' : 'Publish Post'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
