import { useState, useEffect, type CSSProperties } from 'react';

const RAYS = [0, 1, 2, 3, 4, 5, 6, 7];

export default function ThemeToggle({ label }: { label: string }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    let savedTheme: 'light' | 'dark' | null = null;
    try {
      const raw = localStorage.getItem('theme');
      if (raw === 'light' || raw === 'dark') {
        savedTheme = raw;
      }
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
    <button
      type="button"
      onClick={toggleTheme}
      className="icon-btn theme-toggle-btn"
      data-animated={animated ? 'true' : 'false'}
      aria-label={label}
      aria-pressed={theme === 'dark'}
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
  );
}
