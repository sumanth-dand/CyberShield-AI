import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { api, extractApiError } from '../lib/api';

interface AnalyticsPayload {
  totals: {
    users: number;
    posts: number;
    comments: number;
    flagged: number;
    evidence: number;
    complaints: number;
  };
  byCategory: { category: string; count: number; avg_confidence: number }[];
  byReviewStatus: { review_status: string; count: number }[];
  timeline: { day: string; total: number; flagged: number }[];
  model_status: {
    bert_trained_weights_mounted: boolean;
    note: string;
  };
}

const PIE_COLORS = ['#3B82F6', '#F59E0B', '#10B981', '#64748B'];

export default function AnalyticsReportsPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<AnalyticsPayload>('/analytics')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractApiError(err)));
  }, []);

  return (
    <AppShell title="Analytics & Research Reports" breadcrumb="Security Operations / Analytics">
      <div className="space-y-8">
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="glass-surface rounded-xl p-4 flex items-start gap-3">
          <Info className="h-5 w-5 text-blue-400 mt-0.5 shrink-0" />
          <div className="text-xs sm:text-sm text-slate-300 space-y-1">
            <p className="font-semibold text-slate-100">
              Live Database Telemetry vs. Offline BERT Evaluation
            </p>
            <p className="text-slate-400">
              {data?.model_status.note ||
                'Charts below reflect live platform database telemetry. Run CyberShield-AI/ai_model/training/evaluate_models.py on your labeled test split to generate empirical Precision, Recall, Macro F1, and Confusion Matrix JSON.'}
            </p>
          </div>
        </div>

        {/* Summary Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Users', val: data?.totals.users ?? 0 },
            { label: 'Posts', val: data?.totals.posts ?? 0 },
            { label: 'Comments', val: data?.totals.comments ?? 0 },
            { label: 'Flagged', val: data?.totals.flagged ?? 0 },
            { label: 'Evidence Cases', val: data?.totals.evidence ?? 0 },
            { label: 'Complaints', val: data?.totals.complaints ?? 0 },
          ].map((m) => (
            <div key={m.label} className="glass-surface rounded-xl p-4">
              <p className="text-xs text-slate-400">{m.label}</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-50">
                {m.val}
              </p>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 glass-surface rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">Category Volume</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.byCategory || []} margin={{ left: -16, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#6366F1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-6 glass-surface rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Daily Analyzed vs. Flagged Activity
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.timeline || []} margin={{ left: -16, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="day" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="total" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.2} />
                  <Area type="monotone" dataKey="flagged" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.25} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Review Disposition & Research Methodology */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 glass-surface rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">Moderator Review Dispositions</h2>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.byReviewStatus || []}
                    dataKey="count"
                    nameKey="review_status"
                    cx="50%"
                    cy="50%"
                    outerRadius={78}
                    label
                  >
                    {(data?.byReviewStatus || []).map((entry, idx) => (
                      <Cell key={entry.review_status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-7 glass-surface rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              AI Benchmarking & PDF Evidence Export
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              The research training suite in <span className="font-mono text-blue-300">CyberShield-AI/ai_model/</span>{' '}
              compares fine-tuned <span className="font-mono">distilbert-base-uncased</span>{' '}
              (with class-balanced cross-entropy loss) against TF-IDF (1–2 n-grams) + Logistic
              Regression and LinearSVC baselines across Accuracy, Macro Precision, Macro Recall,
              Macro F1, Confusion Matrix, and False-Positive inspection.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-400">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="font-semibold text-slate-200">Dataset Preprocessing</p>
                <p className="mt-1 font-mono">ai_model/dataset/prepare_dataset.py</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="font-semibold text-slate-200">Evaluation & False Positives</p>
                <p className="mt-1 font-mono">ai_model/training/evaluate_models.py</p>
              </div>
            </div>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                to="/complaints"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                Download Approved Case PDFs
              </Link>
              <Link
                to="/admin"
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Open SOC Console
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
