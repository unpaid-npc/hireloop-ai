import {
  Briefcase,
  Building2,
  Cpu,
  Globe,
  Workflow,
} from 'lucide-react';

const SUPPORTED_PORTALS = [
  {
    name: 'Greenhouse',
    domain: 'boards.greenhouse.io',
    capability: 'Verified on mock fixture',
    icon: Building2,
  },
  {
    name: 'Workday',
    domain: '*.myworkdayjobs.com',
    capability: 'MutationObserver repeaters + async combobox',
    icon: Briefcase,
  },
  {
    name: 'Lever',
    domain: 'jobs.lever.co',
    capability: 'Standard DOM distillation & Tier 1/2 mapping',
    icon: Workflow,
  },
  {
    name: 'Ashby',
    domain: 'jobs.ashbyhq.com',
    capability: 'React-safe prototype value setters',
    icon: Cpu,
  },
  {
    name: 'Custom Portals',
    domain: 'Standard HTML Forms',
    capability: 'Any standard career form via 4-level label waterfall',
    icon: Globe,
  },
];

export default function SupportedPortals() {
  return (
    <section className="border-t border-white/[0.06] px-4 py-20 sm:py-24">
      <div className="mx-auto max-w-[1200px]">
        <div className="max-w-[640px]">
          <p className="font-mono text-[11px] leading-[0.91] font-medium tracking-[0.8px] text-[#6a6b6c] uppercase">
            ATS COVERAGE
          </p>
          <h2 className="mt-3 text-[28px] leading-[1.15] font-medium text-white sm:text-[32px]">
            Built for real-world career portals
          </h2>
          <p className="mt-4 text-[16px] leading-[1.55] font-normal text-[#9c9c9d]">
            Runs natively inside your authenticated Chrome tab across major ATS
            architectures and standard HTML application forms.
          </p>
        </div>

        {/* Compact Raycast 8px Extension Tiles */}
        <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {SUPPORTED_PORTALS.map((portal) => {
            const Icon = portal.icon;
            return (
              <div
                key={portal.name}
                className="flex flex-col rounded-[8px] border border-[#363739] bg-[#07080a] p-4 transition-colors hover:border-[#454647]"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-[99999px] border border-white/[0.08] bg-[#111214]">
                  <Icon
                    className="h-4 w-4 text-[#e6e6e6]"
                    aria-hidden="true"
                  />
                </div>

                <h3 className="mt-4 text-[14px] font-medium text-white">
                  {portal.name}
                </h3>

                <p className="mt-1 font-mono text-[11px] text-[#6a6b6c]">
                  {portal.domain}
                </p>

                <p className="mt-2.5 text-[12px] leading-[1.45] text-[#9c9c9d]">
                  {portal.capability}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
