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

const NAME_SUFFIXES = new Set(['JR', 'SR', 'II', 'III', 'IV', 'V', 'PHD', 'MD']);

function firstGrapheme(text) {
  if (!text) {
    return '';
  }
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const iter = seg.segment(text)[Symbol.iterator]();
    const first = iter.next();
    return first.done ? '' : first.value.segment;
  }
  return Array.from(text)[0] || '';
}

function getInitials(user) {
  const rawName = (user?.full_name || '').trim();
  if (rawName) {
    const words = rawName.split(/\s+/).filter(Boolean);
    const filtered =
      words.length > 1
        ? words.filter(
            (w, idx) =>
              idx === 0 ||
              !NAME_SUFFIXES.has(w.replace(/[.,]/g, '').toUpperCase()),
          )
        : words;
    if (filtered.length >= 2) {
      const first = firstGrapheme(filtered[0]);
      const last = firstGrapheme(filtered[filtered.length - 1]);
      return `${first}${last}`.toUpperCase() || 'HL';
    }
    if (filtered.length === 1) {
      const word = filtered[0];
      const first = firstGrapheme(word);
      const rest = word.slice(first.length);
      const second = firstGrapheme(rest);
      return `${first}${second}`.toUpperCase() || 'HL';
    }
  }

  const rawEmail = (user?.email || '').trim();
  if (rawEmail) {
    const localPart = rawEmail.split('@')[0] || rawEmail;
    const segments = localPart.split(/[._+-]+/).filter(Boolean);
    if (segments.length >= 2) {
      return (
        `${firstGrapheme(segments[0])}${firstGrapheme(segments[segments.length - 1])}`.toUpperCase() ||
        'HL'
      );
    }
    const first = firstGrapheme(localPart);
    const second = firstGrapheme(localPart.slice(first.length));
    return `${first}${second}`.toUpperCase() || 'HL';
  }

  return 'HL';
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
  const [isScrolled, setIsScrolled] = useState(false);
  const [uncontrolledSection, setUncontrolledSection] = useState(null);
  const clickLockUntilRef = useRef(0);
  const { isAuthenticated, user, openAuth, signOut } = useAuth();

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }
    let rafId = 0;
    const syncScrolled = () => {
      rafId = 0;
      setIsScrolled(window.scrollY > 8);
    };
    syncScrolled();
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncScrolled);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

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
        className="hl-announce-wrap bg-[#000000] text-[#f6f3f1]"
        data-collapsed={announceDismissed ? 'true' : 'false'}
        aria-hidden={announceDismissed ? 'true' : undefined}
        inert={announceDismissed ? true : undefined}
      >
        <div className="hl-announce-inner">
          <div className="mx-auto flex max-w-[1432px] items-center justify-between gap-3 px-4 py-2.5 sm:px-10">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-center">
              <p className="min-w-0 font-mono text-[12px] leading-[1.35] tracking-[-0.02em] text-[#f6f3f1]/95 sm:text-[13px]">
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
                className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#f6f3f1]/75 px-3 py-1 font-mono text-[11px] leading-none tracking-[-0.01em] text-[#f6f3f1] uppercase hover:bg-[#f6f3f1] hover:text-[#000000]"
              >
                <span>GET EXTENSION</span>
              </button>
            </div>

            <button
              type="button"
              tabIndex={announceDismissed ? -1 : 0}
              onClick={() => setAnnounceDismissed(true)}
              aria-label="Dismiss announcement"
              className="hl-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#f6f3f1]/75 hover:bg-[#f6f3f1]/15 hover:text-[#ffffff]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* M3: Sticky Translucent Parchment Nav (76px height, blur 14px) */}
      <header
        data-scrolled={isScrolled ? 'true' : 'false'}
        className="hl-frosted-nav sticky top-0 z-40 border-b border-[rgba(36,36,36,0.1)]"
      >
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex h-[76px] max-w-[1432px] items-center justify-between gap-2.5 px-4 sm:h-[80px] sm:gap-4 sm:px-8 lg:px-6 xl:px-10"
        >
          {/* Left: hireloop Wordmark + Rotating Dotted-Circle SVG Mark */}
          <button
            type="button"
            onClick={() => go('home')}
            className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-2.5 rounded-full py-1 pr-2 text-left hover:opacity-80"
          >
            <HireLoopMark
              size={28}
              dotCount={16}
              dotRadius={1.35}
              ringRadius={10.5}
              color="#242424"
              spinning
            />
            <span className="hl-serif text-[24px] leading-none tracking-[-0.03em] text-[#242424] sm:text-[26px]">
              hireloop
            </span>
          </button>

          {/* Center Navigation Links (Crisp active pill surface + Lake-Blue active dot) */}
          {isAuthenticated ? (
            <div className="hidden items-center gap-1 lg:flex xl:gap-2">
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
                    {active && (
                      <span aria-hidden="true" className="hl-nav-dot" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="hidden items-center gap-1 lg:flex xl:gap-1.5">
              {PUBLIC_NAV_LINKS.map((item) => {
                const active =
                  activePage === 'home' && currentPublicSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'location' : undefined}
                    data-active={active ? 'true' : 'false'}
                    onClick={() => go('home', item.id)}
                    className="hl-nav-link cursor-pointer"
                  >
                    {active && (
                      <span aria-hidden="true" className="hl-nav-dot" />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Right Auth Controls */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {isAuthenticated ? (
              <div className="hidden min-w-0 items-center gap-2 sm:flex xl:gap-2.5">
                <div
                  title={getIdentityTitle(user)}
                  className="inline-flex max-w-[144px] min-w-0 items-center gap-2 rounded-full border border-[rgba(36,36,36,0.12)] bg-[#faf8f6] px-2.5 py-1.5 font-mono text-[12px] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] xl:max-w-[220px]"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#cfdaf5] font-mono text-[10px] font-medium text-[#1e429f]">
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
                  className="hl-btn-ghost shrink-0 cursor-pointer px-3.5 py-2 text-[12px] xl:px-4 xl:text-[12.5px]"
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
                  className="hl-btn-black group shrink-0 cursor-pointer px-4 py-2.5 text-[12.5px] xl:px-5 xl:text-[13px]"
                >
                  <span>LOG IN</span>
                  <span aria-hidden="true" className="hl-nudge-arrow">
                    &rsaquo;
                  </span>
                </button>
                {/* Single Lake Blue Primary Action Button in the Viewport */}
                <button
                  type="button"
                  onClick={() => openAuth('signup')}
                  className="hl-btn-blue group shrink-0 cursor-pointer px-4 py-2.5 text-[12.5px] xl:px-5 xl:text-[13px]"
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
              className="hl-press inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(36,36,36,0.14)] bg-[#faf8f6] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] hover:border-[#242424] lg:hidden"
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
          inert={!mobileOpen ? true : undefined}
          className="hl-mobile-drawer bg-[#f6f3f1]/95 lg:hidden"
        >
          <div className="hl-mobile-drawer-inner">
            <div className="mx-auto flex max-w-[1432px] flex-col gap-2 border-t border-[rgba(36,36,36,0.08)] px-4 py-4 sm:px-8">
              {isAuthenticated ? (
                <>
                  <div
                    title={getIdentityTitle(user)}
                    className="mb-1 flex min-w-0 items-center gap-2.5 rounded-[14px] border border-[rgba(36,36,36,0.1)] bg-[#faf8f6] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] sm:hidden"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#cfdaf5] font-mono text-[11px] font-medium text-[#1e429f]">
                      {getInitials(user)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        title={user?.full_name || user?.email || ''}
                        className="truncate font-mono text-[12.5px] font-medium text-[#242424]"
                      >
                        {user?.full_name || user?.email}
                      </p>
                      {user?.full_name && user?.email && (
                        <p
                          title={user.email}
                          className="truncate font-mono text-[11px] text-[#797776]"
                        >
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
                        className={`hl-press flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[14px] border px-4 py-2.5 font-mono text-[13px] uppercase ${
                          active
                            ? 'border-[rgba(36,36,36,0.2)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(36,36,36,0.04)]'
                            : 'border-[rgba(36,36,36,0.1)] bg-transparent text-[#4e4d4d]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {active && (
                          <span aria-hidden="true" className="hl-nav-dot" />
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
                    className="hl-btn-ghost mt-1 w-full cursor-pointer py-2.5 text-[13px]"
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>LOG OUT</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 pb-1">
                    {PUBLIC_NAV_LINKS.map((item, idx) => {
                      const active =
                        activePage === 'home' &&
                        currentPublicSection === item.id;
                      const isLastOdd =
                        PUBLIC_NAV_LINKS.length % 2 === 1 &&
                        idx === PUBLIC_NAV_LINKS.length - 1;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          tabIndex={mobileOpen ? 0 : -1}
                          aria-current={active ? 'location' : undefined}
                          onClick={() => go('home', item.id)}
                          className={`hl-press flex cursor-pointer items-center justify-between gap-2 rounded-[12px] border px-3 py-2.5 text-left font-mono text-[12px] uppercase ${
                            isLastOdd ? 'col-span-2' : ''
                          } ${
                            active
                              ? 'border-[rgba(36,36,36,0.2)] bg-[#fcfbfa] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(36,36,36,0.04)]'
                              : 'border-[rgba(36,36,36,0.1)] bg-transparent text-[#4e4d4d]'
                          }`}
                        >
                          <span className="min-w-0 truncate">{item.label}</span>
                          {active && (
                            <span aria-hidden="true" className="hl-nav-dot" />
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
                      className="hl-btn-black cursor-pointer py-2.5 text-[13px]"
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
                      className="hl-btn-blue cursor-pointer py-2.5 text-[13px]"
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
