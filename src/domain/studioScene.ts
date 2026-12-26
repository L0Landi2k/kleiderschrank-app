import type { Garment } from './types';

/**
 * Kulissen im Outfit-Studio (ohne React/Expo): feste Bilder in der App, das freigestellte Modell steht davor.
 * Hier liegt, wo im Bild jemand steht, und welche Kulisse „Passend“ wählt. Keine KI, keine Kosten.
 */

export const SCENE_IDS = ['morning', 'closet', 'evening', 'mirror', 'wall'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
/** Wahl im Studio: feste Kulisse oder nach Outfit und Uhrzeit. */
export type SceneChoice = SceneId | 'auto';

/** Start-Kulisse (Andreas, 26.12.2026). */
export const DEFAULT_SCENE: SceneId = 'morning';

export interface SceneSpec {
  /** Seitenverhältnis des Bilds (Breite/Höhe). */
  aspect: number;
  /** Punkt im Bild, auf dem die Füße stehen (normiert). */
  floor: readonly [number, number];
  /** Bildbreite im Verhältnis zur Körperhöhe (Maßstab des Raums). */
  width: number;
  /** Körperhöhe im Verhältnis zur üblichen (im Spiegel kleiner). */
  body: number;
  /** Mitte des Modells gegenüber der Bühnenmitte (Anteil der Körperhöhe). */
  shift: number;
  /** Deckkraft des Schattens unter den Füßen. */
  shadow: number;
  /** So stark wird die Figur abgedunkelt, damit ihr Licht zum Raum passt (0 = gar nicht). */
  shade?: number;
  /** Dunkler Raum: helle Schrift darüber. */
  dark?: boolean;
}

export const SCENES: Record<SceneId, SceneSpec> = {
  morning: { aspect: 1080 / 1920, floor: [0.4486, 0.7926], width: 0.988, body: 1, shift: 0, shadow: 0.34 },
  closet: { aspect: 1080 / 1920, floor: [0.5, 0.869], width: 0.874, body: 1, shift: 0, shadow: 0.36 },
  evening: { aspect: 1080 / 1920, floor: [0.5, 0.8586], width: 0.874, body: 1, shift: 0, shadow: 0.6, shade: 0.18, dark: true },
  mirror: { aspect: 1210 / 1920, floor: [0.5546, 0.8329], width: 1.059, body: 0.862, shift: 0.035, shadow: 0.28, shade: 0.1 },
  // Ruhige Wand ohne Bild (Verlauf).
  wall: { aspect: 9 / 16, floor: [0.5, 0.85], width: 0.9, body: 1, shift: 0, shadow: 0.3 },
};

export function isSceneChoice(value: unknown): value is SceneChoice {
  return value === 'auto' || SCENE_IDS.includes(value as SceneId);
}

/**
 * „Passend“: abends zu schicken Outfits das Abendlicht, sonst tagsüber zu Feinerem die Ankleide, alles Lässige im
 * Morgenlicht. Der Spiegel wird nie von selbst gewählt.
 */
export function autoScene(garments: readonly Pick<Garment, 'formality'>[], hour: number): { id: SceneId; reason: 'evening' | 'smart' | 'casual' } {
  const mean = garments.length ? garments.reduce((sum, g) => sum + g.formality, 0) / garments.length : 0;
  if (mean >= 3.5 && (hour >= 18 || hour < 4)) return { id: 'evening', reason: 'evening' };
  if (mean >= 3.5) return { id: 'closet', reason: 'smart' };
  return { id: 'morning', reason: 'casual' };
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface StageLayout {
  /** Basisbild (Modell samt durchsichtigem Rand). */
  model: Rect;
  /** Kulisse, füllt die ganze Bühne. */
  scene: Rect;
  /** Mitte der Füße. */
  feet: { x: number; y: number };
  /** Körperhöhe in Punkten. */
  body: number;
}

/**
 * Modell und Kulisse auf die Bühne setzen: Kopf knapp unter der Kopfzeile, Füße knapp über dem Blatt, der Raum im
 * selben Maßstab. Reicht das Bild nicht bis an die Ränder, wird es um den Standpunkt vergrößert.
 * `box` = Lage des Körpers im Basisbild (normiert), `aspect` = Breite/Höhe des Basisbilds.
 */
export function stageLayout(
  stage: { width: number; height: number; headroom: number; footroom: number },
  spec: SceneSpec,
  box: readonly [number, number, number, number],
  aspect: number,
): StageLayout {
  const share = Math.max(0.3, box[3] - box[1]);
  const room = Math.max(80, stage.height - stage.headroom - stage.footroom);
  // Auf schmalen Bühnen (geteilter Bildschirm) begrenzt die Breite: Körper samt Ärmeln muss hineinpassen.
  const wide = ((stage.width * 0.86) / Math.max(0.2, (box[2] - box[0]) * aspect)) * share;
  const body = Math.min(room, wide) * spec.body;
  const height = body / share;
  const width = height * aspect;
  const feet = { x: stage.width / 2 + spec.shift * body, y: stage.height - stage.footroom - (room - Math.min(room, wide)) / 2 - (spec.body < 1 ? body * 0.045 : 0) };
  const model = { left: feet.x - ((box[0] + box[2]) / 2) * width, top: feet.y - box[3] * height, width, height };

  const [fx, fy] = spec.floor;
  const w = body * spec.width;
  const h = w / spec.aspect;
  const zoom = Math.max(1, feet.x / (fx * w), (stage.width - feet.x) / ((1 - fx) * w), feet.y / (fy * h), (stage.height - feet.y) / ((1 - fy) * h));
  const scene = { left: feet.x - fx * w * zoom, top: feet.y - fy * h * zoom, width: w * zoom, height: h * zoom };
  return { model, scene, feet, body };
}
