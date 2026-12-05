import { Briefcase, Check, FolderLock, Link2, Puzzle, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import HireLoopMark from './HireLoopMark.jsx';

function useVisibility(ref) {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return inView;
}

/**
 * Bento 1: Verified Document Pipelines
 * Vertical node graph on a coral -> lavender -> sky gradient column with a
 * traveling dot that highlights each node with a 1px Lake Blue ring.
 */
export function VerifiedPipelineIllustration() {
  const wrapRef = useRef(null);
  const inView = useVisibility(wrapRef);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!inView) {
      return undefined;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % 4);
    }, 1350);
    return () => window.clearInterval(timer);
  }, [inView]);

  return (
    <div
      ref={wrapRef}
      data-paused={!inView ? 'true' : 'false'}
      className="relative overflow-hidden rounded-[24px] border border-[#cecac8] bg-[#f6f3f1] px-5 py-6"
    >
      {/* Soft Coral -> Lavender -> Sky Atmospheric Column */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-[78%] -translate-x-1/2 opacity-55"
        style={{
          background:
            'linear-gradient(180deg, rgba(255,148,115,0.55) 0%, rgba(207,218,245,0.8) 52%, rgba(160,181,235,0.65) 100%)',
          filter: 'blur(26px)',
        }}
      />

      {/* Vertical Rail + Traveling Lake Blue Dot */}
      <div className="relative mx-auto flex max-w-[260px] flex-col items-center">
        <div
          aria-hidden="true"
          className="absolute top-5 bottom-8 left-1/2 w-px -translate-x-1/2 bg-[#cecac8]"
        />
        <span
          aria-hidden="true"
          className="hl-rail-dot absolute top-5 left-1/2 z-20 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#2b59d1]"
        />

        {/* Node 1: Resume.pdf */}
        <div
          className={`hl-mini-mock relative z-10 flex w-full items-center justify-between px-3.5 py-2.5 transition-colors duration-300 ${
            activeIdx === 0 ? '!border-[#2b59d1]' : ''
          }`}
        >
          <span className="font-mono text-[12px] text-[#242424]">Resume.pdf</span>
          <span className="font-mono text-[10px] text-[#797776] uppercase">SOURCE</span>
        </div>

        <span className="hl-logic-chip relative z-10 my-2">
          <Link2 className="h-3 w-3" aria-hidden="true" />
          <span>Always</span>
        </span>

        {/* Node 2: Extract */}
        <div
          className={`hl-mini-mock relative z-10 flex w-full items-center justify-between px-3.5 py-2.5 transition-colors duration-300 ${
            activeIdx === 1 ? '!border-[#2b59d1]' : ''
          }`}
        >
          <span className="font-mono text-[12px] text-[#242424]">Extract Facts</span>
          <span className="font-mono text-[10px] text-[#797776] uppercase">PENDING</span>
        </div>

        <span className="hl-logic-chip relative z-10 my-2">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          <span>Review</span>
        </span>

        {/* Node 3: Approved Vault */}
        <div
          className={`hl-mini-mock relative z-10 flex w-full items-center justify-between px-3.5 py-2.5 transition-colors duration-300 ${
            activeIdx === 2 ? '!border-[#2b59d1]' : ''
          }`}
        >
          <span className="font-mono text-[12px] text-[#242424]">Approved Vault</span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#1f7a4c] uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34c77b]" />
            <span>SYNCED</span>
          </span>
        </div>

        <span className="hl-logic-chip relative z-10 my-2">
          <span>OR</span>
        </span>

        {/* Branch: Extension & Job Portal */}
        <div className="relative z-10 grid w-full grid-cols-2 gap-2.5">
          <div
            className={`hl-mini-mock px-3 py-2 text-center font-mono text-[11px] text-[#242424] transition-colors duration-300 ${
              activeIdx === 3 ? '!border-[#2b59d1]' : ''
            }`}
          >
            Extension
          </div>
          <div
            className={`hl-mini-mock px-3 py-2 text-center font-mono text-[11px] text-[#242424] transition-colors duration-300 ${
              activeIdx === 3 ? '!border-[#2b59d1]' : ''
            }`}
          >
            Job Portal
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Bento 2: Zero-Fabrication Resume Tailoring
 * Notched periwinkle-to-coral gradient square with spinning dotted circle,
 * mint glow, and drifting geometric shapes / colored dots.
 */
export function TailoringOrbIllustration() {
  const wrapRef = useRef(null);
  const inView = useVisibility(wrapRef);

  return (
    <div
      ref={wrapRef}
      data-paused={!inView ? 'true' : 'false'}
      className="relative flex min-h-[268px] items-center justify-center overflow-hidden rounded-[24px] border border-[#cecac8] bg-[#f6f3f1] p-6"
    >
      {/* Green radial hub glow behind notched square */}
      <div
        aria-hidden="true"
        className="hl-hub-glow pointer-events-none absolute h-[210px] w-[210px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(167,252,205,0.85) 0%, rgba(167,252,205,0) 70%)',
          filter: 'blur(24px)',
        }}
      />

      {/* Drifting Geometric Outlines & Colored Dots */}
      <svg
        viewBox="0 0 360 240"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {/* Hexagon top-left */}
        <polygon
          points="56,42 70,50 70,66 56,74 42,66 42,50"
          fill="none"
          stroke="#242424"
          strokeWidth="1"
          opacity="0.55"
          className="hl-drift-a"
        />
        {/* Triangle top-right */}
        <polygon
          points="302,44 318,70 286,70"
          fill="none"
          stroke="#242424"
          strokeWidth="1"
          opacity="0.55"
          className="hl-drift-b"
        />
        {/* Pentagon bottom-left */}
        <polygon
          points="66,170 80,180 75,196 57,196 52,180"
          fill="none"
          stroke="#242424"
          strokeWidth="1"
          opacity="0.55"
          className="hl-drift-c"
        />
        {/* Floating colored dots */}
        <circle cx="96" cy="96" r="5.5" fill="#2b59d1" className="hl-drift-b" />
        <circle cx="286" cy="142" r="6" fill="#f37a0a" className="hl-drift-a" />
        <circle cx="268" cy="186" r="5" fill="#8a5a3b" className="hl-drift-c" />
        <circle cx="88" cy="142" r="4.5" fill="#34c77b" className="hl-drift-a" />
      </svg>

      {/* Center Notched Gradient Square */}
      <div className="relative z-10 flex h-[156px] w-[156px] items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-[28px]"
          style={{
            background:
              'linear-gradient(165deg, #cfdaf5 0%, #a0b5eb 46%, #ff9473 100%)',
          }}
        />
        {/* Left & Right subtle notches */}
        <span
          aria-hidden="true"
          className="absolute top-1/2 -left-2.5 h-6 w-5 -translate-y-1/2 rounded-full bg-[#f6f3f1]"
        />
        <span
          aria-hidden="true"
          className="absolute top-1/2 -right-2.5 h-6 w-5 -translate-y-1/2 rounded-full bg-[#f6f3f1]"
        />

        {/* Spinning Dotted Circle + Fact Gate Label */}
        <div className="relative z-10 flex flex-col items-center gap-2">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#242424]/15 bg-[#f6f3f1]/85">
            <HireLoopMark
              size={38}
              dotCount={18}
              dotRadius={1.3}
              ringRadius={11.5}
              color="#242424"
              paused={!inView}
            />
          </div>
          <span className="rounded-full border border-[#242424]/20 bg-[#f6f3f1]/90 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.04em] text-[#242424] uppercase">
            FACT GATE · 100%
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Bento 3: 3-Tier Autofill & Guardrails
 * Mint/sky gradient backdrop with white mock "Active Field Rules" panel and
 * Lake Blue Always / AND / OR logic chips.
 */
export function AutofillGuardrailsIllustration() {
  return (
    <div className="relative overflow-hidden rounded-[24px] border border-[#cecac8] bg-[#f6f3f1] p-5">
      {/* Mint -> Sky Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 20% 25%, rgba(167,252,205,0.75) 0%, rgba(167,252,205,0) 58%), radial-gradient(circle at 85% 75%, rgba(160,181,235,0.72) 0%, rgba(160,181,235,0) 60%)',
          filter: 'blur(28px)',
        }}
      />

      <div className="hl-mini-mock relative z-10 p-4">
        <div className="flex items-center justify-between border-b border-[#cecac8]/70 pb-2.5">
          <span className="font-mono text-[11px] font-medium tracking-[0.04em] text-[#242424] uppercase">
            Active Field Rules
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#1f7a4c] uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34c77b]" />
            <span>GUARDED</span>
          </span>
        </div>

        <div className="mt-3 space-y-2.5">
          {/* Rule Row 1 */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="hl-logic-chip">Always</span>
            <span className="rounded-[6px] border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[#242424]">
              confidence &gt;= 0.80
            </span>
            <span className="font-mono text-[#797776]">&rarr;</span>
            <span className="rounded-[6px] border border-[#34c77b]/50 bg-[#a7fccd]/35 px-2 py-0.5 font-mono text-[#125835]">
              AUTO_FILL
            </span>
          </div>

          {/* Rule Row 2 */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="hl-logic-chip">AND</span>
            <span className="rounded-[6px] border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[#242424]">
              password / otp / legal
            </span>
            <span className="font-mono text-[#797776]">&rarr;</span>
            <span className="rounded-[6px] border border-[#e5484d]/45 bg-[#e5484d]/10 px-2 py-0.5 font-mono text-[#9b2226]">
              BLOCK
            </span>
          </div>

          {/* Rule Row 3 (Softly faded at bottom like Monad mock rules panel) */}
          <div
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
            style={{ opacity: 0.52 }}
          >
            <span className="hl-logic-chip">OR</span>
            <span className="rounded-[6px] border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[#242424]">
              0.50 &ndash; 0.79
            </span>
            <span className="font-mono text-[#797776]">&rarr;</span>
            <span className="rounded-[6px] border border-[#2b59d1]/35 bg-[#cfdaf5]/60 px-2 py-0.5 font-mono text-[#2b59d1]">
              GHOST_TEXT
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Bento 4: Connected Everywhere You Apply
 * Three overlapping white mini-cards (Document Vault, Chrome Extension, Career Job Portal)
 * that fan out 8px on hover.
 */
export function ConnectedStackIllustration() {
  const cards = [
    {
      title: 'Document Vault',
      tags: ['RESUMES', 'FACTS'],
      Icon: FolderLock,
      restClass: 'translate-y-0',
      hoverClass: 'group-hover:-translate-y-2',
    },
    {
      title: 'Chrome Extension',
      tags: ['MV3', '3-TIER'],
      Icon: Puzzle,
      restClass: 'translate-y-0',
      hoverClass: 'group-hover:translate-x-2',
    },
    {
      title: 'Career Job Portal',
      tags: ['FIT 1-5', 'PDF'],
      Icon: Briefcase,
      restClass: 'translate-y-0',
      hoverClass: 'group-hover:translate-y-2',
    },
  ];

  return (
    <div className="relative overflow-hidden rounded-[24px] border border-[#cecac8] bg-[#f6f3f1] px-5 py-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            'radial-gradient(circle at 80% 20%, rgba(207,218,245,0.9) 0%, rgba(207,218,245,0) 60%)',
          filter: 'blur(20px)',
        }}
      />

      <div className="relative z-10 flex flex-col gap-3">
        {cards.map((card, idx) => {
          const Icon = card.Icon;
          return (
            <div
              key={card.title}
              className={`hl-mini-mock relative flex items-center justify-between gap-3 px-3.5 py-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${card.restClass} ${card.hoverClass}`}
              style={{ marginLeft: `${idx * 14}px`, marginRight: `${(2 - idx) * 14}px` }}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2b59d1] text-[#ffffff]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-mono text-[12px] font-medium text-[#242424]">
                    {card.title}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {card.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[9.5px] text-[#4e4d4d] uppercase"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#34c77b]/20 text-[#1f7a4c]">
                <Check className="h-3 w-3" aria-hidden="true" />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
