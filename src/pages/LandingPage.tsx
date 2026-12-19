import { Link } from 'react-router-dom';
import { ArrowRight, Blocks, FileCheck2, Lock, Scale, ShieldCheck, Cpu } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user, systemStatus } = useAuth();

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B14]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <Link
            to="/"
            className="text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            CyberShield AI
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#pipeline" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Pipeline
            </a>
            <a href="#architecture" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <Link to="/detections" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Lab
            </Link>
            <Link to="/blockchain" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Blockchain
            </Link>
            <Link to="/admin" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              SOC Console
            </Link>
          </nav>

          <div className="shrink-0">
            <Link
              to={user ? '/feed' : '/login'}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{user ? 'Open Feed' : 'Launch Prototype'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section className="mx-auto max-w-7xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-blue-400">
              CSE-IoT with Blockchain · Academic Research Prototype
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-50 leading-[1.12] [text-wrap:balance]">
              Tamper-evident cyberbullying triage for digital communities
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              CyberShield AI pairs five-category transformer comment classification with canonical
              SHA-256 evidence hashing, Ganache smart contract anchoring, and human Security
              Operations review before generating downloadable PDF complaint summaries.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                to="/feed"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                <span>Explore Simulated Feed</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-5 py-3 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>Register Test Account</span>
              </Link>
            </div>
            <div className="pt-2 text-xs text-slate-400 flex flex-wrap items-center gap-2">
              <span>
                Classifier:{' '}
                {systemStatus?.ai_mode === 'gemini-assisted-demo'
                  ? 'Gemini Demo Mode'
                  : 'Heuristic Demo Mode'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Ledger:{' '}
                {systemStatus?.chain_mode === 'ganache-live'
                  ? 'Ganache RPC Connected'
                  : 'Local Demo Ledger'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Human Review Required</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="glass-surface relative w-full overflow-hidden rounded-xl min-h-[280px] lg:min-h-[380px] flex items-center justify-center">
              <img
                src="/src/assets/images/hero_cybershield_soc_1797011721931.jpg"
                alt="CyberShield AI cryptographic evidence lattice and neural text classification mesh"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/85 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                <span className="font-mono">EvidenceRegistry.sol · SHA-256 Digest Anchor</span>
                <span className="font-mono text-blue-300">5-Class NLP Triage</span>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column Pipeline Strip directly below hero */}
        <div id="pipeline" className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              step: '01. Text & Video Feed',
              desc: 'Simulated users publish posts, upload validated videos, and discuss threads.',
              icon: Lock,
            },
            {
              step: '02. Five-Class Detection',
              desc: 'Comments are scored across Non-bullying, Insult, Harassment, Threat, and Hate.',
              icon: Cpu,
            },
            {
              step: '03. SHA-256 & Ganache',
              desc: 'Canonical digests are hashed off-chain and anchored with zero PII on-chain.',
              icon: Blocks,
            },
            {
              step: '04. SOC Review & PDF',
              desc: 'Moderators audit cases and unlock formal PDF evidence packets for affected users.',
              icon: FileCheck2,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="glass-surface rounded-xl p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-100">{item.step}</h2>
                  <Icon className="h-4 w-4 text-blue-400 shrink-0" />
                </div>
                <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture & Safeguards */}
      <section id="architecture" className="border-t border-slate-800/80 bg-[#0A101E]/60 py-16">
        <div className="mx-auto max-w-7xl px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50 [text-wrap:balance]">
              Built for privacy, auditability, and human-in-the-loop governance
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Raw comment text, public platform handles, and passwords never touch the blockchain.
              Only the case identifier and deterministic 256-bit cryptographic digest are anchored
              via the Solidity smart contract.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                to="/analytics"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <span>View Evaluation & Analytics</span>
              </Link>
              <Link
                to="/evidence"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <span>Inspect Evidence Vault</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="glass-surface rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
                <ShieldCheck className="h-4 w-4 text-indigo-400" />
                <span>No Automated Sanctions</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                AI classifications serve strictly as moderation signals. Users are never
                automatically banned or declared guilty without human review.
              </p>
            </div>

            <div className="glass-surface rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
                <Scale className="h-4 w-4 text-blue-400" />
                <span>User-Controlled PDF Export</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                After administrator approval, affected users may download a cryptographically
                verified PDF evidence packet for independent external reporting.
              </p>
            </div>

            <div className="glass-surface rounded-xl p-5 space-y-2 sm:col-span-2">
              <p className="text-xs font-semibold text-amber-300">Academic Research Notice</p>
              <p className="text-sm text-slate-300 leading-relaxed">
                This application is an educational prototype. When fine-tuned PyTorch BERT weights
                or a live Ganache RPC node are not connected, the platform operates transparently in
                Demo Mode without fabricating model accuracy metrics or external authority filings.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 py-8 px-6">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <span>CyberShield AI · CSE-IoT with Blockchain Mini-Project</span>
          <div className="flex flex-wrap gap-5">
            <Link to="/feed" className="hover:text-slate-200">Social Feed</Link>
            <Link to="/detections" className="hover:text-slate-200">AI Results</Link>
            <Link to="/evidence" className="hover:text-slate-200">Evidence</Link>
            <Link to="/admin" className="hover:text-slate-200">Admin SOC</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
