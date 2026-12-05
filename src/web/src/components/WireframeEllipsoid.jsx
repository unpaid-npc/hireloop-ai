import { useEffect, useMemo, useRef, useState } from 'react';

import HireLoopMark from './HireLoopMark.jsx';

const CX = 210;
const CY = 210;
const RY = 174;
const ELLIPSE_COUNT = 9;

const ORBITING_DOTS = [
  { id: 'd1', rx: 172, r: 6.5, fill: '#f37a0a', dur: '11s', reverse: false, begin: '0s' },
  { id: 'd2', rx: 146, r: 6, fill: '#34c77b', dur: '15s', reverse: true, begin: '-3s' },
  { id: 'd3', rx: 118, r: 5.5, fill: '#d9c98f', dur: '13s', reverse: false, begin: '-6s' },
  { id: 'd4', rx: 90, r: 6, fill: '#8a5a3b', dur: '18s', reverse: true, begin: '-2s' },
  { id: 'd5', rx: 62, r: 5.5, fill: '#2b59d1', dur: '9.5s', reverse: false, begin: '-4s' },
  { id: 'd6', rx: 36, r: 5, fill: '#ff9473', dur: '16s', reverse: true, begin: '-8s' },
  { id: 'd7', rx: 162, r: 5, fill: '#7d8aa6', dur: '20s', reverse: false, begin: '-10s' },
];

function buildEllipsePath(rx, reverse) {
  const sweep = reverse ? 0 : 1;
  return `M ${CX} ${CY - RY} A ${rx} ${RY} 0 1 ${sweep} ${CX} ${CY + RY} A ${rx} ${RY} 0 1 ${sweep} ${CX} ${CY - RY}`;
}

export default function WireframeEllipsoid() {
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const radii = useMemo(() => {
    const out = [];
    for (let i = 0; i < ELLIPSE_COUNT; i += 1) {
      const ratio = i / (ELLIPSE_COUNT - 1);
      const rx = Math.max(8, Math.round(RY * Math.cos(ratio * (Math.PI / 2) * 0.96 + 0.02)));
      out.push(rx);
    }
    return out;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => setInView(entries.some((e) => e.isIntersecting)),
      { threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    if (!inView || reducedMotion) {
      svg.pauseAnimations?.();
    } else {
      svg.unpauseAnimations?.();
    }
  }, [inView, reducedMotion]);

  const paused = !inView || reducedMotion;

  return (
    <div
      ref={containerRef}
      data-paused={paused ? 'true' : 'false'}
      className="relative mx-auto flex h-[320px] w-[320px] items-center justify-center sm:h-[400px] sm:w-[400px]"
    >
      {/* Soft Sky/Periwinkle Radial Atmospheric Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full"
        style={{
          background:
            'radial-gradient(closest-side, rgba(159,180,240,0.68) 0%, rgba(159,180,240,0) 72%)',
          filter: 'blur(26px)',
        }}
      />

      <svg
        ref={svgRef}
        viewBox="0 0 420 420"
        role="img"
        aria-label="Wireframe ellipsoid illustrating local Chrome extension synchronization across career portals"
        className="hl-ellipsoid-sway relative z-10 h-full w-full"
      >
        {/* Vertical polar axis */}
        <line
          x1={CX}
          y1={CY - RY}
          x2={CX}
          y2={CY + RY}
          stroke="#242424"
          strokeWidth="0.9"
          strokeOpacity="0.45"
        />

        {/* 9 Concentric Ellipses Converging at Poles */}
        {radii.map((rx, idx) => (
          <ellipse
            key={rx}
            cx={CX}
            cy={CY}
            rx={rx}
            ry={RY}
            fill="none"
            stroke="#242424"
            strokeWidth="1"
            strokeOpacity={idx === 0 ? '0.85' : '0.58'}
          />
        ))}

        {/* Orbiting Colored Dots along Ellipse Paths */}
        {ORBITING_DOTS.map((dot, idx) => {
          const path = buildEllipsePath(dot.rx, dot.reverse);
          const staticAngle = (idx / ORBITING_DOTS.length) * Math.PI * 2;
          const staticX = Math.round(CX + Math.cos(staticAngle) * dot.rx);
          const staticY = Math.round(CY + Math.sin(staticAngle) * RY);
          return reducedMotion ? (
            <circle
              key={dot.id}
              cx={staticX}
              cy={staticY}
              r={dot.r}
              fill={dot.fill}
            />
          ) : (
            <circle key={dot.id} r={dot.r} fill={dot.fill}>
              <animateMotion
                dur={dot.dur}
                begin={dot.begin}
                repeatCount="indefinite"
                path={path}
              />
            </circle>
          );
        })}
      </svg>

      {/* Center Dotted Ring Mark */}
      <div className="pointer-events-none absolute z-20 flex h-12 w-12 items-center justify-center rounded-full border border-[#cecac8] bg-[#f6f3f1]/90">
        <HireLoopMark
          size={34}
          dotCount={18}
          dotRadius={1.2}
          ringRadius={11}
          color="#242424"
          spinning={!reducedMotion}
          paused={paused}
        />
      </div>
    </div>
  );
}
