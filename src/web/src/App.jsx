import { ArrowDownRight, CheckCircle2, FolderLock, X } from 'lucide-react';

import AuthModal from './components/AuthModal.jsx';
import DocumentVaultSection from './components/DocumentVaultSection.jsx';
import FeatureGrid from './components/FeatureGrid.jsx';
import Footer from './components/Footer.jsx';
import GlassNavbar from './components/GlassNavbar.jsx';
import GuardrailsAndBenchmarks from './components/GuardrailsAndBenchmarks.jsx';
import HeroSection from './components/HeroSection.jsx';
import InstallSection from './components/InstallSection.jsx';
import InteractivePreview from './components/InteractivePreview.jsx';
import SupportedPortals from './components/SupportedPortals.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { useAuth } from './context/useAuth.js';

function SignedInWelcomeBanner() {
  const { isAuthenticated, user, apiMode, returnNotice, dismissReturnNotice } =
    useAuth();

  if (!isAuthenticated) {
    return null;
  }

  return (
    <section
      id="vault-gate"
      aria-label="Authenticated account status"
      className="mx-auto max-w-[1200px] scroll-mt-24 px-4 pt-24 pb-2"
    >
      <div className="hl-key-shadow flex flex-col gap-3 rounded-[16px] bg-[#07080a] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111214] text-[#59d499]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[14px] font-medium text-white">
                {returnNotice ||
                  `Signed in as ${user?.full_name || user?.email}`}
              </p>
              <span className="rounded-[6px] bg-[#1b1c1e] px-2 py-0.5 font-mono text-[10.5px] text-[#e6e6e6]">
                {apiMode === 'mock' ? 'Contract Mock v1.1' : 'Live Backend'}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[#9c9c9d]">
              <FolderLock
                className="h-3.5 w-3.5 shrink-0 text-[#6a6b6c]"
                aria-hidden="true"
              />
              <span>
                Verify your HireLoop AI Chrome Extension below to upload
                documents and review extracted personal facts.
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
          <a
            href="#documents"
            className="hl-btn-mist inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px]"
          >
            <span>Open Personal Document Vault</span>
            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {returnNotice && (
            <button
              type="button"
              onClick={dismissReturnNotice}
              aria-label="Dismiss signed-in notice"
              className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[#2f3031] bg-[#111214] p-1.5 text-[#9c9c9d] transition hover:border-[#454647] hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <div className="min-h-screen bg-[#040506] text-white selection:bg-[#452324] selection:text-white">
        <GlassNavbar />
        <main>
          <SignedInWelcomeBanner />
          <HeroSection />
          <DocumentVaultSection />
          <InteractivePreview />
          <FeatureGrid />
          <GuardrailsAndBenchmarks />
          <SupportedPortals />
          <InstallSection />
        </main>
        <Footer />
        <AuthModal />
      </div>
    </AuthProvider>
  );
}
