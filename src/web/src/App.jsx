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

function WelcomeBanner({ onNavigate }) {
  const { isAuthenticated, user, returnNotice, dismissReturnNotice } =
    useAuth();

  if (!isAuthenticated || !returnNotice) {
    return null;
  }

  return (
    <div className="hl-panel-fade mx-auto max-w-[1432px] px-4 pt-6 sm:px-10 sm:pt-8">
      <div className="hl-editorial-card relative overflow-hidden rounded-[24px] p-5 sm:rounded-[28px] sm:p-6">
        {/* Subtle Mint (#a7fccd) Atmospheric Wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -left-10 h-[170px] w-[340px]"
          style={{
            background:
              'radial-gradient(circle at 25% 35%, rgba(167,252,205,0.68) 0%, rgba(167,252,205,0) 72%)',
            filter: 'blur(34px)',
          }}
        />

        <div className="relative z-10 flex items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-3.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#34c77b]/50 bg-[#a7fccd]/45 text-[#125835]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="hl-meta-tag hl-meta-tag-green">SIGNED IN</span>
              </div>
              <p className="mt-2 font-mono text-[13.5px] font-medium leading-[1.45] text-[#242424] [overflow-wrap:anywhere] sm:text-[14px]">
                {returnNotice ||
                  `Welcome to HireLoop AI, ${user?.full_name || user?.email}!`}
              </p>
              <p className="mt-1 font-mono text-[12.5px] leading-[1.45] text-[#4e4d4d] sm:text-[13px]">
                Choose where to start &mdash; your Document Vault stays synced
                across every tool.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    dismissReturnNotice();
                    onNavigate('vault');
                  }}
                  className="hl-btn-black w-full cursor-pointer px-4 py-2.5 text-[12px] sm:w-auto sm:px-5"
                >
                  <FolderLock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Open Document Vault</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissReturnNotice();
                    onNavigate('extension');
                  }}
                  className="hl-btn-ghost w-full cursor-pointer px-4 py-2.5 text-[12px] sm:w-auto sm:px-5"
                >
                  <Puzzle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Connect Extension</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissReturnNotice();
                    onNavigate('portal');
                  }}
                  className="hl-btn-ghost w-full cursor-pointer px-4 py-2.5 text-[12px] sm:w-auto sm:px-5"
                >
                  <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Career Job Portal</span>
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={dismissReturnNotice}
            aria-label="Dismiss welcome message"
            className="hl-btn-subtle h-8 w-8 shrink-0 cursor-pointer p-0 text-[#4e4d4d]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function AuthRequiredGate({ pageId, onBackHome }) {
  const { openAuth } = useAuth();
  const label = PAGE_LABELS[pageId] || 'this page';

  return (
    <section className="mx-auto max-w-[600px] px-4 py-16 text-center sm:px-6 sm:py-24">
      <div className="hl-editorial-card p-6 sm:p-11">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] border border-[rgba(43,89,209,0.2)] bg-[#cfdaf5]/55 text-[#1e429f]">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="mt-5 flex justify-center">
          <span className="hl-meta-tag hl-meta-tag-blue">ACCOUNT REQUIRED</span>
        </div>
        <h1 className="mt-3 text-balance text-[26px] sm:text-[34px]">
          Sign in to open {label}
        </h1>
        <p className="mt-3 text-pretty font-mono text-[13.5px] leading-[1.55] text-[#4e4d4d] sm:text-[14px]">
          Create a free account or log in so your documents, extension link, and
          tracked applications stay private and synchronized.
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
          <button
            type="button"
            onClick={() => openAuth('signup')}
            className="hl-btn-black w-full cursor-pointer px-6 py-3.5 sm:w-auto sm:px-7"
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Create Free Account</span>
          </button>
          <button
            type="button"
            onClick={() => openAuth('login')}
            className="hl-btn-ghost w-full cursor-pointer px-6 py-3.5 sm:w-auto sm:px-7"
          >
            <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Log In</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="hl-press mt-6 inline-flex cursor-pointer items-center rounded-full px-3 py-1 font-mono text-[12px] tracking-[0.04em] text-[#797776] uppercase hover:text-[#242424]"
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
      const nextResolvedPage = resolvePageFromHash();
      setPage((prevPage) => {
        if (prevPage !== nextResolvedPage) {
          setTransitionTick((t) => t + 1);
        }
        return nextResolvedPage;
      });
      setActiveSection(resolveSectionFromHash());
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

    setPage((prevPage) => {
      if (prevPage !== nextPage) {
        setTransitionTick((t) => t + 1);
      }
      return nextPage;
    });
    setActiveSection(nextPage === 'home' ? sectionId : null);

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
      <div className="min-h-screen bg-[#f6f3f1] text-[#242424] selection:bg-[#cfdaf5] selection:text-[#242424]">
        {transitionTick > 0 && (
          <div
            key={transitionTick}
            aria-hidden="true"
            className="hl-route-bar"
          />
        )}
        <AuthPage view={activeAuthPage} />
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

  return (
    <div className="min-h-screen bg-[#f6f3f1] text-[#242424] selection:bg-[#cfdaf5] selection:text-[#242424]">
      {transitionTick > 0 && (
        <div key={transitionTick} aria-hidden="true" className="hl-route-bar" />
      )}
      <GlassNavbar
        activePage={page}
        activeSection={activeSection}
        onSectionChange={setActiveSection}
        onNavigate={navigate}
      />
      <main>
        {page === 'home' && <WelcomeBanner onNavigate={navigate} />}
        <div key={page} className="hl-panel-fade">
          {renderMain()}
        </div>
      </main>
      <Footer onNavigate={navigate} />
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
