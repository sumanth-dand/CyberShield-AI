import React, { useEffect, useState } from 'react';
import { Blocks, CheckCircle2, Search, ShieldAlert } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { YouTubeComplaintStatusText, formatUtc } from '../components/CategoryLabel';
import { api, extractApiError } from '../lib/api';

interface LedgerRow {
  case_id: string;
  sha256_hash: string;
  tx_hash: string;
  block_number: number;
  chain_mode: string;
  blockchain_status: string;
  evidence_timestamp: string;
  category: string;
}

interface YouTubeLedgerRow {
  case_id: string;
  complaint_id: string | null;
  video_id: string;
  youtube_comment_id: string;
  sha256_hash: string;
  tx_hash: string;
  block_number: number;
  chain_mode: string;
  complaint_status: string | null;
  evidence_timestamp: string;
  category: string;
  severity: string;
}

interface VerifyResponse {
  case_id: string;
  complaint_id?: string | null;
  hash_matches: boolean;
  blockchain_verified: boolean;
  recomputed_hash: string;
  stored_hash: string;
  on_chain_hash: string;
  on_chain_timestamp: string | null;
  registrar_address: string;
  chain_mode: string;
  tx_hash: string;
  block_number: number;
}

export default function BlockchainVerificationPage() {
  const [ganacheConfigured, setGanacheConfigured] = useState(false);
  const [records, setRecords] = useState<LedgerRow[]>([]);
  const [youtubeRecords, setYoutubeRecords] = useState<YouTubeLedgerRow[]>([]);
  const [lookupId, setLookupId] = useState('');
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    api
      .get<{
        ganache_configured: boolean;
        records: LedgerRow[];
        youtube_records?: YouTubeLedgerRow[];
      }>('/blockchain/ledger')
      .then((res) => {
        setGanacheConfigured(res.data.ganache_configured);
        setRecords(res.data.records);
        setYoutubeRecords(res.data.youtube_records || []);
        if (res.data.records.length > 0) {
          setLookupId(res.data.records[0].case_id);
        }
      })
      .catch((err) => setError(extractApiError(err)));
  }, []);

  const verifyCase = async (id: string) => {
    const trimmed = id.trim();
    if (!trimmed) return;
    setError('');
    setVerifying(true);
    try {
      const isYouTube =
        trimmed.toUpperCase().startsWith('YT-') ||
        trimmed.toUpperCase().startsWith('CMP-YT-');
      const endpoint = isYouTube
        ? `/youtube/evidence/${encodeURIComponent(trimmed)}/verify`
        : `/evidence/${encodeURIComponent(trimmed)}/verify`;
      const res = await api.post<VerifyResponse>(endpoint);
      setVerifyResult(res.data);
    } catch (err) {
      setError(extractApiError(err));
      setVerifyResult(null);
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyCase(lookupId);
  };

  return (
    <AppShell
      title="Blockchain Evidence Verifier"
      breadcrumb="Blockchain / EvidenceRegistry.sol"
    >
      <div className="space-y-6">
        <div className="glass-surface rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Blocks className="h-5 w-5 text-indigo-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Smart Contract: EvidenceRegistry.sol
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {ganacheConfigured
                  ? 'Connected to live Ganache JSON-RPC node. Only SHA-256 hashes and case/complaint IDs are stored on-chain.'
                  : 'Ganache RPC not configured in server environment — operating in transparent Local Demo Ledger mode. Zero PII or raw comments are stored on-chain.'}
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-blue-300 whitespace-nowrap">
            {ganacheConfigured ? 'Mode: Ganache Live RPC' : 'Mode: Demo Ledger'}
          </span>
        </div>

        {/* Verification Form */}
        <form onSubmit={handleSubmit} className="glass-surface rounded-xl p-5 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              required
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Enter Case or Complaint ID (e.g. CS-2026-1001, YT-2026-1001, CMP-YT-2001)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={verifying}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
          >
            {verifying ? 'Querying Contract...' : 'Verify on Ledger'}
          </button>
        </form>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {verifyResult && (
          <div className="glass-surface rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-semibold">
              {verifyResult.hash_matches && verifyResult.blockchain_verified ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  <span className="text-emerald-300">
                    Case {verifyResult.case_id}
                    {verifyResult.complaint_id ? ` (${verifyResult.complaint_id})` : ''} — Cryptographic & Ledger Integrity Confirmed
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-5 w-5 text-red-400" />
                  <span className="text-red-300">
                    {verifyResult.hash_matches
                      ? 'Hash matches off-chain snapshot, not yet anchored on-chain'
                      : 'Verification Failed'}
                  </span>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1 break-all">
                <p className="text-slate-400 font-sans">Recomputed Off-Chain SHA-256</p>
                <p className="text-emerald-300">{verifyResult.recomputed_hash}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1 break-all">
                <p className="text-slate-400 font-sans">Anchored Ledger Digest</p>
                <p className="text-blue-300">{verifyResult.on_chain_hash || '—'}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1 break-all">
                <p className="text-slate-400 font-sans">Transaction Hash & Block</p>
                <p className="text-slate-200">
                  {verifyResult.tx_hash
                    ? `${verifyResult.tx_hash} (Block #${verifyResult.block_number})`
                    : 'Not anchored yet'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-1 break-all">
                <p className="text-slate-400 font-sans">Authorized Registrar & Timestamp</p>
                <p className="text-slate-200">
                  {verifyResult.registrar_address} · {verifyResult.on_chain_timestamp || '—'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Anchored YouTube Hashes */}
        <div className="glass-surface rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Anchored YouTube Evidence & Complaint Hashes
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              {youtubeRecords.length} records
            </span>
          </div>
          {youtubeRecords.length === 0 ? (
            <p className="p-5 text-xs text-slate-400">
              No YouTube evidence hashes have been anchored yet. Submit a YouTube complaint to
              register its SHA-256 digest on-chain.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-medium">Complaint / Case</th>
                  <th className="py-3 px-4 font-medium">Video ID</th>
                  <th className="py-3 px-4 font-medium">Block</th>
                  <th className="py-3 px-4 font-medium">SHA-256 Hash</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {youtubeRecords.map((rec) => (
                  <tr key={rec.case_id} className="hover:bg-slate-800/30">
                    <td className="py-3 px-4 font-mono text-blue-400 whitespace-nowrap">
                      {rec.complaint_id || rec.case_id}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                      {rec.video_id}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      #{rec.block_number}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300">
                      {rec.sha256_hash.slice(0, 18)}...
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {rec.complaint_status ? (
                        <YouTubeComplaintStatusText status={rec.complaint_status} />
                      ) : (
                        <span className="text-slate-400">Anchored</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatUtc(rec.evidence_timestamp)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setLookupId(rec.case_id);
                          verifyCase(rec.case_id);
                        }}
                        className="text-blue-400 hover:underline font-medium"
                      >
                        Verify
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Platform Ledger Table */}
        <div className="glass-surface rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Anchored Platform Case Hashes</h3>
            <span className="text-xs text-slate-400 font-mono">{records.length} records</span>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Case ID</th>
                <th className="py-3 px-4 font-medium">Block</th>
                <th className="py-3 px-4 font-medium">SHA-256 Hash</th>
                <th className="py-3 px-4 font-medium">Transaction Hash</th>
                <th className="py-3 px-4 font-medium">Mode</th>
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {records.map((rec) => (
                <tr key={rec.case_id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-mono text-blue-400 whitespace-nowrap">
                    {rec.case_id}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    #{rec.block_number}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-300">
                    {rec.sha256_hash.slice(0, 18)}...
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-300">
                    {rec.tx_hash.slice(0, 18)}...
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                    {rec.chain_mode}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {formatUtc(rec.evidence_timestamp)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setLookupId(rec.case_id);
                        verifyCase(rec.case_id);
                      }}
                      className="text-blue-400 hover:underline font-medium"
                    >
                      Verify
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
