import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Link2,
  Pin,
  ToggleRight,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const EXTENSION_DOWNLOAD_PATH = '/downloads/hireloop-ai-extension.zip';
const EXTENSION_DOWNLOAD_NAME = 'hireloop-ai-extension.zip';

const INSTALL_STEPS = [
  {
    number: '01',
    icon: Download,
    title: 'Download & Unzip',
    description:
      'Click Download Extension (.zip) above, then extract the downloaded archive anywhere on your computer.',
  },
  {
    number: '02',
    icon: ToggleRight,
    title: 'Open chrome://extensions',
    description:
      'Paste chrome://extensions into a new Chrome tab and turn Developer mode ON in the top-right corner.',
    hasCopyChromeUrl: true,
  },
  {
    number: '03',
    icon: FolderOpen,
    title: 'Click Load Unpacked',
    description:
      'Click Load unpacked in the top-left of Chrome Extensions and choose the extracted hireloop-ai-extension folder.',
  },
  {
    number: '04',
    icon: Pin,
    title: 'Pin & Connect',
    description:
      'Pin HireLoop AI in your Chrome toolbar, then return here and click Connect Extension to link your Document Vault.',
  },
];

async function copyText(value) {
  try {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function ExtensionInstallGuide({
  id,
  compact = false,
  showHeaderActions = true,
  onConnectClick,
  connectLabel = 'Connect Extension',
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopyChromeUrl() {
    const ok = await copyText('chrome://extensions');
    if (ok) {
      setCopiedUrl(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  }

  return (
    <section
      id={id}
      aria-label="Chrome Extension Installation Guide"
      className={compact ? 'mt-8 scroll-mt-24' : 'scroll-mt-28 py-16 sm:py-24'}
    >
      <div className={compact ? '' : 'mx-auto max-w-[1432px] px-4 sm:px-10'}>
        <div className="hl-portal-surface p-6 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-[660px] min-w-0">
              <span className="hl-meta-tag">
                FIRST-TIME EXTENSION SETUP &middot; CHROME
              </span>
              <h2 className="mt-3 text-balance text-[28px] sm:text-[38px]">
                Install HireLoop AI in Chrome in four steps
              </h2>
              <p className="mt-2.5 font-mono text-[14.5px] leading-[1.52] text-[#4e4d4d]">
                Download the ready-to-load Chrome package and link it directly
                to your Personal Document Vault.
              </p>
            </div>

            {showHeaderActions && (
              <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <a
                  href={EXTENSION_DOWNLOAD_PATH}
                  download={EXTENSION_DOWNLOAD_NAME}
                  className="hl-btn-black group w-full px-6 py-3.5 sm:w-auto sm:px-7 sm:py-4"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Download Chrome Extension (.zip)</span>
                </a>

                {typeof onConnectClick === 'function' && (
                  <button
                    type="button"
                    onClick={onConnectClick}
                    className="hl-btn-ghost w-full cursor-pointer px-6 py-3.5 sm:w-auto sm:py-4"
                  >
                    <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{connectLabel}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-7 border-t border-[rgba(36,36,36,0.1)] pt-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {INSTALL_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article
                    key={step.number}
                    className="hl-job-row flex flex-col justify-between p-5 sm:p-6"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="hl-meta-tag hl-tabular">
                          STEP {step.number}
                        </span>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(36,36,36,0.11)] bg-[#faf8f6] text-[#242424] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>

                      <h3 className="mt-5 text-[21px] text-[#242424] sm:text-[22px]">
                        {step.title}
                      </h3>

                      <p className="mt-2 font-mono text-[13.5px] leading-[1.48] text-[#4e4d4d]">
                        {step.description}
                      </p>
                    </div>

                    {step.hasCopyChromeUrl && (
                      <div className="hl-portal-well mt-4 flex min-w-0 items-center justify-between gap-2 rounded-[14px] px-3 py-2">
                        <code
                          title="chrome://extensions"
                          className="min-w-0 truncate font-mono text-[12px] text-[#242424]"
                        >
                          chrome://extensions
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyChromeUrl}
                          className="hl-btn-subtle min-w-[76px] shrink-0 cursor-pointer bg-[#fcfbfa] px-2.5 py-1 text-[10.5px]"
                        >
                          {copiedUrl ? (
                            <>
                              <Check
                                className="h-3 w-3 shrink-0 text-[#125835]"
                                aria-hidden="true"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>

          <p className="mt-6 font-mono text-[12px] leading-[1.45] tracking-[-0.02em] text-[#797776]">
            Compatible with Chrome, Brave, Arc, and Edge &middot; Local-first
            Manifest V3 &middot; You review every field before submitting.
          </p>
        </div>
      </div>
    </section>
  );
}
