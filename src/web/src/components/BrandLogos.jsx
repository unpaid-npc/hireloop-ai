export function BrandLogoMark({
  id,
  size = 20,
  monochrome = false,
  className = '',
}) {
  const monoColor = 'currentColor';

  switch (id) {
    case 'greenhouse': {
      const fill = monochrome ? monoColor : '#24a47f';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M12 21c-4.97 0-8.5-3.4-8.5-8.1 0-4.95 4.2-8.75 11.45-9.85.56-.08 1.05.36 1.02.93-.28 5.2-2.22 9.45-6.6 11.27 2.2-.22 4.35-1.18 6.13-2.92.42-.41 1.13-.12 1.12.47C16.58 17.55 15.1 21 12 21Z"
            fill={fill}
          />
          <path
            d="M7.6 15.2c1.9-2.2 4.3-4.1 7.2-5.4"
            stroke={monochrome ? '#141416' : '#f6f3f1'}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    }

    case 'workday': {
      const arc = monochrome ? monoColor : '#f58220';
      const wave = monochrome ? monoColor : '#005cb9';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M4.5 11.2a7.5 7.5 0 0 1 15 0"
            stroke={arc}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M4.5 13.8l2.5 5.4 2.5-4.3 2.5 4.3 2.5-4.3 2.5 4.3 2.5-5.4"
            stroke={wave}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'lever': {
      const fill = monochrome ? monoColor : '#3b4252';
      const accent = monochrome ? monoColor : '#6c7a96';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M6.5 4.5h3.6v11.6h8.4v3.4H6.5V4.5Z"
            fill={fill}
          />
          <circle cx="16.5" cy="7.5" r="2.6" fill={accent} />
        </svg>
      );
    }

    case 'ashby': {
      const primary = monochrome ? monoColor : '#5647c7';
      const secondary = monochrome ? monoColor : '#8e82e8';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M12 3.5 4.2 20h3.6l1.7-3.8h5l1.7 3.8h3.6L12 3.5Z"
            fill={primary}
          />
          <path
            d="M12 8.7 13.8 13h-3.6L12 8.7Z"
            fill={monochrome ? '#141416' : '#f6f3f1'}
          />
          <circle cx="12" cy="18.3" r="1.4" fill={secondary} />
        </svg>
      );
    }

    case 'linkedin': {
      const bg = monochrome ? monoColor : '#0a66c2';
      const fg = monochrome ? '#141416' : '#ffffff';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill={bg} />
          <circle cx="7.8" cy="8.1" r="1.45" fill={fg} />
          <rect x="6.5" y="10.7" width="2.6" height="7.5" rx="0.5" fill={fg} />
          <path
            d="M11.3 10.7h2.45v1.1c.5-.75 1.35-1.3 2.55-1.3 1.9 0 3.2 1.25 3.2 3.6v4.1h-2.6v-3.6c0-1.05-.48-1.7-1.4-1.7-.95 0-1.6.68-1.6 1.75v3.55h-2.6v-7.5Z"
            fill={fg}
          />
        </svg>
      );
    }

    case 'indeed': {
      const color = monochrome ? monoColor : '#2164f3';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M6.2 11.4C7.5 6.4 11.5 3.6 16.5 3.8c1.1.04 1.8.28 2.2.52-3.4.35-6.7 2.55-8.4 6.25"
            stroke={color}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="13.4" cy="8.8" r="2.05" fill={color} />
          <rect x="11.9" y="12.1" width="3" height="8.2" rx="1.5" fill={color} />
        </svg>
      );
    }

    case 'smartrecruiters': {
      const color = monochrome ? monoColor : '#128a56';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <rect x="3" y="3" width="18" height="18" rx="5.5" fill={color} />
          <path
            d="M15.4 8.7c-.8-.65-2-1-3.3-1-1.85 0-3.1.9-3.1 2.25 0 1.4 1.25 1.95 3.2 2.35 1.95.4 3.25 1.02 3.25 2.5 0 1.55-1.35 2.55-3.45 2.55-1.5 0-2.85-.45-3.8-1.25"
            stroke={monochrome ? '#141416' : '#ffffff'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    }

    case 'workable': {
      const color = monochrome ? monoColor : '#00756a';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M3.5 6.5 7.4 18h2.5L12 11.4 14.1 18h2.5l3.9-11.5h-2.8l-2.3 7.6-2.2-6.8h-2.4l-2.2 6.8-2.3-7.6H3.5Z"
            fill={color}
          />
        </svg>
      );
    }

    case 'bamboohr': {
      const leaf = monochrome ? monoColor : '#73c41d';
      const stem = monochrome ? monoColor : '#4c8e12';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M11.6 19.5V8.5"
            stroke={stem}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M11.6 10.2C11.6 6.2 14.8 4 18.8 4.4c-.3 4-2.8 6.4-7.2 5.8Z"
            fill={leaf}
          />
          <path
            d="M11.6 14.2C7.8 14.6 5.5 12.6 5.2 9.1c3.6-.3 6 1.7 6.4 5.1Z"
            fill={leaf}
          />
        </svg>
      );
    }

    case 'glassdoor': {
      const color = monochrome ? monoColor : '#0caa41';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M17.2 7.4H9.4v9.2h7.8v2.6H9.4A2.6 2.6 0 0 1 6.8 16.6V7.4a2.6 2.6 0 0 1 2.6-2.6h7.8v2.6Z"
            fill={color}
          />
          <path
            d="M17.2 11.4v5.2a2.6 2.6 0 0 1-2.6 2.6h-2.8v-2.6h2.8v-5.2h2.6Z"
            fill={color}
          />
        </svg>
      );
    }

    case 'enterprise': {
      const color = monochrome ? monoColor : '#242424';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <rect
            x="3.5"
            y="4.5"
            width="17"
            height="15"
            rx="3"
            stroke={color}
            strokeWidth="1.8"
          />
          <path d="M3.5 9.2h17" stroke={color} strokeWidth="1.6" />
          <circle cx="7" cy="6.9" r="0.9" fill={color} />
          <circle cx="9.8" cy="6.9" r="0.9" fill={color} />
          <path
            d="M7.5 13h9M7.5 16h5.5"
            stroke={color}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    }

    case 'academic': {
      const color = monochrome ? monoColor : '#2b59d1';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 ${className}`}
        >
          <path
            d="M12 4.5 3.5 9 12 13.5 20.5 9 12 4.5Z"
            stroke={color}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M6.8 11v4.6c0 1.4 2.4 2.8 5.2 2.8s5.2-1.4 5.2-2.8V11"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M20.5 9v5.2"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    }

    default:
      return null;
  }
}

export default BrandLogoMark;
