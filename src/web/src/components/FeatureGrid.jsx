import {
  Brain,
  Cpu,
  Database,
  FileCode2,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';

const WATERFALL_FEATURES = [
  {
    icon: FileCode2,
    tag: '0 LLM TOKENS · <400 TOK',
    title: 'Client-Side DOM Distillation',
    description:
      'Stamps visible controls with data-hl-uid, strips hidden prompt-injection spans via the 300-char Guardrail #5 sanitizer, and skips password fields before anything leaves Chrome.',
  },
  {
    icon: Zap,
    tag: '<1MS LOCAL · 80–85% FIELDS',
    title: 'Tier 1 Local Heuristics',
    description:
      'Resolves deterministic contact, location, URL, and current-role fields directly in the browser against your cached profile with zero network hops and zero token cost.',
  },
  {
    icon: Database,
    tag: '1024-DIM · COSINE >= 0.86',
    title: 'Tier 2 pgvector Semantic Memory',
    description:
      'Matches recurring screening questions against tenant-scoped confirmed Q&A vectors in PostgreSQL pgvector (or portable SQLite dev mode) at 0 LLM tokens.',
  },
  {
    icon: Cpu,
    tag: 'LANGGRAPH NODE 3 · BATCHED',
    title: 'Tier 3 Batched Micro-LLM',
    description:
      'Invoked only when unresolved questions remain after Tier 2. Executes a single batched Gemini Flash JSON call grounded in Top-3 resume chunks with graceful offline fallback.',
  },
  {
    icon: SlidersHorizontal,
    tag: 'REACT / ANGULAR / WORKDAY',
    title: 'React & Angular State Bypass',
    description:
      'Uses native HTMLInputElement.prototype setters with bubbling synthetic events, MutationObserver work-experience repeaters, and zero-click DataTransfer PDF attachment.',
  },
  {
    icon: Brain,
    tag: 'NODE 5 · EXPLICIT CONFIRM',
    title: 'Confirmation-Gated Self-Learning',
    description:
      'Captures manual diffs only when you click Save to Memory, updating tenant memory while enforcing password, OTP, legal attestation, and EEO hard exclusions.',
  },
];

export default function FeatureGrid() {
  return (
    <section
      id="waterfall"
      className="scroll-mt-24 border-t border-white/[0.06] px-4 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-[1200px]">
        <div className="max-w-[640px]">
          <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
            ARCHITECTURE &amp; COST WATERFALL
          </p>
          <h2 className="mt-3 text-[28px] leading-[1.15] font-medium text-white sm:text-[32px]">
            Built around a 3-Tier Cost Waterfall
          </h2>
          <p className="mt-4 text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
            Resolve the vast majority of ATS form fields locally and from
            verified vector memory before spending a single LLM token.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {WATERFALL_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="hl-key-shadow flex flex-col rounded-[16px] bg-[#07080a] p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-[99999px] border border-white/[0.08] bg-[#111214]">
                    <Icon
                      className="h-5 w-5 text-[#e6e6e6]"
                      aria-hidden="true"
                    />
                  </div>
                  <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-1 font-mono text-[10px] tracking-[0.04em] text-[#9c9c9d]">
                    {feature.tag}
                  </span>
                </div>

                <h3 className="mt-6 text-[20px] leading-[1.2] font-medium tracking-[0.2px] text-white">
                  {feature.title}
                </h3>

                <p className="mt-3 text-[15px] leading-[1.55] font-normal text-[#9c9c9d]">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
