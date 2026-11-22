import { ArrowDownRight, Download } from 'lucide-react';

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-[#040506] px-4 pt-36 pb-20 sm:pt-44 sm:pb-24">
      {/* Dramatic Raycast atmospheric red/blue hero geometry */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {/* Radial Cobalt / Deep Space blue atmospheric wash anchored at 50% 26% */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 58% at 50% 26%, rgba(4, 63, 150, 0.7) 0%, rgba(20, 60, 163, 0.36) 36%, rgba(6, 18, 37, 0.25) 68%, rgba(4, 5, 6, 0) 100%)',
          }}
        />

        {/* Subtle Electric Sky upper highlight */}
        <div
          className="absolute top-[8%] left-1/2 h-[220px] w-[540px] -translate-x-1/2 rounded-full opacity-20 blur-[64px]"
          style={{ background: '#63a1ff' }}
        />

        {/* Blurred diagonal Coral Pulse (#ff6363) geometric bars */}
        <div
          className="absolute top-[16%] left-[12%] h-[120px] w-[480px] -rotate-[24deg] rounded-full opacity-45 blur-[48px] sm:left-[20%]"
          style={{
            background:
              'linear-gradient(90deg, rgba(255, 99, 99, 0.05) 0%, rgba(255, 99, 99, 0.85) 52%, rgba(255, 99, 99, 0.1) 100%)',
          }}
        />
        <div
          className="absolute top-[28%] right-[8%] h-[110px] w-[460px] rotate-[22deg] rounded-full opacity-40 blur-[48px] sm:right-[18%]"
          style={{
            background:
              'linear-gradient(90deg, rgba(255, 99, 99, 0.1) 0%, rgba(255, 99, 99, 0.75) 48%, rgba(20, 60, 163, 0.45) 100%)',
          }}
        />

        {/* Clean fade back into Void Black (#040506) */}
        <div
          className="absolute inset-x-0 bottom-0 h-40"
          style={{
            background:
              'linear-gradient(to bottom, rgba(4, 5, 6, 0) 0%, #040506 100%)',
          }}
        />
      </div>

      {/* Centered Hero Content */}
      <div className="relative z-10 mx-auto max-w-[1200px] text-center">
        <h1 className="mx-auto max-w-[780px] text-[40px] leading-[1.17] font-normal tracking-[0.22px] text-white sm:text-[56px]">
          Apply smarter. Never re-type.
        </h1>

        <p className="mx-auto mt-6 max-w-[520px] text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
          A Human-in-the-Loop Chrome Manifest V3 extension that compresses ATS
          career pages locally and maps fields through a 3-Tier Cost Waterfall
          backed by FastAPI, LangGraph, and pgvector.
        </p>

        {/* Neutral Mist primary CTA + Dark Ghost secondary button (8px gap) */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <a
            href="#install"
            className="hl-btn-mist inline-flex items-center gap-2 px-4 py-2.5 text-[13px] leading-none"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Install Chrome Extension</span>
          </a>

          <a
            href="#waterfall"
            className="inline-flex items-center gap-2 rounded-[8px] border border-[#2f3031] bg-[#07080a]/80 px-4 py-2.5 text-[13px] leading-none font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:bg-[#111214] hover:text-white"
          >
            <span>Explore Waterfall</span>
            <ArrowDownRight className="h-4 w-4 text-[#9c9c9d]" aria-hidden="true" />
          </a>
        </div>

        {/* Centered Geist Mono 12px technical metadata strip */}
        <p className="mt-5 font-mono text-[12px] leading-[1.5] font-normal tracking-[0.017em] text-[#6a6b6c]">
          v0.1.0 <span className="mx-1.5 text-[#2f3031]">|</span> Chrome
          Manifest V3 <span className="mx-1.5 text-[#2f3031]">|</span>{' '}
          Local-First HITL <span className="mx-1.5 text-[#2f3031]">|</span> Zero
          CAPTCHA Friction
        </p>
      </div>
    </section>
  );
}
