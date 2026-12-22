import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Blocks,
  BrainCircuit,
  FileDown,
  FileText,
  FolderLock,
  ScanSearch,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { LandingNavbar } from '../components/LandingNavbar';
import { YouTubeAnalysisSection } from '../components/YouTubeAnalysisSection';
import { LandingFooter } from '../components/LandingFooter';

const FEATURES = [
  {
    title: 'AI Cyberbullying Detection',
    description:
      'Analyze comments automatically to surface potentially insulting, harassing, threatening, or hate-related language for attention.',
    icon: BrainCircuit,
    accent: 'from-blue-500/20 to-blue-600/10 text-blue-400 border-blue-500/25',
    href: '/detections',
    linkLabel: 'Open Detection Lab',
  },
  {
    title: 'Digital Evidence Management',
    description:
      'Capture flagged comment records with timestamps and SHA-256 digests inside a structured, searchable evidence vault.',
    icon: FolderLock,
    accent: 'from-violet-500/20 to-violet-600/10 text-violet-400 border-violet-500/25',
    href: '/evidence',
    linkLabel: 'Open Evidence Vault',
  },
  {
    title: 'Blockchain Evidence Verification',
    description:
      'Anchor compact cryptographic hashes on the blockchain ledger so reviewers can check whether a record was altered over time.',
    icon: Blocks,
    accent: 'from-blue-500/20 to-violet-500/10 text-blue-300 border-blue-400/25',
    href: '/blockchain',
    linkLabel: 'Verify Ledger',
  },
  {
    title: 'Human Admin Review',
    description:
      'Empower moderators to review flagged cases carefully, dismiss false positives, and approve records before reporting.',
    icon: UserCheck,
    accent: 'from-violet-500/20 to-blue-500/10 text-violet-300 border-violet-400/25',
    href: '/admin',
    linkLabel: 'Open Admin Review',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Analyze comments',
    description:
      'Submit a YouTube link or browse community discussions to evaluate accessible comments automatically.',
    icon: ScanSearch,
  },
  {
    number: '02',
    title: 'Detect harmful content',
    description:
      'AI classifies language across non-bullying, insulting, harassment, threatening, and hate-related categories.',
    icon: BrainCircuit,
  },
  {
    number: '03',
    title: 'Preserve digital evidence',
    description:
      'Flagged comments are saved off-chain with timestamps and SHA-256 hashes anchored for integrity verification.',
    icon: ShieldCheck,
  },
  {
    number: '04',
    title: 'Review and generate reports',
    description:
      'Human administrators review each case and unlock clean downloadable PDF and JSON evidence reports.',
    icon: FileDown,
  },
];

const VALUES = [
  {
    title: 'AI-powered detection',
    description:
      'Automated language screening helps spot harmful interactions across large threads quickly while treating predictions as review signals.',
    icon: BrainCircuit,
  },
  {
    title: 'Secure evidence preservation',
    description:
      'Raw message content and personal details stay off public ledgers; cryptographic hashes help verify saved records stay intact.',
    icon: FolderLock,
  },
  {
    title: 'Human verification',
    description:
      'No one is automatically banned or accused. Trained administrators review context and approve or reject every flagged case.',
    icon: UserCheck,
  },
  {
    title: 'Responsible reporting',
    description:
      'Users stay in control of downloading and sharing evidence reports — the platform never files external complaints automatically.',
    icon: FileText,
  },
];

export default function LandingPage() {
  const [heroImgError, setHeroImgError] = useState(false);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="home" className="min-h-screen bg-[#080F1F] text-white overflow-x-clip">
      {/* Ambient Background Lighting */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div
          className="absolute -top-48 left-1/2 h-[640px] w-[1100px] -translate-x-1/2 rounded-full opacity-25 blur-[130px]"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(59,130,246,0.45) 0%, rgba(139,92,246,0.28) 45%, transparent 75%)',
          }}
        />
        <div
          className="absolute bottom-0 right-0 h-[480px] w-[620px] rounded-full opacity-15 blur-[120px]"
          style={{
            background: 'radial-gradient(circle, rgba(139,92,246,0.5) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* 1. Navigation Bar */}
      <LandingNavbar onSectionClick={scrollToSection} />

      <main>
        {/* 2. Main Hero Section + 3. Get Started Button */}
        <section className="relative mx-auto max-w-7xl px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Side */}
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold tracking-[0.14em] text-blue-400">
                AI-POWERED ONLINE SAFETY
              </p>

              <div className="space-y-4">
                <h1 className="text-[clamp(2.35rem,4.5vw,3.75rem)] font-extrabold tracking-tight leading-[1.08] text-white [text-wrap:balance]">
                  Your Safety Matters.{' '}
                  <span className="bg-gradient-to-r from-blue-400 via-blue-300 to-violet-400 bg-clip-text text-transparent">
                    Every Click Counts.
                  </span>
                </h1>
                <p className="text-lg sm:text-xl font-medium text-slate-200 tracking-tight">
                  Together, Let&apos;s Make the Internet Safer.
                </p>
              </div>

              <p className="text-base leading-relaxed text-slate-400 max-w-xl">
                CyberShield AI helps identify cyberbullying, protect people from harmful online
                interactions and preserve digital evidence for responsible reporting.
              </p>

              {/* Hero CTAs: Get Started & Learn More */}
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  to="/register"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_32px_-10px_rgba(59,130,246,0.7)] hover:from-blue-400 hover:to-violet-400 transition-all duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-700/90 bg-[#101B35]/70 px-6 py-3 text-sm font-semibold text-slate-100 hover:border-blue-400/50 hover:bg-[#101B35] transition-all duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                >
                  <span>Learn More</span>
                </button>
              </div>
            </div>

            {/* Right Side Cybersecurity Shield Illustration */}
            <div className="lg:col-span-6 relative">
              <div className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-blue-500/20 via-transparent to-violet-500/20 blur-2xl opacity-70" />
              <div className="relative overflow-hidden rounded-3xl bg-[#080F1F]">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_shield_protection_1797787072893.jpg"
                    alt="Glowing digital shield protecting people from harmful online messages"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="hero-glow-edge w-full aspect-[4/3] object-cover transition-transform duration-500 hover:scale-[1.015]"
                  />
                ) : (
                  <div className="flex w-full aspect-[4/3] flex-col items-center justify-center gap-4 rounded-3xl border border-slate-800/80 bg-gradient-to-br from-[#101B35] via-[#0B1428] to-[#161233] p-8 text-center">
                    <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/25 to-violet-500/25 border border-blue-400/30 text-blue-300 shadow-[0_0_60px_-10px_rgba(59,130,246,0.6)]">
                      <Shield className="h-12 w-12" strokeWidth={1.6} />
                    </div>
                    <p className="text-sm font-medium text-slate-300 max-w-xs">
                      Intelligent digital protection for safer, more respectful online spaces.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Dedicated YouTube Comment Analysis Section (directly below Hero & Get Started) */}
        <YouTubeAnalysisSection />

        {/* 5. Features Section */}
        <section id="features" className="scroll-mt-20 border-t border-slate-800/70 py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl space-y-3 mb-14">
              <p className="text-xs font-semibold tracking-[0.12em] text-blue-400">
                Core Capabilities
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                Everything You Need for Safer Communities
              </h2>
              <p className="text-base text-slate-400 leading-relaxed">
                Practical tools designed to detect harmful behavior, preserve tamper-evident
                records, and support fair human review.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="landing-card rounded-2xl p-6 flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-4">
                      <div
                        className={`inline-flex h-12 w-12 items-center justify-center rounded-xl border bg-gradient-to-br ${feature.accent}`}
                      >
                        <Icon className="h-5 w-5" strokeWidth={1.9} />
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-lg font-semibold text-white">{feature.title}</h3>
                        <p className="text-sm leading-relaxed text-slate-400">
                          {feature.description}
                        </p>
                      </div>
                    </div>

                    <Link
                      to={feature.href}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors w-fit"
                    >
                      <span>{feature.linkLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. How It Works */}
        <section
          id="how-it-works"
          className="scroll-mt-20 border-t border-slate-800/70 bg-[#0A1326]/65 py-20 lg:py-24"
        >
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl space-y-3 mb-16">
              <p className="text-xs font-semibold tracking-[0.12em] text-violet-400">
                How It Works
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                From Comment Analysis to Actionable Reports
              </h2>
              <p className="text-base text-slate-400 leading-relaxed">
                Every flagged comment follows a clear four-step workflow designed for accuracy,
                transparency, and accountability.
              </p>
            </div>

            <div className="relative">
              <div
                aria-hidden="true"
                className="hidden lg:block absolute top-7 left-[calc(12.5%)] right-[calc(12.5%)] h-[2px] bg-gradient-to-r from-blue-500/40 via-violet-500/50 to-blue-500/40"
              />
              <div
                aria-hidden="true"
                className="lg:hidden absolute top-7 bottom-7 left-7 w-[2px] bg-gradient-to-b from-blue-500/40 via-violet-500/50 to-blue-500/40"
              />

              <ol className="grid grid-cols-1 lg:grid-cols-4 gap-8 lg:gap-6">
                {STEPS.map((step) => {
                  const Icon = step.icon;
                  return (
                    <li
                      key={step.number}
                      className="relative flex lg:flex-col items-start gap-5 lg:gap-6"
                    >
                      <div className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-blue-400/35 bg-[#101B35] text-blue-300 shadow-[0_8px_24px_-8px_rgba(59,130,246,0.45)]">
                        <Icon className="h-6 w-6" strokeWidth={1.8} />
                      </div>
                      <div className="space-y-2 pt-1 lg:pt-0">
                        <p className="text-xs font-semibold tabular-nums tracking-wider text-slate-400">
                          Step {step.number}
                        </p>
                        <h3 className="text-lg font-semibold text-white leading-snug">
                          {step.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-slate-400">
                          {step.description}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </section>

        {/* 7. Why CyberShield AI? */}
        <section id="about" className="scroll-mt-20 border-t border-slate-800/70 py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-xs font-semibold tracking-[0.12em] text-blue-400">
                  Why CyberShield AI?
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Built around care, clarity, and accountable review
                </h2>
                <p className="text-base leading-relaxed text-slate-400">
                  Online safety software should be transparent about how it works. CyberShield AI
                  combines modern detection assistance with human oversight so communities can
                  respond thoughtfully without over-automating sensitive decisions.
                </p>
                <p className="text-xs leading-relaxed text-slate-500 pt-2">
                  Academic safety prototype notice: AI classifications assist human review and do
                  not guarantee protection, determine guilt, or replace official authorities.
                </p>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
                {VALUES.map((val) => {
                  const Icon = val.icon;
                  return (
                    <div key={val.title} className="landing-card rounded-2xl p-6 space-y-3">
                      <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/80 bg-[#101B35] text-blue-400">
                        <Icon className="h-5 w-5" strokeWidth={1.85} />
                      </div>
                      <h3 className="text-lg font-semibold text-white">{val.title}</h3>
                      <p className="text-sm leading-relaxed text-slate-400">{val.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 8. Final Call to Action */}
        <section className="py-20 lg:py-28">
          <div className="mx-auto max-w-5xl px-6">
            <div className="relative overflow-hidden rounded-3xl border border-blue-400/20 bg-gradient-to-br from-[#101B35] via-[#0E1832] to-[#171235] px-8 py-14 sm:px-14 sm:py-18 text-center shadow-[0_30px_80px_-30px_rgba(59,130,246,0.3)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[520px] -translate-x-1/2 rounded-full opacity-35 blur-3xl"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(59,130,246,0.7) 0%, rgba(139,92,246,0.7) 100%)',
                }}
              />

              <div className="relative z-10 mx-auto max-w-2xl space-y-6">
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Together, We Can Make the Internet Safer.
                </h2>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
                  Join CyberShield AI to analyze online conversations, preserve evidence
                  responsibly, and support respectful digital communities.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                  <Link
                    to="/register"
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-violet-500 px-7 py-3 text-sm font-semibold text-white shadow-[0_12px_32px_-10px_rgba(139,92,246,0.65)] hover:from-blue-400 hover:to-violet-400 transition-all duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                  >
                    <span>Join CyberShield AI</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex min-h-[48px] items-center justify-center px-5 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                  >
                    Already have an account? Login
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 9. Footer */}
      <LandingFooter />
    </div>
  );
}
