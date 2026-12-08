import {
  BookOpen,
  Briefcase,
  ClipboardCheck,
  Compass,
  Database,
  FileCheck2,
  FileCode2,
  FileText,
  FolderLock,
  GraduationCap,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import HireLoopMark from './HireLoopMark.jsx';

const DESKTOP_WIDTH = 1432;
const DESKTOP_HEIGHT = 480;
const HUB_X = 716;
const HUB_Y = 240;

const DESKTOP_SOURCES = [
  { id: 'resume', label: 'RESUME PDF', y: 66, offsetX: -18, Icon: FileText },
  { id: 'cover', label: 'COVER LETTER', y: 124, offsetX: 16, Icon: BookOpen },
  { id: 'docs', label: 'PERSONAL DOCS', y: 182, offsetX: -14, Icon: ShieldCheck },
  { id: 'academic', label: 'ACADEMIC INFO', y: 240, offsetX: 20, Icon: GraduationCap },
  { id: 'facts', label: 'SAVED FACTS', y: 298, offsetX: -16, Icon: Database },
  { id: 'jobs', label: 'JOB POSTINGS', y: 356, offsetX: 18, Icon: Briefcase },
  { id: 'ats', label: 'ATS PAGES', y: 414, offsetX: -12, Icon: FileCode2 },
];

const DESKTOP_DESTS = [
  { id: 'autofill', label: 'UNIVERSAL FORM AUTOFILL', y: 92, Icon: Sparkles },
  { id: 'discovery', label: 'CAREER DISCOVERY ENGINE', y: 166, Icon: Compass },
  { id: 'pdf', label: 'VERIFIED PDF RESUME', y: 240, Icon: FileCheck2 },
  { id: 'tracker', label: 'APPLICATION TRACKER', y: 314, Icon: ClipboardCheck },
  { id: 'vault', label: 'SYNCED PROFILE VAULT', y: 388, Icon: FolderLock },
];

const MOBILE_SOURCES = [
  { id: 'm-resume', label: 'RESUME PDF', x: 56, y: 40 },
  { id: 'm-facts', label: 'SAVED FACTS', x: 180, y: 26 },
  { id: 'm-jobs', label: 'JOB POSTINGS', x: 304, y: 40 },
];

const MOBILE_DESTS = [
  { id: 'm-autofill', label: 'FORM AUTOFILL', x: 64, y: 402 },
  { id: 'm-discovery', label: 'JOB DISCOVERY', x: 180, y: 424 },
  { id: 'm-pdf', label: 'VERIFIED PDF', x: 296, y: 402 },
];

const HUB_PHASES = ['EXTRACT', 'VERIFY', 'TAILOR', 'AUTOFILL'];

const PACKET_KINDS = [
  { id: 'fact', label: 'FACT', color: '#7d8aa6', shape: 'shield' },
  { id: 'pdf', label: 'PDF', color: '#f5b324', shape: 'diamond' },
  { id: 'match', label: 'MATCH', color: '#e5484d', shape: 'triangle' },
];

function buildHorizontalCurve(x1, y1, x2, y2) {
  const dx = (x2 - x1) * 0.52;
  return `M ${x1} ${y1} C ${Math.round(x1 + dx)} ${y1}, ${Math.round(x2 - dx)} ${y2}, ${x2} ${y2}`;
}

function buildVerticalCurve(x1, y1, x2, y2) {
  const dy = (y2 - y1) * 0.52;
  return `M ${x1} ${y1} C ${x1} ${Math.round(y1 + dy)}, ${x2} ${Math.round(y2 - dy)}, ${x2} ${y2}`;
}

function PacketShape({ shape, color }) {
  if (shape === 'triangle') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 1.2 L9 8.6 L1 8.6 Z" fill={color} />
      </svg>
    );
  }
  if (shape === 'diamond') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 0.8 L9.2 5 L5 9.2 L0.8 5 Z" fill={color} />
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M5 1 L8.6 2.5 V5.4 C8.6 7.4 6.9 8.8 5 9.3 C3.1 8.8 1.4 7.4 1.4 5.4 V2.5 Z" fill={color} />
    </svg>
  );
}

export default function HireLoopPipelineDiagram() {
  const containerRef = useRef(null);
  const desktopStageRef = useRef(null);
  const mobileStageRef = useRef(null);
  const outPathRefs = useRef([]);
  const mobileOutRefs = useRef([]);

  const [scale, setScale] = useState(1);
  const [isInView, setIsInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activePhase, setActivePhase] = useState(0);
  const [activeDestMap, setActiveDestMap] = useState({});
  const [routeChip, setRouteChip] = useState('MATCH');

  const inputPaths = useMemo(
    () =>
      DESKTOP_SOURCES.map((src) => ({
        id: src.id,
        d: buildHorizontalCurve(236 + src.offsetX, src.y, HUB_X - 104, HUB_Y),
      })),
    [],
  );

  const outputPaths = useMemo(
    () =>
      DESKTOP_DESTS.map((dst) => ({
        id: dst.id,
        d: buildHorizontalCurve(HUB_X + 88, HUB_Y, 1148, dst.y),
      })),
    [],
  );

  const mobileInPaths = useMemo(
    () =>
      MOBILE_SOURCES.map((src) => ({
        id: src.id,
        d: buildVerticalCurve(src.x, src.y + 18, 180, 162),
      })),
    [],
  );

  const mobileOutPaths = useMemo(
    () =>
      MOBILE_DESTS.map((dst) => ({
        id: dst.id,
        d: buildVerticalCurve(180, 278, dst.x, dst.y - 18),
      })),
    [],
  );

  // Detect prefers-reduced-motion cleanly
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

  // Track offscreen visibility to pause all loops when not visible
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        setIsInView(visible);
      },
      { threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Keep 1432x480 desktop coordinate frame scaled cleanly inside fluid container
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setScale(Math.min(1, width / DESKTOP_WIDTH));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Subtle sequential corner label highlight on hub
  useEffect(() => {
    if (!isInView || reducedMotion) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setActivePhase((prev) => (prev + 1) % HUB_PHASES.length);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [isInView, reducedMotion]);

  // Spawn live offset-path packets (left -> hub) + green output streaks (hub -> dest)
  useEffect(() => {
    if (!isInView || reducedMotion) {
      return undefined;
    }

    const desktopStage = desktopStageRef.current;
    const mobileStage = mobileStageRef.current;
    const activeTimers = new Set();
    let packetIndex = 0;
    let streakIndex = 0;

    function spawnChip(stageEl, pathStr, kind) {
      if (!stageEl || typeof stageEl.appendChild !== 'function') {
        return;
      }
      if (stageEl.childElementCount >= 6) {
        return;
      }

      const chip = document.createElement('div');
      chip.className = 'hl-packet-chip';
      chip.style.offsetPath = `path("${pathStr}")`;
      chip.style.opacity = '0';

      const dot = document.createElement('span');
      dot.style.width = '7px';
      dot.style.height = '7px';
      dot.style.display = 'inline-block';
      dot.style.backgroundColor = kind.color;
      dot.style.flexShrink = '0';
      if (kind.shape === 'diamond') {
        dot.style.transform = 'rotate(45deg)';
        dot.style.borderRadius = '1px';
      } else if (kind.shape === 'triangle') {
        dot.style.clipPath = 'polygon(50% 0%, 100% 100%, 0% 100%)';
      } else {
        dot.style.borderRadius = '2px 2px 4px 4px';
      }

      const text = document.createElement('span');
      text.textContent = kind.label;

      chip.appendChild(dot);
      chip.appendChild(text);
      stageEl.appendChild(chip);

      if (typeof chip.animate === 'function') {
        const duration = 3200 + (packetIndex % 4) * 240;
        const anim = chip.animate(
          [
            { offsetDistance: '0%', opacity: 0 },
            { offsetDistance: '10%', opacity: 1, offset: 0.12 },
            { offsetDistance: '62%', opacity: 1, offset: 0.68 },
            { offsetDistance: '78%', opacity: 0, offset: 0.9 },
            { offsetDistance: '82%', opacity: 0 },
          ],
          { duration, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' },
        );
        anim.onfinish = () => chip.remove();
        anim.oncancel = () => chip.remove();
      } else {
        chip.remove();
      }
    }

    function launchOutputStreak() {
      const idx = streakIndex % outputPaths.length;
      const destId = DESKTOP_DESTS[idx].id;
      const pathEl = outPathRefs.current[idx];
      streakIndex += 1;

      setRouteChip(PACKET_KINDS[streakIndex % PACKET_KINDS.length].label);

      if (pathEl && typeof pathEl.getTotalLength === 'function' && typeof pathEl.animate === 'function') {
        const total = pathEl.getTotalLength();
        pathEl.style.strokeDasharray = `64 ${Math.ceil(total)}`;
        pathEl.style.opacity = '1';
        const anim = pathEl.animate(
          [
            { strokeDashoffset: 64, opacity: 0.35 },
            { strokeDashoffset: -total * 0.45, opacity: 1, offset: 0.45 },
            { strokeDashoffset: -total, opacity: 0.9 },
          ],
          { duration: 1900, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
        );
        anim.onfinish = () => {
          pathEl.style.opacity = '0';
          setActiveDestMap((prev) => ({ ...prev, [destId]: true }));
          const t = window.setTimeout(() => {
            setActiveDestMap((prev) => ({ ...prev, [destId]: false }));
            activeTimers.delete(t);
          }, 900);
          activeTimers.add(t);
        };
      }

      const mIdx = idx % MOBILE_DESTS.length;
      const mDestId = MOBILE_DESTS[mIdx].id;
      const mPathEl = mobileOutRefs.current[mIdx];
      if (mPathEl && typeof mPathEl.getTotalLength === 'function' && typeof mPathEl.animate === 'function') {
        const mTotal = mPathEl.getTotalLength();
        mPathEl.style.strokeDasharray = `44 ${Math.ceil(mTotal)}`;
        mPathEl.style.opacity = '1';
        const mAnim = mPathEl.animate(
          [{ strokeDashoffset: 44 }, { strokeDashoffset: -mTotal }],
          { duration: 1700, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
        );
        mAnim.onfinish = () => {
          mPathEl.style.opacity = '0';
          setActiveDestMap((prev) => ({ ...prev, [mDestId]: true }));
          const t = window.setTimeout(() => {
            setActiveDestMap((prev) => ({ ...prev, [mDestId]: false }));
            activeTimers.delete(t);
          }, 900);
          activeTimers.add(t);
        };
      }
    }

    // Immediate gentle kickoff so viewport feels alive on arrival
    spawnChip(desktopStage, inputPaths[0].d, PACKET_KINDS[0]);
    spawnChip(desktopStage, inputPaths[3].d, PACKET_KINDS[1]);
    spawnChip(mobileStage, mobileInPaths[1].d, PACKET_KINDS[0]);
    launchOutputStreak();

    const packetTimer = window.setInterval(() => {
      const srcIdx = (packetIndex * 2 + (packetIndex % 3)) % inputPaths.length;
      const kind = PACKET_KINDS[packetIndex % PACKET_KINDS.length];
      packetIndex += 1;
      spawnChip(desktopStage, inputPaths[srcIdx].d, kind);
      spawnChip(
        mobileStage,
        mobileInPaths[packetIndex % mobileInPaths.length].d,
        kind,
      );
    }, 920);

    const streakTimer = window.setInterval(launchOutputStreak, 1150);

    return () => {
      window.clearInterval(packetTimer);
      window.clearInterval(streakTimer);
      for (const t of activeTimers) {
        window.clearTimeout(t);
      }
      if (desktopStage) {
        while (desktopStage.firstChild) {
          desktopStage.removeChild(desktopStage.firstChild);
        }
      }
      if (mobileStage) {
        while (mobileStage.firstChild) {
          mobileStage.removeChild(mobileStage.firstChild);
        }
      }
    };
  }, [isInView, reducedMotion, inputPaths, outputPaths, mobileInPaths]);

  const paused = !isInView || reducedMotion;

  return (
    <div
      ref={containerRef}
      data-paused={paused ? 'true' : 'false'}
      className="relative mx-auto w-full max-w-[1432px] select-none"
    >
      {/* Desktop & Tablet Pipeline Stage (exact 1432x480 scaled coordinate space) */}
      <div
        className="relative hidden overflow-hidden md:block"
        style={{ height: `${Math.round(DESKTOP_HEIGHT * scale)}px` }}
      >
        <div
          style={{
            width: `${DESKTOP_WIDTH}px`,
            height: `${DESKTOP_HEIGHT}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className="relative"
        >
          {/* SVG Layer: Glow, Curved Ash Lines, Convergence Streaks, Output Streaks */}
          <svg
            viewBox={`0 0 ${DESKTOP_WIDTH} ${DESKTOP_HEIGHT}`}
            width={DESKTOP_WIDTH}
            height={DESKTOP_HEIGHT}
            role="img"
            aria-label="Documents and facts flowing through HireLoop extract, verify, tailor, and autofill hub into verified career outputs"
            className="absolute inset-0 block"
          >
            <defs>
              <radialGradient id="hlHubMintGlow" cx="50%" cy="46%" r="52%">
                <stop offset="0%" stopColor="#a7fccd" stopOpacity="0.82" />
                <stop offset="62%" stopColor="#ecda98" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#a7fccd" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="hlGreenStreak" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#34c77b" stopOpacity="0" />
                <stop offset="55%" stopColor="#34c77b" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#1f8f5a" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="hlAlertStreak" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#e5484d" stopOpacity="0" />
                <stop offset="70%" stopColor="#e5484d" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#f5b324" stopOpacity="0.9" />
              </linearGradient>
              <filter id="hlSoftBlur" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="34" />
              </filter>
            </defs>

            {/* Breathing Mint-Green + Warm Gold Hub Glow */}
            <circle
              cx={HUB_X}
              cy={HUB_Y}
              r="165"
              fill="url(#hlHubMintGlow)"
              filter="url(#hlSoftBlur)"
              className="hl-hub-glow"
            />

            {/* Static Ash Input & Output Bezier Curves */}
            {inputPaths.map((p) => (
              <path
                key={p.id}
                d={p.d}
                fill="none"
                stroke="#cecac8"
                strokeWidth="1.1"
              />
            ))}

            {/* Subtle Red/Amber Convergence Streaks entering hub left */}
            {[1, 3, 5].map((idx, n) => (
              <path
                key={`alert-${idx}`}
                d={inputPaths[idx].d}
                fill="none"
                stroke="url(#hlAlertStreak)"
                strokeWidth="1.6"
                strokeDasharray="36 600"
                strokeDashoffset="-380"
                className="hl-red-flicker"
                style={{ animationDelay: `${n * 0.75}s` }}
              />
            ))}

            {outputPaths.map((p, idx) => (
              <g key={p.id}>
                <path
                  d={p.d}
                  fill="none"
                  stroke="#cecac8"
                  strokeWidth="1.1"
                />
                <path
                  ref={(node) => {
                    outPathRefs.current[idx] = node;
                  }}
                  d={p.d}
                  fill="none"
                  stroke="url(#hlGreenStreak)"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  style={{ opacity: reducedMotion ? 0.55 : 0 }}
                />
              </g>
            ))}
          </svg>

          {/* Animated offset-path Packet Chips Layer */}
          <div
            ref={desktopStageRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10"
          />

          {/* Reduced-motion Static Frame Sample Chips */}
          {reducedMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
              <div
                className="hl-packet-chip"
                style={{ transform: 'translate(382px, 118px)' }}
              >
                <PacketShape shape="shield" color="#7d8aa6" />
                <span>FACT</span>
              </div>
              <div
                className="hl-packet-chip"
                style={{ transform: 'translate(432px, 232px)' }}
              >
                <PacketShape shape="diamond" color="#f5b324" />
                <span>PDF</span>
              </div>
              <div
                className="hl-packet-chip"
                style={{ transform: 'translate(396px, 344px)' }}
              >
                <PacketShape shape="triangle" color="#e5484d" />
                <span>MATCH</span>
              </div>
            </div>
          )}

          {/* Left Column: 7 Staggered Source Pills */}
          {DESKTOP_SOURCES.map((src) => {
            const Icon = src.Icon;
            return (
              <div
                key={src.id}
                className="hl-pipe-pill absolute"
                style={{
                  left: `${48 + src.offsetX}px`,
                  top: `${src.y - 19}px`,
                  width: '190px',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-[#4e4d4d]" aria-hidden="true" />
                <span>{src.label}</span>
              </div>
            );
          })}

          {/* Center Hub: Rotated Rounded Diamond + 4 Corner Labels + Dotted Ring */}
          <div
            className="absolute z-20 flex items-center justify-center"
            style={{
              left: `${HUB_X - 104}px`,
              top: `${HUB_Y - 104}px`,
              width: '208px',
              height: '208px',
            }}
          >
            {/* Rotated Rounded Diamond Plate */}
            <div
              className="absolute h-[138px] w-[138px] rotate-45 rounded-[26px] border border-[#cecac8] bg-[#f6f3f1]/95"
              aria-hidden="true"
            >
              <div className="absolute inset-[7px] rounded-[20px] border border-[#cecac8]/70" />
            </div>

            {/* Center Rotating Dotted Ring */}
            <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full bg-[#f6f3f1]">
              <HireLoopMark
                size={40}
                dotCount={20}
                dotRadius={1.25}
                ringRadius={12}
                color="#242424"
                spinning={!reducedMotion}
                paused={paused}
              />
            </div>

            {/* Corner Stage Labels: EXTRACT (left), VERIFY (top), TAILOR (right), AUTOFILL (bottom) */}
            <span
              className={`absolute top-1/2 -left-4 z-10 -translate-y-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-1 font-mono text-[10px] tracking-[0.04em] uppercase transition-opacity duration-500 ${
                activePhase === 0 ? 'text-[#242424] opacity-100' : 'text-[#797776] opacity-75'
              }`}
            >
              EXTRACT
            </span>
            <span
              className={`absolute -top-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-1 font-mono text-[10px] tracking-[0.04em] uppercase transition-opacity duration-500 ${
                activePhase === 1 ? 'text-[#242424] opacity-100' : 'text-[#797776] opacity-75'
              }`}
            >
              VERIFY
            </span>
            <span
              className={`absolute top-1/2 -right-3 z-10 -translate-y-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-1 font-mono text-[10px] tracking-[0.04em] uppercase transition-opacity duration-500 ${
                activePhase === 2 ? 'text-[#242424] opacity-100' : 'text-[#797776] opacity-75'
              }`}
            >
              TAILOR
            </span>
            <span
              className={`absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2.5 py-1 font-mono text-[10px] tracking-[0.04em] uppercase transition-opacity duration-500 ${
                activePhase === 3 ? 'text-[#242424] opacity-100' : 'text-[#797776] opacity-75'
              }`}
            >
              AUTOFILL
            </span>

            {/* Delivered Signal Badge beside TAILOR exit */}
            <span
              aria-hidden="true"
              className="absolute top-[52px] -right-[78px] z-10 inline-flex items-center gap-1 rounded-full border border-[#34c77b]/60 bg-[#ffffff] px-2 py-1 font-mono text-[9.5px] tracking-[0.04em] text-[#1f7a4c] uppercase"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#34c77b]" />
              <span>{routeChip}</span>
            </span>
          </div>

          {/* Right Column: 5 Green-Tinted Destination Pills */}
          {DESKTOP_DESTS.map((dst) => {
            const Icon = dst.Icon;
            const isActive = Boolean(activeDestMap[dst.id]);
            return (
              <div
                key={dst.id}
                data-active={isActive ? 'true' : 'false'}
                className="hl-pipe-dest absolute"
                style={{
                  left: '1148px',
                  top: `${dst.y - 19}px`,
                  width: '248px',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{dst.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Mobile 3-to-3 Pipeline Flow (< 768px) */}
      <div className="relative mx-auto block w-full max-w-[360px] md:hidden">
        <div className="relative h-[440px] w-[360px] max-w-full overflow-hidden">
          <svg
            viewBox="0 0 360 440"
            className="absolute inset-0 h-full w-full"
            role="img"
            aria-label="Documents flowing through HireLoop hub into verified career outputs"
          >
            <defs>
              <radialGradient id="hlMobileHubGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#a7fccd" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#a7fccd" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle
              cx="180"
              cy="220"
              r="86"
              fill="url(#hlMobileHubGlow)"
              className="hl-hub-glow"
            />
            {mobileInPaths.map((p) => (
              <path
                key={p.id}
                d={p.d}
                fill="none"
                stroke="#cecac8"
                strokeWidth="1.1"
              />
            ))}
            {mobileOutPaths.map((p, idx) => (
              <g key={p.id}>
                <path d={p.d} fill="none" stroke="#cecac8" strokeWidth="1.1" />
                <path
                  ref={(node) => {
                    mobileOutRefs.current[idx] = node;
                  }}
                  d={p.d}
                  fill="none"
                  stroke="#34c77b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  style={{ opacity: reducedMotion ? 0.6 : 0 }}
                />
              </g>
            ))}
          </svg>

          <div
            ref={mobileStageRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          />

          {/* 3 Source Pills */}
          {MOBILE_SOURCES.map((src) => (
            <div
              key={src.id}
              className="hl-pipe-pill absolute -translate-x-1/2 -translate-y-1/2 px-3 py-2 text-[10px]"
              style={{ left: `${src.x}px`, top: `${src.y}px` }}
            >
              <span>{src.label}</span>
            </div>
          ))}

          {/* Center Compact Hub */}
          <div className="absolute top-[220px] left-[180px] flex h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2 items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute h-[84px] w-[84px] rotate-45 rounded-[18px] border border-[#cecac8] bg-[#f6f3f1]/95"
            />
            <div className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full bg-[#f6f3f1]">
              <HireLoopMark
                size={30}
                dotCount={16}
                dotRadius={1.2}
                ringRadius={10}
                spinning={!reducedMotion}
                paused={paused}
              />
            </div>
            <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[9px] text-[#242424] uppercase">
              VERIFY
            </span>
            <span className="absolute -bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#cecac8] bg-[#f6f3f1] px-2 py-0.5 font-mono text-[9px] text-[#242424] uppercase">
              AUTOFILL
            </span>
          </div>

          {/* 3 Destination Pills */}
          {MOBILE_DESTS.map((dst) => (
            <div
              key={dst.id}
              data-active={activeDestMap[dst.id] ? 'true' : 'false'}
              className="hl-pipe-dest absolute -translate-x-1/2 -translate-y-1/2 px-3 py-2 text-[10px]"
              style={{ left: `${dst.x}px`, top: `${dst.y}px` }}
            >
              <span>{dst.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
