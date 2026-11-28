import { Platform, type TextStyle } from 'react-native';

/**
 * Design-Tokens. Bewusst reduziert und „shop-artig“ (viel Weiß, feine Linien,
 * Versalien mit Laufweite) – auf iOS und Android identisch.
 */
export const colors = {
  bg: '#FFFFFF',
  /** Hintergrund der Produktkacheln. */
  tile: '#F5F4F1',
  surface: '#FAFAF8',
  text: '#111111',
  textMuted: '#6E6E6E',
  textFaint: '#A3A3A3',
  border: '#E7E5E0',
  accent: '#111111',
  onAccent: '#FFFFFF',
  like: '#2E7D4F',
  dislike: '#B3261E',
  warningBg: '#FFF6E0',
  warningText: '#7A5200',
  overlay: 'rgba(17,17,17,0.45)',
  /** Heller Schleier über Bildern (z. B. während neu erzeugt wird). */
  overlayLight: 'rgba(255,255,255,0.55)',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { none: 0, sm: 2, md: 6, pill: 999 } as const;

const sans = Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif' });

export const type = {
  display: { fontFamily: sans, fontSize: 28, lineHeight: 34, fontWeight: '300', letterSpacing: 0.2, color: colors.text },
  title: { fontFamily: sans, fontSize: 20, lineHeight: 26, fontWeight: '400', color: colors.text },
  body: { fontFamily: sans, fontSize: 15, lineHeight: 21, fontWeight: '400', color: colors.text },
  small: { fontFamily: sans, fontSize: 13, lineHeight: 18, fontWeight: '400', color: colors.text },
  label: { fontFamily: sans, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.3, textTransform: 'uppercase', color: colors.text },
  caption: { fontFamily: sans, fontSize: 12, lineHeight: 16, fontWeight: '400', color: colors.textMuted },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof type;

/** Maximale Inhaltsbreite (Tablets, Web). */
export const MAX_CONTENT_WIDTH = 720;
/** Seitenverhältnis der Produktkacheln (Breite/Höhe), wie in Mode-Shops üblich. */
export const TILE_ASPECT = 3 / 4;
