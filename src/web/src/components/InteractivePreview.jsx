import {
  Check,
  FileCheck2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useRef, useState } from 'react';

const INITIAL_NOTICE_VALUE = '';
const GHOST_NOTICE_SUGGESTION = '30 days';

export default function InteractivePreview() {
  const [phase, setPhase] = useState('idle'); // 'idle' | 'filled'
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [noticeValue, setNoticeValue] = useState(INITIAL_NOTICE_VALUE);
  const noticeInputRef = useRef(null);

  const isFilled = phase === 'filled';
  const isGhostPending = isFilled && !noticeAccepted;

  function handleRunAutoFill() {
    setPhase('filled');
    setNoticeAccepted(false);
    setNoticeValue('');
  }

  function handleReset() {
    setPhase('idle');
    setNoticeAccepted(false);
    setNoticeValue(INITIAL_NOTICE_VALUE);
  }

  function handleAcceptGhost() {
    if (!isGhostPending) {
      return;
    }
    setNoticeAccepted(true);
    setNoticeValue(GHOST_NOTICE_SUGGESTION);
  }

  function handleNoticeKeyDown(event) {
    if (isGhostPending && event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      handleAcceptGhost();
    }
  }

  const greenCount = isFilled ? (noticeAccepted ? 5 : 4) : 0;
  const ghostCount = isGhostPending ? 1 : 0;
  const blockedCount = isFilled ? 2 : 0;

  return (
    <section id="preview" className="scroll-mt-24 px-4 pb-24 sm:pb-28">
      <div className="mx-auto max-w-[1200px]">
        {/* Section header */}
        <div className="mb-8 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
              INTERACTIVE HITL WORKBENCH
            </p>
            <h2 className="mt-3 text-[24px] leading-[1.15] font-medium text-white sm:text-[32px]">
              Confidence-scored autofill you always control
            </h2>
          </div>
          <p className="max-w-[420px] text-[14px] leading-[1.55] text-[#9c9c9d]">
            Simulated Greenhouse application using synthetic persona{' '}
            <span className="text-white">Aarav Sharma</span>. Test Green
            auto-fills, Tab-to-Accept Ghost-Text, and Amber Guardrail #4 blocks.
          </p>
        </div>

        {/* Raycast App Window Mockup */}
        <div className="hl-key-shadow overflow-hidden rounded-[12px] bg-[#07080a]">
          {/* Window Chrome + Command Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#07080a] px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#2f3031]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#2f3031]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#2f3031]" />
              </div>

              {/* Active command bar with sole Coral Pulse indicator */}
              <div className="flex items-center gap-2 rounded-[16px] border border-white/[0.08] bg-[#111214] px-3 py-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-[#ff6363]"
                />
                <span className="truncate font-mono text-[11px] text-[#9c9c9d]">
                  boards.greenhouse.io/acme/jobs/senior-backend-engineer
                </span>
              </div>
            </div>

            <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-1 font-mono text-[11px] text-white">
              Candidate: Aarav Sharma (Synthetic)
            </span>
          </div>

          {/* Interactive Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.06] bg-[#111214]/70 px-6 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunAutoFill}
                className="hl-btn-mist inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-[13px] leading-none"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run 3-Tier Auto-Fill</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-3 py-2 text-[13px] leading-none font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#9c9c9d]" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-[11px] text-[#9c9c9d]">
                &lt;1ms Tier 1 · &gt;=0.86 Tier 2 · Batched Gemini Flash Tier 3
              </span>
              {isFilled && (
                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                  <span className="rounded-[6px] border border-[#59d499]/30 bg-[#59d499]/10 px-2 py-0.5 text-[#59d499]">
                    {greenCount} Green
                  </span>
                  <span className="rounded-[6px] border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 text-indigo-300">
                    {ghostCount} Ghost
                  </span>
                  <span className="rounded-[6px] border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-amber-300">
                    {blockedCount} Guarded
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Greenhouse Form Simulation Body */}
          <div className="p-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Field 1: First Name — Soft Green Tier 1 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-first-name"
                    className="text-[13px] font-medium text-[#e6e6e6]"
                  >
                    First Name <span className="text-[#6a6b6c]">*</span>
                  </label>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#59d499]/40 bg-[#064e3b]/80 px-2 py-0.5 font-mono text-[10px] text-[#a7f3d0]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Tier 1 · 0.98
                    </span>
                  )}
                </div>
                <input
                  id="demo-first-name"
                  type="text"
                  readOnly
                  value={isFilled ? 'Aarav' : ''}
                  placeholder="Enter first name"
                  className={`w-full rounded-[8px] px-3 py-2.5 text-[14px] transition outline-none ${
                    isFilled
                      ? 'border-2 border-[#10B981] bg-[#064e3b]/25 text-[#ecfdf5]'
                      : 'border border-white/[0.08] bg-white/[0.05] text-white placeholder:text-[#6a6b6c]'
                  }`}
                />
              </div>

              {/* Field 2: Email — Soft Green Tier 1 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-email"
                    className="text-[13px] font-medium text-[#e6e6e6]"
                  >
                    Email Address <span className="text-[#6a6b6c]">*</span>
                  </label>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#59d499]/40 bg-[#064e3b]/80 px-2 py-0.5 font-mono text-[10px] text-[#a7f3d0]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Tier 1 · 0.98
                    </span>
                  )}
                </div>
                <input
                  id="demo-email"
                  type="email"
                  readOnly
                  value={isFilled ? 'aarav.sharma.synthetic@example.com' : ''}
                  placeholder="you@example.com"
                  className={`w-full rounded-[8px] px-3 py-2.5 text-[14px] transition outline-none ${
                    isFilled
                      ? 'border-2 border-[#10B981] bg-[#064e3b]/25 text-[#ecfdf5]'
                      : 'border border-white/[0.08] bg-white/[0.05] text-white placeholder:text-[#6a6b6c]'
                  }`}
                />
              </div>

              {/* Field 3: Expected CTC — Soft Green Tier 2 Memory */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-ctc"
                    className="text-[13px] font-medium text-[#e6e6e6]"
                  >
                    Expected Annual CTC
                  </label>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#59d499]/40 bg-[#064e3b]/80 px-2 py-0.5 font-mono text-[10px] text-[#a7f3d0]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Tier 2 Memory · 0.92
                    </span>
                  )}
                </div>
                <input
                  id="demo-ctc"
                  type="text"
                  readOnly
                  value={isFilled ? '24 LPA — Tier 2 Memory' : ''}
                  placeholder="e.g. 20 LPA"
                  className={`w-full rounded-[8px] px-3 py-2.5 text-[14px] transition outline-none ${
                    isFilled
                      ? 'border-2 border-[#10B981] bg-[#064e3b]/25 text-[#ecfdf5]'
                      : 'border border-white/[0.08] bg-white/[0.05] text-white placeholder:text-[#6a6b6c]'
                  }`}
                />
              </div>

              {/* Field 4: Resume PDF — Soft Green DataTransfer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#e6e6e6]">
                    Resume / CV (PDF)
                  </span>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#59d499]/40 bg-[#064e3b]/80 px-2 py-0.5 font-mono text-[10px] text-[#a7f3d0]">
                      <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                      DataTransfer · Attached
                    </span>
                  )}
                </div>
                <div
                  className={`flex items-center justify-between rounded-[8px] px-3 py-2.5 text-[14px] transition ${
                    isFilled
                      ? 'border-2 border-[#10B981] bg-[#064e3b]/25 text-[#ecfdf5]'
                      : 'border border-white/[0.08] bg-white/[0.05] text-[#6a6b6c]'
                  }`}
                >
                  <span className="truncate font-mono text-[12px]">
                    {isFilled
                      ? 'Candidate_1_Resume.pdf — DataTransfer'
                      : 'No file selected (.pdf, max 5 MB)'}
                  </span>
                  <span className="ml-2 shrink-0 rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10px] text-[#9c9c9d]">
                    {isFilled ? 'IndexedDB' : 'Browse'}
                  </span>
                </div>
              </div>

              {/* Field 5: Current Notice Period — Interactive Ghost-Text (0.68) */}
              <div className="space-y-2 md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="demo-notice"
                    className="text-[13px] font-medium text-[#e6e6e6]"
                  >
                    Current Notice Period
                  </label>

                  {isGhostPending && (
                    <div className="inline-flex items-center gap-2 rounded-[6px] border border-[#6366f1] bg-[#1e1b4b] px-2.5 py-1 text-[11px] text-[#e0e7ff]">
                      <span className="font-mono">
                        Ghost-Text 0.68: &ldquo;{GHOST_NOTICE_SUGGESTION}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={handleAcceptGhost}
                        className="cursor-pointer rounded-[4px] border border-indigo-300/40 bg-[#4f46e5] px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-[#6366f1]"
                      >
                        Accept (Tab)
                      </button>
                    </div>
                  )}

                  {isFilled && noticeAccepted && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#59d499]/40 bg-[#064e3b]/80 px-2 py-0.5 font-mono text-[10px] text-[#a7f3d0]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Confirmed · Promoted to Soft Green
                    </span>
                  )}
                </div>

                <input
                  ref={noticeInputRef}
                  id="demo-notice"
                  type="text"
                  value={noticeValue}
                  onChange={(event) => setNoticeValue(event.target.value)}
                  onKeyDown={handleNoticeKeyDown}
                  placeholder={
                    isGhostPending
                      ? 'Suggested: 30 days — focus this field and press Tab, or click Accept (Tab)'
                      : 'Enter notice period in days'
                  }
                  className={`w-full rounded-[8px] px-3 py-2.5 text-[14px] transition outline-none ${
                    isFilled && noticeAccepted
                      ? 'border-2 border-[#10B981] bg-[#064e3b]/25 text-[#ecfdf5]'
                      : isGhostPending
                        ? 'border-2 border-dashed border-[#6366f1] bg-[#1e1b4b]/35 text-white placeholder:text-indigo-200/80 focus:ring-2 focus:ring-[#6366f1]/40'
                        : 'border border-white/[0.08] bg-white/[0.05] text-white placeholder:text-[#6a6b6c]'
                  }`}
                />
              </div>

              {/* Field 6: Legal Perjury Attestation — Amber Guardrail #4 Block */}
              <div
                className={`rounded-[8px] p-3.5 transition ${
                  isFilled
                    ? 'border-2 border-[#f59e0b] bg-[#451a03]/35'
                    : 'border border-white/[0.08] bg-[#111214]/70'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#e6e6e6]">
                    Legal Attestation
                  </span>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#f59e0b]/50 bg-[#451a03] px-2 py-0.5 font-mono text-[10px] text-[#fde68a]">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Blocked: Legal/Sensitive
                    </span>
                  )}
                </div>
                <label className="flex items-start gap-2.5 text-[13px] leading-[1.45] text-[#9c9c9d]">
                  <input
                    type="checkbox"
                    checked={false}
                    readOnly
                    className="mt-1 h-4 w-4 shrink-0 rounded border-[#454647] bg-[#07080a]"
                  />
                  <span>
                    I certify under penalty of perjury that all statements in
                    this application are true and complete.
                  </span>
                </label>
              </div>

              {/* Field 7: Portal Password — Skipped by DOM Distiller */}
              <div
                className={`rounded-[8px] p-3.5 transition ${
                  isFilled
                    ? 'border-2 border-[#f59e0b]/70 bg-[#451a03]/20'
                    : 'border border-white/[0.08] bg-[#111214]/70'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="demo-password"
                    className="text-[12px] font-medium text-[#e6e6e6]"
                  >
                    Portal Account Password
                  </label>
                  {isFilled && (
                    <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#f59e0b]/45 bg-[#451a03] px-2 py-0.5 font-mono text-[10px] text-[#fde68a]">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Skipped
                    </span>
                  )}
                </div>
                <input
                  id="demo-password"
                  type="password"
                  readOnly
                  value=""
                  placeholder="Never distilled, logged, or auto-filled"
                  className="w-full rounded-[8px] border border-white/[0.08] bg-white/[0.05] px-3 py-2 text-[13px] text-white placeholder:text-[#6a6b6c] outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
