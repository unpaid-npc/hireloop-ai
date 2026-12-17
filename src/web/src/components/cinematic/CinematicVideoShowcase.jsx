import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const VIDEO_SRC = '/media/hireloop-demo.mp4';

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

const STAGES = [
  {
    id: 'distill',
    tag: '01',
    title: 'DOM Distillation',
    sub: 'The extension reads the form locally and keeps only the fields that matter.',
  },
  {
    id: 'match',
    tag: '02',
    title: '50+ LinkedIn Match',
    sub: 'Jobs are scored against your approved facts. Best fits rise to the top.',
  },
  {
    id: 'autofill',
    tag: '03',
    title: 'One-Click HITL Autofill',
    sub: 'Fields fill in. Uncertain answers wait for your Tab. Submit stays yours.',
  },
];

function StageDistill() {
  const nodes = [
    '<form class="application">',
    '  <div data-noise>…</div>',
    '  <input name="full_name">',
    '  <div data-tracking>…</div>',
    '  <input type="email">',
    '  <shadow-root> <input name="phone">',
    '  <input type="file" accept=".pdf">',
  ];
  const kept = new Set([2, 4, 5, 6]);
  return (
    <div className="grid h-full grid-cols-1 gap-4 p-5 sm:grid-cols-2 sm:p-8">
      <div className="rounded-2xl border border-white/10 bg-black/30 p-4 font-mono text-[11.5px] leading-[1.9] text-[#f4efe2]/60">
        {nodes.map((line, i) => (
          <div
            key={line}
            className={kept.has(i) ? 'text-[#D9FE9A]' : 'opacity-40 line-through'}
          >
            {line}
          </div>
        ))}
      </div>
      <div className="flex flex-col justify-center gap-3">
        <p className="font-mono text-[11px] tracking-[0.2em] text-[#7FB59A] uppercase">
          Distilled locally
        </p>
        {['Full name', 'Email', 'Phone (Shadow DOM)', 'Resume PDF'].map((f) => (
          <div
            key={f}
            className="hl-reel-in rounded-xl border border-[#D9FE9A]/30 bg-[#D9FE9A]/10 px-4 py-2.5 text-[14px] font-semibold text-[#f4efe2]"
          >
            {f}
          </div>
        ))}
      </div>
    </div>
  );
}

function StageMatch() {
  const jobs = [
    { role: 'Software Engineer', co: 'LinkedIn Jobs', score: 95 },
    { role: 'Backend Developer', co: 'LinkedIn Jobs', score: 88 },
    { role: 'Platform Engineer', co: 'LinkedIn Jobs', score: 81 },
    { role: 'Data Engineer', co: 'LinkedIn Jobs', score: 74 },
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-2.5 p-5 sm:p-8">
      <p className="font-mono text-[11px] tracking-[0.2em] text-[#7FB59A] uppercase">
        50+ jobs ranked by fit
      </p>
      {jobs.map((job) => (
        <div
          key={job.role}
          className="hl-reel-in flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3"
        >
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-[#f4efe2]">{job.role}</p>
            <p className="font-mono text-[11px] text-[#f4efe2]/50">{job.co}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/10 sm:block">
              <div
                className="h-full rounded-full bg-[#D9FE9A]"
                style={{ width: `${job.score}%` }}
              />
            </div>
            <span className="font-mono text-[12px] text-[#D9FE9A] tabular-nums">
              {job.score}%
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function StageAutofill() {
  const fields = [
    { label: 'Full name', value: 'Filled from your vault', state: 'ok' },
    { label: 'Email', value: 'Filled from your vault', state: 'ok' },
    { label: 'Why this role?', value: 'Tab to accept suggestion', state: 'ghost' },
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-3 p-5 sm:p-8">
      {fields.map((f) => (
        <div key={f.label} className="hl-reel-in">
          <p className="mb-1 font-mono text-[10.5px] tracking-[0.16em] text-[#f4efe2]/50 uppercase">
            {f.label}
          </p>
          <div
            className={`rounded-xl border px-4 py-2.5 text-[14px] ${
              f.state === 'ok'
                ? 'border-[#7FB59A]/50 bg-[#17663d]/30 text-[#f4efe2]'
                : 'border-dashed border-white/25 text-[#f4efe2]/45 italic'
            }`}
          >
            {f.value}
          </div>
        </div>
      ))}
      <div className="mt-1 flex items-center justify-between gap-3 rounded-xl border border-white/10 px-4 py-3">
        <span className="text-[13px] text-[#f4efe2]/70">Submit stays with you</span>
        <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-[11px] text-[#f4efe2]/60">
          Waiting for review
        </span>
      </div>
    </div>
  );
}

function DemoReel({ playing }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (!playing) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setStage((prev) => (prev + 1) % STAGES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [playing]);

  const current = STAGES[stage];

  return (
    <div className="absolute inset-0 flex flex-col bg-gradient-to-br from-[#062014] via-[#03110c] to-[#0a2a1a]">
      <div className="flex flex-wrap gap-2 px-5 pt-5 sm:px-8 sm:pt-7">
        {STAGES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStage(i)}
            aria-pressed={i === stage}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 font-mono text-[11px] tracking-[0.08em] transition-colors ${
              i === stage
                ? 'border-[#D9FE9A] bg-[#D9FE9A] text-[#03110c]'
                : 'border-white/15 text-[#f4efe2]/60 hover:text-[#f4efe2]'
            }`}
          >
            {s.tag} {s.title}
          </button>
        ))}
      </div>
      <div key={current.id} className="hl-reel-in min-h-0 flex-1 overflow-hidden">
        {current.id === 'distill' && <StageDistill />}
        {current.id === 'match' && <StageMatch />}
        {current.id === 'autofill' && <StageAutofill />}
      </div>
      <p className="px-5 pb-16 text-[13px] text-[#f4efe2]/65 sm:px-8 sm:pb-[72px]">
        {current.sub}
      </p>
    </div>
  );
}

export default function CinematicVideoShowcase() {
  const videoRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(true);

  function toggleSound() {
    const video = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (video) {
      video.muted = next;
      if (!next) {
        video.play().catch(() => {});
      }
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!failed && video) {
      if (video.paused) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }
    setPlaying((prev) => !prev);
  }

  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden rounded-[28px] border border-white/10 bg-[#020a07] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] sm:rounded-[36px]">
        {failed ? (
          <DemoReel playing={playing} />
        ) : (
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            src={VIDEO_SRC}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="HireLoop AI product demo"
            onError={() => setFailed(true)}
          />
        )}

        {!failed && (
          <button
            type="button"
            onClick={toggleSound}
            className="absolute bottom-4 left-4 inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-[#03110c]/60 px-4 py-2.5 text-[13px] font-semibold text-[#f4efe2] backdrop-blur-md hover:bg-[#03110c]/80 sm:bottom-6 sm:left-6"
          >
            {muted ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{muted ? 'Play with sound' : 'Mute'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause demo' : 'Play demo'}
          className="absolute right-4 bottom-4 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#03110c]/60 text-[#f4efe2] backdrop-blur-md hover:bg-[#03110c]/80 sm:right-6 sm:bottom-6"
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
            <p className="mt-2 text-[14px] leading-[1.5] text-[#f4efe2]/60">{b.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
