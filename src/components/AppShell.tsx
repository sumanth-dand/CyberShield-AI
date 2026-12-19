import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Blocks,
  FileCheck2,
  FileWarning,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  PlusSquare,
  Shield,
  User,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavGroup {
  label: string;
  items: { to: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Simulated Platform',
    items: [
      { to: '/feed', label: 'Home Feed', icon: Home },
      { to: '/create-post', label: 'Create Post', icon: PlusSquare },
      { to: '/comments', label: 'Comment Stream', icon: MessageSquare },
      { to: '/profile', label: 'User Profile', icon: User },
    ],
  },
  {
    label: 'AI & Evidence',
    items: [
      { to: '/youtube', label: 'YouTube Analyzer', icon: Youtube },
      { to: '/detections', label: 'AI Detection Results', icon: Activity },
      { to: '/evidence', label: 'Evidence Vault', icon: FileCheck2 },
      { to: '/complaints', label: 'Complaints & PDF', icon: FileWarning },
      { to: '/blockchain', label: 'Blockchain Verifier', icon: Blocks },
    ],
  },
  {
    label: 'Security Operations',
    items: [
      { to: '/admin', label: 'Admin SOC Dashboard', icon: LayoutDashboard },
      { to: '/analytics', label: 'Analytics & Reports', icon: BarChart3 },
    ],
  },
];

export function AppShell({
  title,
  breadcrumb,
  action,
  children,
}: {
  title: string;
  breadcrumb: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, systemStatus, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 px-2 py-2 text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap"
        >
          <Shield className="h-5 w-5 text-blue-400 shrink-0" />
          <span>CyberShield AI</span>
        </Link>

        <div className="mt-6 space-y-6">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-2 text-xs font-medium text-slate-400">{group.label}</p>
              <nav className="mt-2 space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                            : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 border-t border-slate-800/80 pt-4">
        <div className="px-2 text-xs text-slate-400 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span>AI Engine</span>
            <span className="text-slate-200 font-mono truncate">
              {systemStatus?.ai_mode === 'gemini-assisted-demo' ? 'Gemini Demo' : 'Heuristic Demo'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Ledger</span>
            <span className="text-slate-200 font-mono truncate">
              {systemStatus?.chain_mode === 'ganache-live' ? 'Ganache Live' : 'Demo Ledger'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>YouTube API</span>
            <span className="text-slate-200 font-mono truncate">
              {systemStatus?.youtube_configured ? 'Connected' : 'Key Required'}
            </span>
          </div>
        </div>

        {user ? (
          <div className="glass-surface rounded-lg p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100 truncate">{user.display_name}</p>
                <p className="text-xs text-slate-400 font-mono truncate">
                  @{user.username} · {user.role === 'admin' ? 'SOC Admin' : 'User'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                title="Sign out"
                className="rounded-md p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <Link
            to="/login"
            onClick={() => setMobileOpen(false)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In</span>
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 border-r border-slate-800/80 bg-[#0A101E] sticky top-0 h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[268px] max-w-[85vw] bg-[#0A101E] border-r border-slate-800 h-full overflow-y-auto">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-md p-2 text-slate-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B14]/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-8 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-slate-400 truncate">{breadcrumb}</p>
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-50 truncate">
                  {title}
                </h1>
              </div>
            </div>
            {action && <div className="shrink-0 flex items-center gap-3">{action}</div>}
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>

        <footer className="border-t border-slate-800/80 py-5 px-4 sm:px-8 text-xs text-slate-400">
          <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span>CyberShield AI · Academic Prototype for Human-in-the-Loop Digital Evidence Research</span>
            <span>AI outputs are moderation indicators only and never constitute legal findings.</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
