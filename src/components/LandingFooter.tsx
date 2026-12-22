import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, Shield, X } from 'lucide-react';

type PolicyType = 'privacy' | 'terms' | null;

export function LandingFooter() {
  const [openPolicy, setOpenPolicy] = useState<PolicyType>(null);

  useEffect(() => {
    if (!openPolicy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPolicy(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openPolicy]);

  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <>
      <footer className="border-t border-slate-800/80 bg-[#060C18]">
        <div className="mx-auto max-w-7xl px-6 py-14 lg:py-16">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand Column */}
            <div className="lg:col-span-4 space-y-4">
              <Link
                to="/"
                onClick={(e) => {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-white"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-violet-500 text-white">
                  <Shield className="h-4.5 w-4.5" strokeWidth={2.2} />
                </span>
                <span>CyberShield AI</span>
              </Link>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold tracking-wide text-slate-300">
                  About CyberShield AI
                </p>
                <p className="text-sm leading-relaxed text-slate-400 max-w-sm">
                  Helping communities identify cyberbullying, preserve digital evidence responsibly,
                  and support thoughtful human review for safer online conversations.
                </p>
              </div>
            </div>

            {/* Quick Navigation */}
            <div className="lg:col-span-3 space-y-4">
              <h3 className="text-sm font-semibold text-white">Quick Links</h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <a
                    href="#home"
                    onClick={(e) => scrollToSection(e, 'home')}
                    className="hover:text-white transition-colors"
                  >
                    Home
                  </a>
                </li>
                <li>
                  <a
                    href="#youtube-analysis"
                    onClick={(e) => scrollToSection(e, 'youtube-analysis')}
                    className="hover:text-white transition-colors"
                  >
                    YouTube Analysis
                  </a>
                </li>
                <li>
                  <a
                    href="#features"
                    onClick={(e) => scrollToSection(e, 'features')}
                    className="hover:text-white transition-colors"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#how-it-works"
                    onClick={(e) => scrollToSection(e, 'how-it-works')}
                    className="hover:text-white transition-colors"
                  >
                    How It Works
                  </a>
                </li>
                <li>
                  <a
                    href="#about"
                    onClick={(e) => scrollToSection(e, 'about')}
                    className="hover:text-white transition-colors"
                  >
                    About Us
                  </a>
                </li>
                <li>
                  <Link to="/login" className="hover:text-white transition-colors">
                    Login
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-white transition-colors">
                    Get Started
                  </Link>
                </li>
              </ul>
            </div>

            {/* Legal */}
            <div className="lg:col-span-2 space-y-4">
              <h3 className="text-sm font-semibold text-white">Policies</h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => setOpenPolicy('privacy')}
                    className="hover:text-white transition-colors text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 rounded-sm"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setOpenPolicy('terms')}
                    className="hover:text-white transition-colors text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 rounded-sm"
                  >
                    Terms and Conditions
                  </button>
                </li>
              </ul>
            </div>

            {/* Contact */}
            <div className="lg:col-span-3 space-y-4">
              <h3 className="text-sm font-semibold text-white">Contact</h3>
              <ul className="space-y-3 text-sm text-slate-400">
                <li className="flex items-start gap-2.5">
                  <Mail className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                  <a
                    href="mailto:support@cybershield-ai.org"
                    className="hover:text-white transition-colors"
                  >
                    support@cybershield-ai.org
                  </a>
                </li>
                <li className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-violet-400 mt-0.5 shrink-0" />
                  <span>Digital Safety Research Initiative · Online Prototype</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-8 border-t border-slate-800/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
            <p>&copy; {new Date().getFullYear()} CyberShield AI. All rights reserved.</p>
            <p>
              Educational safety prototype. AI classifications assist human review and do not
              replace official reporting authorities.
            </p>
          </div>
        </div>
      </footer>

      {/* Accessible Policy Modal */}
      {openPolicy && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="policy-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040812]/80 backdrop-blur-sm p-4"
          onClick={() => setOpenPolicy(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0D162B] p-6 sm:p-7 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="policy-modal-title" className="text-xl font-bold text-white">
                {openPolicy === 'privacy' ? 'Privacy Policy' : 'Terms and Conditions'}
              </h2>
              <button
                type="button"
                onClick={() => setOpenPolicy(null)}
                aria-label="Close modal"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {openPolicy === 'privacy' ? (
              <div className="space-y-3 text-sm leading-relaxed text-slate-300">
                <p>
                  CyberShield AI follows privacy-focused evidence handling. Raw comment text and
                  account identifiers are kept off any blockchain ledger; only case identifiers and
                  cryptographic SHA-256 digests are anchored for integrity checking.
                </p>
                <p>
                  Data submitted to this platform is used solely to demonstrate cyberbullying
                  detection, administrator review workflows, and downloadable evidence reporting.
                  Users may request removal of collected scans inside the platform controls.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-sm leading-relaxed text-slate-300">
                <p>
                  CyberShield AI is an academic and research-oriented safety prototype designed to
                  assist human moderation teams. Automated AI flags are probabilistic indicators
                  only and never declare wrongdoing, issue bans, or file reports automatically.
                </p>
                <p>
                  Downloaded PDF or JSON evidence reports preserve collected records and local
                  SHA-256 hashes, but do not constitute independent legal certification or
                  guaranteed protection.
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setOpenPolicy(null)}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
