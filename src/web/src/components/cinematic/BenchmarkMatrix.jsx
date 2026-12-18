import { useState } from 'react';

const GLYPHS = {
  9: ['01110', '10001', '10001', '01111', '00001', '10001', '01110'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
};

const STEP = 9;
const RADIUS = 2.9;

function buildDots(text) {
  const dots = [];
  let offset = 0;
  [...text].forEach((ch) => {
    const rows = GLYPHS[ch];
    rows.forEach((row, y) => {
      [...row].forEach((cell, x) => {
        if (cell === '1') {
          dots.push({
            key: `${offset}-${x}-${y}`,
            cx: (offset + x) * STEP + STEP / 2,
            cy: y * STEP + STEP / 2,
            color: (x + y) % 3 === 0 ? '#7FB59A' : '#D9FE9A',
          });
        }
      });
    });
    offset += 6;
  });
  return { dots, cols: offset - 1 };
}

const NUMERAL = buildDots('98%');

function DotMatrixNumeral() {
  const width = NUMERAL.cols * STEP;
  const height = 7 * STEP;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full max-w-[460px]"
      role="img"
      aria-label="98 percent"
    >
      {NUMERAL.dots.map((d) => (
        <circle key={d.key} cx={d.cx} cy={d.cy} r={RADIUS} fill={d.color} />
      ))}
    </svg>
  );
}

const COLUMNS = ['Manual / Chrome Autofill', 'Cloud Vision Bots', 'HireLoop AI'];

const ROWS = [
  {
    id: 'tokens',
    label: 'Token cost',
    cells: [
      { value: '100%', caption: 'Baseline: retype every field.' },
      { value: '100%', caption: 'Full page sent on every run.' },
      { value: '1.64%', caption: 'Of cloud-bot token spend.' },
    ],
  },
  {
    id: 'speed',
    label: 'Repeat fill speed',
    cells: [
      { value: '45s', caption: 'Typical hand-filled form.' },
      { value: '18s', caption: 'Waits on network and model.' },
      { value: '<15ms', caption: 'Tier 1 local heuristics.' },
    ],
  },
  {
    id: 'claims',
    label: 'Fabricated claims',
    cells: [
      { value: 'High', caption: 'Pasted drafts go unchecked.' },
      { value: 'Frequent', caption: 'Model can invent claims.' },
      { value: '0', caption: 'Every line checked vs. source.' },
    ],
  },
];

const EXTRA_ROWS = [
  {
    id: 'honesty',
    label: 'Honesty Guard',
    cells: [
      { value: 'None', caption: 'Nothing checks what you paste.' },
      { value: 'Unchecked', caption: 'Phrases claims you never made.' },
      { value: '422', caption: 'Blocks unsupported claims.' },
    ],
  },
  {
    id: 'cookies',
    label: 'LinkedIn cookie safety',
    cells: [
      { value: 'N/A', caption: 'No session involved.' },
      { value: 'Often', caption: 'Needs your session cookies.' },
      { value: '0', caption: 'LinkedIn cookies touched.' },
    ],
  },
  {
    id: 'exports',
    label: 'Tailored exports',
    cells: [
      { value: 'Manual', caption: 'You format documents by hand.' },
      { value: 'None', caption: 'Usually no document output.' },
      { value: '.docx + .xlsx', caption: 'Tailored exports, ready to send.', small: true },
    ],
  },
];

const METRICS = [
  { value: '160+', label: 'ATS Providers' },
  { value: '0', label: 'Hallucinated Claims' },
  { value: '4', label: 'Live Services' },
];

const EQ_BARS = [0.5, 0.8, 0.35, 1, 0.6, 0.9, 0.45, 0.75, 0.3, 0.85, 0.55, 0.7];

function Row({ row }) {
  return (
    <div className="border-t border-[var(--line)] py-6">
      <p className="mb-4 font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/40 uppercase">
        {row.label}
      </p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-6">
        {row.cells.map((cell, i) => {
          const hero = i === 2;
          return (
            <div key={COLUMNS[i]}>
              <span className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-[#f4efe2]/35 uppercase md:hidden">
                {COLUMNS[i]}
              </span>
              <div
                className={`leading-[0.95] font-bold tracking-[-0.05em] tabular-nums ${
                  hero ? 'text-[#D9FE9A]' : 'text-[#f4efe2]/80'
                }`}
                style={{
                  fontSize: cell.small
                    ? 'clamp(22px, min(2.2vw, 3.8svh), 40px)'
                    : 'clamp(30px, min(3.2vw, 5.4svh), 58px)',
                }}
              >
                {cell.value}
              </div>
              <p className="mt-2 text-[13px] leading-[1.4] text-[#f4efe2]/55">{cell.caption}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function BenchmarkMatrix() {
  const [expanded, setExpanded] = useState(false);

  return (
    <div>
      {/* Proof block */}
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
        <div>
          <DotMatrixNumeral />
          <p className="mt-6 max-w-[440px] text-[clamp(17px,min(1.5vw,2.4svh),24px)] leading-[1.42] font-medium tracking-[-0.012em] text-[#f4efe2]/85">
            Token cost reduction vs. cloud browser bots
          </p>
        </div>

        <div className="relative border-t border-[var(--line)] pt-8">
          <div className="flex items-end gap-1.5" style={{ height: 44 }} aria-hidden="true">
            {EQ_BARS.map((h, i) => (
              <span
                key={`${h}-${i}`}
                className="hl-eq-bar w-1.5 flex-1 rounded-full bg-[#D9FE9A]/80"
                style={{
                  height: `${h * 100}%`,
                  animationDelay: `${i * 90}ms`,
                }}
              />
            ))}
          </div>
          <p className="mt-6 font-mono text-[11px] tracking-[0.2em] text-[#7FB59A] uppercase">
            Architecture Proof
          </p>
          <blockquote className="hl-quote mt-3 text-[clamp(22px,2.2vw,30px)] leading-[1.25] text-[#f4efe2]">
            Tier 1 heuristics resolve known fields locally. The model is only
            called when they cannot.
          </blockquote>
          <p className="mt-4 text-[13px] text-[#f4efe2]/50">
            HireLoop engineering notes
          </p>
        </div>
      </div>

      <dl className="mt-10 grid grid-cols-1 divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {METRICS.map((m) => (
          <div key={m.label} className="px-6 py-5">
            <dt className="font-mono text-[11px] tracking-[0.18em] text-[#f4efe2]/50 uppercase">
              {m.label}
            </dt>
            <dd className="mt-1 text-[34px] leading-none font-semibold tracking-[-0.04em] text-[#f4efe2] tabular-nums">
              {m.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Benchmark table */}
      <div className="mt-20 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(220px,0.8fr)_3fr]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="font-mono text-[11px] tracking-[0.22em] text-[#7FB59A] uppercase">
            Benchmarks
          </p>
          <h3 className="mt-3 text-[clamp(28px,min(3.4vw,5.8svh),60px)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance text-[#f4efe2]">
            Built to be measured.
          </h3>
          <p className="mt-4 text-[15px] leading-[1.5] text-[#f4efe2]/60">
            Three ways to apply, compared on the things that decide cost,
            speed, and trust.
          </p>
        </div>

        <div>
          <div className="hidden grid-cols-3 gap-6 pb-4 md:grid">
            {COLUMNS.map((c, i) => (
              <div
                key={c}
                className={`font-mono text-[11px] tracking-[0.18em] uppercase ${
                  i === 2 ? 'text-[#D9FE9A]' : 'text-[#f4efe2]/45'
                }`}
              >
                {c}
              </div>
            ))}
          </div>
          {ROWS.map((row) => (
            <Row key={row.id} row={row} />
          ))}

          <div
            id="benchmark-extra"
            className="grid transition-[grid-template-rows] duration-700 ease-[var(--ease)]"
            style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}
            aria-hidden={expanded ? undefined : 'true'}
            inert={expanded ? undefined : ''}
          >
            <div className="min-h-0 overflow-hidden">
              {EXTRA_ROWS.map((row) => (
                <Row key={row.id} row={row} />
              ))}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-6">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="benchmark-extra"
              onClick={() => setExpanded((prev) => !prev)}
              className="hl-cta-ghost"
            >
              {expanded ? '− Show fewer' : '+ See all six benchmarks'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
