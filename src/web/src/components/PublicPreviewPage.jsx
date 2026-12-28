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
  { id: 'workday', name: 'Workday', tag: 'ATS', indent: 10 },
  { id: 'lever', name: 'Lever', tag: 'ATS', indent: -8 },
  { id: 'ashby', name: 'Ashby', tag: 'ATS', indent: 12 },
  { id: 'smartrecruiters', name: 'SmartRecruiters', tag: 'ATS', indent: -6 },
  { id: 'linkedin', name: 'LinkedIn Jobs', tag: 'BOARD', indent: 10 },
  { id: 'indeed', name: 'Indeed', tag: 'BOARD', indent: -10 },
  { id: 'workable', name: 'Workable', tag: 'ATS', indent: 8 },
  { id: 'bamboohr', name: 'BambooHR', tag: 'HRIS', indent: -8 },
  { id: 'enterprise', name: 'Enterprise Web Forms', tag: 'WEB', indent: 10 },
  {
    id: 'academic',
    name: 'Academic & Public Portals',
    tag: 'PORTAL',
    indent: -8,
  },
];

function getConnectTagClass(tag) {
  if (tag === 'ATS') {
    return 'hl-meta-tag hl-meta-tag-blue';
  }
  if (tag === 'BOARD') {
    return 'hl-meta-tag hl-meta-tag-green';
  }
  return 'hl-meta-tag';
}

const WHY_CARDS = [
  {
    id: 'human-control',
    icon: ShieldCheck,
    tag: 'HUMAN-IN-THE-LOOP',
    title: 'Human-in-the-Loop Control',
    body: 'HireLoop fills verified fields, suggests uncertain matches as Tab-to-accept ghost text, and never clicks Submit without your eyes on the page.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(160,181,235,0.68) 0%, rgba(201,194,242,0.48) 45%, rgba(250,248,246,0) 76%)',
  },
  {
    id: 'fact-gate',
    icon: FileCheck2,
    tag: 'FACT GATE',
    title: 'Zero Hallucination Fact Gate',
    body: 'Before any tailored resume PDF compiles, every number, tool, employer, and date is checked deterministically against your source resume.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(246,178,107,0.68) 0%, rgba(236,218,152,0.5) 48%, rgba(250,248,246,0) 76%)',
  },
  {
    id: 'private-vault',
    icon: FolderLock,
    tag: 'PRIVATE VAULT',
    title: 'Private Per-User Vault',
    body: 'Upload resumes and personal documents once. Every extracted fact waits in pending review until approved and is never used to train AI models.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(236,218,152,0.74) 0%, rgba(236,218,152,0.26) 50%, rgba(250,248,246,0) 76%)',
  },
  {
    id: 'universal-forms',
    icon: Globe,
    tag: 'DOM ENGINE',
    title: 'Universal Form Readiness',
    body: 'Local DOM distillation handles Shadow DOM, React controlled inputs, repeaters, and PDF attachments across global ATS portals, job boards, and enterprise web forms.',
    wash: 'radial-gradient(circle at 18% 18%, rgba(213,200,240,0.7) 0%, rgba(243,198,216,0.52) 46%, rgba(250,248,246,0) 76%)',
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

  return (
    <article className="hl-editorial-card hl-editorial-card-interactive relative overflow-hidden p-7 sm:p-9">
      {/* Blurred top-left pastel atmospheric wash (CSS fine-pointer hover boost) */}
      <div
        aria-hidden="true"
        className="hl-why-wash pointer-events-none absolute -top-12 -left-12 h-[230px] w-[72%]"
        style={{
          background: card.wash,
          filter: 'blur(44px)',
        }}
      />

      <div className="relative z-10 min-w-0">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[rgba(36,36,36,0.12)] bg-[#fcfbfa]/90 text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
            <Icon className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
          </div>
          <span className="hl-meta-tag">{card.tag}</span>
        </div>
        <h3 className="mt-6 text-[23px] text-[#242424] sm:text-[25px]">
          {card.title}
        </h3>
        <p className="mt-2.5 font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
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
      <section className="pt-10 pb-14 sm:pt-18 sm:pb-20">
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="mx-auto max-w-[920px] text-center">
            <div className="hl-hero-rise mb-5 flex flex-wrap items-center justify-center gap-2">
              <span className="hl-meta-tag hl-meta-tag-blue">
                LOCAL-FIRST MV3
              </span>
              <span className="hl-meta-tag hl-meta-tag-green">
                ZERO-FABRICATION FACT GATE
              </span>
            </div>

            <h1 className="text-balance text-[36px] leading-[1.11] tracking-[-0.025em] sm:text-[56px] lg:text-[76px] lg:leading-[1.08]">
              <span className="hl-hero-rise block">Own Every Application</span>
              <span className="hl-hero-rise hl-hero-delay-1 block">
                Without Re-Typing
              </span>
            </h1>

            <p className="hl-hero-rise hl-hero-delay-2 mx-auto mt-5 max-w-[640px] text-pretty font-mono text-[14.5px] leading-[1.54] text-[#4e4d4d] sm:mt-6 sm:text-[17.5px]">
              One Chrome Extension, Career Job Portal, and Personal Document Vault
              that fills verified fields, tailors fact-checked resumes, and keeps
              final review strictly in your hands.
            </p>

            {/* Hero Primary CTA is Off-Black (#242424) so Nav SIGN UP remains the sole blue CTA */}
            <div className="hl-hero-rise hl-hero-delay-3 mt-8 flex flex-col items-stretch justify-center gap-2.5 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => onNavigate('portal')}
                  className="hl-btn-black group w-full cursor-pointer px-7 py-3.5 sm:w-auto sm:px-8 sm:py-4"
                >
                  <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Open Job Portal</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="hl-btn-black group w-full cursor-pointer px-7 py-3.5 sm:w-auto sm:px-8 sm:py-4"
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
                className="hl-btn-ghost w-full px-7 py-3.5 sm:w-auto sm:px-8 sm:py-4"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Download Extension</span>
              </a>
            </div>
          </div>

          {/* M2: Living HireLoop Pipeline Diagram */}
          <div className="mt-10 sm:mt-14">
            <HireLoopPipelineDiagram />
          </div>
        </div>
      </section>

      {/* M4: Supported Portals Infinite Horizontal Marquee */}
      <section
        ref={marqueeRef}
        aria-label="Supported portals and ATS platforms"
        className="border-y border-[rgba(36,36,36,0.1)] py-9 sm:py-10"
      >
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="hl-eyebrow">WORKS SEAMLESSLY ACROSS</p>
            <span className="hl-meta-tag hl-tabular hidden sm:inline-flex">
              10+ ATS &amp; JOB BOARDS
            </span>
          </div>
          <div
            className="hl-marquee"
            data-paused={!marqueeVisible ? 'true' : 'false'}
          >
            <div className="hl-marquee-track">
              {[0, 1].map((dup) => (
                <div
                  key={dup}
                  aria-hidden={dup === 1 ? 'true' : undefined}
                  className="flex shrink-0 items-center gap-4 pr-4"
                >
                  {GLOBAL_PLATFORM_LOGOS.map((portal) => (
                    <div
                      key={`${dup}-${portal.id}`}
                      className="hl-platform-chip"
                    >
                      <BrandLogoMark id={portal.id} size={18} />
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
        className="scroll-mt-28 py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="max-w-[640px]">
            <span className="hl-meta-tag">ARCHITECTURE</span>
            <h2 id="hl-how-heading" className="mt-3 text-[30px] sm:text-[40px]">
              How HireLoop Works
            </h2>
            <p className="mt-2.5 font-mono text-[14.5px] leading-[1.54] text-[#4e4d4d]">
              One verified profile flowing cleanly from your Document Vault into
              every application form and tailored resume PDF.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-10 lg:grid-cols-12">
            {/* Card 1: Verified Document Pipelines (narrow: 5 cols) */}
            <article className="hl-editorial-card hl-editorial-card-interactive flex flex-col justify-between gap-7 p-6 sm:p-9 lg:col-span-5">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <Layers className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="hl-meta-tag hl-meta-tag-green">VAULT SYNC</span>
                </div>
                <h3 className="mt-5 text-[23px] sm:text-[25px]">
                  Verified Document Pipelines
                </h3>
                <p className="mt-2.5 font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
                  Upload resumes and personal documents once. Extracted facts wait
                  for your approval before syncing to your extension and portal.
                </p>
              </div>
              <VerifiedPipelineIllustration />
            </article>

            {/* Card 2: Zero-Fabrication Resume Tailoring (wide: 7 cols) */}
            <article className="hl-editorial-card hl-editorial-card-interactive flex flex-col justify-between gap-7 p-6 sm:p-9 lg:col-span-7">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <Cpu className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="hl-meta-tag hl-meta-tag-blue">1–5 RUBRIC</span>
                </div>
                <h3 className="mt-5 text-[23px] sm:text-[25px]">
                  Zero-Fabrication Resume Tailoring
                </h3>
                <p className="mt-2.5 max-w-[540px] font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
                  Evaluate job fit on a transparent 1&ndash;5 rubric and compile
                  single-page PDFs strictly verified against your source resume.
                </p>
              </div>
              <TailoringOrbIllustration />
            </article>

            {/* Card 3: 3-Tier Autofill & Guardrails (6 cols) */}
            <article className="hl-editorial-card hl-editorial-card-interactive flex flex-col justify-between gap-7 p-6 sm:p-9 lg:col-span-6">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <SlidersHorizontal className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="hl-meta-tag hl-meta-tag-amber">TIER 1–3</span>
                </div>
                <h3 className="mt-5 text-[23px] sm:text-[25px]">
                  3-Tier Autofill &amp; Guardrails
                </h3>
                <p className="mt-2.5 font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
                  Deterministic Tier 1 heuristics run locally in milliseconds,
                  ghost suggestions require Tab, and sensitive fields are hard-blocked.
                </p>
              </div>
              <AutofillGuardrailsIllustration />
            </article>

            {/* Card 4: Connected Everywhere You Apply (6 cols, group hover fan-out) */}
            <article className="hl-editorial-card hl-editorial-card-interactive group flex flex-col justify-between gap-7 p-6 sm:p-9 lg:col-span-6">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                    <Briefcase className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="hl-meta-tag">SYNCED PROFILE</span>
                </div>
                <h3 className="mt-5 text-[23px] sm:text-[25px]">
                  Connected Everywhere You Apply
                </h3>
                <p className="mt-2.5 font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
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
        className="scroll-mt-28 py-8 sm:py-14"
      >
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="hl-editorial-periwinkle relative overflow-hidden p-6 sm:p-11 lg:p-14">
            {/* Soft Coral/Pink Glow on Right Edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 -right-12 bottom-0 w-[340px]"
              style={{
                background:
                  'radial-gradient(circle at 80% 50%, rgba(255,148,115,0.58) 0%, rgba(255,148,115,0) 70%)',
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
              <div className="min-w-0 lg:col-span-6">
                <span className="hl-meta-tag hl-meta-tag-blue">
                  CHROME MANIFEST V3
                </span>
                <h2
                  id="hl-connect-heading"
                  className="mt-3 text-balance text-[30px] text-[#242424] sm:text-[40px]"
                >
                  Connect Everything, Effortlessly
                </h2>
                <p className="mt-4 max-w-[500px] font-mono text-[14.5px] leading-[1.55] text-[#242424]/80 sm:text-[15.5px]">
                  Link Chrome once and carry your verified career history,
                  academic records, and tailored resume PDFs into every ATS board
                  and enterprise web application you visit.
                </p>

                <div className="mt-8 flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <a
                    href="/downloads/hireloop-ai-extension.zip"
                    download="hireloop-ai-extension.zip"
                    onClick={() => {
                      window.setTimeout(() => scrollToSection('install-guide'), 140);
                    }}
                    className="hl-btn-black group w-full px-7 py-3.5 sm:w-auto sm:py-4"
                  >
                    <span>DOWNLOAD EXTENSION</span>
                    <span aria-hidden="true" className="hl-nudge-arrow">
                      &rsaquo;
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleProductAction('extension')}
                    className="hl-btn-ghost w-full cursor-pointer px-6 py-3.5 sm:w-auto sm:py-4"
                  >
                    <span>Open Extension Hub</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Infinite Vertical Marquee (30s linear, zero-seam) */}
              <div className="min-w-0 lg:col-span-6">
                <div
                  className="hl-vmarquee relative mx-auto max-w-[440px]"
                  data-paused={!vMarqueeVisible ? 'true' : 'false'}
                >
                  <div className="hl-vmarquee-track px-2 sm:px-5">
                    {[0, 1].map((dup) => (
                      <div
                        key={dup}
                        aria-hidden={dup === 1 ? 'true' : undefined}
                        className="flex flex-col gap-3.5 pb-3.5"
                      >
                        {CONNECT_LIST.map((item, idx) => {
                          const isSpotlight = idx === 3 || idx === 7;
                          const offset = isSpotlight
                            ? item.indent - 4
                            : item.indent;
                          return (
                            <div
                              key={`${dup}-${item.name}`}
                              style={{ '--hl-indent': `${offset}px` }}
                              className={`hl-connect-row flex min-w-0 items-center justify-between gap-2.5 rounded-[16px] border px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3 ${
                                isSpotlight
                                  ? 'border-[rgba(36,36,36,0.2)] bg-[#faf8f6] opacity-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_2px_8px_-3px_rgba(36,36,36,0.08)]'
                                  : 'border-[rgba(36,36,36,0.12)] bg-[#faf8f6]/72 opacity-72'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                                <span
                                  aria-hidden="true"
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.1)] bg-[#ffffff]"
                                >
                                  <BrandLogoMark id={item.id} size={17} />
                                </span>
                                <span
                                  title={item.name}
                                  className="hl-serif min-w-0 truncate text-[17.5px] text-[#242424] sm:text-[21px]"
                                >
                                  {item.name}
                                </span>
                              </div>
                              <span className={getConnectTagClass(item.tag)}>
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
        className="scroll-mt-28 py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="max-w-[640px]">
            <span className="hl-meta-tag">BUILT FOR TRUST</span>
            <h2 id="hl-why-heading" className="mt-3 text-[30px] sm:text-[40px]">
              Why HireLoop AI
            </h2>
            <p className="mt-2.5 font-mono text-[14.5px] leading-[1.54] text-[#4e4d4d]">
              Deterministic guardrails that protect your credentials and keep
              every application under your direct review.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-10 md:grid-cols-2">
            {WHY_CARDS.map((card) => (
              <WhyWashCard key={card.id} card={card} />
            ))}
          </div>
        </div>
      </section>

      {/* M8: First-Time Chrome Extension Download & 4-Step Editorial Guide */}
      <ExtensionInstallGuide
        id="install-guide"
        onConnectClick={() => handleProductAction('extension')}
        connectLabel={
          isAuthenticated ? 'Connect Extension' : 'Sign Up & Connect'
        }
      />

      {/* M8: Keyboard-Accessible FAQ Accordion with Horizontal Pastel Hover Washes */}
      <section
        id="faq"
        aria-labelledby="hl-faq-heading"
        className="scroll-mt-28 py-16 sm:py-24"
      >
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="max-w-[640px]">
            <span className="hl-meta-tag">QUESTIONS &amp; ANSWERS</span>
            <h2 id="hl-faq-heading" className="mt-3 text-[30px] sm:text-[40px]">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="mt-8 border-t border-[rgba(36,36,36,0.12)] sm:mt-10">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              const triggerId = `hl-faq-trigger-${idx}`;
              const panelId = `hl-faq-panel-${idx}`;
              return (
                <div
                  key={item.q}
                  data-open={isOpen ? 'true' : 'false'}
                  className="hl-faq-row"
                >
                  <button
                    id={triggerId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() =>
                      setOpenFaqIdx((prev) => (prev === idx ? -1 : idx))
                    }
                    className="hl-press relative z-10 flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left sm:gap-6 sm:py-6"
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-3.5">
                      <span
                        aria-hidden="true"
                        className="hl-tabular hidden shrink-0 font-mono text-[12px] text-[#797776] sm:inline"
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="hl-serif min-w-0 flex-1 text-[19.5px] leading-[1.3] text-[#242424] [overflow-wrap:anywhere] sm:text-[23px]">
                        {item.q}
                      </span>
                    </span>
                    <span aria-hidden="true" className="hl-faq-icon-well">
                      <ArrowDown
                        className="hl-faq-chev h-4 w-4 shrink-0"
                        strokeWidth={1.7}
                      />
                    </span>
                  </button>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    aria-hidden={!isOpen}
                    inert={!isOpen ? true : undefined}
                    className="hl-faq-answer relative z-10"
                  >
                    <div>
                      <p className="max-w-[740px] pb-6 font-mono text-[14.5px] leading-[1.58] text-[#4e4d4d] sm:pb-7 sm:pl-8">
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
      <section className="pb-20 sm:pb-28">
        <div className="mx-auto max-w-[1432px] px-4 sm:px-10">
          <div className="hl-editorial-card relative overflow-hidden px-5 py-14 text-center sm:px-14 sm:py-20">
            {/* Top subtle Gold glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-[200px] w-[70%] -translate-x-1/2"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(236,218,152,0.6) 0%, rgba(236,218,152,0) 72%)',
                filter: 'blur(48px)',
              }}
            />
            {/* Bottom warm Crimson -> Gold glow rising from edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 -bottom-24 h-[280px]"
              style={{
                background:
                  'radial-gradient(ellipse 75% 80% at 50% 100%, rgba(243,122,10,0.52) 0%, rgba(236,218,152,0.48) 48%, rgba(250,248,246,0) 76%)',
                filter: 'blur(52px)',
              }}
            />

            <div className="relative z-10 mx-auto max-w-[680px]">
              <span className="hl-meta-tag">READY IN MINUTES</span>
              <h2 className="mt-3.5 text-balance text-[29px] sm:text-[46px]">
                Ship verified job applications in minutes.
              </h2>
              <p className="mx-auto mt-4 max-w-[540px] text-pretty font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d] sm:text-[15px]">
                Upload your resume once, approve your personal facts, and apply
                across every career portal with human-in-the-loop precision.
              </p>

              <div className="mt-8 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
                <button
                  type="button"
                  onClick={() => handleProductAction('vault')}
                  className="hl-btn-black group w-full cursor-pointer px-7 py-3.5 sm:w-auto sm:px-8 sm:py-4"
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
                  className="hl-btn-ghost w-full px-7 py-3.5 sm:w-auto sm:px-8 sm:py-4"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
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
