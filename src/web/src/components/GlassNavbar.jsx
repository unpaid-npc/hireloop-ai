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
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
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
      >
        <div className="hl-announce-inner">
          <div className="mx-auto flex max-w-[1432px] items-center justify-between gap-3 px-5 py-2.5 sm:px-10">
            <div className="flex flex-1 flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-center sm:justify-center">
              <p className="font-mono text-[12px] leading-[1.3] tracking-[-0.02em] text-[#f6f3f1] sm:text-[13px]">
                HireLoop AI Phase B is live &mdash; Real-time Vault sync &amp;
                verified PDF tailoring.
              </p>
              <button
                type="button"
                tabIndex={announceDismissed ? -1 : 0}
                onClick={() =>
                  isAuthenticated
                    ? go('extension')
                    : go('home', 'install-guide')
                }
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#f6f3f1]/80 px-3 py-1 font-mono text-[11px] leading-none tracking-[-0.02em] text-[#f6f3f1] uppercase transition-colors duration-200 hover:bg-[#f6f3f1] hover:text-[#000000]"
              >
                <span>GET EXTENSION</span>
              </button>
            </div>

            <button
              type="button"
              tabIndex={announceDismissed ? -1 : 0}
              onClick={() => setAnnounceDismissed(true)}
              aria-label="Dismiss announcement"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#f6f3f1]/80 transition-colors hover:bg-[#f6f3f1]/15 hover:text-[#ffffff]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* M3: Sticky Translucent Parchment Nav (80px height, blur 12px) */}
      <header className="hl-frosted-nav sticky top-0 z-40 border-b border-[#cecac8]/60">
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex h-[80px] max-w-[1432px] items-center justify-between gap-4 px-5 sm:px-10"
        >
          {/* Left: hireloop Wordmark + Rotating Dotted-Circle SVG Mark */}
          <button
            type="button"
            onClick={() => go('home')}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 text-left transition-opacity duration-200 hover:opacity-75"
          >
            <HireLoopMark
              size={28}
              dotCount={16}
              dotRadius={1.35}
              ringRadius={10.5}
              color="#242424"
              spinning
            />
            <span className="hl-serif text-[26px] leading-none tracking-[-0.03em] text-[#242424]">
              hireloop
            </span>
          </button>

          {/* Center Navigation Links (Uppercase Mono; Active Logged-In Link Dimmed to 45%) */}
          {isAuthenticated ? (
            <div className="hidden items-center gap-8 lg:flex">
              {AUTH_PAGES.map((item) => {
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => go(item.id)}
                    className={`cursor-pointer py-1.5 font-mono text-[14px] tracking-[-0.02em] text-[#242424] uppercase transition-opacity duration-200 ${
                      active
                        ? 'opacity-45'
                        : 'opacity-100 hover:opacity-60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="hidden items-center gap-8 lg:flex">
              {PUBLIC_NAV_LINKS.map((item) => {
                const active =
                  activePage === 'home' && currentPublicSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'location' : undefined}
                    onClick={() => go('home', item.id)}
                    className={`cursor-pointer py-1.5 font-mono text-[14px] tracking-[-0.02em] text-[#242424] uppercase transition-opacity duration-200 ${
                      active
                        ? 'opacity-45'
                        : 'opacity-100 hover:opacity-60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Right Auth Controls */}
          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <div className="hidden items-center gap-2.5 sm:flex">
                <div
                  title={user?.email}
                  className="inline-flex items-center gap-2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-3 py-2 font-mono text-[12px] text-[#242424]"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#cfdaf5] font-mono text-[10px] font-medium text-[#242424]">
                    {getInitials(user)}
                  </span>
                  <span className="max-w-[140px] truncate">
                    {user?.full_name || user?.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    go('home');
                  }}
                  className="hl-btn-ghost cursor-pointer px-5 py-2.5 text-[13px]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>LOG OUT</span>
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2.5 sm:flex">
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="hl-btn-black group cursor-pointer px-6 py-3"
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
                  className="hl-btn-blue group cursor-pointer px-6 py-3"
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
              aria-label="Toggle navigation menu"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#cecac8] bg-[#f6f3f1] text-[#242424] transition-colors hover:border-[#242424] lg:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-t border-[#cecac8] bg-[#f6f3f1] px-5 py-4 lg:hidden">
            <div className="mx-auto flex max-w-[1432px] flex-col gap-2">
              {isAuthenticated ? (
                <>
                  {AUTH_PAGES.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => go(item.id)}
                        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-full border px-4 py-2.5 font-mono text-[13px] uppercase ${
                          active
                            ? 'border-[#242424] bg-[#cfdaf5]/55 text-[#242424] opacity-70'
                            : 'border-[#cecac8] bg-[#f6f3f1] text-[#242424]'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      signOut();
                      go('home');
                    }}
                    className="hl-btn-ghost mt-1 w-full cursor-pointer py-2.5 text-[13px]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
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
                          aria-current={active ? 'location' : undefined}
                          onClick={() => go('home', item.id)}
                          className={`cursor-pointer rounded-full border px-4 py-2 text-left font-mono text-[12px] text-[#242424] uppercase ${
                            active
                              ? 'border-[#242424] bg-[#cfdaf5]/55 opacity-70'
                              : 'border-[#cecac8] bg-[#f6f3f1]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      type="button"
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
        )}
      </header>
    </>
  );
}
