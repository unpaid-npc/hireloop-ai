import { Menu, X } from 'lucide-react';
import { useState } from 'react';

const NAV_LINKS = [
  { label: 'Preview', href: '#preview' },
  { label: 'Waterfall', href: '#waterfall' },
  { label: 'Guardrails', href: '#guardrails' },
  { label: 'Benchmarks', href: '#benchmarks' },
  { label: 'Install', href: '#install' },
];

export default function GlassNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-4 z-50 px-4">
      <nav
        aria-label="Primary navigation"
        className="hl-glass-nav mx-auto max-w-[1200px] rounded-[8px] px-4 py-2"
      >
        <div className="flex items-center justify-between gap-4">
          {/* Brand mark: Coral Pulse diamond + HireLoop AI wordmark */}
          <a
            href="#"
            className="inline-flex items-center gap-2.5 text-[13px] font-medium tracking-[0.008em] text-white transition hover:opacity-90"
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-white/10 bg-[#111214]"
            >
              <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-[#ff6363]" />
            </span>
            <span>HireLoop AI</span>
          </a>

          {/* Centered Ghost Nav Links */}
          <div className="hidden items-center gap-6 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-[13px] font-medium tracking-[0.008em] text-[#9c9c9d] transition-colors hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </div>

          {/* Right-aligned neutral Mist CTA + mobile trigger */}
          <div className="flex items-center gap-2">
            <a
              href="#install"
              className="hl-btn-mist hidden px-3 py-2 text-[13px] leading-none sm:inline-flex sm:items-center"
            >
              Install Extension
            </a>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[#2f3031] bg-[#111214] p-2 text-[#9c9c9d] transition hover:border-[#454647] hover:text-white md:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Compact mobile menu drawer */}
        {mobileOpen && (
          <div className="mt-3 flex flex-col gap-3 border-t border-[#2f3031]/80 pt-3 md:hidden">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className="text-[14px] font-medium text-[#9c9c9d] transition-colors hover:text-white"
              >
                {link.label}
              </a>
            ))}
            <a
              href="#install"
              onClick={() => setMobileOpen(false)}
              className="hl-btn-mist mt-1 inline-flex w-full items-center justify-center px-3 py-2 text-[13px]"
            >
              Install Extension
            </a>
          </div>
        )}
      </nav>
    </header>
  );
}
