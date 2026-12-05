import {
  ArrowDown,
  Briefcase,
  Cpu,
  Download,
  FileCheck2,
  FolderLock,
  Globe,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import { BrandLogoMark } from './BrandLogos.jsx';
import ExtensionInstallGuide from './ExtensionInstallGuide.jsx';
import HireLoopPipelineDiagram from './HireLoopPipelineDiagram.jsx';
import {
  AutofillGuardrailsIllustration,
  ConnectedStackIllustration,
  TailoringOrbIllustration,
  VerifiedPipelineIllustration,
} from './MonadBentoIllustrations.jsx';

const GLOBAL_PLATFORM_LOGOS = [
  { id: 'greenhouse', name: 'Greenhouse' },
  { id: 'workday', name: 'Workday' },
  { id: 'lever', name: 'Lever' },
  { id: 'ashby', name: 'Ashby' },
  { id: 'linkedin', name: 'LinkedIn' },
  { id: 'indeed', name: 'Indeed' },
  { id: 'smartrecruiters', name: 'SmartRecruiters' },
  { id: 'workable', name: 'Workable' },
  { id: 'bamboohr', name: 'BambooHR' },
  { id: 'glassdoor', name: 'Glassdoor' },
];

const CONNECT_LIST = [
  { id: 'greenhouse', name: 'Greenhouse', tag: 'ATS', indent: 0 },
  { id: 'workday', name: 'Workday', tag: 'ATS', indent: 16 },
  { id: 'lever', name: 'Lever', tag: 'ATS', indent: -12 },
  { id: 'ashby', name: 'Ashby', tag: 'ATS', indent: 18 },
  { id: 'smartrecruiters', name: 'SmartRecruiters', tag: 'ATS', indent: -8 },
  { id: 'linkedin', name: 'LinkedIn Jobs', tag: 'BOARD', indent: 14 },
  { id: 'indeed', name: 'Indeed', tag: 'BOARD', indent: -16 },
  { id: 'workable', name: 'Workable', tag: 'ATS', indent: 10 },
  { id: 'bamboohr', name: 'BambooHR', tag: 'HRIS', indent: -10 },
  { id: 'enterprise', name: 'Enterprise Web Forms', tag: 'WEB', indent: 14 },
  {
    id: 'academic',
    name: 'Academic & Public Portals',
    tag: 'PORTAL',
    indent: -12,
  },
];

const WHY_CARDS = [
  {
    id: 'human-control',
    icon: ShieldCheck,
    title: 'Human-in-the-Loop Control',
    body: 'HireLoop fills verified fields, suggests uncertain matches as Tab-to-accept ghost text, and never clicks Submit without your eyes on the page.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(160,181,235,0.72) 0%, rgba(201,194,242,0.52) 45%, rgba(246,243,241,0) 76%)',
  },
  {
    id: 'fact-gate',
    icon: FileCheck2,
    title: 'Zero Hallucination Fact Gate',
    body: 'Before any tailored resume PDF compiles, every number, tool, employer, and date is checked deterministically against your source resume.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(246,178,107,0.72) 0%, rgba(236,218,152,0.55) 48%, rgba(246,243,241,0) 76%)',
  },
  {
    id: 'private-vault',
    icon: FolderLock,
    title: 'Private Per-User Vault',
    body: 'Upload resumes and personal documents once. Every extracted fact waits in pending review until approved and is never used to train AI models.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(236,218,152,0.78) 0%, rgba(236,218,152,0.28) 50%, rgba(246,243,241,0) 76%)',
  },
  {
    id: 'universal-forms',
    icon: Globe,
    title: 'Universal Form Readiness',
    body: 'Local DOM distillation handles Shadow DOM, React controlled inputs, repeaters, and PDF attachments across global ATS portals, job boards, and enterprise web forms.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(213,200,240,0.74) 0%, rgba(243,198,216,0.58) 46%, rgba(246,243,241,0) 76%)',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Does HireLoop AI ever auto-submit job applications without my approval?',
    a: 'Never. HireLoop AI is strictly human-in-the-loop. High-confidence matches (>= 0.80) fill softly in green, medium-confidence matches appear as Tab-to-accept ghost text, and passwords, OTPs, legal perjury checkboxes, and submit buttons are always left strictly to you.',
  },
  {
    q: 'How does the Zero-Fabrication Resume Tailoring gate work?',
    a: 'Every tailored draft bullet is audited against your uploaded source resume before PDF generation. If a metric, library, role, or timeframe does not exist in your ground-truth CV, the backend returns a structured block instead of fabricating credentials.',
  },
  {
    q: 'Are my uploaded resumes and personal documents used to train AI models?',
    a: 'No. Your Personal Document Vault is scoped strictly to your authenticated account for per-user retrieval. Extracted facts remain inactive until you manually approve them, and deleting any document cascade-deletes all associated facts.',
  },
  {
    q: 'How do I connect the Chrome Extension to my web workspace?',
    a: 'Download the Chrome Extension ZIP archive above, load it unpacked in chrome://extensions with Developer mode enabled, and click Connect Extension. A short-lived cryptographic link code binds the extension locally without exposing bearer tokens to web pages.',
  },
  {
    q: 'Which job portals and web forms are supported?',
    a: 'HireLoop AI works across major global ATS platforms (Greenhouse, Workday, Lever, Ashby, SmartRecruiters, Workable, BambooHR), global job boards (LinkedIn, Indeed, Glassdoor), and standard web, academic, and enterprise application forms.',
  },
];

function useInView(ref, threshold = 0.12) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return inView;
}

function WhyWashCard({ card }) {
  const Icon = card.icon;
  const [offset, setOffset] = useState({ x: 0, y: 0, active: false });

  function handleMouseMove(event) {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const relY = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    setOffset({
      x: Math.round(relX * 24),
      y: Math.round(relY * 24),
      active: true,
    });
  }

  return (
    <article
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0, active: false })}
      className="hl-card relative overflow-hidden p-8 sm:p-10"
    >
      {/* Blurred top-left pastel atmospheric wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -left-12 h-[240px] w-[72%] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          background: card.wash,
          filter: 'blur(46px)',
          opacity: offset.active ? 0.96 : 0.72,
          transform: `translate(${offset.x}px, ${offset.y}px)`,
        }}
      />

      <div className="relative z-10">
        <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#cecac8] bg-[#f6f3f1]/85 text-[#242424]">
          <Icon className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
        </div>
        <h3 className="mt-7 text-[24px] text-[#242424]">{card.title}</h3>
        <p className="mt-3 font-mono text-[15px] leading-[1.45] text-[#4e4d4d]">
          {card.body}
        </p>
      </div>
    </article>
  );
}

export default function PublicPreviewPage({ onNavigate }) {
  const { isAuthenticated, openAuth } = useAuth();
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const marqueeRef = useRef(null);
  const vMarqueeRef = useRef(null);
  const marqueeVisible = useInView(marqueeRef, 0.05);
  const vMarqueeVisible = useInView(vMarqueeRef, 0.05);

  // Scroll reveal for major sections (M10)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const nodes = document.querySelectorAll('.hl-reveal');
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-visible', 'true');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    nodes.forEach((node) => io.observe(node));
    return () => io.disconnect();
  }, []);

  function scrollToSection(sectionId) {
    const el = document.getElementById(sectionId);
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }

  function handleProductAction(targetPage) {
    if (isAuthenticated) {
      onNavigate(targetPage);
    } else {
      openAuth('signup');
    }
  }

  return (
    <div className="bg-[#f6f3f1] text-[#242424]">
      {/* M1: Pure Typographic Editorial Hero + M2 Living Pipeline Centerpiece */}
      <section className="pt-14 pb-16 sm:pt-24 sm:pb-24">
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <div className="mx-auto max-w-[920px] text-center">
            <h1 className="text-[40px] leading-[1.14] sm:text-[56px] lg:text-[80px] lg:leading-[1.12]">
              <span className="hl-hero-rise block">Own Every Application</span>
              <span className="hl-hero-rise hl-hero-delay-1 block">
                Without Re-Typing
              </span>
            </h1>

            <p className="hl-hero-rise hl-hero-delay-2 mx-auto mt-6 max-w-[660px] font-mono text-[16px] leading-[1.45] text-[#4e4d4d] sm:text-[20px]">
              One Chrome Extension, Career Job Portal, and Personal Document Vault
              that fills verified fields, tailors fact-checked resumes, and keeps
              final review strictly in your hands.
            </p>

            {/* Hero Primary CTA is Off-Black (#242424) so Nav SIGN UP remains the sole blue CTA */}
            <div className="hl-hero-rise hl-hero-delay-3 mt-9 flex flex-wrap items-center justify-center gap-3.5">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => onNavigate('portal')}
                  className="hl-btn-black group cursor-pointer px-8 py-4"
                >
                  <Briefcase className="h-4 w-4" aria-hidden="true" />
                  <span>Open Job Portal</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="hl-btn-black group cursor-pointer px-8 py-4"
                >
                  <span>Create Free Account</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
              )}

              <a
                href="/downloads/hireloop-ai-extension.zip"
                download="hireloop-ai-extension.zip"
                onClick={() => {
                  window.setTimeout(() => scrollToSection('install-guide'), 140);
                }}
                className="hl-btn-ghost px-8 py-4"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Extension</span>
              </a>
            </div>
          </div>

          {/* M2: Living HireLoop Pipeline Diagram */}
          <div className="mt-12 sm:mt-16">
            <HireLoopPipelineDiagram />
          </div>
        </div>
      </section>

      {/* M4: Supported Portals Infinite Horizontal Marquee */}
      <section
        ref={marqueeRef}
        aria-label="Supported portals and ATS platforms"
        className="border-y border-[#cecac8] py-12"
      >
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <p className="hl-eyebrow mb-6">WORKS SEAMLESSLY ACROSS</p>
          <div
            className="hl-marquee"
            data-paused={!marqueeVisible ? 'true' : 'false'}
          >
            <div className="hl-marquee-track">
              {[0, 1].map((dup) => (
                <div
                  key={dup}
                  aria-hidden={dup === 1 ? 'true' : undefined}
                  className="flex shrink-0 items-center gap-7"
                >
                  {GLOBAL_PLATFORM_LOGOS.map((portal) => (
                    <div
                      key={`${dup}-${portal.id}`}
                      className="inline-flex items-center gap-3 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-5 py-2.5 font-mono text-[14px] tracking-[-0.02em] text-[#242424]"
                    >
                      <BrandLogoMark id={portal.id} size={20} />
                      <span>{portal.name}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* M5: "How HireLoop Works" 4-Card Live Bento Grid */}
      <section
        id="how-it-works"
        aria-labelledby="hl-how-heading"
        className="hl-reveal scroll-mt-28 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <p className="hl-eyebrow">ARCHITECTURE</p>
          <h2 id="hl-how-heading" className="mt-3 text-[32px] sm:text-[40px]">
            How HireLoop Works
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Card 1: Verified Document Pipelines (narrow: 5 cols) */}
            <article className="hl-card flex flex-col justify-between gap-7 p-7 sm:p-10 lg:col-span-5">
              <div>
                <Layers className="h-5 w-5 text-[#242424]" strokeWidth={1.6} aria-hidden="true" />
                <h3 className="mt-5 text-[24px]">Verified Document Pipelines</h3>
                <p className="mt-2.5 font-mono text-[15px] leading-[1.45] text-[#4e4d4d]">
                  Upload resumes and personal documents once. Extracted facts wait
                  for your approval before syncing to your extension and portal.
                </p>
              </div>
              <VerifiedPipelineIllustration />
            </article>

            {/* Card 2: Zero-Fabrication Resume Tailoring (wide: 7 cols) */}
            <article className="hl-card flex flex-col justify-between gap-7 p-7 sm:p-10 lg:col-span-7">
              <div>
                <Cpu className="h-5 w-5 text-[#242424]" strokeWidth={1.6} aria-hidden="true" />
                <h3 className="mt-5 text-[24px]">Zero-Fabrication Resume Tailoring</h3>
                <p className="mt-2.5 max-w-[540px] font-mono text-[15px] leading-[1.45] text-[#4e4d4d]">
                  Evaluate job fit on a transparent 1&ndash;5 rubric and compile
                  single-page PDFs strictly verified against your source resume.
                </p>
              </div>
              <TailoringOrbIllustration />
            </article>

            {/* Card 3: 3-Tier Autofill & Guardrails (6 cols) */}
            <article className="hl-card flex flex-col justify-between gap-7 p-7 sm:p-10 lg:col-span-6">
              <div>
                <SlidersHorizontal className="h-5 w-5 text-[#242424]" strokeWidth={1.6} aria-hidden="true" />
                <h3 className="mt-5 text-[24px]">3-Tier Autofill &amp; Guardrails</h3>
                <p className="mt-2.5 font-mono text-[15px] leading-[1.45] text-[#4e4d4d]">
                  Deterministic Tier 1 heuristics run locally in milliseconds,
                  ghost suggestions require Tab, and sensitive fields are hard-blocked.
                </p>
              </div>
              <AutofillGuardrailsIllustration />
            </article>

            {/* Card 4: Connected Everywhere You Apply (6 cols, group hover fan-out) */}
            <article className="hl-card group flex flex-col justify-between gap-7 p-7 sm:p-10 lg:col-span-6">
              <div>
                <Briefcase className="h-5 w-5 text-[#242424]" strokeWidth={1.6} aria-hidden="true" />
                <h3 className="mt-5 text-[24px]">Connected Everywhere You Apply</h3>
                <p className="mt-2.5 font-mono text-[15px] leading-[1.45] text-[#4e4d4d]">
                  Your Document Vault, Chrome Extension, and Career Job Portal
                  share one verified profile so every application stays synchronized.
                </p>
              </div>
              <ConnectedStackIllustration />
            </article>
          </div>
        </div>
      </section>

      {/* M6: Periwinkle Mist (#cfdaf5) "Connect Everything, Effortlessly" Card */}
      <section
        id="extension-overview"
        ref={vMarqueeRef}
        aria-labelledby="hl-connect-heading"
        className="hl-reveal scroll-mt-28 py-10 sm:py-16"
      >
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <div className="hl-card-periwinkle relative overflow-hidden p-8 sm:p-12 lg:p-14">
            {/* Soft Coral/Pink Glow on Right Edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 -right-12 bottom-0 w-[340px]"
              style={{
                background:
                  'radial-gradient(circle at 80% 50%, rgba(255,148,115,0.62) 0%, rgba(255,148,115,0) 70%)',
                filter: 'blur(48px)',
              }}
            />

            {/* Subtle Concentric White Chevron '<' Outlines Behind Right List */}
            <svg
              aria-hidden="true"
              viewBox="0 0 360 460"
              className="pointer-events-none absolute top-0 right-[22%] hidden h-full w-[320px] opacity-40 lg:block"
              fill="none"
            >
              <path d="M260 20 L110 230 L260 440" stroke="#ffffff" strokeWidth="1.5" />
              <path d="M310 20 L160 230 L310 440" stroke="#ffffff" strokeWidth="1.5" />
              <path d="M210 20 L60 230 L210 440" stroke="#ffffff" strokeWidth="1.5" />
            </svg>

            <div className="relative z-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <p className="hl-eyebrow text-[#4e4d4d]">CHROME MANIFEST V3</p>
                <h2
                  id="hl-connect-heading"
                  className="mt-3 text-[32px] text-[#242424] sm:text-[40px]"
                >
                  Connect Everything, Effortlessly
                </h2>
                <p className="mt-4 max-w-[500px] font-mono text-[15px] leading-[1.5] text-[#242424]/80 sm:text-[16px]">
                  Link Chrome once and carry your verified career history,
                  academic records, and tailored resume PDFs into every ATS board
                  and enterprise web application you visit.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href="/downloads/hireloop-ai-extension.zip"
                    download="hireloop-ai-extension.zip"
                    onClick={() => {
                      window.setTimeout(() => scrollToSection('install-guide'), 140);
                    }}
                    className="hl-btn-black group px-7 py-4"
                  >
                    <span>DOWNLOAD EXTENSION</span>
                    <span aria-hidden="true" className="hl-nudge-arrow">
                      &rsaquo;
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleProductAction('extension')}
                    className="hl-btn-ghost cursor-pointer px-6 py-4"
                  >
                    <span>Open Extension Hub</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Infinite Vertical Marquee (30s linear) */}
              <div className="lg:col-span-6">
                <div
                  className="hl-vmarquee relative mx-auto max-w-[440px]"
                  data-paused={!vMarqueeVisible ? 'true' : 'false'}
                >
                  <div className="hl-vmarquee-track">
                    {[0, 1].map((dup) => (
                      <div
                        key={dup}
                        aria-hidden={dup === 1 ? 'true' : undefined}
                        className="flex flex-col gap-[18px]"
                      >
                        {CONNECT_LIST.map((item, idx) => {
                          const isSpotlight = idx === 3 || idx === 7;
                          return (
                            <div
                              key={`${dup}-${item.name}`}
                              style={{
                                transform: `translateX(${
                                  isSpotlight ? item.indent - 8 : item.indent
                                }px)`,
                              }}
                              className={`flex items-center justify-between gap-4 rounded-full border px-5 py-3.5 transition-opacity ${
                                isSpotlight
                                  ? 'border-[#242424]/30 bg-[#f6f3f1] opacity-100'
                                  : 'border-[#242424]/15 bg-[#f6f3f1]/65 opacity-60'
                              }`}
                            >
                              <div className="flex items-center gap-3.5">
                                <span
                                  aria-hidden="true"
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#cecac8] bg-[#ffffff]"
                                >
                                  <BrandLogoMark id={item.id} size={18} />
                                </span>
                                <span className="hl-serif text-[21px] text-[#242424] sm:text-[24px]">
                                  {item.name}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] tracking-[0.06em] text-[#4e4d4d] uppercase">
                                {item.tag}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* M7: 2x2 "Why HireLoop AI" Feature Cards with Corner Washes */}
      <section
        id="why-hireloop"
        aria-labelledby="hl-why-heading"
        className="hl-reveal scroll-mt-28 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <p className="hl-eyebrow">BUILT FOR TRUST</p>
          <h2 id="hl-why-heading" className="mt-3 text-[32px] sm:text-[40px]">
            Why HireLoop AI
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
            {WHY_CARDS.map((card) => (
              <WhyWashCard key={card.id} card={card} />
            ))}
          </div>
        </div>
      </section>

      {/* M8: First-Time Chrome Extension Download & 4-Step Editorial Guide */}
      <div className="hl-reveal">
        <ExtensionInstallGuide
          id="install-guide"
          onConnectClick={() => handleProductAction('extension')}
          connectLabel={
            isAuthenticated ? 'Connect Extension' : 'Sign Up & Connect'
          }
        />
      </div>

      {/* M8: Keyboard-Accessible FAQ Accordion with Horizontal Pastel Hover Washes */}
      <section
        id="faq"
        aria-labelledby="hl-faq-heading"
        className="hl-reveal scroll-mt-28 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <p className="hl-eyebrow">QUESTIONS &amp; ANSWERS</p>
          <h2 id="hl-faq-heading" className="mt-3 text-[32px] sm:text-[40px]">
            Frequently Asked Questions
          </h2>

          <div className="mt-10 border-t border-[#cecac8]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              const panelId = `hl-faq-panel-${idx}`;
              return (
                <div
                  key={item.q}
                  data-open={isOpen ? 'true' : 'false'}
                  className="hl-faq-row"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() =>
                      setOpenFaqIdx((prev) => (prev === idx ? -1 : idx))
                    }
                    className="relative z-10 flex w-full cursor-pointer items-center justify-between gap-6 py-8 text-left sm:py-10"
                  >
                    <span className="hl-serif text-[21px] text-[#242424] sm:text-[24px]">
                      {item.q}
                    </span>
                    <ArrowDown
                      className="hl-faq-chev h-5 w-5 shrink-0 text-[#242424]"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                  </button>

                  <div id={panelId} className="hl-faq-answer relative z-10">
                    <div>
                      <p className="max-w-[740px] pb-8 font-mono text-[15px] leading-[1.55] text-[#4e4d4d]">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* M9: Gradient CTA Banner (Crimson #f37a0a -> Gold #ecda98 blurred glow) */}
      <section className="hl-reveal pb-24 sm:pb-32">
        <div className="mx-auto max-w-[1432px] px-5 sm:px-10">
          <div className="hl-card relative overflow-hidden px-7 py-16 text-center sm:px-14 sm:py-24">
            {/* Top subtle Gold glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-[200px] w-[70%] -translate-x-1/2"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(236,218,152,0.65) 0%, rgba(236,218,152,0) 72%)',
                filter: 'blur(48px)',
              }}
            />
            {/* Bottom warm Crimson -> Gold glow rising from edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -bottom-24 h-[290px]"
              style={{
                background:
                  'radial-gradient(ellipse 75% 80% at 50% 100%, rgba(243,122,10,0.58) 0%, rgba(236,218,152,0.52) 48%, rgba(246,243,241,0) 76%)',
                filter: 'blur(52px)',
              }}
            />

            <div className="relative z-10 mx-auto max-w-[680px]">
              <p className="hl-eyebrow text-[#4e4d4d]">READY IN MINUTES</p>
              <h2 className="mt-4 text-[32px] sm:text-[48px]">
                Ship verified job applications in minutes.
              </h2>
              <p className="mx-auto mt-4 max-w-[540px] font-mono text-[15px] leading-[1.5] text-[#4e4d4d]">
                Upload your resume once, approve your personal facts, and apply
                across every career portal with human-in-the-loop precision.
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => handleProductAction('vault')}
                  className="hl-btn-black group cursor-pointer px-8 py-4"
                >
                  <span>
                    {isAuthenticated
                      ? 'Open Document Vault'
                      : 'Create Free Account'}
                  </span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
                <a
                  href="/downloads/hireloop-ai-extension.zip"
                  download="hireloop-ai-extension.zip"
                  className="hl-btn-ghost px-8 py-4"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download Extension</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
