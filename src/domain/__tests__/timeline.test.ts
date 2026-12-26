import { describe, expect, it } from '@jest/globals';

import { previewPair, timeline } from '../timeline';

const garments = [{ id: 'a' }, { id: 'b' }, { id: 'c', archivedAt: 1 }] as never[];
const today = '2026-12-12';

describe('Zeitleiste im Planer', () => {
  it('zeigt drei Tage zurück, heute und drei Tage voraus', () => {
    const days = timeline([], [], garments, today);
    expect(days.map((d) => d.date.slice(8))).toEqual(['09', '10', '11', '12', '13', '14', '15']);
    expect(days.map((d) => d.when)).toEqual(['past', 'past', 'past', 'today', 'future', 'future', 'future']);
    expect(days.every((d) => d.state === 'open')).toBe(true);
  });

  it('Getragenes geht vor Geplantem, vergangene und ungültige Pläne zählen nicht', () => {
    const plan = (date: string, garmentIds: string[]) => ({ id: date, date, garmentIds, createdAt: 0 });
    const days = timeline(
      [{ date: today, garmentIds: ['b'] }],
      [plan('2026-12-11', ['a']), plan(today, ['a']), plan('2026-12-13', ['a', 'b']), plan('2026-12-14', ['c'])] as never[],
      garments,
      today,
    );
    expect(days.map((d) => d.state)).toEqual(['open', 'open', 'open', 'worn', 'planned', 'open', 'open']);
    expect(days[3].garmentIds).toEqual(['b']);
  });

  it('wählt Hauptteil und Hose, beim Kleid die Schuhe', () => {
    const g = (category: string) => ({ category }) as never;
    expect(previewPair([g('shoes'), g('bottoms'), g('outerwear'), g('tops')]).map((x: { category: string }) => x.category)).toEqual(['tops', 'bottoms']);
    expect(previewPair([g('bags'), g('shoes'), g('dresses')]).map((x: { category: string }) => x.category)).toEqual(['dresses', 'shoes']);
    expect(previewPair([])).toEqual([]);
  });
});
