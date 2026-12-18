import {
  Briefcase,
  CheckCircle2,
  FolderLock,
  Lock,
  LogIn,
  Puzzle,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import AuthPage from './components/AuthPage.jsx';
import ParticleBrainCanvas from './components/cinematic/ParticleBrainCanvas.jsx';
import ScrollProgressPill from './components/cinematic/ScrollProgressPill.jsx';
import DocumentVaultSection from './components/DocumentVaultSection.jsx';
import ExtensionHubPage from './components/ExtensionHubPage.jsx';
import Footer from './components/Footer.jsx';
import GlassNavbar from './components/GlassNavbar.jsx';
import PhaseBWorkspaceSection from './components/PhaseBWorkspaceSection.jsx';
import PublicPreviewPage from './components/PublicPreviewPage.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { useAuth } from './context/useAuth.js';

function resolvePageFromHash() {
  if (typeof window === 'undefined') {
    return 'home';
  }
  const hash = window.location.hash.toLowerCase();
  if (hash === '#login') {
    return 'login';
  }
  if (hash === '#signup' || hash === '#register') {
    return 'signup';
  }
  if (hash === '#verify-otp') {
    return 'verify-otp';
  }
  if (hash === '#extension') {
    return 'extension';
  }
  if (hash === '#portal' || hash === '#phase-b' || hash === '#workspace') {
    return 'portal';
  }
  if (hash === '#vault' || hash === '#documents' || hash === '#vault-gate') {
    return 'vault';
  }
  return 'home';
}

const PUBLIC_SECTION_IDS = new Set([
  'how-it-works',
  'extension-overview',
  'why-hireloop',
  'install-guide',
  'faq',
]);

function resolveSectionFromHash() {
  if (typeof window === 'undefined') {
    return null;
  }
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  return PUBLIC_SECTION_IDS.has(hash) ? hash : null;
}

const AUTH_ROUTE_PAGES = new Set(['login', 'signup', 'verify-otp']);

const PAGE_LABELS = Object.freeze({
  extension: 'Browser Extension',
  portal: 'Career Job Portal',
  vault: 'Personal Document Vault',
});

function AmbientPlates() {
  return (
    <>
      <div aria-hidden="true" className="hl-plate hl-plate-emerald" />
      <div aria-hidden="true" className="hl-plate hl-plate-cream" />
      <div aria-hidden="true" className="hl-plate hl-plate-haze" />
    </>
  );
}

function WelcomeBanner({ onNavigate }) {
  const { isAuthenticated, user, returnNotice, dismissReturnNotice } =
    useAuth();

  if (!isAuthenticated || !returnNotice) {
    return null;
  }

  return (
    <div
      role="status"
      className="hl-panel-fade fixed top-[88px] left-1/2 z-40 flex max-w-[min(94vw,760px)] -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--line)] bg-[#03110c]/80 py-1.5 pr-1.5 pl-3.5 text-[#f4efe2] shadow-[0_8px_30px_rgba(0,0,0,0.35)] backdrop-blur-md"
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#D9FE9A]" aria-hidden="true" />
      <span className="shrink-0 font-mono text-[10.5px] tracking-[0.16em] text-[#D9FE9A] uppercase">
        Signed in
      </span>
      <span className="hidden min-w-0 truncate font-mono text-[12px] text-[#f4efe2]/70 md:inline">
        {user?.full_name || user?.email}
      </span>
      <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-[var(--line)] sm:block" />
      <button
        type="button"
        onClick={() => {
          dismissReturnNotice();
          onNavigate('vault');
        }}
        className="hl-press inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium hover:bg-[#f4efe2]/10"
      >
        <FolderLock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Vault</span>
      </button>
      <button
        type="button"
        onClick={() => {
          dismissReturnNotice();
          onNavigate('extension');
        }}
        className="hl-press hidden shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium hover:bg-[#f4efe2]/10 sm:inline-flex"
      >
        <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Extension</span>
      </button>
      <button
        type="button"
        onClick={() => {
          dismissReturnNotice();
          onNavigate('portal');
        }}
        className="hl-press hidden shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium hover:bg-[#f4efe2]/10 sm:inline-flex"
      >
        <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Portal</span>
      </button>
      <button
        type="button"
        onClick={dismissReturnNotice}
        aria-label="Dismiss welcome message"
        className="hl-press inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#f4efe2]/70 hover:bg-[#f4efe2]/10"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function AuthRequiredGate({ pageId, onBackHome }) {
  const { openAuth } = useAuth();
  const label = PAGE_LABELS[pageId] || 'this page';

  return (
    <section className="mx-auto max-w-[600px] px-4 py-20 text-center sm:px-5 sm:py-28">
      <div className="hl-editorial-card hl-modal-enter p-7 sm:p-11">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] border border-[#D9FE9A]/30 bg-[#17663d]/40 text-[#D9FE9A]">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="hl-eyebrow mt-5">ACCOUNT REQUIRED</p>
        <h1 className="mt-2.5 text-balance text-[28px] text-[#f4efe2] sm:text-[34px]">
          Sign in to open {label}
        </h1>
        <p className="mt-3 text-pretty font-mono text-[14px] leading-[1.55] text-[#f4efe2]/70">
          Create a free account or log in so your documents, extension link, and
          tracked applications stay private and synchronized.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuth('signup')}
            className="hl-btn-blue cursor-pointer px-6 py-3.5 sm:px-7"
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Create Free Account</span>
          </button>
          <button
            type="button"
            onClick={() => openAuth('login')}
            className="hl-btn-ghost cursor-pointer px-6 py-3.5 sm:px-7"
          >
            <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Log In</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="hl-press mt-6 inline-flex cursor-pointer items-center rounded-full px-3 py-1 font-mono text-[12px] tracking-[0.04em] text-[#7FB59A] uppercase hover:text-[#f4efe2]"
        >
          Back to Overview
        </button>
      </div>
    </section>
  );
}

function AppShell() {
  const { isAuthenticated, authView, closeAuth } = useAuth();
  const [page, setPage] = useState(resolvePageFromHash);
  const [activeSection, setActiveSection] = useState(resolveSectionFromHash);
  const [transitionTick, setTransitionTick] = useState(0);

  useEffect(() => {
    const onHashChange = () => {
      setPage(resolvePageFromHash());
      setActiveSection(resolveSectionFromHash());
      setTransitionTick((t) => t + 1);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextPage, sectionId = null) => {
    const hashMap = {
      home: sectionId ? `#${sectionId}` : '#home',
      extension: '#extension',
      portal: '#portal',
      vault: '#vault',
      login: '#login',
      signup: '#signup',
      'verify-otp': '#verify-otp',
    };
    const targetHash = hashMap[nextPage] || '#home';
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', targetHash);
    }

    setPage(nextPage);
    setActiveSection(nextPage === 'home' ? sectionId : null);
    setTransitionTick((t) => t + 1);

    if (typeof window !== 'undefined') {
      const prefersReducedMotion = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      const behavior = prefersReducedMotion ? 'auto' : 'smooth';
      if (sectionId) {
        window.setTimeout(() => {
          const targetEl = document.getElementById(sectionId);
          if (targetEl) {
            targetEl.scrollIntoView({ behavior, block: 'start' });
          }
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior });
      }
    }
  }, []);

  const activeAuthPage = AUTH_ROUTE_PAGES.has(page)
    ? page
    : authView && AUTH_ROUTE_PAGES.has(authView)
      ? authView
      : null;

  useEffect(() => {
    if (isAuthenticated && activeAuthPage) {
      closeAuth();
    }
  }, [activeAuthPage, closeAuth, isAuthenticated]);

  if (activeAuthPage && !isAuthenticated) {
    return (
      <div className="relative min-h-screen bg-[#03110c] text-[#f4efe2] selection:bg-[#D9FE9A]/25 selection:text-[#f4efe2]">
        <AmbientPlates />
        {transitionTick > 0 && (
          <div
            key={transitionTick}
            aria-hidden="true"
            className="hl-route-bar"
          />
        )}
        <div
          key={activeAuthPage}
          data-view="auth"
          className="hl-view-enter relative z-10"
        >
          <AuthPage view={activeAuthPage} />
        </div>
      </div>
    );
  }

  const renderMain = () => {
    if (page === 'home') {
      return <PublicPreviewPage onNavigate={navigate} />;
    }
    if (!isAuthenticated) {
      return (
        <AuthRequiredGate
          pageId={page}
          onBackHome={() => navigate('home')}
        />
      );
    }
    if (page === 'extension') {
      return (
        <div className="py-8 sm:py-12">
          <ExtensionHubPage onNavigate={navigate} />
        </div>
      );
    }
    if (page === 'portal') {
      return (
        <div className="py-8 sm:py-12">
          <PhaseBWorkspaceSection onOpenVault={() => navigate('vault')} />
        </div>
      );
    }
    return (
      <div className="py-8 sm:py-12">
        <DocumentVaultSection onOpenExtension={() => navigate('extension')} />
      </div>
    );
  };

  const isHome = page === 'home';

  return (
    <div
      className={`relative min-h-screen bg-transparent text-[#f4efe2] selection:bg-[#D9FE9A]/25 selection:text-[#f4efe2] ${
        isHome ? '' : 'hl-workspace'
      }`}
    >
      <AmbientPlates />
      {isHome && (
        <>
          <ParticleBrainCanvas publicView />
          <ScrollProgressPill />
        </>
      )}
      {transitionTick > 0 && (
        <div key={transitionTick} aria-hidden="true" className="hl-route-bar" />
      )}
      <GlassNavbar
        activePage={page}
        activeSection={activeSection}
        onSectionChange={setActiveSection}
        onNavigate={navigate}
      />
      <main className="relative z-10">
        {page === 'home' && <WelcomeBanner onNavigate={navigate} />}
        <div key={page} data-view={page} className="hl-view-enter">
          {renderMain()}
        </div>
      </main>
      {!isHome && <Footer onNavigate={navigate} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
