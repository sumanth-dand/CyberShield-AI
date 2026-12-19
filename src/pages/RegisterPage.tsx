import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';

interface SimUser {
  id: number;
  username: string;
  display_name: string;
  bio: string;
}

export default function RegisterPage() {
  const { register, loginSimulated } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [simUsers, setSimUsers] = useState<SimUser[]>([]);

  useEffect(() => {
    api
      .get<{ users: SimUser[] }>('/auth/simulated-users')
      .then((res) => setSimUsers(res.data.users))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await register({ username, display_name: displayName, password, bio });
      navigate('/feed');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSim = async (simUsername: string) => {
    setError('');
    try {
      await loginSimulated(simUsername);
      navigate('/feed');
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 glass-surface rounded-xl p-6 sm:p-8">
          <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <Link to="/" className="inline-flex items-center gap-2 text-base font-bold text-slate-50">
              <Shield className="h-5 w-5 text-blue-400" />
              <span>CyberShield AI</span>
            </Link>
            <Link to="/login" className="text-sm text-blue-400 hover:text-blue-300">
              Sign in instead
            </Link>
          </div>

          <div className="mt-6">
            <h1 className="text-2xl font-bold text-slate-50">Create Simulated Account</h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Use a public platform handle only. Do not enter real-world personal identities, phone
              numbers, or private emails.
            </p>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Public Platform Username
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. rohan_cse"
                pattern="[a-zA-Z0-9_]{3,24}"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Rohan Verma"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Password (min 6 characters)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a strong password"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-200 mb-1.5">
                Academic Bio (optional)
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Research focus or department"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              <span>{submitting ? 'Creating Account...' : 'Register Account'}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 glass-surface rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Quick Simulated Personas</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            For rapid academic evaluation, enter the simulated social feed directly as one of the
            pre-seeded campus research profiles.
          </p>
          <div className="space-y-2.5">
            {simUsers.map((su) => (
              <button
                key={su.id}
                type="button"
                onClick={() => handleQuickSim(su.username)}
                className="w-full text-left rounded-lg border border-slate-800 bg-slate-900/60 p-3 hover:border-blue-500/40 hover:bg-slate-800/70 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-100">{su.display_name}</span>
                  <span className="text-xs font-mono text-blue-400">@{su.username}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400 line-clamp-2">{su.bio}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
