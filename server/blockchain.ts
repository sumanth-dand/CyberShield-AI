import crypto from 'node:crypto';
import { ethers } from 'ethers';
import { db } from './db.ts';

const EVIDENCE_REGISTRY_ABI = [
  'function registerEvidence(string caseId, bytes32 evidenceHash) external',
  'function verifyEvidence(string caseId, bytes32 evidenceHash) external view returns (bool, uint256, address)',
  'function getEvidence(string caseId) external view returns (bytes32, uint256, address, bool)',
];

export interface BlockchainRegistration {
  tx_hash: string;
  block_number: number;
  chain_mode: 'ganache-live' | 'demo-ledger';
  blockchain_status: 'registered';
}

export interface BlockchainVerification {
  blockchain_verified: boolean;
  on_chain_hash: string;
  on_chain_timestamp: string | null;
  registrar_address: string;
  chain_mode: 'ganache-live' | 'demo-ledger';
  tx_hash: string;
  block_number: number;
}

function getGanacheConfig() {
  const rpcUrl = process.env.GANACHE_RPC_URL?.trim();
  const privateKey = process.env.GANACHE_PRIVATE_KEY?.trim();
  const contractAddress = process.env.EVIDENCE_CONTRACT_ADDRESS?.trim();
  if (rpcUrl && privateKey && contractAddress) {
    return { rpcUrl, privateKey, contractAddress };
  }
  return null;
}

export function isGanacheConfigured(): boolean {
  return getGanacheConfig() !== null;
}

export async function registerEvidenceOnChain(
  caseId: string,
  sha256Hex: string
): Promise<BlockchainRegistration> {
  const cfg = getGanacheConfig();
  if (cfg) {
    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const wallet = new ethers.Wallet(cfg.privateKey, provider);
      const contract = new ethers.Contract(cfg.contractAddress, EVIDENCE_REGISTRY_ABI, wallet);
      const bytes32Hash = '0x' + sha256Hex;
      const tx = await contract.registerEvidence(caseId, bytes32Hash);
      const receipt = await tx.wait();
      return {
        tx_hash: receipt.hash,
        block_number: Number(receipt.blockNumber),
        chain_mode: 'ganache-live',
        blockchain_status: 'registered',
      };
    } catch (err) {
      console.warn('Ganache live RPC registration failed; recording in Demo Ledger:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Deterministic Demo Ledger registration (clearly marked demo-ledger, never claimed as live Ethereum mainnet/Ganache tx)
  const lastBlockRow = db
    .prepare(
      `SELECT MAX(max_block) AS max_block FROM (
         SELECT COALESCE(MAX(block_number), 100) AS max_block FROM evidence
         UNION ALL
         SELECT COALESCE(MAX(block_number), 100) AS max_block FROM youtube_evidence
         UNION ALL
         SELECT COALESCE(MAX(block_number), 100) AS max_block FROM youtube_complaints
       )`
    )
    .get() as { max_block: number };
  const nextBlock = Number(lastBlockRow.max_block) + 1;
  const txHash =
    '0x' +
    crypto
      .createHash('sha256')
      .update(`demo-ledger:${caseId}:${sha256Hex}:${nextBlock}`)
      .digest('hex');

  return {
    tx_hash: txHash,
    block_number: nextBlock,
    chain_mode: 'demo-ledger',
    blockchain_status: 'registered',
  };
}

export async function verifyEvidenceOnChain(
  caseId: string,
  expectedSha256Hex: string,
  storedTxHash: string,
  storedBlockNumber: number,
  storedChainMode: string
): Promise<BlockchainVerification> {
  const cfg = getGanacheConfig();
  if (cfg && storedChainMode === 'ganache-live') {
    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
      const contract = new ethers.Contract(cfg.contractAddress, EVIDENCE_REGISTRY_ABI, provider);
      const bytes32Hash = '0x' + expectedSha256Hex;
      const [matches, timestamp, registrar] = await contract.verifyEvidence(caseId, bytes32Hash);
      const [storedBytes32] = await contract.getEvidence(caseId);
      return {
        blockchain_verified: Boolean(matches),
        on_chain_hash: String(storedBytes32).replace(/^0x/, ''),
        on_chain_timestamp: new Date(Number(timestamp) * 1000).toISOString(),
        registrar_address: String(registrar),
        chain_mode: 'ganache-live',
        tx_hash: storedTxHash,
        block_number: storedBlockNumber,
      };
    } catch (err) {
      console.warn('Ganache live verification error:', err instanceof Error ? err.message : 'unknown');
    }
  }

  const row = db
    .prepare('SELECT sha256_hash, evidence_timestamp, tx_hash, block_number FROM evidence WHERE case_id = ?')
    .get(caseId) as
    | { sha256_hash: string; evidence_timestamp: string; tx_hash: string; block_number: number }
    | undefined;

  if (row) {
    return {
      blockchain_verified: row.sha256_hash === expectedSha256Hex,
      on_chain_hash: row.sha256_hash,
      on_chain_timestamp: row.evidence_timestamp,
      registrar_address: '0xDemoLocalSimulator0000000000000000000001',
      chain_mode: 'demo-ledger',
      tx_hash: storedTxHash,
      block_number: storedBlockNumber,
    };
  }

  const ytRow = db
    .prepare(
      `SELECT ye.sha256_hash, ye.collected_at, ye.tx_hash, ye.block_number
       FROM youtube_evidence ye
       LEFT JOIN youtube_complaints yc ON yc.case_id = ye.case_id
       WHERE ye.case_id = ? OR yc.complaint_id = ?
       LIMIT 1`
    )
    .get(caseId, caseId) as
    | { sha256_hash: string; collected_at: string; tx_hash: string | null; block_number: number | null }
    | undefined;

  return {
    blockchain_verified: Boolean(ytRow && ytRow.tx_hash && ytRow.sha256_hash === expectedSha256Hex),
    on_chain_hash: ytRow && ytRow.tx_hash ? ytRow.sha256_hash : '',
    on_chain_timestamp: ytRow && ytRow.tx_hash ? ytRow.collected_at : null,
    registrar_address: '0xDemoLocalSimulator0000000000000000000001',
    chain_mode: 'demo-ledger',
    tx_hash: storedTxHash,
    block_number: storedBlockNumber,
  };
}

