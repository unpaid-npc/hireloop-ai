export default function HireLoopMark({
  size = 24,
  dotCount = 16,
  dotRadius = 1.35,
  ringRadius = 10,
  color = '#242424',
  centerColor = '#2b59d1',
  showCenterDot = false,
  spinning = true,
  paused = false,
  className = '',
}) {
  const dots = [];
  for (let i = 0; i < dotCount; i += 1) {
    const angle = (i / dotCount) * Math.PI * 2 - Math.PI / 2;
    const cx = 16 + Math.cos(angle) * ringRadius;
    const cy = 16 + Math.sin(angle) * ringRadius;
    dots.push({ key: i, cx: Number(cx.toFixed(2)), cy: Number(cy.toFixed(2)) });
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      data-paused={paused ? 'true' : 'false'}
      className={className}
    >
      <g className={spinning ? 'hl-spin-24' : ''}>
        {dots.map((dot) => (
          <circle
            key={dot.key}
            cx={dot.cx}
            cy={dot.cy}
            r={dotRadius}
            fill={color}
          />
        ))}
      </g>
      {showCenterDot && <circle cx="16" cy="16" r="2.3" fill={centerColor} />}
    </svg>
  );
}
