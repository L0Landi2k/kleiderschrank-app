import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Design-Tokens. Ruhiger, hochwertiger Mode-Shop-Look: viel Weiß, warme
 * Neutraltöne, tiefes Schwarz als Akzent, Serifen-Schrift für Überschriften.
 * Auf iOS, Android und Web identisch – Screens nutzen ausschließlich diese Werte.
 */
export const colors = {
  bg: '#FFFFFF',
  /** Hintergrund gruppierter Screens (Profil, Einstellungen). */
  canvas: '#F6F5F2',
  /** Hintergrund der Produktkacheln. */
  tile: '#F3F2EE',
  /** Weiche Füllung: Suchfeld, Sekundär-Buttons, Chips. */
  surface: '#F4F3F0',
  /** Gedrückter Zustand weicher Flächen. */
  surfacePressed: '#E9E7E2',
  text: '#141414',
  textMuted: '#6B6A66',
  textFaint: '#A6A49F',
  border: '#E8E6E1',
  borderStrong: '#D3D0C9',
  accent: '#141414',
  onAccent: '#FFFFFF',
  /** Deaktivierter Primär-Button. */
  accentDisabled: '#CFCCC6',
  /** Dezentes Highlight (Match, Hinweise auf Neues): warmes Camel. */
  highlight: '#8A6A3F',
  highlightBg: '#F3EDE3',
  like: '#2F6B4A',
  likeBg: '#E9F2EC',
  dislike: '#B3261E',
  dislikeBg: '#FBEDEB',
  /** Herz („Gefällt mir“ unter Freunden) und offene Punkte dazu. */
  love: '#B4473F',
  loveBg: '#F8E6E2',
  warningBg: '#FBF4E6',
  warningText: '#7A5520',
  /** Hinterlegung des aktiven Reiters. */
  tabActive: '#EFEDE8',
  /** Inaktive Reiter (≥ 3:1 auf Weiß). */
  tabInactive: '#85837D',
  overlay: 'rgba(20,20,20,0.45)',
  /** Heller Schleier über Bildern (z. B. während neu erzeugt wird). */
  overlayLight: 'rgba(255,255,255,0.6)',
  /** Schleier über der Studio-Fläche (Kachelton, leicht transparent). */
  overlayTile: 'rgba(243,242,238,0.88)',
} as const;

/**
 * Eine gedeckte Farbe je Thema: `bg` Fläche, `ink` Schrift darauf, `mid` Symbolfläche und Balken.
 * Auf einem Bildschirm höchstens zwei farbige Flächen; Reiterleiste und Hauptknöpfe bleiben neutral.
 */
export const tones = {
  /** Schrank und Pflege: Salbei. */
  closet: { bg: '#E5E8DE', ink: '#4C5945', mid: '#7F8E74' },
  /** Heute und Serie: Creme. */
  today: { bg: '#F4EDDF', ink: '#6B5836', mid: '#AB9060' },
  /** Anprobieren, Shoppen, „Was dir fehlt“: warmes Grau. */
  tryOn: { bg: '#EAE6E5', ink: '#5A5151', mid: '#8F8484' },
  /** Planung und Reisen: Blaugrau. */
  plan: { bg: '#E1E6E9', ink: '#44545F', mid: '#7A8D99' },
  /** Stil und Anlässe: helles Terrakotta. */
  style: { bg: '#F1E2D7', ink: '#7C4D3A', mid: '#BA806A' },
} as const;

export type Tone = keyof typeof tones;

/** Flächen über Bildern (Studio-Bühne): fast deckend, damit Schrift vor jeder Kulisse lesbar bleibt. */
export const stage = {
  /** Abdunklung der Figur: kühl am Abend, warm im Spiegel. */
  shadeDark: '#0E1220',
  shadeWarm: '#4B4637',
  glass: 'rgba(255,255,255,0.86)',
  glassSoft: 'rgba(20,20,20,0.07)',
  /** Schatten unter den Füßen. */
  floorShadow: '#2A211B',
  /** Ruhige Wand ohne Bild: oben, unten, Boden. */
  wall: ['#F5F2ED', '#E6E1D9', '#D6CFC4'],
  /** Verlauf unter der Schrift auf dem Abschluss-Bild. */
  fade: ['rgba(16,14,13,0)', 'rgba(16,14,13,0.78)'],
  onDark: '#FFFFFF',
  onDarkMuted: '#E6E1DB',
  glassDark: 'rgba(255,255,255,0.2)',
} as const;

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { none: 0, xs: 4, sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

/** Standardhöhen für Touch-Ziele (≥ 44 pt) und wiederkehrende Elementgrößen. */
export const sizes = {
  control: 50,
  controlSmall: 40,
  icon: 44,
  tabBar: 60,
  /** Listenzeilen (Einstieg, Liste mit zwei Textzeilen). */
  listRow: 56,
  listRowTall: 64,
  /** Runde Fläche hinter einem Icon in Zeilen und Hinweis-Punkten. */
  iconCircle: 32,
  /** Quadratische Symbolfläche in Themenfarbe. */
  toneIcon: 36,
  /** Ring-Anzeige (Anteil, Fortschritt). */
  ring: 92,
  /** Buchstaben-/Auswahl-Kreis auf Kacheln (groß bzw. auf kleinen Vorschaubildern). */
  badge: 28,
  badgeSmall: 22,
  /** Großes Erfolgszeichen (Häkchen im Kreis). */
  mark: 56,
  /** Vorschaubild in Ergebniszeilen und größte Kachel in Vorschau-Reihen. */
  thumb: 96,
  previewTile: 140,
  /** Höhe von Fortschritts-/Ergebnisbalken. */
  bar: 8,
} as const;

/** Maße im Outfit-Studio: Blatt unter der Bühne, Plätze, Teile-Leiste, Knopfleiste am Rand. */
export const studioSizes = {
  sheetRadius: 28,
  /** So weit liegt das Blatt über der Bühne. */
  sheetOverlap: 30,
  slot: 56,
  slotRadius: 18,
  tile: { width: 68, height: 86 },
  tileCompact: { width: 58, height: 70 },
  rail: 62,
  header: 52,
  tuck: 104,
  scene: { width: 84, height: 104 },
} as const;

/** Icon-Größen (Ionicons). */
export const iconSize = { sm: 18, md: 22, lg: 28 } as const;

/** Rahmenstärken (Auswahlrahmen, Auswahlkreis). */
export const stroke = { thin: 1.5, thick: 2 } as const;

/** Deckkraft für Zustände (gedrückt, gesperrt). */
export const opacity = { pressed: 0.85, disabled: 0.4 } as const;

/** Schriftstärken außerhalb der Textvarianten (z. B. Hervorhebung in einer kleinen Zeile). */
export const fontWeight = { regular: '400', semibold: '600' } as const;

/** Laufweite für Codes zum Abtippen. */
export const tracking = { code: 3 } as const;

/** Schatten für schwebende Elemente (FAB, Banner, Menüs) – boxShadow läuft auf allen Plattformen. */
export const shadow = {
  sm: { boxShadow: '0px 1px 3px rgba(20,20,20,0.08)' },
  md: { boxShadow: '0px 6px 20px rgba(20,20,20,0.12)' },
  lg: { boxShadow: '0px 12px 32px rgba(20,20,20,0.18)' },
} satisfies Record<string, ViewStyle>;

const sans = Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif' });
const sansMedium = Platform.select({ android: 'sans-serif-medium', default: sans });

/** Name der Überschriften-Schrift (geladen in `src/app/_layout.tsx`). */
export const SERIF_FONT = 'DMSerifDisplay';
export const FONT_ASSETS = { [SERIF_FONT]: require('../../assets/fonts/DMSerifDisplay-Regular.ttf') };

export const type = {
  /** Screen-Titel. */
  display: { fontFamily: SERIF_FONT, fontSize: 32, lineHeight: 38, fontWeight: '400', letterSpacing: -0.2, color: colors.text },
  /** Große Zahlen und Titel in Rückblick und Poster (Bühne statt Liste). */
  displayLarge: { fontFamily: SERIF_FONT, fontSize: 42, lineHeight: 48, fontWeight: '400', letterSpacing: -0.4, color: colors.text },
  /** Große Überschrift in Inhalten (Detail, leere Zustände, Karten). */
  headline: { fontFamily: SERIF_FONT, fontSize: 24, lineHeight: 30, fontWeight: '400', color: colors.text },
  title: { fontFamily: sansMedium, fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.text },
  body: { fontFamily: sans, fontSize: 15, lineHeight: 22, fontWeight: '400', color: colors.text },
  /** Beschriftung von Buttons und Listenzeilen. */
  button: { fontFamily: sansMedium, fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0.1, color: colors.text },
  small: { fontFamily: sans, fontSize: 13, lineHeight: 18, fontWeight: '400', color: colors.text },
  label: { fontFamily: sansMedium, fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase', color: colors.text },
  caption: { fontFamily: sans, fontSize: 12, lineHeight: 16, fontWeight: '400', color: colors.textMuted },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof type;

/** Seitenrand aller Screens. */
export const GUTTER = spacing.lg;
/** Maximale Inhaltsbreite (Tablets, Web). */
export const MAX_CONTENT_WIDTH = 720;
/** Schmalere Lesespalte für Gespräche (Stil-Chat): Kopf, Verlauf und Eingabe stehen bündig darin. */
export const READING_WIDTH = 520;
/** Seitenverhältnis der Produktkacheln (Breite/Höhe), wie in Mode-Shops üblich. */
export const TILE_ASPECT = 3 / 4;
