import { useId, useRef, useState } from 'react';

const FOLDERS = [
  {
    id: 'portal',
    title: 'Career Portal',
    hue: 'from-[#17663d]/70 via-[#0f4a2c]/40 to-transparent',
    files: [
      {
        name: '50+ LinkedIn Jobs',
        kind: 'DISCOVERY',
        desc: 'Pulls 50+ LinkedIn job listings into one ranked board so you review roles instead of hunting for them.',
      },
      {
        name: 'Fit Score 95%',
        kind: 'MATCH',
        desc: 'Scores each role against your approved facts on a transparent rubric, so the strongest fits rise first.',
      },
      {
        name: 'Excel Export (.xlsx)',
        kind: 'EXPORT',
        desc: 'Exports your tracked applications to a clean spreadsheet you can sort, share, or keep offline.',
      },
      {
        name: 'Cover & Outreach (.docx)',
        kind: 'EXPORT',
        desc: 'Generates tailored cover letters and outreach notes as editable Word documents.',
      },
    ],
  },
  {
    id: 'vault',
    title: 'Document Vault',
    hue: 'from-[#B5C27A]/40 via-[#17663d]/30 to-transparent',
    files: [
      {
        name: 'Verified Resume',
        kind: 'SOURCE',
        desc: 'Your uploaded resume is the ground truth every tailored draft is checked against.',
      },
      {
        name: 'Approved Facts',
        kind: 'REVIEW',
        desc: 'Extracted facts stay inactive until you approve them. Nothing is used without your sign-off.',
      },
      {
        name: '422 Honesty Guard',
        kind: 'GUARD',
        desc: 'If a draft claims something your resume does not support, the backend returns a 422 instead of inventing it.',
      },
      {
        name: 'Multi-Tenant SQL',
        kind: 'STORAGE',
        desc: 'Every document and fact is scoped to your account in the database, never shared across users.',
      },
    ],
  },
  {
    id: 'extension',
    title: 'Extension Autofill',
    hue: 'from-[#EFE7D4]/25 via-[#0f4a2c]/50 to-transparent',
    files: [
      {
        name: 'Tier 1 <15ms',
        kind: 'LOCAL',
        desc: 'Deterministic heuristics fill known fields locally in under 15 ms, with no model call.',
      },
      {
        name: 'DataTransfer PDF',
        kind: 'ATTACH',
        desc: 'Attaches your tailored PDF to file inputs through the browser DataTransfer API.',
      },
      {
        name: 'Shadow DOM Review',
        kind: 'DOM',
        desc: 'Reaches into Shadow DOM and React-controlled inputs, then leaves final review to you.',
      },
      {
        name: 'Self-Learning Memory',
        kind: 'MEMORY',
        desc: 'Remembers answers you confirm so the next similar form needs fewer decisions.',
      },
    ],
  },
];

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function FolderCard({ folder }) {
  const reactId = useId().replace(/:/g, '');
  const clipId = `gf-clip-${reactId}`;
  const gradId = `gf-rim-${reactId}`;
  const tiltRef = useRef(null);
  const artRef = useRef(null);
  const shadowRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [activeFile, setActiveFile] = useState(null);

  const count = folder.files.length;

  function handleMove(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const py = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    const cx = Math.max(-1, Math.min(1, px));
    const cy = Math.max(-1, Math.min(1, py));
    if (tiltRef.current) {
      tiltRef.current.style.transform = `perspective(1400px) rotateX(${cy * -3}deg) rotateY(${cx * 4}deg)`;
    }
    if (artRef.current) {
      artRef.current.style.transform = `translate(${cx * -7}px, ${cy * -6}px) scale(1.02)`;
    }
    if (shadowRef.current) {
      shadowRef.current.style.transform = `translateX(${cx * -8}px)`;
    }
  }

  function handleLeave() {
    if (tiltRef.current) tiltRef.current.style.transform = '';
    if (artRef.current) artRef.current.style.transform = '';
    if (shadowRef.current) shadowRef.current.style.transform = '';
    setActiveFile(null);
  }

  function handleKey(event) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen((prev) => !prev);
    }
  }

  const activeData = activeFile === null ? null : folder.files[activeFile];

  return (
    <div className="flex justify-center">
      <div
        className="gf cursor-pointer"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${folder.title} folder. Press to ${open ? 'close' : 'open'}.`}
        data-open={open ? '' : undefined}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKey}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
      >
        <div ref={shadowRef} className="gf-shadow" aria-hidden="true" />
        <div ref={tiltRef} className="gf-tilt">
          {/* Back plate with organic emerald/cream art */}
          <div className="gf-back" style={{ width: '100%' }}>
            <div ref={artRef} className="gf-art" aria-hidden="true">
              <div
                className={`absolute -top-10 -left-10 h-[220px] w-[260px] rounded-full bg-gradient-to-br ${folder.hue} blur-2xl`}
              />
              <div className="absolute -right-12 -bottom-14 h-[180px] w-[220px] rounded-full bg-[#D9FE9A]/10 blur-2xl" />
              <svg
                className="absolute inset-0 h-full w-full opacity-30"
                viewBox="0 0 340 198"
                preserveAspectRatio="none"
                fill="none"
              >
                <path d="M-10 150 C60 90 120 170 190 110 S310 70 360 120" stroke="#7FB59A" strokeWidth="1" />
                <path d="M-10 175 C70 120 130 190 200 140 S300 100 360 150" stroke="#EFE7D4" strokeWidth="0.8" />
              </svg>
            </div>
          </div>

          {/* Mini HireLoop UI sheets */}
          {folder.files.map((file, i) => {
            const slot = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
            const depth = count - 1 - i;
            const seed = hashString(`${folder.id}:${file.name}`);
            const seed2 = hashString(`${file.name}:${folder.id}`);
            const jx = (seed * 2 - 1) * 5;
            const jr = (seed2 * 2 - 1) * 1.6;
            return (
              <div
                key={file.name}
                className="gf-sheet"
                style={{
                  '--slot': slot,
                  '--depth': depth,
                  '--jx': `${jx.toFixed(2)}px`,
                  '--jr': `${jr.toFixed(2)}deg`,
                }}
                onPointerEnter={() => setActiveFile(i)}
                onPointerLeave={() => setActiveFile((prev) => (prev === i ? null : prev))}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] tracking-[0.18em] text-[#0f4a2c]">
                    {file.kind}
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[#17663d]" aria-hidden="true" />
                </div>
                <p className="mt-2 text-[15px] leading-[1.2] font-semibold tracking-[-0.02em]">
                  {file.name}
                </p>
                <div className="mt-3 space-y-1.5" aria-hidden="true">
                  <div className="h-1.5 w-[86%] rounded-full bg-[#1a1a14]/15" />
                  <div className="h-1.5 w-[64%] rounded-full bg-[#1a1a14]/12" />
                  <div className="h-1.5 w-[74%] rounded-full bg-[#1a1a14]/10" />
                </div>
              </div>
            );
          })}

          {/* Frosted front flap with tab notch */}
          <div
            className="gf-front"
            style={{ width: '100%', clipPath: `url(#${clipId})` }}
          >
            <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
              <defs>
                <clipPath id={clipId} clipPathUnits="objectBoundingBox">
                  <path
                    transform="scale(0.0029412 0.0050505)"
                    d="M22 0 H104 Q120 0 128 11 L136 21 Q141 26 152 26 H318 Q340 26 340 48 V176 Q340 198 318 198 H22 Q0 198 0 176 V22 Q0 0 22 0 Z"
                  />
                </clipPath>
              </defs>
            </svg>
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.55]"
              viewBox="0 0 340 198"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
                  <stop offset="0.5" stopColor="#fff" stopOpacity="0.35" />
                  <stop offset="1" stopColor="#fff" stopOpacity="0.12" />
                </linearGradient>
              </defs>
              <path
                d="M22 1.2 H104 Q120 1.2 128 12 L136 22 Q141 27.2 152 27.2 H318 Q338.8 27.2 338.8 48 V176 Q338.8 196.8 318 196.8 H22 Q1.2 196.8 1.2 176 V22 Q1.2 1.2 22 1.2 Z"
                stroke={`url(#${gradId})`}
                strokeWidth="2.4"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="gf-spec" aria-hidden="true" />
            <span className="gf-title">{folder.title}</span>
            <span className="absolute right-5 bottom-5 font-mono text-[10px] tracking-[0.14em] text-[#f4efe2]/60 uppercase">
              {open ? 'Close' : 'Open'}
            </span>
          </div>
        </div>

        {/* Description popover */}
        <div
          aria-live="polite"
          className={`pointer-events-none absolute right-0 left-0 -bottom-24 z-10 mx-auto w-[min(300px,100%)] rounded-2xl border border-white/15 px-4 py-3 text-[12.5px] leading-[1.45] text-[#f4efe2]/90 transition-all duration-300 ${
            open && activeData
              ? 'translate-y-0 opacity-100'
              : 'translate-y-2 opacity-0'
          }`}
          style={{
            background:
              'linear-gradient(180deg,rgba(30,38,33,.7),rgba(9,14,11,.88))',
            backdropFilter: 'blur(22px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(22px) saturate(1.5)',
          }}
        >
          {activeData ? (
            <>
              <b className="block text-[13px] text-[#D9FE9A]">{activeData.name}</b>
              <span>{activeData.desc}</span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function GlassFolderShowcase() {
  return (
    <div>
      <div className="grid grid-cols-1 justify-items-center gap-x-6 gap-y-36 pt-10 pb-28 md:grid-cols-2 xl:grid-cols-3">
        {FOLDERS.map((folder) => (
          <FolderCard key={folder.id} folder={folder} />
        ))}
      </div>
      <p className="text-center font-mono text-[11px] tracking-[0.22em] text-[#f4efe2]/50 uppercase">
        OPEN A FOLDER, THEN POINT AT A FILE
      </p>
    </div>
  );
}
