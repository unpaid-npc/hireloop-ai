import { Download } from 'lucide-react';
import { useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import BenchmarkMatrix from './cinematic/BenchmarkMatrix.jsx';
import CinematicVideoShowcase from './cinematic/CinematicVideoShowcase.jsx';
import GlassFolderShowcase from './cinematic/GlassFolderShowcase.jsx';

const FAQ_ITEMS = [
  {
    q: 'Does HireLoop AI ever auto-submit job applications without my approval?',
    a: 'Never. HireLoop AI is strictly human-in-the-loop. High-confidence matches (>= 0.80) fill softly in green, medium-confidence matches appear as Tab-to-accept ghost text, and passwords, OTPs, legal perjury checkboxes, and submit buttons are always left strictly to you.',
  },
  {
    q: 'How does the Zero-Fabrication Resume Tailoring gate work?',
    a: 'Every tailored draft bullet is audited against your uploaded source resume before PDF generation. If a metric, library, role, or timeframe does not exist in your ground-truth CV, the backend returns a structured 422 block instead of fabricating credentials.',
  },
  {
    q: 'Are my uploaded resumes and personal documents used to train AI models?',
    a: 'No. Your Personal Document Vault is scoped strictly to your authenticated account for per-user retrieval. Extracted facts remain inactive until you manually approve them, and deleting any document cascade-deletes all associated facts.',
  },
  {
    q: 'How do I connect the Chrome Extension to my web workspace?',
    a: 'Download the Chrome Extension ZIP archive from the install guide, load it unpacked in chrome://extensions with Developer mode enabled, and click Connect Extension. A short-lived cryptographic link code binds the extension locally without exposing bearer tokens to web pages.',
  },
  {
    q: 'Which job portals and web forms are supported?',
    a: 'HireLoop AI works across major global ATS platforms (Greenhouse, Workday, Lever, Ashby, SmartRecruiters, Workable, BambooHR), global job boards (LinkedIn, Indeed, Glassdoor), and standard web, academic, and enterprise application forms.',
  },
];

const INSTALL_STEPS = [
  {
    n: '01',
    title: 'Upload Vault',
    body: 'Add your resume to the Document Vault and approve the facts HireLoop extracts.',
  },
  {
    n: '02',
    title: 'Discover 50+ Jobs',
    body: 'Open the Career Portal to pull 50+ LinkedIn jobs into one ranked board.',
  },
  {
    n: '03',
    title: 'Check Fit & Tailor',
    body: 'Review the fit score, then tailor a resume that is fact-checked against your source.',
  },
  {
    n: '04',
    title: 'One-Click HITL Autofill',
    body: 'Fill the application with one click. You review every field and press Submit yourself.',
  },
];

const TEAM = [
  { name: 'Parth Lalit', initials: 'PL' },
  { name: 'Shubh Yadav', initials: 'SY' },
  { name: 'Deepak Goyal', initials: 'DG' },
];

const TIERS = [
  ['Tier 1', 'Local heuristics fill known fields in under 15 ms.'],
  ['Tier 2', 'Vault retrieval answers what heuristics cannot.'],
  ['Tier 3', 'The model is a last resort, not the default.'],
];

const WRAP =
  'mx-auto w-full max-w-[clamp(1320px,60vw,1640px)] px-5 min-[800px]:px-14';
const EYEBROW =
  'text-[11px] font-semibold tracking-[0.22em] text-[#7FB59A] uppercase';
const STATEMENT =
  'text-[clamp(28px,min(3.4vw,5.8svh),60px)] leading-[1.04] font-semibold tracking-[-0.045em] text-balance text-[#f4efe2]';
const PARA =
  'text-[clamp(17px,min(1.5vw,2.4svh),24px)] leading-[1.42] font-medium tracking-[-0.012em] text-[#f4efe2]/75';
const SPLIT = 'grid min-h-svh grid-cols-1 items-center gap-10 py-24 lg:grid-cols-2 lg:gap-16';

function scrollToSection(sectionId) {
  const el = document.getElementById(sectionId);
  if (el) {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
}

function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState(0);
  return (
    <div className="border-t border-[var(--line)]">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIdx === idx;
        const panelId = `hl-faq-panel-${idx}`;
        return (
          <div key={item.q} className="border-b border-[var(--line)]">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIdx((prev) => (prev === idx ? -1 : idx))}
              className="flex w-full cursor-pointer items-center justify-between gap-6 py-6 text-left"
            >
              <span className="min-w-0 flex-1 text-[clamp(18px,1.6vw,23px)] leading-[1.28] font-semibold tracking-[-0.02em] text-[#f4efe2] [overflow-wrap:anywhere]">
                {item.q}
              </span>
              <span
                aria-hidden="true"
                className="shrink-0 font-mono text-[22px] leading-none text-[#D9FE9A]"
              >
                {isOpen ? '−' : '+'}
              </span>
            </button>
            <div
              id={panelId}
              className="grid transition-[grid-template-rows] duration-500 ease-[var(--ease)]"
              style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
            >
              <div className="min-h-0 overflow-hidden">
                <p className="max-w-[680px] pb-6 text-[15px] leading-[1.6] text-[#f4efe2]/65">
                  {item.a}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function PublicPreviewPage({ onNavigate }) {
  const { isAuthenticated, openAuth } = useAuth();

  function handleProductAction(targetPage) {
    if (isAuthenticated) {
      onNavigate(targetPage);
    } else {
      openAuth('signup');
    }
  }

  return (
    <div className="relative z-10 bg-transparent text-[#f4efe2]">
      {/* 01 Hero */}
      <section
        id="hero"
        data-st="hero"
        data-learn="Your intent"
        data-o="1"
        data-r="-1.3"
        data-lv="0.52"
        className="relative z-10 flex min-h-svh items-center justify-center overflow-hidden py-28 text-center"
      >
        <div
          data-slot
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-[min(86vw,86svh)] w-[min(86vw,86svh)] -translate-x-1/2 -translate-y-1/2"
        />
        <div className={`${WRAP} relative z-10`} data-clear>
          <p className={`${EYEBROW} text-[12px]`}>HireLoop AI</p>
          <h1 className="mx-auto mt-5 max-w-[16ch] text-[clamp(34px,min(5.6vw,8.4svh),92px)] leading-[0.98] font-semibold tracking-[-0.055em] text-balance text-[#f4efe2]">
            <span className="text-[#f4efe294]">Stop re-typing every application.</span>{' '}
            <span className="text-[#f4efe2]">Teach HireLoop once.</span>
          </h1>
          <p className={`${PARA} mx-auto mt-6 max-w-[620px]`}>
            One verified profile powers your job search, your documents, and
            every application form.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleProductAction('portal')}
              className="hl-cta-warm"
            >
              Launch Career Portal
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('film-os')}
              className="hl-cta-ghost"
            >
              Watch Demo
            </button>
          </div>
          <dl className="mx-auto mt-14 grid max-w-[640px] grid-cols-1 gap-y-6 text-left sm:grid-cols-2 sm:gap-y-0">
            <div className="sm:pr-8">
              <dt className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/50 uppercase">
                Career Portal
              </dt>
              <dd className="mt-1 text-[17px] font-semibold text-[#f4efe2]">
                50+ LinkedIn jobs, ranked by fit
              </dd>
            </div>
            <div className="border-t border-[var(--line)] pt-6 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8">
              <dt className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/50 uppercase">
                Extension
              </dt>
              <dd className="mt-1 text-[17px] font-semibold text-[#f4efe2]">
                Tier 1 autofill in under 15 ms
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 02 Problem split */}
      <section
        id="how-it-works"
        data-st="problem"
        data-learn="The problem"
        data-o="0.9"
        data-r="-0.8"
        data-lv="0.58"
        data-bl="0.25"
        className="relative z-10 scroll-mt-28"
      >
        <div className={`${WRAP} ${SPLIT}`}>
          <div
            data-slot
            aria-hidden="true"
            className="pointer-events-none aspect-square w-full max-w-[560px] justify-self-center"
          />
          <div>
            <p className={EYEBROW}>The problem</p>
            <h2 className={`${STATEMENT} mt-4`}>
              Every application asks the same questions again.
            </h2>
            <p className={`${PARA} mt-6 max-w-[560px]`}>
              Different portals, same name, same history, same answers. You
              retype them, paste from old drafts, and hope nothing drifts from
              your real resume. Cloud bots promise to help, then burn tokens
              rereading every page.
            </p>
          </div>
        </div>
      </section>

      {/* 03 Vault & engine split */}
      <section
        id="vault-engine"
        data-st="brain"
        data-learn="Your vault"
        data-o="1"
        data-r="-1.7"
        data-lv="0.68"
        className="relative z-10 scroll-mt-28"
      >
        <div className={`${WRAP} ${SPLIT}`}>
          <div>
            <p className={EYEBROW}>Vault &amp; Engine</p>
            <h2 className={`${STATEMENT} mt-4`}>
              A 3-Tier Cost Waterfall that spends tokens last.
            </h2>
            <ol className="mt-8 space-y-4">
              {TIERS.map(([tier, text]) => (
                <li
                  key={tier}
                  className="flex gap-4 border-t border-[var(--line)] pt-4"
                >
                  <span className="w-14 shrink-0 font-mono text-[12px] tracking-[0.14em] text-[#D9FE9A] uppercase">
                    {tier}
                  </span>
                  <span className="text-[16px] leading-[1.5] text-[#f4efe2]/75">
                    {text}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div
            data-slot
            aria-hidden="true"
            className="pointer-events-none aspect-square w-full max-w-[560px] justify-self-center"
          />
        </div>
      </section>

      {/* 04 Identity / OS morph */}
      <section
        id="one-vault"
        data-st="os"
        data-learn="Your identity"
        data-o="0"
        data-r="-1.7"
        data-lv="0.72"
        data-bl="0.3"
        data-p="1"
        className="relative z-10 flex min-h-svh items-center py-24 text-center"
      >
        <div className={WRAP}>
          <h2
            className={`${STATEMENT} mx-auto max-w-[18ch] text-[clamp(28px,min(5vw,6.2svh),68px)]`}
          >
            One Vault. Every Career Portal.
          </h2>
          <div
            data-print
            aria-hidden="true"
            className="pointer-events-none mx-auto mt-10 aspect-square w-[min(70vw,48svh)]"
          />
          <p className={`${PARA} mx-auto mt-8 max-w-[520px]`}>
            Your verified facts are your fingerprint. Every portal reads the
            same trusted source.
          </p>
        </div>
      </section>

      {/* 05 Product demo film */}
      <section id="extension-overview" className="scroll-mt-28">
        <div
          id="film-os"
          data-st="film-os"
          data-learn="The demo"
          data-o="0"
          data-lv="0.65"
          className="py-[clamp(60px,10svh,130px)]"
        >
          <div className={WRAP}>
            <p className={EYEBROW}>Product demo</p>
            <h2 className={`${STATEMENT} mt-4 mb-10 max-w-[20ch]`}>
              Watch one profile fill the web.
            </h2>
            <CinematicVideoShowcase />
          </div>
        </div>
      </section>

      {/* 06 Interactive folders */}
      <section
        id="why-hireloop"
        data-st="folders"
        data-learn="Your files"
        data-o="0"
        data-lv="0.7"
        className="relative z-10 scroll-mt-28 overflow-visible py-[clamp(60px,10svh,130px)]"
      >
        <div className={WRAP}>
          <p className={EYEBROW}>Why HireLoop</p>
          <h2 className={`${STATEMENT} mt-4 mb-6 max-w-[20ch]`}>
            Three folders. One trusted workflow.
          </h2>
          <GlassFolderShowcase />
        </div>
      </section>

      {/* 07 Proof + benchmark matrix */}
      <section
        id="benchmarks"
        data-st="bench"
        data-learn="The proof"
        data-o="0"
        data-lv="0.75"
        className="scroll-mt-28 py-[clamp(60px,10svh,130px)]"
      >
        <div className={WRAP}>
          <BenchmarkMatrix />
        </div>
      </section>

      {/* 08 Install & workflow timeline */}
      <section
        id="install-guide"
        data-st="install"
        data-learn="Your setup"
        data-o="0"
        data-lv="0.8"
        className="scroll-mt-28 py-[clamp(60px,10svh,130px)]"
      >
        <div className={WRAP}>
          <p className={EYEBROW}>Install &amp; workflow</p>
          <h2 className={`${STATEMENT} mt-4 max-w-[20ch]`}>
            From resume to submitted-by-you in four steps.
          </h2>
          <ol className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {INSTALL_STEPS.map((step) => (
              <li key={step.n} className="border-t border-[#D9FE9A]/40 pt-5">
                <span className="font-mono text-[12px] tracking-[0.18em] text-[#D9FE9A]">
                  {step.n}
                </span>
                <h3 className="mt-3 text-[clamp(19px,1.5vw,22px)] leading-[1.2] font-semibold tracking-[-0.025em] text-[#f4efe2]">
                  {step.title}
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.5] text-[#f4efe2]/60">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex flex-wrap items-center gap-3">
            <a
              href="/downloads/hireloop-ai-extension.zip"
              download="hireloop-ai-extension.zip"
              className="hl-cta-warm"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Download Extension (.zip)</span>
            </a>
            <button
              type="button"
              onClick={() => handleProductAction('extension')}
              className="hl-cta-ghost"
            >
              {isAuthenticated ? 'Connect Extension' : 'Sign Up & Connect'}
            </button>
          </div>
          <p className="mt-4 font-mono text-[12px] text-[#f4efe2]/45">
            Load it unpacked in chrome://extensions with Developer mode on.
          </p>
        </div>
      </section>

      {/* 09 Guarantee aurora card */}
      <section
        id="guarantee"
        data-st="guarantee"
        data-learn="The guarantee"
        data-o="0"
        data-lv="0.85"
        className="relative overflow-hidden py-[clamp(90px,16svh,200px)]"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -top-1/4 -left-[10%] h-[70%] w-[60%] rounded-full bg-[#17663d]/70 blur-[110px]" />
          <div className="absolute right-[-8%] bottom-[-20%] h-[70%] w-[55%] rounded-full bg-[#1E8A50]/50 blur-[120px]" />
          <div className="absolute top-1/4 left-1/3 h-[40%] w-[35%] rounded-full bg-[#D9FE9A]/15 blur-[100px]" />
          <div className="absolute inset-0 bg-[#03110c]/35" />
        </div>
        <div className={`${WRAP} relative z-10 text-center`}>
          <p className={EYEBROW}>Our guarantee</p>
          <blockquote className="hl-quote mx-auto mt-6 max-w-[22ch] text-[clamp(36px,min(5.6vw,8.4svh),96px)] leading-[1.02] text-balance text-[#f4efe2]">
            &ldquo;Never auto-submits. Never fabricates resume facts. Never
            touches LinkedIn cookies.&rdquo;
          </blockquote>
        </div>
      </section>

      {/* 10 Team spotlight */}
      <section
        id="team"
        data-st="team"
        data-learn="The team"
        data-o="0"
        data-lv="0.9"
        className="relative overflow-hidden py-[clamp(70px,12svh,160px)]"
        style={{
          background:
            'radial-gradient(ellipse 70% 60% at 50% 0%, rgba(23,102,61,0.35), rgba(3,17,12,0.96) 70%)',
        }}
      >
        <div className={`${WRAP} text-center`}>
          <p className={EYEBROW}>BUILT BY TEAM HIRELOOP</p>
          <h2 className="mx-auto mt-5 max-w-[14ch] text-[clamp(40px,min(6.6vw,9.4svh),110px)] leading-[0.95] font-semibold tracking-[-0.06em] text-balance text-[#f4efe2]">
            Three builders. One honest tool.
          </h2>
          <ul className="mx-auto mt-14 grid max-w-[900px] grid-cols-1 gap-5 sm:grid-cols-3">
            {TEAM.map((member) => (
              <li
                key={member.name}
                className="rounded-3xl border border-[var(--line)] bg-white/[0.03] px-6 py-8"
              >
                <div
                  aria-hidden="true"
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[#D9FE9A]/30 bg-[#17663d]/40 font-mono text-[18px] text-[#D9FE9A]"
                >
                  {member.initials}
                </div>
                <h3 className="mt-5 text-[20px] font-semibold tracking-[-0.02em] text-[#f4efe2]">
                  {member.name}
                </h3>
                <p className="mt-1 text-[13px] text-[#f4efe2]/55">
                  B.Tech CSE-DA, GLA University
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 11 FAQ */}
      <section
        id="faq"
        data-st="faq"
        data-learn="Your questions"
        data-o="0"
        data-lv="0.94"
        className="scroll-mt-28 py-[clamp(60px,10svh,130px)]"
      >
        <div className={`${WRAP} grid grid-cols-1 gap-10 lg:grid-cols-[minmax(260px,0.8fr)_1.6fr] lg:gap-20`}>
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className={EYEBROW}>FAQ</p>
            <h2 className={`${STATEMENT} mt-4`}>Questions, answered.</h2>
          </div>
          <FaqAccordion />
        </div>
      </section>

      {/* 12 Close finale */}
      <section
        id="close"
        data-st="close"
        data-learn="Fully learned"
        data-o="1"
        data-r="-1.25"
        data-lv="1"
        className="relative z-10 flex flex-col items-center justify-center pt-[clamp(80px,14svh,160px)] pb-[clamp(90px,14svh,170px)] text-center"
      >
        <div
          data-slot
          aria-hidden="true"
          className="pointer-events-none mb-4 h-[min(52vw,40svh)] w-[min(52vw,40svh)]"
        />
        <div className={WRAP}>
          <h2 className="mx-auto max-w-[14ch] text-[clamp(40px,min(6.6vw,9.4svh),124px)] leading-[0.95] font-semibold tracking-[-0.06em] text-balance text-[#f4efe2]">
            Start with your Document Vault.
          </h2>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleProductAction('vault')}
              className="hl-cta-warm"
            >
              {isAuthenticated ? 'Open Document Vault' : 'Create Free Account'}
            </button>
          </div>
          <p className="mx-auto mt-8 inline-flex items-center gap-2.5 rounded-full border border-[#7FB59A]/40 bg-[#17663d]/25 px-4 py-2 text-[13px] text-[#f4efe2]/85">
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full bg-[#D9FE9A] shadow-[0_0_10px_#D9FE9A]"
            />
            4 live services, ready for your resume
          </p>
        </div>
      </section>

      {/* 13 Footer */}
      <footer className="border-t border-[var(--line)] bg-[#020a07] py-14">
        <div className={`${WRAP} grid grid-cols-2 gap-10 lg:grid-cols-4`}>
          <div className="col-span-2 lg:col-span-1">
            <p className="text-[18px] font-semibold tracking-[-0.02em] text-[#f4efe2]">
              HireLoop AI
            </p>
            <p className="mt-3 max-w-[260px] text-[13px] leading-[1.5] text-[#f4efe2]/50">
              Teach it once. Apply everywhere. You always press Submit.
            </p>
          </div>
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/40 uppercase">
              Product
            </p>
            <ul className="mt-4 space-y-2.5 text-[14px] text-[#f4efe2]/75">
              <li>
                <button type="button" className="cursor-pointer hover:text-[#D9FE9A]" onClick={() => handleProductAction('portal')}>
                  Career Portal
                </button>
              </li>
              <li>
                <button type="button" className="cursor-pointer hover:text-[#D9FE9A]" onClick={() => handleProductAction('vault')}>
                  Document Vault
                </button>
              </li>
              <li>
                <button type="button" className="cursor-pointer hover:text-[#D9FE9A]" onClick={() => handleProductAction('extension')}>
                  Extension
                </button>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/40 uppercase">
              Explore
            </p>
            <ul className="mt-4 space-y-2.5 text-[14px] text-[#f4efe2]/75">
              <li><a className="hover:text-[#D9FE9A]" href="#how-it-works">How it works</a></li>
              <li><a className="hover:text-[#D9FE9A]" href="#why-hireloop">Why HireLoop</a></li>
              <li><a className="hover:text-[#D9FE9A]" href="#install-guide">Install guide</a></li>
              <li><a className="hover:text-[#D9FE9A]" href="#faq">FAQ</a></li>
            </ul>
          </div>
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/40 uppercase">
              Team
            </p>
            <ul className="mt-4 space-y-2.5 text-[14px] text-[#f4efe2]/75">
              {TEAM.map((m) => (
                <li key={m.name}>{m.name}</li>
              ))}
              <li className="text-[#f4efe2]/45">GLA University</li>
            </ul>
          </div>
        </div>
        <p className={`${WRAP} mt-12 text-[12px] text-[#f4efe2]/35`}>
          &copy; 2026 HireLoop AI. Built by Team HireLoop.
        </p>
      </footer>
    </div>
  );
}
