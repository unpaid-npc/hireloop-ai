import { FolderLock, LogIn, LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';

import { useAuth } from '../context/useAuth.js';

const NAV_LINKS = [
  { label: 'Preview', href: '#preview' },
  { label: 'Waterfall', href: '#waterfall' },
  { label: 'Guardrails', href: '#guardrails' },
  { label: 'Benchmarks', href: '#benchmarks' },
  { label: 'Install', href: '#install' },
];

function getInitials(user) {
  const source = (user?.full_name || user?.email || 'HL').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function GlassNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAuthenticated, user, openAuth, signOut } = useAuth();

  return (
    <header className="fixed inset-x-0 top-4 z-40 px-4">
      <nav
        aria-label="Primary navigation"
        className="hl-glass-nav mx-auto max-w-[1200px] rounded-[8px] px-4 py-2"
      >
        <div className="flex items-center justify-between gap-4">
          {/* Brand mark: Coral Pulse diamond + HireLoop AI wordmark */}
          <a
            href="#"
            className="inline-flex shrink-0 items-center gap-2.5 text-[13px] font-medium tracking-[0.008em] text-white transition hover:opacity-90"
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
          <div className="hidden items-center gap-6 lg:flex">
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

          {/* Right-aligned Auth controls + neutral Mist CTA + mobile trigger */}
          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <div className="hidden items-center gap-2 sm:flex">
                <a
                  href="#vault-gate"
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-2.5 py-1.5 text-[12.5px] font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white"
                >
                  <FolderLock className="h-3.5 w-3.5 text-[#9c9c9d]" aria-hidden="true" />
                  <span>Documents</span>
                </a>

                <div
                  title={user?.email}
                  className="inline-flex items-center gap-2 rounded-[8px] border border-[#2f3031] bg-[#07080a] px-2 py-1 text-[12.5px] text-white"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-[6px] bg-[#1b1c1e] font-mono text-[10px] font-medium text-[#e6e6e6]">
                    {getInitials(user)}
                  </span>
                  <span className="max-w-[120px] truncate text-[#e6e6e6]">
                    {user?.full_name || user?.email}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#2f3031] bg-[#111214] px-2.5 py-1.5 text-[12.5px] font-medium text-[#9c9c9d] transition hover:border-[#454647] hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="hidden cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-2 text-[13px] leading-none font-medium text-[#e6e6e6] transition hover:border-[#454647] hover:text-white sm:inline-flex"
              >
                <LogIn className="h-3.5 w-3.5 text-[#9c9c9d]" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}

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
              className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[#2f3031] bg-[#111214] p-2 text-[#9c9c9d] transition hover:border-[#454647] hover:text-white lg:hidden"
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
          <div className="mt-3 flex flex-col gap-3 border-t border-[#2f3031]/80 pt-3 lg:hidden">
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

            {isAuthenticated ? (
              <div className="mt-1 flex flex-col gap-2 border-t border-[#2f3031]/80 pt-3">
                <div className="flex items-center gap-2 text-[13px] text-[#e6e6e6]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#1b1c1e] font-mono text-[10px]">
                    {getInitials(user)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">
                      {user?.full_name || 'Candidate'}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#9c9c9d]">
                      {user?.email}
                    </p>
                  </div>
                </div>

                <a
                  href="#vault-gate"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-2 text-[13px] font-medium text-[#e6e6e6] hover:border-[#454647] hover:text-white"
                >
                  <FolderLock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Documents</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    signOut();
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-2 text-[13px] font-medium text-[#9c9c9d] hover:border-[#454647] hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  openAuth('login');
                }}
                className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#2f3031] bg-[#111214] px-3 py-2 text-[13px] font-medium text-[#e6e6e6] hover:border-[#454647] hover:text-white"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In / Create Account</span>
              </button>
            )}

            <a
              href="#install"
              onClick={() => setMobileOpen(false)}
              className="hl-btn-mist inline-flex w-full items-center justify-center px-3 py-2 text-[13px]"
            >
              Install Extension
            </a>
          </div>
        )}
      </nav>
    </header>
  );
}
