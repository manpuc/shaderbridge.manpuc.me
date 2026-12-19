import { useState, useEffect, type CSSProperties } from 'react';

const RAYS = [0, 1, 2, 3, 4, 5, 6, 7];

export default function ThemeToggle({ label }: { label: string }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    let savedTheme: 'light' | 'dark' | null = null;
    try {
      savedTheme = localStorage.getItem('theme') as 'light' | 'dark' | null;
    } catch { /* ignore */ }
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const currentTheme = savedTheme || systemTheme;
    setTheme(currentTheme);
    document.documentElement.setAttribute('data-theme', currentTheme);
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setAnimated(true);
    setTheme(newTheme);
    try {
      localStorage.setItem('theme', newTheme);
    } catch { /* ignore */ }
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const iconState = theme === 'light' ? 'moon' : 'sun';

  return (
    <>
      <button
        type="button"
        onClick={toggleTheme}
        className="icon-btn theme-toggle-btn"
        data-animated={animated ? 'true' : 'false'}
        aria-label={label}
      >
        <svg
          className="pb-svg"
          data-icon={iconState}
          viewBox="0 0 24 24"
          width={24}
          height={24}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path
            className="pb-moon"
            d="M 15.27 3.23 A 9.20 9.20 0 1 0 20.58 16.37 A 1.20 1.20 0 0 0 18.95 14.74 A 5.00 5.00 0 1 1 15.23 5.53 A 1.20 1.20 0 0 0 15.27 3.23 Z"
            fill="currentColor"
            stroke="none"
          />
          <circle className="pb-sun-core" cx="12" cy="12" r="5" fill="currentColor" stroke="none" />
          <g className="pb-rays">
            {RAYS.map((i) => (
              <g key={i} transform={`rotate(${i * 45} 12 12)`}>
                <g className="pb-ray" style={{ '--i': i } as CSSProperties}>
                  <line x1="12" y1="1.5" x2="12" y2="3.5" />
                </g>
              </g>
            ))}
          </g>
        </svg>
      </button>

      <style dangerouslySetInnerHTML={{
        __html: `
        .theme-toggle-btn {
          --spring: var(--spring-bounce);
        }
        .theme-toggle-btn[data-animated="false"] * {
          transition: none !important;
        }
        .theme-toggle-btn .pb-svg {
          display: block;
          transform-origin: center;
        }
        .theme-toggle-btn .pb-moon,
        .theme-toggle-btn .pb-sun-core,
        .theme-toggle-btn .pb-rays,
        .theme-toggle-btn .pb-ray {
          transform-box: view-box;
          transform-origin: 12px 12px;
        }

        /* Moon state (light theme -> show moon; sun exits first, moon enters after) */
        .theme-toggle-btn .pb-svg[data-icon="moon"] .pb-rays {
          transform: rotate(60deg);
          transition: transform 140ms ease-in;
        }
        .theme-toggle-btn .pb-svg[data-icon="moon"] .pb-ray {
          transform: scale(0);
          opacity: 0;
          transition:
            transform 100ms ease-in calc(var(--i) * 6ms),
            opacity 80ms ease-in calc(var(--i) * 6ms);
        }
        .theme-toggle-btn .pb-svg[data-icon="moon"] .pb-sun-core {
          transform: scale(0.45);
          opacity: 0;
          transition: transform 110ms ease-in 20ms, opacity 90ms ease-in 20ms;
        }
        .theme-toggle-btn .pb-svg[data-icon="moon"] .pb-moon {
          transform: scale(1) rotate(0deg);
          opacity: 1;
          transition: transform 280ms var(--spring) 130ms, opacity 120ms ease-out 130ms;
        }

        /* Sun state (dark theme -> show sun; moon exits first, sun enters after) */
        .theme-toggle-btn .pb-svg[data-icon="sun"] .pb-moon {
          transform: scale(0.45) rotate(35deg);
          opacity: 0;
          transition: transform 110ms ease-in, opacity 90ms ease-in;
        }
        .theme-toggle-btn .pb-svg[data-icon="sun"] .pb-sun-core {
          transform: scale(1);
          opacity: 1;
          transition: transform 240ms var(--spring) 105ms, opacity 110ms ease-out 105ms;
        }
        .theme-toggle-btn .pb-svg[data-icon="sun"] .pb-rays {
          transform: rotate(0deg);
          transition: transform 260ms var(--spring) 105ms;
        }
        .theme-toggle-btn .pb-svg[data-icon="sun"] .pb-ray {
          transform: scale(1);
          opacity: 1;
          transition:
            transform 190ms var(--spring) calc(125ms + var(--i) * 18ms),
            opacity 120ms ease-out calc(125ms + var(--i) * 18ms);
        }

        .theme-toggle-btn[data-animated="true"] .pb-svg[data-icon="moon"] {
          animation: pb-tilt-l 420ms var(--spring);
        }
        .theme-toggle-btn[data-animated="true"] .pb-svg[data-icon="sun"] {
          animation: pb-tilt-r 420ms var(--spring);
        }
        @keyframes pb-tilt-l {
          0% { transform: rotate(0deg); }
          40% { transform: rotate(-20deg); }
          100% { transform: rotate(0deg); }
        }
        @keyframes pb-tilt-r {
          0% { transform: rotate(0deg); }
          40% { transform: rotate(20deg); }
          100% { transform: rotate(0deg); }
        }

        @media (prefers-reduced-motion: reduce) {
          .theme-toggle-btn * {
            transition: none !important;
            animation: none !important;
          }
        }
      `}} />
    </>
  );
}
