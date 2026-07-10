// constants/theme.ts — Iconic design tokens (locked at mockup v2 sign-off)
// Every screen imports from here. No hex codes anywhere else in the app.

export const colors = {
  ink: '#161210',        // screen base, warm charcoal
  veil: '#221C18',       // card surface
  veil2: '#2C2520',      // raised surface
  line: 'rgba(213,196,182,0.15)',
  mist: '#A5988C',       // muted text
  text: '#F7F1EA',       // ivory
  vermilion: '#F0503E',
  red: '#D8261F',        // signal red — primary accent
  crimson: '#A8121B',
  glow: '#FFC9BC',
  amber: '#E8A13D',      // "coming together" tier
  greyTier: '#8A8F98',   // "work in progress" tier
} as const;

// halo / button gradient, light → deep
export const gradient = [colors.vermilion, colors.red, colors.crimson] as const;

export const fonts = {
  display: 'CormorantGaramond_600SemiBold', // scores & headings
  light: 'Outfit_300Light',                 // body
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',               // labels, tabs
  semibold: 'Outfit_600SemiBold',           // buttons
} as const;

export const radius = { card: 18, button: 16, pill: 999 } as const;

// ---- score tiers (server computes these too; this mirror is for display only) ----
export type Tier = 'wip' | 'coming_together' | 'serving' | 'iconic';

export function tierFromScore(score: number): Tier {
  if (score >= 9) return 'iconic';
  if (score >= 7) return 'serving';
  if (score >= 4) return 'coming_together';
  return 'wip';
}

export const tierMeta: Record<Tier, { label: string; color: string }> = {
  wip: { label: 'Work in progress', color: colors.greyTier },
  coming_together: { label: 'Coming together', color: colors.amber },
  serving: { label: 'Serving', color: colors.red },
  iconic: { label: 'Iconic', color: colors.vermilion },
};