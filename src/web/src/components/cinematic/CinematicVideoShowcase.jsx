import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const BENEFITS = [
  {
    title: 'Explain Your Profile Once',
    body: 'Upload your resume to the Document Vault and approve your facts a single time.',
  },
  {
    title: '160+ ATS & LinkedIn',
    body: 'One verified profile follows you across ATS providers and LinkedIn Jobs.',
  },
  {
    title: 'Zero Fabricated Claims',
    body: 'Every tailored line is checked against your source resume before export.',
  },
  {
    title: 'Human-in-the-Loop Control',
    body: 'You review every field. HireLoop never clicks Submit for you.',
  },
];

const SCENE_MS = 5200;
const FADE_MS = 700;

const SCENES = [
  { id: 'cut', label: 'The problem' },
  { id: 'memory', label: 'Verified facts' },
  { id: 'vault', label: 'Document Vault' },
  { id: 'portal', label: 'Career Portal' },
  { id: 'autofill', label: 'Autofill' },
];

const VAULT_FACTS = ['Full name', 'Email', 'Phone', 'Resume PDF'];

function Words({ text, className = '', step = 90, start = 0 }) {
  return text.split(' ').map((word, i) => (
    <span key={`${word}-${i}`} className={`hl-rs-mask ${className}`}>
      <span className="hl-rs-word" style={{ animationDelay: `${start + i * step}ms` }}>
        {word}
      </span>
      {' '}
    </span>
  ));
}

function SceneCut() {
  return (
    <div className="absolute inset-0 flex items-center px-[7cqw]">
      <div aria-hidden="true" className="hl-rs-glow hl-rs-glow-a" />
      <div aria-hidden="true" className="hl-rs-glow hl-rs-glow-b" />
      <h3 className="relative max-w-[17ch] text-[7.2cqw] leading-[0.98] font-semibold tracking-[-0.05em] text-[#f4efe2]">
        <Words text="Your career history" className="text-[#f4efe294]" />
        <Words text="shouldn't live in" className="text-[#f4efe294]" start={320} />
        <Words text="50 tabs." start={640} step={160} />
      </h3>
    </div>
  );
}

function SceneMemory() {
  return (
    <div className="absolute inset-0">
      <svg
        aria-hidden="true"
        viewBox="0 0 400 225"
        className="absolute top-1/2 right-[2%] h-[118%] w-auto -translate-y-1/2"
      >
        {[18, 32, 46, 60, 74, 88, 102].map((r, i) => (
          <ellipse
            key={r}
            cx="200"
            cy="112"
            rx={r * 0.84}
            ry={r}
            fill="none"
            stroke={i % 2 ? '#B5C27A' : '#D9FE9A'}
            strokeWidth="1.1"
            className="hl-rs-ring"
            style={{ animationDelay: `${i * 130}ms`, opacity: 1 - i * 0.09 }}
          />
        ))}
      </svg>
      <div className="relative flex h-full items-center px-[7cqw]">
        <h3 className="max-w-[14ch] text-[6.2cqw] leading-[1] font-semibold tracking-[-0.05em] text-[#f4efe2]">
          <Words text="This one remembers" className="text-[#f4efe294]" />
          <Words text="every verified fact." start={360} />
        </h3>
      </div>
    </div>
  );
}

function SceneVault() {
  return (
    <div className="absolute inset-0 flex items-center justify-center [perspective:1400px]">
      <div className="hl-rs-tilt relative aspect-[16/10] w-[66%] overflow-hidden rounded-[1.4cqw] border border-[#f4efe2]/14 bg-[#0a1410]/90 shadow-[0_5cqw_9cqw_-3cqw_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-[0.6cqw] border-b border-[#f4efe2]/10 px-[1.4cqw] py-[1cqw]">
          <span className="h-[0.8cqw] w-[0.8cqw] rounded-full bg-[#f4efe2]/20" />
          <span className="h-[0.8cqw] w-[0.8cqw] rounded-full bg-[#f4efe2]/20" />
          <span className="h-[0.8cqw] w-[0.8cqw] rounded-full bg-[#f4efe2]/20" />
          <span className="ml-[1.4cqw] rounded-full bg-[#f4efe2]/8 px-[1.2cqw] py-[0.3cqw] font-mono text-[1.1cqw] text-[#f4efe2]/55">
            hireloop.ai / vault
          </span>
        </div>
        <div className="grid grid-cols-[1fr_1fr] gap-[3cqw] p-[2.2cqw]">
          <div>
            <p className="font-mono text-[1.05cqw] tracking-[0.18em] text-[#7FB59A] uppercase">
              Document Vault
            </p>
            <div className="mt-[1.2cqw] space-y-[0.9cqw]">
              {VAULT_FACTS.map((f, i) => (
                <div
                  key={f}
                  className="hl-rs-fact flex items-center justify-between rounded-[0.7cqw] border border-[#D9FE9A]/25 bg-[#D9FE9A]/8 px-[1.2cqw] py-[0.9cqw] text-[1.55cqw] font-medium text-[#f4efe2]"
                  style={{ animationDelay: `${500 + i * 380}ms` }}
                >
                  <span>{f}</span>
                  <span className="font-mono text-[1.05cqw] text-[#D9FE9A]">verified</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="font-mono text-[1.05cqw] tracking-[0.18em] text-[#f4efe2]/45 uppercase">
              Application form
            </p>
            <div className="mt-[1.2cqw] space-y-[0.9cqw]">
              {VAULT_FACTS.map((f, i) => (
                <div
                  key={f}
                  className="relative h-[3.5cqw] rounded-[0.7cqw] border border-[#f4efe2]/12 bg-[#f4efe2]/4"
                >
                  <span
                    className="hl-rs-fill absolute inset-y-[0.9cqw] left-[1.2cqw] rounded-full bg-[#D9FE9A]/70"
                    style={{ animationDelay: `${1100 + i * 380}ms`, width: `${46 + ((i * 17) % 30)}%` }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 100 60"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {VAULT_FACTS.map((f, i) => (
            <path
              key={f}
              d={`M44 ${22 + i * 8.6} C 50 ${22 + i * 8.6}, 52 ${22 + i * 8.6}, 58 ${22 + i * 8.6}`}
              fill="none"
              stroke="#D9FE9A"
              strokeWidth="0.35"
              strokeLinecap="round"
              pathLength="1"
              className="hl-rs-thread"
              style={{ animationDelay: `${900 + i * 380}ms` }}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

const PORTAL_ROWS = [
  { role: 'Staff Platform Engineer', score: 96, from: 2, to: 0 },
  { role: 'Backend Engineer', score: 91, from: 0, to: 1 },
  { role: 'Software Engineer', score: 88, from: 1, to: 2 },
];

function ScenePortal() {
  const ROW = 6.6; // cqw per row slot
  return (
    <div className="absolute inset-0 flex items-center justify-center [perspective:1400px]">
      <div className="hl-rs-tilt-r w-[58%] overflow-hidden rounded-[1.4cqw] border border-[#f4efe2]/14 bg-[#0a1410]/92 shadow-[0_5cqw_9cqw_-3cqw_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between border-b border-[#f4efe2]/10 px-[2cqw] py-[1.2cqw]">
          <p className="font-mono text-[1.1cqw] tracking-[0.18em] text-[#7FB59A] uppercase">
            Career Portal
          </p>
          <p className="font-mono text-[1.1cqw] text-[#f4efe2]/55">
            <span className="hl-rs-count text-[#D9FE9A] tabular-nums" />
            {' '}LinkedIn jobs ranked
          </p>
        </div>
        <div className="relative m-[2cqw]" style={{ height: `${ROW * 3}cqw` }}>
          {PORTAL_ROWS.map((row) => (
            <div
              key={row.role}
              className="hl-rs-rank absolute inset-x-0 flex items-center justify-between rounded-[0.8cqw] border border-[#f4efe2]/10 bg-[#f4efe2]/4 px-[1.6cqw]"
              style={{
                top: 0,
                height: `${ROW - 1}cqw`,
                '--from': `${row.from * ROW}cqw`,
                '--to': `${row.to * ROW}cqw`,
              }}
            >
              <span className="text-[1.7cqw] font-medium text-[#f4efe2]">{row.role}</span>
              <span className="flex items-center gap-[1.4cqw]">
                <span className="h-[0.5cqw] w-[10cqw] overflow-hidden rounded-full bg-[#f4efe2]/12">
                  <span
                    className="hl-rs-bar block h-full rounded-full bg-[#D9FE9A]"
                    style={{ width: `${row.score}%` }}
                  />
                </span>
                <span className="w-[4.2cqw] text-right font-mono text-[1.7cqw] font-medium text-[#D9FE9A] tabular-nums">
                  {row.score}%
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SceneAutofill() {
  const fields = [
    ['Full name', 'Parth Lalit'],
    ['Email', 'parth@hireloop.ai'],
    ['Phone', '+91 98•• •••• 21'],
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[4cqw] px-[6cqw]">
      <div className="hl-rs-tilt w-[40%] overflow-hidden rounded-[1.4cqw] border border-[#f4efe2]/14 bg-[#0a1410]/92 p-[2cqw] shadow-[0_5cqw_9cqw_-3cqw_rgba(0,0,0,0.85)]">
        <p className="font-mono text-[1.05cqw] tracking-[0.18em] text-[#f4efe2]/45 uppercase">
          Apply · Greenhouse
        </p>
        <div className="mt-[1.4cqw] space-y-[1cqw]">
          {fields.map(([label, value], i) => (
            <div key={label}>
              <p className="text-[1.05cqw] text-[#f4efe2]/50">{label}</p>
              <div className="mt-[0.3cqw] overflow-hidden rounded-[0.6cqw] border border-[#7FB59A]/35 bg-[#17663d]/25 px-[1.1cqw] py-[0.7cqw]">
                <span
                  className="hl-rs-type block whitespace-nowrap text-[1.5cqw] text-[#f4efe2]"
                  style={{ animationDelay: `${450 + i * 420}ms` }}
                >
                  {value}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-[1.6cqw] flex items-center justify-between">
          <span className="rounded-[0.6cqw] border border-[#f4efe2]/14 px-[1.6cqw] py-[0.7cqw] text-[1.3cqw] text-[#f4efe2]/35">
            Submit
          </span>
          <span className="hl-rs-pop rounded-full border border-[#D9FE9A]/45 bg-[#D9FE9A]/10 px-[1.2cqw] py-[0.5cqw] font-mono text-[1.05cqw] text-[#D9FE9A]">
            HITL · you press Submit
          </span>
        </div>
      </div>
      <div className="max-w-[34%]">
        <p className="hl-rs-pop font-mono text-[6.4cqw] leading-none font-semibold tracking-[-0.04em] text-[#D9FE9A] tabular-nums" style={{ animationDelay: '300ms' }}>
          {'<15ms'}
        </p>
        <p className="mt-[1.2cqw] text-[3cqw] leading-[1.05] font-semibold tracking-[-0.04em] text-[#f4efe2]">
          <Words text="Submit stays yours." start={900} />
        </p>
      </div>
    </div>
  );
}

const SCENE_VIEWS = {
  cut: SceneCut,
  memory: SceneMemory,
  vault: SceneVault,
  portal: ScenePortal,
  autofill: SceneAutofill,
};

export default function CinematicVideoShowcase() {
  const [scene, setScene] = useState(0);
  const [leaving, setLeaving] = useState(null);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const currentRef = useRef(0);

  useEffect(() => {
    if (!playing) {
      return undefined;
    }
    let clearTimer = 0;
    const timer = window.setInterval(() => {
      const prev = currentRef.current;
      const next = (prev + 1) % SCENES.length;
      currentRef.current = next;
      setLeaving(prev);
      setScene(next);
      window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => setLeaving(null), FADE_MS);
    }, SCENE_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(clearTimer);
    };
  }, [playing]);

  const renderScene = (index, phase) => {
    const View = SCENE_VIEWS[SCENES[index].id];
    return (
      <div
        key={`${SCENES[index].id}-${phase}`}
        className={phase === 'in' ? 'hl-rs-in absolute inset-0' : 'hl-rs-out absolute inset-0'}
        aria-hidden={phase === 'out' ? 'true' : undefined}
      >
        <View />
      </div>
    );
  };

  return (
    <div>
      <div
        role="region"
        aria-label="HireLoop product film"
        data-playing={playing ? 'true' : 'false'}
        className="hl-reel relative aspect-video w-full overflow-hidden rounded-[28px] border border-[#f4efe2]/10 bg-[#020b07] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] [container-type:inline-size] sm:rounded-[32px]"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_80%_70%_at_30%_20%,#0b3a24_0%,#04150d_55%,#020b07_100%)]"
        />
        {leaving !== null && leaving !== scene && renderScene(leaving, 'out')}
        {renderScene(scene, 'in')}

        <div className="absolute bottom-[2.2cqw] left-[2.4cqw] flex items-center gap-[1.2cqw] rounded-full border border-[#f4efe2]/14 bg-[#03110c]/70 px-[1.6cqw] py-[0.8cqw] backdrop-blur-md">
          <span className="font-mono text-[1.15cqw] text-[#D9FE9A] tabular-nums">
            {String(scene + 1).padStart(2, '0')} / {String(SCENES.length).padStart(2, '0')}
          </span>
          <span className="flex items-center gap-[0.4cqw]" aria-hidden="true">
            {SCENES.map((s, i) => (
              <span
                key={s.id}
                className={`h-[0.4cqw] rounded-full transition-[width,background-color] duration-500 ${
                  i === scene ? 'w-[2.4cqw] bg-[#D9FE9A]' : 'w-[0.8cqw] bg-[#f4efe2]/25'
                }`}
              />
            ))}
          </span>
          <span className="hidden text-[1.2cqw] text-[#f4efe2]/70 sm:inline">
            {SCENES[scene].label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPlaying((prev) => !prev)}
          aria-label={playing ? 'Pause film' : 'Play film'}
          className="hl-press absolute right-[2.4cqw] bottom-[2cqw] inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#f4efe2]/20 bg-[#03110c]/75 text-[#f4efe2] backdrop-blur-md transition-colors hover:border-[#D9FE9A]/60 hover:text-[#D9FE9A] sm:h-11 sm:w-11"
        >
          {playing ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <ul className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {BENEFITS.map((b) => (
          <li key={b.title} className="border-t border-[var(--line)] pt-4">
            <h3 className="text-[clamp(19px,1.5vw,22px)] leading-[1.2] font-semibold tracking-[-0.025em] text-[#f4efe2]">
              {b.title}
            </h3>
            <p className="mt-2 text-[14px] leading-[1.5] text-[#f4efe2]/60">
              {b.body}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
