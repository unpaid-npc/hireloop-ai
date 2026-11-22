import { Check, Copy, Info, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const INSTALL_STEPS = [
  {
    id: 'step-1',
    badge: 'STEP 01',
    title: 'Build the Extension (src/extension/)',
    description:
      'Install Node dependencies and build the unpacked Chrome Manifest V3 bundle locally.',
    command: 'cd src/extension && npm install && npm run build',
  },
  {
    id: 'step-2',
    badge: 'STEP 02',
    title: 'Load Unpacked in Chrome',
    description:
      'Open chrome://extensions, toggle Developer mode, click Load unpacked, and select the compiled chrome-mv3 folder.',
    command: 'src/extension/.output/chrome-mv3',
  },
  {
    id: 'step-3',
    badge: 'STEP 03',
    title: 'Optional Local FastAPI Backend (src/backend/)',
    description:
      'Start the FastAPI + LangGraph service locally for Tier 2 vector recall and Tier 3 batched Micro-LLM mapping.',
    command:
      'cd src/backend && python -m uvicorn app.main:app --host 127.0.0.1 --port 8000',
  },
];

export default function InstallSection() {
  const [copiedId, setCopiedId] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy(stepId, text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }

      setCopiedId(stepId);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopiedId(null);
      }, 2000);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <section
      id="install"
      className="scroll-mt-24 border-t border-white/[0.06] px-4 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-[1200px]">
        <div className="max-w-[640px]">
          <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
            LOCAL QUICK START
          </p>
          <h2 className="mt-3 text-[28px] leading-[1.15] font-medium text-white sm:text-[32px]">
            Install locally in three steps
          </h2>
          <p className="mt-4 text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
            Works offline out of the box in Local Tier 1 Mode, with optional
            FastAPI + LangGraph semantic recall on localhost.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {INSTALL_STEPS.map((step) => {
            const isCopied = copiedId === step.id;
            return (
              <article
                key={step.id}
                className="hl-key-shadow flex flex-col justify-between rounded-[16px] bg-[#07080a] p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-1 font-mono text-[10px] tracking-[0.05em] text-white">
                      {step.badge}
                    </span>
                    <Terminal
                      className="h-4 w-4 text-[#6a6b6c]"
                      aria-hidden="true"
                    />
                  </div>

                  <h3 className="mt-5 text-[18px] leading-[1.25] font-medium text-white">
                    {step.title}
                  </h3>

                  <p className="mt-2.5 text-[14px] leading-[1.55] text-[#9c9c9d]">
                    {step.description}
                  </p>
                </div>

                {/* Recessed Obsidian Geist Mono code well + Copy button */}
                <div className="mt-6 rounded-[8px] border border-white/[0.08] bg-[#111214] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <pre className="m-0 overflow-x-auto font-mono text-[12px] leading-[1.55] text-[#e6e6e6]">
                      <code>{step.command}</code>
                    </pre>

                    <button
                      type="button"
                      onClick={() => {
                        handleCopy(step.id, step.command);
                      }}
                      aria-label={`Copy command for ${step.title}`}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border border-[#2f3031] bg-[#07080a] px-2 py-1 font-mono text-[11px] text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
                    >
                      {isCopied ? (
                        <>
                          <Check
                            className="h-3 w-3 text-[#59d499]"
                            aria-hidden="true"
                          />
                          <span className="text-[#59d499]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy
                            className="h-3 w-3 text-[#9c9c9d]"
                            aria-hidden="true"
                          />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Zero-PII synthetic evaluation note */}
        <div className="mt-6 flex items-start gap-3 rounded-[12px] border border-[#2f3031] bg-[#111214]/70 px-4 py-3.5 text-[13px] leading-[1.55] text-[#9c9c9d]">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[#e6e6e6]"
            aria-hidden="true"
          />
          <p>
            <span className="font-medium text-white">Zero-PII Testing Policy:</span>{' '}
            Use only the synthetic candidate profiles (
            <span className="font-mono text-[#e6e6e6]">Aarav Sharma</span>,{' '}
            <span className="font-mono text-[#e6e6e6]">Meera Patel</span>,{' '}
            <span className="font-mono text-[#e6e6e6]">Rohan Verma</span>) and
            synthetic PDFs during QA testing and demos. Never upload real
            personal resumes or credentials.
          </p>
        </div>
      </div>
    </section>
  );
}
