import { useEffect, useState } from 'react';

import HireLoopMark from './HireLoopMark.jsx';

function formatLocalLocationTime(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinutes);
  const offH = Math.floor(absMins / 60);
  const offM = absMins % 60;
  const gmt =
    offM === 0
      ? `GMT${sign}${offH}`
      : `GMT${sign}${offH}:${String(offM).padStart(2, '0')}`;
  return `${hours}:${minutes} ${gmt} AT YOUR LOCATION`;
}

export default function Footer({ onNavigate }) {
  const [timeStamp, setTimeStamp] = useState(() =>
    formatLocalLocationTime(new Date()),
  );

  useEffect(() => {
    const update = () => setTimeStamp(formatLocalLocationTime(new Date()));
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleNav = (pageId, sectionId = null) => {
    if (typeof onNavigate === 'function') {
      onNavigate(pageId, sectionId);
    }
  };

  return (
    <footer className="border-t border-[rgba(36,36,36,0.1)] bg-[#f6f3f1] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]">
      <div className="mx-auto max-w-[1432px] px-4 pt-14 pb-10 sm:px-10">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left: Brand Wordmark + Editorial Note */}
          <div className="min-w-0 lg:col-span-4">
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="hl-press inline-flex cursor-pointer items-center gap-2.5 rounded-full py-1 pr-2 text-left hover:opacity-80"
            >
              <HireLoopMark
                size={26}
                dotCount={16}
                dotRadius={1.3}
                ringRadius={10}
                color="#242424"
                spinning={false}
              />
              <span className="hl-serif text-[26px] leading-none tracking-[-0.03em] text-[#242424]">
                hireloop
              </span>
            </button>
            <p className="mt-3.5 max-w-[310px] font-mono text-[13px] leading-[1.55] text-[#4e4d4d]">
              Local-first Chrome Manifest V3 autofill assistant, Career Job
              Portal, and Personal Document Vault built for human review.
            </p>
          </div>

          {/* 4 Editorial Link Columns */}
          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8"
          >
            <div className="min-w-0">
              <p className="hl-eyebrow">WORKSPACE</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[13.5px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    Overview
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('extension')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    Browser Extension
                  </button>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="hl-eyebrow">TOOLS</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[13.5px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('portal')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    Career Job Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('vault')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    Document Vault
                  </button>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="hl-eyebrow">GUIDE</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[13.5px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'how-it-works')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    How It Works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'install-guide')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    Install Extension
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'faq')}
                    className="hl-footer-link cursor-pointer text-left"
                  >
                    FAQ
                  </button>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="hl-eyebrow">GUARDRAILS</p>
              <ul className="mt-4 flex flex-col items-start gap-2">
                <li>
                  <span className="hl-meta-tag hl-meta-tag-green">
                    NEVER AUTO-SUBMITS
                  </span>
                </li>
                <li>
                  <span className="hl-meta-tag hl-meta-tag-blue">
                    ZERO FABRICATION GATE
                  </span>
                </li>
                <li>
                  <span className="hl-meta-tag">PER-USER VAULT ONLY</span>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        {/* Bottom Row: Copyright + Live Local Time */}
        <div className="mt-12 flex flex-col items-start justify-between gap-3.5 border-t border-[rgba(36,36,36,0.1)] pt-6 sm:flex-row sm:items-center">
          <p className="font-mono text-[12px] text-[#797776]">
            &copy; 2026 HireLoop AI. Human-in-the-loop career engine.
          </p>
          <p className="hl-tabular inline-flex max-w-full items-center gap-2 rounded-[8px] border border-[rgba(36,36,36,0.1)] bg-[#faf8f6] px-2.5 py-1 font-mono text-[11.5px] tracking-[-0.015em] text-[#4e4d4d] uppercase shadow-[inset_0_1px_0_rgba(255,255,255,0.82)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[#34c77b]"
            />
            <span className="min-w-0 truncate">{timeStamp}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
