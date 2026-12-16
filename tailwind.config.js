import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Light mode only. Dark mode is intentionally not configured.
  theme: {
    extend: {
      colors: {
        // Brand base & single disciplined accent
        navy: { DEFAULT: '#0F2D52', dark: '#0A2038', light: '#EAEFF5' },
        accent: { DEFAULT: '#0C5E7B', dark: '#094860', light: '#E7F1F5' },

        // Legacy accent alias (kept for non-pilot screens until rollout)
        blue: { ...colors.blue, DEFAULT: '#0C5E7B', dark: '#094860', light: '#E7F1F5' },

        // Semantic status colours (used strictly for real status)
        emerald: { ...colors.emerald, DEFAULT: '#0F7B55', light: '#ECFDF5' },
        amber: { ...colors.amber, DEFAULT: '#B4690E', light: '#FFFBEB' },
        emerald2: '#0F7B55',
        amber2: '#D97706',
        crimson: { DEFAULT: '#C4322B', light: '#FEF2F2' },

        // Surfaces & neutral ink ramp
        canvas: '#F6F5F1',
        surface: { DEFAULT: '#FFFFFF', subtle: '#EFECE5' },
        line: { DEFAULT: '#E4E2DC', strong: '#CBC8BF' },
        ink: { DEFAULT: '#111827', secondary: '#475569', muted: '#647082' },
        'border-focus': '#0C5E7B',
        card: '#FFFFFF',
        popover: '#FFFFFF',
      },
      maxWidth: {
        page: 'var(--container-max)',
      },
      spacing: {
        'token-1': 'var(--space-1)',
        'token-2': 'var(--space-2)',
        'token-3': 'var(--space-3)',
        'token-4': 'var(--space-4)',
        'token-5': 'var(--space-5)',
        'token-6': 'var(--space-6)',
        'token-8': 'var(--space-8)',
      },
      borderRadius: {
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
        hero: 'var(--radius-hero)',
        xl: '14px',
        '2xl': '18px',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        soft: 'var(--shadow-soft)',
        hero: 'var(--shadow-hero)',
        pop: 'var(--shadow-pop)',
      },
      fontFamily: {
        display: ['"Source Serif 4 Variable"', 'Georgia', 'ui-serif', 'serif'],
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
