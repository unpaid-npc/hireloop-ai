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
    <footer className="relative z-10 border-t border-[#f4efe2]/10 bg-[#020a07] text-[#f4efe2]">
      <div className="mx-auto max-w-[1432px] px-5 pt-14 pb-10 sm:px-10">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left: Brand Wordmark + Editorial Note */}
          <div className="lg:col-span-4">
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="inline-flex cursor-pointer items-center gap-2.5 transition-opacity hover:opacity-75"
            >
              <HireLoopMark
                size={26}
                dotCount={16}
                dotRadius={1.3}
                ringRadius={10}
                color="#D9FE9A"
                spinning={false}
              />
              <span className="hl-serif text-[26px] leading-none tracking-[-0.03em] text-[#f4efe2]">
                hireloop
              </span>
            </button>
            <p className="mt-4 max-w-[300px] font-mono text-[13px] leading-[1.5] text-[#f4efe2]/65">
              Local-first Chrome Manifest V3 autofill assistant, Career Job
              Portal, and Personal Document Vault built for human review.
            </p>
          </div>

          {/* 4 Editorial Link Columns */}
          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8"
          >
            <div>
              <p className="hl-eyebrow">WORKSPACE</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[14px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    Overview
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('extension')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    Browser Extension
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="hl-eyebrow">TOOLS</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[14px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('portal')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    Career Job Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('vault')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    Document Vault
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="hl-eyebrow">GUIDE</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[14px]">
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'how-it-works')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    How It Works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'install-guide')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    Install Extension
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNav('home', 'faq')}
                    className="cursor-pointer text-[#f4efe2]/80 transition-colors hover:text-[#D9FE9A]"
                  >
                    FAQ
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="hl-eyebrow">GUARDRAILS</p>
              <ul className="mt-4 space-y-2.5 font-mono text-[13px] text-[#f4efe2]/65">
                <li>Never auto-submits</li>
                <li>Zero fabrication gate</li>
                <li>Per-user vault only</li>
              </ul>
            </div>
          </nav>
        </div>

        {/* Bottom Row: Copyright + Live Local Time */}
        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-[#f4efe2]/10 pt-6 sm:flex-row sm:items-center">
          <p className="font-mono text-[12px] text-[#f4efe2]/50">
            &copy; 2026 HireLoop AI. Human-in-the-loop career engine.
          </p>
          <p className="inline-flex items-center gap-2 font-mono text-[12px] tracking-[-0.02em] text-[#7FB59A] uppercase">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#D9FE9A]"
            />
            <span>{timeStamp}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
