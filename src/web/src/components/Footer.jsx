const FOOTER_LINKS = [
  { label: 'Preview', href: '#preview' },
  { label: 'Waterfall', href: '#waterfall' },
  { label: 'Guardrails', href: '#guardrails' },
  { label: 'Benchmarks', href: '#benchmarks' },
  { label: 'Install', href: '#install' },
];

export default function Footer() {
  return (
    <footer className="border-t border-[#2f3031] bg-[#040506] px-4 py-10">
      <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="#"
            className="inline-flex items-center gap-2 text-[13px] font-medium tracking-[0.008em] text-white transition hover:opacity-90"
          >
            <span
              aria-hidden="true"
              className="flex h-5 w-5 items-center justify-center rounded-[5px] border border-white/10 bg-[#111214]"
            >
              <span className="h-2 w-2 rotate-45 rounded-[1.5px] bg-[#ff6363]" />
            </span>
            <span>HireLoop AI</span>
          </a>

          <span className="text-[12px] text-[#6a6b6c]">
            Final Year Major Project · GLA University (Group 5)
          </span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] text-[#6a6b6c]"
        >
          {FOOTER_LINKS.map((link, index) => (
            <span key={link.href} className="inline-flex items-center gap-2">
              {index > 0 && (
                <span className="text-[#2f3031]" aria-hidden="true">
                  |
                </span>
              )}
              <a
                href={link.href}
                className="transition-colors hover:text-white"
              >
                {link.label}
              </a>
            </span>
          ))}
        </nav>
      </div>
    </footer>
  );
}
