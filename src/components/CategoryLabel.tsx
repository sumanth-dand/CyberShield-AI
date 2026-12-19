import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import type { BullyingCategory, ReviewStatus } from '../types/cybershield';

export function CategoryText({ category }: { category: BullyingCategory | string }) {
  const map: Record<string, { color: string; Icon: typeof CheckCircle2 }> = {
    'Non-bullying': { color: 'text-emerald-400', Icon: CheckCircle2 },
    Normal: { color: 'text-emerald-400', Icon: CheckCircle2 },
    'Insulting Language': { color: 'text-amber-400', Icon: AlertTriangle },
    Insulting: { color: 'text-amber-400', Icon: AlertTriangle },
    Toxic: { color: 'text-yellow-400', Icon: AlertTriangle },
    Harassment: { color: 'text-orange-400', Icon: ShieldAlert },
    Cyberbullying: { color: 'text-orange-500', Icon: ShieldAlert },
    'Threatening Language': { color: 'text-red-400', Icon: ShieldAlert },
    Threatening: { color: 'text-red-400', Icon: ShieldAlert },
    'Hate-related Language': { color: 'text-rose-400', Icon: ShieldAlert },
    'Hate Speech': { color: 'text-rose-400', Icon: ShieldAlert },
  };
  const cfg = map[category] || { color: 'text-slate-300', Icon: AlertTriangle };
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{category}</span>
    </span>
  );
}

export function SeverityText({ severity }: { severity: string }) {
  const map: Record<string, string> = {
    Low: 'text-emerald-400',
    Medium: 'text-amber-400',
    High: 'text-orange-400',
    Critical: 'text-red-400',
  };
  return (
    <span className={`text-xs font-mono font-semibold ${map[severity] || 'text-slate-300'}`}>
      {severity}
    </span>
  );
}

export function YouTubeComplaintStatusText({ status }: { status: string }) {
  const map: Record<string, { color: string; Icon: typeof Clock }> = {
    Submitted: { color: 'text-blue-400', Icon: Clock },
    'Under Review': { color: 'text-amber-400', Icon: Clock },
    Verified: { color: 'text-indigo-400', Icon: CheckCircle2 },
    Resolved: { color: 'text-emerald-400', Icon: CheckCircle2 },
    Rejected: { color: 'text-slate-400', Icon: XCircle },
  };
  const cfg = map[status] || { color: 'text-slate-300', Icon: Clock };
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
}

export function ReviewStatusText({ status }: { status: ReviewStatus | string }) {
  const map: Record<string, { label: string; color: string; Icon: typeof Clock }> = {
    not_required: { label: 'Cleared', color: 'text-slate-400', Icon: CheckCircle2 },
    pending_review: { label: 'Pending Review', color: 'text-amber-400', Icon: Clock },
    approved: { label: 'Approved', color: 'text-emerald-400', Icon: CheckCircle2 },
    rejected: { label: 'Rejected', color: 'text-slate-400', Icon: XCircle },
  };
  const cfg = map[status] || { label: status, color: 'text-slate-300', Icon: Clock };
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function formatUtc(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
