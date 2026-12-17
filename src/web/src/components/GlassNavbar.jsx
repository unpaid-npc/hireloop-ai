import {
  Briefcase,
  FolderLock,
  LogOut,
  Menu,
  Puzzle,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '../context/useAuth.js';
import HireLoopMark from './HireLoopMark.jsx';

const AUTH_PAGES = [
  { id: 'extension', label: 'Browser Extension', icon: Puzzle },
  { id: 'portal', label: 'Career Job Portal', icon: Briefcase },
  { id: 'vault', label: 'Document Vault', icon: FolderLock },
];

const PUBLIC_NAV_LINKS = [
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'extension-overview', label: 'Extension' },
  { id: 'why-hireloop', label: 'Why HireLoop' },
  { id: 'install-guide', label: 'Install' },
  { id: 'faq', label: 'FAQ' },
];

function getInitials(user) {
  const source = (user?.full_name || user?.email || 'HL').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0])[0] || '';
    const last = Array.from(parts[parts.length - 1])[0] || '';
    return `${first}${last}`.toUpperCase() || 'HL';
  }
  const chars = Array.from(source).slice(0, 2).join('');
  return chars.toUpperCase() || 'HL';
}

function getIdentityTitle(user) {
  const name = user?.full_name?.trim();
  const email = user?.email?.trim();
  if (name && email && name !== email) {
    return `${name} (${email})`;
  }
  return name || email || '';
}

export default function GlassNavbar({
  activePage = 'home',
  activeSection = null,
  onSectionChange,
  onNavigate,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [announceDismissed, setAnnounceDismissed] = useState(false);
  const [uncontrolledSection, setUncontrolledSection] = useState(null);
  const clickLockUntilRef = useRef(0);
  const { isAuthenticated, user, openAuth, signOut } = useAuth();

  useEffect(() => {
    if (!mobileOpen || typeof window === 'undefined') {
      return undefined;
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const isControlledSection = typeof onSectionChange === 'function';
  const currentPublicSection =
    activePage === 'home'
      ? isControlledSection
        ? activeSection
        : (uncontrolledSection ?? activeSection)
      : null;

  useEffect(() => {
    if (isAuthenticated || activePage !== 'home' || typeof window === 'undefined') {
      return undefined;
    }

    let rafId = 0;

    const syncSectionFromScroll = () => {
      rafId = 0;
      if (Date.now() < clickLockUntilRef.current) {
        return;
      }
      const thresholdY = 148;
      let detected = null;
      for (const item of PUBLIC_NAV_LINKS) {
        const el = document.getElementById(item.id);
        if (!el) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.top <= thresholdY) {
          detected = item.id;
        }
      }
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 24;
      if (nearBottom) {
        const lastItem = PUBLIC_NAV_LINKS[PUBLIC_NAV_LINKS.length - 1];
        const lastEl = document.getElementById(lastItem.id);
        if (lastEl && lastEl.getBoundingClientRect().top < window.innerHeight) {
          detected = lastItem.id;
        }
      }
      if (isControlledSection) {
        onSectionChange(detected);
      } else {
        setUncontrolledSection(detected);
      }
    };

    const handleScroll = () => {
      if (rafId) {
        return;
      }
      rafId = window.requestAnimationFrame(syncSectionFromScroll);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [activePage, isAuthenticated, isControlledSection, onSectionChange]);

  const go = (nextPage, sectionId = null) => {
    if (nextPage === 'home') {
      clickLockUntilRef.current = sectionId ? Date.now() + 900 : Date.now() + 450;
      if (isControlledSection) {
        onSectionChange(sectionId);
      } else {
        setUncontrolledSection(sectionId);
      }
    } else {
      clickLockUntilRef.current = 0;
      if (!isControlledSection) {
        setUncontrolledSection(null);
      }
    }
    if (typeof onNavigate === 'function') {
      onNavigate(nextPage, sectionId);
    }
    setMobileOpen(false);
  };

  return (
    <>
      {/* M1: Dismissible #000000 Top Announcement Strip */}
      <div
        className="hl-announce-wrap border-b border-[var(--line)] bg-[#062014] text-[#f4efe2]"
        data-collapsed={announceDismissed ? 'true' : 'false'}
        aria-hidden={announceDismissed ? 'true' : undefined}
      >
        <div className="hl-announce-inner">
          <div className="mx-auto flex max-w-[1432px] items-center justify-between gap-3 px-4 py-2.5 sm:px-10">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-center">
              <p className="min-w-0 text-[12px] leading-[1.35] tracking-[-0.01em] text-[#f4efe2]/90 sm:text-[13px]">
                HireLoop AI is Live &mdash; Real-time Vault sync &amp; verified
                PDF tailoring.
              </p>
              <button
                type="button"
                tabIndex={announceDismissed ? -1 : 0}
                onClick={() =>
                  isAuthenticated
                    ? go('extension')
                    : go('home', 'install-guide')
                }
                className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#D9FE9A]/60 px-3 py-1 text-[11px] font-semibold leading-none tracking-[0.08em] text-[#D9FE9A] uppercase hover:bg-[#D9FE9A] hover:text-[#03110c]"
              >
                <span>GET EXTENSION</span>
              </button>
            </div>

            <button
              type="button"
              tabIndex={announceDismissed ? -1 : 0}
              onClick={() => setAnnounceDismissed(true)}
              aria-label="Dismiss announcement"
              className="hl-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#f4efe2]/75 hover:bg-[#f4efe2]/15 hover:text-[#ffffff]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Obsidian-emerald floating nav band (gradient + 14px blur, solid <=760px) */}
      <header className="hl-bar">
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex h-[76px] max-w-[1432px] items-center justify-between gap-3 px-4 sm:h-[80px] sm:gap-4 sm:px-10"
        >
          {/* Left: crisp HireLoop AI emblem */}
          <button
            type="button"
            onClick={() => go('home')}
            aria-label="HireLoop AI home"
            className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-2.5 rounded-full py-1 pr-2 text-left hover:opacity-80"
          >
            <HireLoopMark
              size={28}
              dotCount={16}
              dotRadius={1.35}
              ringRadius={10.5}
              color="#D9FE9A"
              spinning
            />
            <span className="text-[19px] leading-none font-semibold tracking-[-0.03em] text-[#f4efe2] sm:text-[21px]">
              HireLoop <span className="text-[#7FB59A]">AI</span>
            </span>
          </button>

          {/* Center Navigation Links (Crisp active pill surface; zero dimming) */}
          {isAuthenticated ? (
            <div className="hidden items-center gap-2 lg:flex">
              {AUTH_PAGES.map((item) => {
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    data-active={active ? 'true' : 'false'}
                    onClick={() => go(item.id)}
                    className="hl-nav-link cursor-pointer"
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 lg:flex">
              {PUBLIC_NAV_LINKS.map((item) => {
                const active =
                  activePage === 'home' && currentPublicSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    aria-current={active ? 'location' : undefined}
                    data-active={active ? 'true' : 'false'}
                    onClick={(event) => {
                      event.preventDefault();
                      go('home', item.id);
                    }}
                    className="hl-nav-link cursor-pointer"
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          )}

          {/* Right Auth Controls */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {isAuthenticated ? (
              <div className="hidden min-w-0 items-center gap-2.5 sm:flex">
                <div
                  title={getIdentityTitle(user)}
                  className="inline-flex max-w-[210px] min-w-0 items-center gap-2 rounded-full border border-[var(--line)] bg-[#062014] px-2.5 py-1.5 text-[12px] text-[#f4efe2]"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#D9FE9A] text-[10px] font-semibold text-[#03110c]">
                    {getInitials(user)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {user?.full_name || user?.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    go('home');
                  }}
                  className="hl-cta-ghost shrink-0 !min-h-[40px] !px-4 text-[12.5px]"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>LOG OUT</span>
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="hl-cta-ghost group shrink-0 !min-h-[44px] !px-5 text-[13px]"
                >
                  <span>LOG IN</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
                {/* Single terracotta primary action */}
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="hl-cta-warm group shrink-0 !min-h-[44px] !px-5 text-[13px]"
                >
                  <span>SIGN UP</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="hl-mobile-nav-drawer"
              aria-label="Toggle navigation menu"
              className="hl-press inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-[#062014] text-[#f4efe2] hover:border-[#D9FE9A] lg:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {/* Interruptible Mobile Drawer (zero jump on rapid toggle) */}
        <div
          id="hl-mobile-nav-drawer"
          data-open={mobileOpen ? 'true' : 'false'}
          aria-hidden={!mobileOpen}
          className="hl-mobile-drawer hl-bar-drawer lg:hidden"
        >
          <div className="hl-mobile-drawer-inner">
            <div className="mx-auto flex max-w-[1432px] flex-col gap-2 px-4 py-4 sm:px-10">
              {isAuthenticated ? (
                <>
                  <div
                    title={getIdentityTitle(user)}
                    className="mb-1 flex min-w-0 items-center gap-2.5 rounded-[14px] border border-[var(--line)] bg-[#062014] px-3.5 py-2.5 sm:hidden"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D9FE9A] text-[11px] font-semibold text-[#03110c]">
                      {getInitials(user)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-[#f4efe2]">
                        {user?.full_name || user?.email}
                      </p>
                      {user?.full_name && user?.email && (
                        <p className="truncate text-[11px] text-[#f4efe2]/60">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {AUTH_PAGES.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        tabIndex={mobileOpen ? 0 : -1}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => go(item.id)}
                        className={`hl-press flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[14px] border px-4 py-2.5 text-[13px] font-semibold tracking-[0.06em] uppercase ${
                          active
                            ? 'border-[#D9FE9A]/40 bg-[#D9FE9A]/10 text-[#D9FE9A]'
                            : 'border-[var(--line)] bg-transparent text-[#f4efe2]/80'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {active && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D9FE9A]"
                          />
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={() => {
                      signOut();
                      go('home');
                    }}
                    className="hl-cta-ghost mt-1 w-full !min-h-[44px] text-[13px]"
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>LOG OUT</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 pb-1">
                    {PUBLIC_NAV_LINKS.map((item) => {
                      const active =
                        activePage === 'home' &&
                        currentPublicSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          tabIndex={mobileOpen ? 0 : -1}
                          aria-current={active ? 'location' : undefined}
                          onClick={() => go('home', item.id)}
                          className={`hl-press flex cursor-pointer items-center justify-between gap-2 rounded-[12px] border px-3.5 py-2.5 text-left text-[12px] font-semibold tracking-[0.06em] uppercase ${
                            active
                              ? 'border-[#D9FE9A]/40 bg-[#D9FE9A]/10 text-[#D9FE9A]'
                              : 'border-[var(--line)] bg-transparent text-[#f4efe2]/80'
                          }`}
                        >
                          <span className="min-w-0 truncate">{item.label}</span>
                          {active && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D9FE9A]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      type="button"
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => {
                        setMobileOpen(false);
                        openAuth('login');
                      }}
                      className="hl-cta-ghost !min-h-[44px] text-[13px]"
                    >
                      <span>LOG IN</span>
                      <span aria-hidden="true">&rsaquo;</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => {
                        setMobileOpen(false);
                        openAuth('signup');
                      }}
                      className="hl-cta-warm !min-h-[44px] text-[13px]"
                    >
                      <span>SIGN UP</span>
                      <span aria-hidden="true">&rsaquo;</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
