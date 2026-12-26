import { describe, expect, it } from '@jest/globals';

import { autoScene, isSceneChoice, SCENE_IDS, SCENES, stageLayout } from '../studioScene';

const BOX = [0.29, 0.057, 0.71, 0.948] as const;
const ASPECT = 768 / 1376;

describe('Kulisse „Passend“', () => {
  const smart = [{ formality: 4 }, { formality: 4 }] as never;
  const casual = [{ formality: 1 }, { formality: 2 }] as never;

  it('richtet sich nach Look und Uhrzeit', () => {
    expect(autoScene(smart, 20).id).toBe('evening');
    expect(autoScene(smart, 11).id).toBe('closet');
    expect(autoScene(casual, 20).id).toBe('morning');
    expect(autoScene([], 20).id).toBe('morning');
  });

  it('wählt den Spiegel nie von selbst', () => {
    for (let hour = 0; hour < 24; hour++) for (const look of [smart, casual]) expect(autoScene(look, hour).id).not.toBe('mirror');
  });

  it('erkennt gespeicherte Werte', () => {
    expect(isSceneChoice('auto')).toBe(true);
    expect(isSceneChoice('strand')).toBe(false);
  });
});

describe('Aufteilung der Bühne', () => {
  const stages = [
    { width: 360, height: 330, headroom: 68, footroom: 54 },
    { width: 390, height: 540, headroom: 68, footroom: 54 },
    { width: 820, height: 780, headroom: 68, footroom: 54 },
    { width: 220, height: 700, headroom: 68, footroom: 54 },
  ];

  it.each(SCENE_IDS)('%s: Kulisse füllt jede Bühne, der Körper bleibt zwischen Kopfzeile und Blatt', (id) => {
    for (const stage of stages) {
      const { model, scene, feet, body } = stageLayout(stage, SCENES[id], BOX, ASPECT);
      expect(scene.left).toBeLessThanOrEqual(0.01);
      expect(scene.top).toBeLessThanOrEqual(0.01);
      expect(scene.left + scene.width).toBeGreaterThanOrEqual(stage.width - 0.01);
      expect(scene.top + scene.height).toBeGreaterThanOrEqual(stage.height - 0.01);
      expect(model.top + BOX[1] * model.height).toBeGreaterThanOrEqual(stage.headroom - 0.01);
      expect(feet.y).toBeLessThanOrEqual(stage.height - stage.footroom + 0.01);
      expect(model.left + BOX[0] * model.width).toBeGreaterThanOrEqual(0);
      expect(body).toBeCloseTo((BOX[3] - BOX[1]) * model.height, 3);
    }
  });
});
