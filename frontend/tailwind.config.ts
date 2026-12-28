import type { Config } from 'tailwindcss';

/**
 * PixelMatch Tailwind Configuration
 *
 * All semantic colour/spacing/radius tokens are extended from the
 * design token file (src/styles/tokens.ts).  Raw Tailwind defaults
 * (bg-blue-500 etc.) are intentionally NOT used in components —
 * always use the semantic names defined here.
 */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      // ─── Colours ────────────────────────────────────────────────────────
      colors: {
        // Backgrounds
        'bg-base':      '#0A0A0F',
        'bg-surface':   '#161620',
        'bg-surface-2': '#1E1E2A',
        'bg-input':     '#1A1A26',

        // Accents — dual-theme system
        'accent-blue':         '#3B7EF6',
        'accent-blue-light':   '#5B95F8',
        'accent-blue-glow':    'rgba(59,126,246,0.18)',
        'accent-violet':       '#7C3AED',
        'accent-violet-mid':   '#8B5CF6',
        'accent-violet-glow':  'rgba(124,58,237,0.18)',

        // Semantic status
        success:  '#22C55E',
        warning:  '#F59E0B',
        danger:   '#EF4444',

        // Text
        'text-primary':   '#F2F2F7',
        'text-secondary': '#A1A1AA',
        'text-muted':     '#71717A',

        // Borders
        'border-subtle':  'rgba(255,255,255,0.09)',
        'border-medium':  'rgba(255,255,255,0.14)',

        // Misc
        'star-gold': '#FBBF24',
      },

      // ─── Typography ─────────────────────────────────────────────────────
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      fontSize: {
        'display': ['28px', { lineHeight: '1.2', fontWeight: '700' }],
        'h1':      ['24px', { lineHeight: '1.25', fontWeight: '700' }],
        'h2':      ['20px', { lineHeight: '1.3', fontWeight: '600' }],
        'h3':      ['17px', { lineHeight: '1.35', fontWeight: '600' }],
        'body':    ['15px', { lineHeight: '1.6', fontWeight: '400' }],
        'body-sm': ['14px', { lineHeight: '1.55', fontWeight: '400' }],
        'caption': ['12px', { lineHeight: '1.4', fontWeight: '500' }],
        'label':   ['11px', { lineHeight: '1.3', fontWeight: '600' }],
      },

      // ─── Spacing ────────────────────────────────────────────────────────
      spacing: {
        'screen-x': '16px',   // horizontal screen padding (mobile)
        'screen-xl': '20px',  // horizontal screen padding (wide)
      },

      // ─── Border Radius ──────────────────────────────────────────────────
      borderRadius: {
        'sm':   '8px',
        'md':   '12px',
        'lg':   '16px',
        'xl':   '20px',
        'full': '9999px',
      },

      // ─── Shadows & Glows ────────────────────────────────────────────────
      boxShadow: {
        'card':           '0 4px 24px rgba(0,0,0,0.4)',
        'glow-blue':      '0 0 24px rgba(59,126,246,0.25)',
        'glow-violet':    '0 0 24px rgba(124,58,237,0.25)',
        'glow-success':   '0 0 16px rgba(34,197,94,0.3)',
        'btn-blue':       '0 4px 16px rgba(59,126,246,0.35)',
        'btn-violet':     '0 4px 16px rgba(124,58,237,0.35)',
        'fab':            '0 8px 24px rgba(124,58,237,0.45)',
      },

      // ─── Max Width for App Shell ─────────────────────────────────────────
      maxWidth: {
        'app': '430px',
      },

      // ─── Animation ──────────────────────────────────────────────────────
      transitionTimingFunction: {
        'spring': 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
      keyframes: {
        'fade-up': {
          '0%':   { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '0.6' },
          '50%':      { opacity: '1' },
        },
        'blob-drift': {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%':      { transform: 'translate(20px, -20px) scale(1.05)' },
          '66%':      { transform: 'translate(-15px, 10px) scale(0.97)' },
        },
      },
      animation: {
        'fade-up':    'fade-up 0.4s ease-out forwards',
        'pulse-glow': 'pulse-glow 2.5s ease-in-out infinite',
        'blob-drift': 'blob-drift 8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
