import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileJson,
  Hash,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  CategoryText,
  ReviewStatusText,
  SeverityText,
  YouTubeComplaintStatusText,
  formatUtc,
} from '../components/CategoryLabel';
import { api, extractApiError } from '../lib/api';
import type {
  AuditLogEntry,
  EvidenceRecord,
  YouTubeEvidenceRecord,
} from '../types/cybershield';

interface VerifyResult {
  case_id: string;
  hash_matches: boolean;
  recomputed_hash: string;
  stored_hash: string;
  canonical_payload: string;
  blockchain_verified: boolean;
  on_chain_hash: string;
  on_chain_timestamp: string | null;
  registrar_address: string;
  chain_mode: string;
  tx_hash: string;
  block_number: number;
  verified_at: string;
}

export default function EvidenceManagementPage() {
  const { caseId } = useParams<{ caseId: string }>();
  const navigate = useNavigate();

  const [sourceTab, setSourceTab] = useState<'platform' | 'youtube'>(
    caseId?.startsWith('YT-') ? 'youtube' : 'platform'
  );

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [selected, setSelected] = useState<EvidenceRecord | null>(null);
  const [history, setHistory] = useState<AuditLogEntry[]>([]);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [ytRecords, setYtRecords] = useState<YouTubeEvidenceRecord[]>([]);
  const [selectedYt, setSelectedYt] = useState<YouTubeEvidenceRecord | null>(null);
  const [ytVerifyRes, setYtVerifyRes] = useState<VerifyResult | null>(null);

  const [error, setError] = useState('');

  useEffect(() => {
    if (caseId?.startsWith('YT-')) {
      setSourceTab('youtube');
    } else if (caseId?.startsWith('CS-')) {
      setSourceTab('platform');
    }
  }, [caseId]);

  useEffect(() => {
    Promise.all([
      api.get<{ evidence: EvidenceRecord[] }>('/evidence'),
      api.get<{ evidence: YouTubeEvidenceRecord[] }>('/youtube/evidence'),
    ])
      .then(([platRes, ytRes]) => {
        setRecords(platRes.data.evidence);
        if (!caseId && platRes.data.evidence.length > 0) {
          setSelected(platRes.data.evidence[0]);
        }
        setYtRecords(ytRes.data.evidence);
        setYtVerifyRes(null);
        if (caseId?.startsWith('YT-')) {
          const found = ytRes.data.evidence.find((e) => e.case_id === caseId);
          setSelectedYt(found || ytRes.data.evidence[0] || null);
        } else if (ytRes.data.evidence.length > 0) {
          setSelectedYt(ytRes.data.evidence[0]);
        }
      })
      .catch((err) => setError(extractApiError(err)));
  }, [caseId]);

  const loadCaseDetails = useCallback(async (id: string) => {
    if (id.startsWith('YT-')) return;
    setError('');
    setVerifyRes(null);
    try {
      const res = await api.get<{ evidence: EvidenceRecord; history: AuditLogEntry[] }>(
        `/evidence/${id}`
      );
      setSelected(res.data.evidence);
      setHistory(res.data.history);
    } catch (err) {
      setError(extractApiError(err));
    }
  }, []);

  useEffect(() => {
    if (caseId && !caseId.startsWith('YT-')) {
      loadCaseDetails(caseId);
    } else if (!caseId && selected?.case_id) {
      loadCaseDetails(selected.case_id);
    }
  }, [caseId, selected?.case_id, loadCaseDetails]);

  const handleVerifyPlatform = async () => {
    if (!selected) return;
    setVerifying(true);
    setError('');
    try {
      const res = await api.post<VerifyResult>(`/evidence/${selected.case_id}/verify`);
      setVerifyRes(res.data);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyYouTube = async () => {
    if (!selectedYt) return;
    setVerifying(true);
    setError('');
    try {
      const res = await api.post<VerifyResult>(`/youtube/evidence/${selectedYt.case_id}/verify`);
      setYtVerifyRes(res.data);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleExportYt = async (id: string, format: 'pdf' | 'json') => {
    setError('');
    try {
      const res = await api.get(`/youtube/evidence/${id}/${format}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CyberShield_YouTube_${id}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const activeBreadcrumb =
    sourceTab === 'youtube'
      ? `Evidence Vault / YouTube / ${selectedYt ? selectedYt.case_id : 'All Cases'}`
      : `Evidence Vault / ${selected ? selected.case_id : 'All Cases'}`;

  return (
    <AppShell
      title="Digital Evidence Management"
      breadcrumb={activeBreadcrumb}
      action={
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => setSourceTab('platform')}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              sourceTab === 'platform'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Platform ({records.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('youtube')}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              sourceTab === 'youtube'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            YouTube ({ytRecords.length})
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-6 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {sourceTab === 'platform' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Case List */}
          <div className="lg:col-span-4 glass-surface rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Evidence Registry ({records.length})
              </h2>
              <FileCheck2 className="h-4 w-4 text-blue-400" />
            </div>
            <div className="divide-y divide-slate-800/80 max-h-[640px] overflow-y-auto">
              {records.length === 0 ? (
                <p className="p-5 text-sm text-slate-400">No flagged evidence records yet.</p>
              ) : (
                records.map((rec) => {
                  const active = selected?.case_id === rec.case_id;
                  return (
                    <button
                      key={rec.case_id}
                      type="button"
                      onClick={() => navigate(`/evidence/${rec.case_id}`)}
                      className={`w-full text-left p-4 transition-colors ${
                        active ? 'bg-blue-600/15' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-400">
                          {rec.case_id}
                        </span>
                        <ReviewStatusText status={rec.review_status} />
                      </div>
                      <p className="mt-1.5 text-sm text-slate-200 line-clamp-2">
                        {rec.comment_snapshot}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                        <span className="font-mono">@{rec.public_username}</span>
                        <span>{rec.category}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Evidence Detail & Integrity Inspector */}
          <div className="lg:col-span-8 space-y-6">
            {selected ? (
              <>
                <div className="glass-surface rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <p className="font-mono text-sm font-semibold text-blue-400">
                        Case {selected.case_id}
                      </p>
                      <h2 className="mt-1 text-xl font-bold text-slate-50">
                        Evidence Record & Hash Verification
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleVerifyPlatform}
                      disabled={verifying}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
                    >
                      <RefreshCw className={`h-4 w-4 ${verifying ? 'animate-spin' : ''}`} />
                      <span>{verifying ? 'Verifying...' : 'Verify SHA-256 & Chain'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-slate-400">Simulated Public Username</p>
                      <p className="mt-0.5 font-mono text-slate-100">@{selected.public_username}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Post Reference</p>
                      <Link
                        to={`/posts/${selected.post_id}`}
                        className="mt-0.5 block text-blue-400 hover:underline truncate"
                      >
                        Post #{selected.post_id} — {selected.post_title}
                      </Link>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">AI Classification</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <CategoryText category={selected.category} />
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          ({(selected.confidence * 100).toFixed(2)}%)
                        </span>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Evidence Timestamp (UTC)</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-200 tabular-nums">
                        {selected.evidence_timestamp}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-slate-400 mb-1.5">
                      Preserved Off-Chain Comment Snapshot
                    </p>
                    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-sm text-slate-100">
                      {selected.comment_snapshot}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs text-slate-400">
                      Stored SHA-256 Digest (Off-Chain Canonical Record)
                    </p>
                    <p className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs text-emerald-300 break-all">
                      {selected.sha256_hash}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs text-slate-400">
                      Blockchain Anchor (
                      {selected.chain_mode === 'ganache-live'
                        ? 'Ganache Live RPC'
                        : 'Demo Ledger Simulation'}
                      )
                    </p>
                    <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs text-slate-200 space-y-1 break-all">
                      <p>Tx Hash: {selected.tx_hash}</p>
                      <p className="text-slate-400">
                        Block #{selected.block_number} · Status: {selected.blockchain_status}
                      </p>
                    </div>
                  </div>

                  {verifyRes && (
                    <div
                      className={`rounded-lg border p-4 space-y-2.5 ${
                        verifyRes.hash_matches && verifyRes.blockchain_verified
                          ? 'border-emerald-500/40 bg-emerald-950/30'
                          : 'border-red-500/40 bg-red-950/30'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm">
                        {verifyRes.hash_matches && verifyRes.blockchain_verified ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            <span className="text-emerald-300">
                              Integrity Verified — Recomputed SHA-256 matches stored & ledger digest
                            </span>
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-4 w-4 text-red-400" />
                            <span className="text-red-300">Integrity Mismatch Detected</span>
                          </>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-300 space-y-1 break-all">
                        <p>Recomputed SHA-256: {verifyRes.recomputed_hash}</p>
                        <p>On-Chain / Ledger: {verifyRes.on_chain_hash}</p>
                        <p>Verified At: {verifyRes.verified_at}</p>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1.5">
                      <Hash className="h-3.5 w-3.5" />
                      <span>Canonical JSON Payload (Hashed Input — Never Stored On-Chain)</span>
                    </div>
                    <pre className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 font-mono text-xs text-slate-300 overflow-x-auto">
                      {JSON.stringify(JSON.parse(selected.canonical_payload || '{}'), null, 2)}
                    </pre>
                  </div>
                </div>

                <div className="glass-surface rounded-xl p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Evidence Chain-of-Custody History
                  </h3>
                  {history.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No audit history entries recorded for this case yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-800/80">
                      {history.map((h) => (
                        <div
                          key={h.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-mono text-blue-400">{h.action}</span>
                            <span className="text-slate-400"> by @{h.actor_username}</span>
                            <p className="mt-0.5 text-slate-300">{h.details}</p>
                          </div>
                          <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                            {formatUtc(h.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="glass-surface rounded-xl p-8 text-center text-slate-400">
                Select an evidence case from the registry to inspect hashes and verification history.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* YouTube Evidence List */}
          <div className="lg:col-span-4 glass-surface rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                YouTube Evidence ({ytRecords.length})
              </h2>
              <Link to="/youtube" className="text-xs text-blue-400 hover:underline">
                Analyze Video
              </Link>
            </div>
            <div className="divide-y divide-slate-800/80 max-h-[640px] overflow-y-auto">
              {ytRecords.length === 0 ? (
                <p className="p-5 text-sm text-slate-400">
                  No harmful YouTube comments preserved yet. Run a scan in YouTube Analyzer.
                </p>
              ) : (
                ytRecords.map((rec) => {
                  const active = selectedYt?.case_id === rec.case_id;
                  return (
                    <button
                      key={rec.case_id}
                      type="button"
                      onClick={() => {
                        setSelectedYt(rec);
                        setYtVerifyRes(null);
                        navigate(`/evidence/${rec.case_id}`);
                      }}
                      className={`w-full text-left p-4 transition-colors ${
                        active ? 'bg-blue-600/15' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-400">
                          {rec.case_id}
                        </span>
                        <SeverityText severity={rec.severity} />
                      </div>
                      <p className="mt-1.5 text-sm text-slate-200 line-clamp-2">
                        {rec.comment_text}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                        <span className="truncate">{rec.channel_display_name}</span>
                        <span>{rec.ai_category}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* YouTube Evidence Detail */}
          <div className="lg:col-span-8 space-y-6">
            {selectedYt ? (
              <div className="glass-surface rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
                  <div>
                    <p className="font-mono text-sm font-semibold text-blue-400">
                      Case {selectedYt.case_id} · Video {selectedYt.video_id}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-50">
                      YouTube Digital Evidence & Integrity Verification
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportYt(selectedYt.case_id, 'json')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <FileJson className="h-3.5 w-3.5 text-blue-400" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportYt(selectedYt.case_id, 'pdf')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Export PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleVerifyYouTube}
                      disabled={verifying}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} />
                      <span>{verifying ? 'Verifying...' : 'Verify Hash & Chain'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-slate-400">Channel / Author</p>
                    <p className="mt-0.5 text-slate-100">
                      {selectedYt.channel_display_name}{' '}
                      {selectedYt.channel_id && (
                        <span className="font-mono text-xs text-slate-400">
                          ({selectedYt.channel_id})
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">YouTube Video URL & Comment ID</p>
                    <a
                      href={selectedYt.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-blue-400 hover:underline"
                    >
                      <span>{selectedYt.video_id}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <p className="font-mono text-xs text-slate-400">
                      Comment: {selectedYt.youtube_comment_id}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">AI Classification & Severity</p>
                    <div className="mt-0.5 flex items-center gap-2">
                      <CategoryText category={selectedYt.ai_category} />
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        ({(selectedYt.confidence * 100).toFixed(2)}%)
                      </span>
                      <SeverityText severity={selectedYt.severity} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Published / Collected Timestamps</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-300 tabular-nums">
                      Pub: {formatUtc(selectedYt.original_published_at)}
                    </p>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      Col: {formatUtc(selectedYt.collected_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">SOC Review Status</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <ReviewStatusText status={selectedYt.review_status || 'pending_review'} />
                      {selectedYt.reviewed_at && (
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          · {formatUtc(selectedYt.reviewed_at)}
                        </span>
                      )}
                    </div>
                    {selectedYt.admin_notes && (
                      <p className="mt-1 text-xs text-slate-300">{selectedYt.admin_notes}</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-xs text-slate-400 mb-1.5">Preserved YouTube Comment Text</p>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-sm text-slate-100">
                    {selectedYt.comment_text}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    <span className="text-slate-300 font-medium">Rationale:</span>{' '}
                    {selectedYt.reason}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-slate-400">Stored SHA-256 Evidence Hash</p>
                  <p className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs text-emerald-300 break-all">
                    {selectedYt.sha256_hash}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Blockchain Anchor Status</span>
                    {selectedYt.complaint_id && selectedYt.complaint_status && (
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-blue-400">{selectedYt.complaint_id}</span>
                        <YouTubeComplaintStatusText status={selectedYt.complaint_status} />
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 font-mono text-xs text-slate-200 space-y-1 break-all">
                    {selectedYt.tx_hash ? (
                      <>
                        <p>Tx Hash: {selectedYt.tx_hash}</p>
                        <p className="text-slate-400">
                          Block #{selectedYt.block_number} · Mode: {selectedYt.chain_mode}
                        </p>
                      </>
                    ) : (
                      <p className="text-amber-300">
                        Not yet anchored on-chain. Submit a complaint in Complaint Management or
                        YouTube Analyzer to register this SHA-256 hash.
                      </p>
                    )}
                  </div>
                </div>

                {ytVerifyRes && (
                  <div
                    className={`rounded-lg border p-4 space-y-2 ${
                      ytVerifyRes.hash_matches
                        ? 'border-emerald-500/40 bg-emerald-950/30'
                        : 'border-red-500/40 bg-red-950/30'
                    }`}
                  >
                    <p className="text-sm font-semibold text-emerald-300">
                      SHA-256 Local Integrity: {ytVerifyRes.hash_matches ? 'MATCH' : 'MISMATCH'} ·{' '}
                      On-Chain Anchor:{' '}
                      {ytVerifyRes.blockchain_verified ? 'VERIFIED' : 'NOT YET ANCHORED'}
                    </p>
                    <div className="text-xs font-mono text-slate-300 space-y-1 break-all">
                      <p>Recomputed SHA-256: {ytVerifyRes.recomputed_hash}</p>
                      {ytVerifyRes.on_chain_hash && (
                        <p>On-Chain / Ledger: {ytVerifyRes.on_chain_hash}</p>
                      )}
                      <p>Verified At: {ytVerifyRes.verified_at}</p>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1.5">
                    <Hash className="h-3.5 w-3.5" />
                    <span>Canonical JSON Payload (Hashed Input)</span>
                  </div>
                  <pre className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 font-mono text-xs text-slate-300 overflow-x-auto">
                    {JSON.stringify(JSON.parse(selectedYt.canonical_payload || '{}'), null, 2)}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="glass-surface rounded-xl p-8 text-center text-slate-400">
                No YouTube evidence cases available yet.
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
