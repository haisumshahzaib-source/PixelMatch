/**
 * PixelMatch Design Tokens
 *
 * Single source of truth for all design values.
 * Used in: tailwind.config.ts, component style references, and
 * any imperative animation values (e.g., Framer Motion targets).
 *
 * Rules:
 * - No inline hex/px values in JSX/TSX.
 * - Import from this file when you need a token imperatively.
 * - Tailwind classes always use the semantic names defined in tailwind.config.ts.
 */

// ─── Colours ──────────────────────────────────────────────────────────────────

export const colors = {
  // Backgrounds
  bgBase:     '#0A0A0F',
  bgSurface:  '#161620',
  bgSurface2: '#1E1E2A',
  bgInput:    '#1A1A26',

  // Borders
  borderSubtle: 'rgba(255,255,255,0.09)',
  borderMedium: 'rgba(255,255,255,0.14)',

  // Accents — blue (auth / search context)
  accentBlue:      '#3B7EF6',
  accentBlueLight: '#5B95F8',
  accentBlueGlow:  'rgba(59,126,246,0.18)',

  // Accents — violet (profile / portfolio context)
  accentViolet:    '#7C3AED',
  accentVioletMid: '#8B5CF6',
  accentVioletGlow:'rgba(124,58,237,0.18)',

  // Status
  success: '#22C55E',
  warning: '#F59E0B',
  danger:  '#EF4444',

  // Text
  textPrimary:   '#F2F2F7',
  textSecondary: '#A1A1AA',
  textMuted:     '#71717A',

  // Misc
  starGold: '#FBBF24',
} as const;

// ─── Typography Scale ─────────────────────────────────────────────────────────

export const fontSize = {
  display: '28px',
  h1:      '24px',
  h2:      '20px',
  h3:      '17px',
  body:    '15px',
  bodySm:  '14px',
  caption: '12px',
  label:   '11px',
} as const;

// ─── Spacing ──────────────────────────────────────────────────────────────────

export const spacing = {
  screenX:  '16px',   // Horizontal screen padding
  screenXl: '20px',
  xs:  '4px',
  sm:  '8px',
  md:  '12px',
  base:'16px',
  lg:  '20px',
  xl:  '24px',
  '2xl':'32px',
  '3xl':'40px',
  '4xl':'48px',
} as const;

// ─── Border Radius ────────────────────────────────────────────────────────────

export const radius = {
  sm:   '8px',
  md:   '12px',
  lg:   '16px',
  xl:   '20px',
  full: '9999px',
} as const;

// ─── Shadows ─────────────────────────────────────────────────────────────────

export const shadows = {
  card:        '0 4px 24px rgba(0,0,0,0.4)',
  glowBlue:    '0 0 24px rgba(59,126,246,0.25)',
  glowViolet:  '0 0 24px rgba(124,58,237,0.25)',
  glowSuccess: '0 0 16px rgba(34,197,94,0.3)',
  btnBlue:     '0 4px 16px rgba(59,126,246,0.35)',
  btnViolet:   '0 4px 16px rgba(124,58,237,0.35)',
  fab:         '0 8px 24px rgba(124,58,237,0.45)',
} as const;

// ─── Transitions ─────────────────────────────────────────────────────────────

export const duration = {
  fast:   0.15,
  normal: 0.25,
  slow:   0.4,
} as const;

export const easing = {
  spring: [0.34, 1.56, 0.64, 1] as [number, number, number, number],
  smooth: [0.4, 0, 0.2, 1]      as [number, number, number, number],
  out:    [0, 0, 0.2, 1]        as [number, number, number, number],
} as const;

// ─── Layout ───────────────────────────────────────────────────────────────────

export const layout = {
  appMaxWidth:   '430px',   // Mobile app shell max-width
  bottomNavH:    '68px',    // Bottom nav bar height
} as const;

// ─── Gradient Presets ─────────────────────────────────────────────────────────

export const gradients = {
  btnBlue:   'linear-gradient(135deg, #3B7EF6 0%, #5B95F8 100%)',
  btnViolet: 'linear-gradient(135deg, #7C3AED 0%, #8B5CF6 100%)',
  heroText:  'linear-gradient(90deg, #F2F2F7 0%, #3B7EF6 100%)',
  blobBlue:  'radial-gradient(circle, rgba(59,126,246,0.35) 0%, transparent 70%)',
  blobViolet:'radial-gradient(circle, rgba(124,58,237,0.35) 0%, transparent 70%)',
} as const;
