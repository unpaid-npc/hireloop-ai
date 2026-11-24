import {
  CheckCircle2,
  Filter,
  Gauge,
  ListFilter,
  ShieldAlert,
} from 'lucide-react';

const PRODUCTION_GUARDRAILS = [
  {
    id: 'GUARDRAIL #1',
    icon: CheckCircle2,
    title: 'Zero-Hallucination Evidence Check',
    description:
      'Rejects any Tier-3 LLM answer missing a valid retrieved supporting_evidence_id grounded in candidate resume chunks or profile fields.',
    spanClass: 'lg:col-span-2',
  },
  {
    id: 'GUARDRAIL #2',
    icon: Gauge,
    title: 'Strict Confidence Threshold Gate',
    description:
      'Enforces deterministic thresholds across every field: >= 0.80 Soft Green auto-fill, 0.50–0.79 Ghost-Text Tab accept, and < 0.50 Amber manual entry.',
    spanClass: 'lg:col-span-2',
  },
  {
    id: 'GUARDRAIL #3',
    icon: ListFilter,
    title: 'Dropdown & Data-Type Enforcer',
    description:
      'Maps numeric years such as 6 yrs onto exact allowed portal options[] like "5+ years", resolves Yes/No synonyms, and normalizes numbers and dates.',
    spanClass: 'lg:col-span-2',
  },
  {
    id: 'GUARDRAIL #4',
    icon: ShieldAlert,
    title: 'Legal, Sensitive & PII Hard Blocker',
    description:
      'Hard-blocks passwords, OTPs, perjury and legal attestations, SSN, Aadhaar, PAN, and EEO demographic prompts before Node 3 LLM execution or self-learning.',
    spanClass: 'lg:col-span-3',
  },
  {
    id: 'GUARDRAIL #5',
    icon: Filter,
    title: 'DOM Prompt-Injection Sanitizer',
    description:
      'Caps labels at 300 characters, strips HTML tags and zero-width Unicode characters, and isolates scraped DOM fields inside <untrusted_form_fields>.',
    spanClass: 'lg:col-span-3',
  },
];

const BENCHMARK_ROWS = [
  {
    scenario: 'Full-Page 2 MB HTML / Vision Bot (Baseline)',
    tokens: '~45,000 tokens',
    latency: '~8,500 ms',
    savings: '0.0%',
    note: 'CAPTCHA / 2FA friction',
    highlight: false,
  },
  {
    scenario: 'HireLoop AI — App #1 (Cold Start)',
    tokens: '740 est. tokens',
    latency: '33.31 ms backend',
    savings: '98.36%',
    note: 'Zero CAPTCHA friction',
    highlight: true,
  },
  {
    scenario: 'HireLoop AI — App #2 (Post-Learning)',
    tokens: '0 LLM tokens',
    latency: '20.16 ms backend',
    savings: '100.00%',
    note: 'Tier 2 pgvector recall',
    highlight: true,
  },
];

export default function GuardrailsAndBenchmarks() {
  return (
    <>
      {/* Guardrails Section */}
      <section
        id="guardrails"
        className="scroll-mt-24 border-t border-white/[0.06] px-4 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[660px]">
            <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
              DETERMINISTIC SAFETY LAYER
            </p>
            <h2 className="mt-3 text-[28px] leading-[1.15] font-medium text-white sm:text-[32px]">
              Five production guardrails, enforced server-side
            </h2>
            <p className="mt-4 text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
              Every mapping request and confirmed edit passes through five
              deterministic verification layers in LangGraph Node 1, Node 4, and
              Node 5 before touching a form control.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-6">
            {PRODUCTION_GUARDRAILS.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.id}
                  className={`hl-key-shadow flex flex-col rounded-[16px] bg-[#07080a] p-6 ${item.spanClass}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-[99999px] border border-white/[0.08] bg-[#111214]">
                      <Icon
                        className="h-5 w-5 text-[#e6e6e6]"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-1 font-mono text-[10px] tracking-[0.04em] text-[#9c9c9d]">
                      {item.id}
                    </span>
                  </div>

                  <h3 className="mt-6 text-[20px] leading-[1.2] font-medium tracking-[0.2px] text-white">
                    {item.title}
                  </h3>

                  <p className="mt-3 text-[15px] leading-[1.55] font-normal text-[#9c9c9d]">
                    {item.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Verified Benchmarks Section */}
      <section
        id="benchmarks"
        className="scroll-mt-24 border-t border-white/[0.06] px-4 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-[1200px]">
          <div className="max-w-[660px]">
            <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
              REPRODUCIBLE 15-FIELD ATS SUITE
            </p>
            <h2 className="mt-3 text-[28px] leading-[1.15] font-medium text-white sm:text-[32px]">
              Verified waterfall benchmarks
            </h2>
            <p className="mt-4 text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
              Measured offline against a 15-field career application workload
              comparing full-page cloud browser bots against HireLoop AI&apos;s
              3-Tier Cost Waterfall.
            </p>
          </div>

          <div className="hl-key-shadow mt-10 overflow-hidden rounded-[16px] bg-[#07080a]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#111214]/75 font-mono text-[11px] tracking-[0.05em] text-[#6a6b6c] uppercase">
                    <th className="px-6 py-4 font-medium">Execution Mode</th>
                    <th className="px-6 py-4 font-medium">Token Usage</th>
                    <th className="px-6 py-4 font-medium">Latency</th>
                    <th className="px-6 py-4 font-medium">Token Savings</th>
                    <th className="px-6 py-4 font-medium">Runtime Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-[14px]">
                  {BENCHMARK_ROWS.map((row) => (
                    <tr
                      key={row.scenario}
                      className={
                        row.highlight ? 'bg-[#07080a]' : 'bg-[#040506]/40'
                      }
                    >
                      <td
                        className={`px-6 py-4 font-medium ${
                          row.highlight ? 'text-white' : 'text-[#9c9c9d]'
                        }`}
                      >
                        {row.scenario}
                      </td>
                      <td className="px-6 py-4 font-mono text-[13px] text-[#e6e6e6]">
                        {row.tokens}
                      </td>
                      <td className="px-6 py-4 font-mono text-[13px] text-[#9c9c9d]">
                        {row.latency}
                      </td>
                      <td className="px-6 py-4 font-mono text-[13px]">
                        <span
                          className={
                            row.highlight
                              ? 'inline-flex rounded-[6px] border border-[#59d499]/35 bg-[#59d499]/10 px-2 py-0.5 font-medium text-[#59d499]'
                              : 'inline-flex rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 text-[#9c9c9d]'
                          }
                        >
                          {row.savings}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-[13px] text-[#9c9c9d]">
                        {row.note}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3-stat Geist Mono verification strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-[12px] border border-[#2f3031] bg-[#07080a] px-4 py-3 text-center font-mono text-[12px] text-[#9c9c9d]">
            <span className="text-white">
              32/32 backend pytest checks passing
            </span>
            <span className="text-[#2f3031]" aria-hidden="true">
              |
            </span>
            <span>Strict multi-tenant SQL/vector isolation</span>
            <span className="text-[#2f3031]" aria-hidden="true">
              |
            </span>
            <span>PII-redacted structured logs</span>
          </div>
        </div>
      </section>
    </>
  );
}
