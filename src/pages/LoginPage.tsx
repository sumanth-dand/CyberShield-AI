import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogIn, Shield, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../lib/api';

interface SimUser {
  id: number;
  username: string;
  display_name: string;
  bio: string;
}

export default function LoginPage() {
  const { login, loginSimulated, claimAdmin, loginAdmin } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'user' | 'admin'>('user');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminStatus, setAdminStatus] = useState<{ configured: boolean; source: string } | null>(null);
  const [simUsers, setSimUsers] = useState<SimUser[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .get<{ users: SimUser[] }>('/auth/simulated-users')
      .then((res) => setSimUsers(res.data.users))
      .catch(() => {});

    api
      .get<{ configured: boolean; source: string }>('/auth/admin-status')
      .then((res) => setAdminStatus(res.data))
      .catch(() => {});
  }, []);

  const handleUserLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      navigate('/feed');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (adminStatus?.source === 'unclaimed') {
        await claimAdmin(adminPasscode);
      } else {
        await loginAdmin(adminPasscode);
      }
      navigate('/admin');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSimEnter = async (simUsername: string) => {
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
            <Link to="/register" className="text-sm text-blue-400 hover:text-blue-300">
              Register account
            </Link>
          </div>

          {/* Segmented Role Tabs */}
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('user');
                setError('');
              }}
              className={`rounded-md py-2 text-sm font-medium transition-colors ${
                tab === 'user' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Platform User
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setError('');
              }}
              className={`rounded-md py-2 text-sm font-medium transition-colors ${
                tab === 'admin' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              SOC Administrator
            </button>
          </div>

          {error && (
            <div className="mt-5 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {tab === 'user' ? (
            <form onSubmit={handleUserLogin} className="mt-6 space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-50">Sign In to Simulated Feed</h1>
                <p className="mt-1 text-sm text-slate-400">
                  Authenticate with your registered username and bcrypt-verified password.
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
              >
                <LogIn className="h-4 w-4" />
                <span>{loading ? 'Signing In...' : 'Sign In'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminSubmit} className="mt-6 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 text-indigo-400 mt-0.5 shrink-0" />
                <div>
                  <h1 className="text-xl font-bold text-slate-50">
                    {adminStatus?.source === 'unclaimed'
                      ? 'First-Run SOC Admin Setup'
                      : 'SOC Administrator Sign In'}
                  </h1>
                  <p className="mt-1 text-sm text-slate-400">
                    {adminStatus?.source === 'unclaimed'
                      ? 'No administrator passcode is set yet. Choose a passcode (min 6 chars) to claim the SOC Moderator role.'
                      : 'Enter the SOC moderator passcode to review flagged cases and verify evidence.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-200 mb-1.5">
                  {adminStatus?.source === 'unclaimed'
                    ? 'Set Administrator Passcode'
                    : 'Administrator Passcode'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 transition-colors"
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {loading
                    ? 'Verifying...'
                    : adminStatus?.source === 'unclaimed'
                      ? 'Claim Admin Role & Enter SOC'
                      : 'Enter SOC Dashboard'}
                </span>
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-5 glass-surface rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Simulated Demo Profiles</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Switch directly into a non-privileged simulated community member to test posting,
            commenting, and submitting complaints.
          </p>
          <div className="space-y-2.5">
            {simUsers.map((su) => (
              <button
                key={su.id}
                type="button"
                onClick={() => handleSimEnter(su.username)}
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
