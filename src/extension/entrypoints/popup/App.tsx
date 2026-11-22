import { Link2, Sparkles } from 'lucide-react';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  return typeof configured === 'string' && configured.trim().length > 0
    ? configured.trim()
    : DEFAULT_API_BASE_URL;
}

export default function App() {
  const apiBaseUrl = getApiBaseUrl();

  return (
    <main className="w-[340px] bg-hl-canvas p-4 text-white">
      <section className="rounded-2xl border border-white/10 bg-hl-surface p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-1px_0_rgba(0,0,0,0.4)]">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-hl-recessed"
            >
              <span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-hl-coral" />
            </span>
            <div>
              <h1 className="text-sm font-medium tracking-tight text-white">
                HireLoop AI
              </h1>
              <p className="text-[11px] text-hl-muted">
                Career Page Auto-Fill Assistant
              </p>
            </div>
          </div>

          <span className="rounded-md border border-white/10 bg-hl-badge px-2 py-0.5 font-mono text-[11px] text-hl-secondary">
            v0.1.0
          </span>
        </header>

        <div className="mt-4 flex items-center gap-2 rounded-full border border-hl-success/25 bg-hl-success/10 px-3 py-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-hl-success"
          />
          <span className="text-xs font-medium text-hl-success">
            Extension Ready — Module E1
          </span>
        </div>

        <div className="mt-3 rounded-lg border border-hl-border/80 bg-hl-recessed p-2.5">
          <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wider text-hl-muted uppercase">
            <Link2 className="h-3 w-3 text-hl-secondary" aria-hidden="true" />
            <span>API Base URL</span>
          </div>
          <p
            title={apiBaseUrl}
            className="mt-1 truncate font-mono text-xs text-white/90"
          >
            {apiBaseUrl}
          </p>
        </div>

        <button
          type="button"
          disabled
          aria-disabled="true"
          className="mt-4 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-hl-border bg-hl-badge px-3 py-2 text-xs font-medium text-hl-secondary opacity-70"
        >
          <Sparkles className="h-3.5 w-3.5 text-hl-muted" aria-hidden="true" />
          <span>Scan &amp; Auto-Fill (Coming in E2)</span>
        </button>
      </section>
    </main>
  );
}
