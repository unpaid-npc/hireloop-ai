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
      'Click Download Chrome Extension (.zip) above, then extract the downloaded archive anywhere on your computer.',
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
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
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
      className={compact ? 'mt-10' : 'scroll-mt-28 py-20 sm:py-28'}
    >
      <div className={compact ? '' : 'mx-auto max-w-[1432px] px-5 sm:px-10'}>
        <div className="hl-card p-7 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-[660px]">
              <p className="hl-eyebrow">
                FIRST-TIME EXTENSION SETUP &middot; CHROME
              </p>
              <h2 className="mt-3 text-[30px] text-[#f4efe2] sm:text-[40px]">
                Install HireLoop AI in Chrome in four steps
              </h2>
              <p className="mt-3 font-mono text-[15px] leading-[1.5] text-[#f4efe2]/72">
                Download the ready-to-load Chrome package and link it directly
                to your Personal Document Vault.
              </p>
            </div>

            {showHeaderActions && (
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={EXTENSION_DOWNLOAD_PATH}
                  download={EXTENSION_DOWNLOAD_NAME}
                  className="hl-btn-blue group px-7 py-4"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download Chrome Extension (.zip)</span>
                </a>

                {typeof onConnectClick === 'function' && (
                  <button
                    type="button"
                    onClick={onConnectClick}
                    className="hl-btn-ghost cursor-pointer px-6 py-4"
                  >
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    <span>{connectLabel}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-[#f4efe2]/12 pt-8">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {INSTALL_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article
                    key={step.number}
                    className="hl-card-compact flex flex-col justify-between p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] tracking-[0.06em] text-[#7FB59A] uppercase">
                          STEP {step.number}
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#f4efe2]/16 bg-[#041710] text-[#D9FE9A]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>

                      <h3 className="mt-5 text-[22px] text-[#f4efe2]">
                        {step.title}
                      </h3>

                      <p className="mt-2.5 font-mono text-[14px] leading-[1.45] text-[#f4efe2]/70">
                        {step.description}
                      </p>
                    </div>

                    {step.hasCopyChromeUrl && (
                      <div className="mt-4 flex items-center justify-between gap-2 rounded-full border border-[#f4efe2]/14 bg-[#041710] px-3.5 py-2">
                        <code className="truncate font-mono text-[12px] text-[#D9FE9A]">
                          chrome://extensions
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyChromeUrl}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#f4efe2]/28 px-2.5 py-1 font-mono text-[10px] text-[#f4efe2] uppercase transition-colors hover:border-[#D9FE9A] hover:bg-[#D9FE9A] hover:text-[#03110c]"
                        >
                          {copiedUrl ? (
                            <>
                              <Check className="h-3 w-3 text-[#D9FE9A]" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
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

          <p className="mt-6 font-mono text-[12px] tracking-[-0.02em] text-[#f4efe2]/50">
            Compatible with Chrome, Brave, Arc, and Edge &middot; Local-first
            Manifest V3 &middot; You review every field before submitting.
          </p>
        </div>
      </div>
    </section>
  );
}
