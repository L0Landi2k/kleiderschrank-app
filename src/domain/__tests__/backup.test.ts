import { describe, expect, it } from '@jest/globals';

import {
  applySnapshot,
  backupAgeLabel,
  backupQuotaBytes,
  buildSnapshot,
  checkSnapshot,
  collectUris,
  digestOf,
  FILE_REF,
  formatRecoveryCode,
  isUploadable,
  metaOf,
  referencedFiles,
  remoteName,
  uploadGuard,
  uploadPlan,
  type WardrobeData,
} from '../backup';
import { EMPTY_PREFS, type Garment, type Trip } from '../types';

const DOC = 'file:///data/user/0/app/files/wardrobe/';
const AVATAR = `${DOC}avatar_1.jpg`;

function garment(id: string, extra: Partial<Garment> = {}): Garment {
  return {
    id,
    createdAt: 1,
    imageUri: `${DOC}${id}.png`,
    aspect: 0.75,
    name: id,
    category: 'tops',
    subcategory: 'T-Shirt',
    colors: ['white'],
    occasions: ['casual'],
    seasons: ['summer'],
    styleTags: [],
    favorite: false,
    wearCount: 0,
    ...extra,
  } as Garment;
}

function wardrobe(): WardrobeData {
  return {
    garments: [
      garment('g_a', {
        originalUri: `${DOC}g_a_orig.jpg`,
        cutout: { uri: `${DOC}g_a.png`, aspect: 0.75 },
        studio: { uri: `${DOC}g_a_studio.png`, aspect: 0.75 },
        fitted: { base: AVATAR, uri: `${DOC}g_a_fit.png`, box: [0, 0, 1, 1], version: 3, source: `${DOC}g_a_src.png`, matte: `${DOC}g_a_matte.png` },
        fittedPending: true,
      }),
      // Eingebautes Studio-Modell: Schlüssel bleibt unverändert.
      garment('g_b', { fitted: { base: 'builtin:women', uri: `${DOC}g_b_fit.png`, box: [0, 0, 1, 1], version: 3 }, demo: true }),
    ],
    outfits: [{ id: 'o_1', garmentIds: ['g_a', 'g_b'], createdAt: 1 } as never],
    wearLog: [{ id: 'w_1', date: '2026-12-01', garmentIds: ['g_a'] }],
    feedback: [],
    prefs: EMPTY_PREFS,
    profile: { avatarUri: AVATAR, mannequinUri: AVATAR, avatarBackUri: `${DOC}avatar_1_back.jpg`, avatarBackOf: AVATAR, wardrobeType: 'women' },
    customOccasions: [],
    lastSuggested: { g_a: '2026-12-01' },
    planned: [],
    recapSeen: '2026-11',
  };
}

const trips = [{ id: 't_1', packed: ['g_a'] } as unknown as Trip];
const SIZES: Record<string, number> = {};
const nameOf = (uri: string) => (isUploadable(uri) ? remoteName(uri, (SIZES[uri] ??= uri.length * 10)) : null);

describe('Sicherungs-Stand', () => {
  it('ersetzt Bilder durch Verweise und lässt Übersprungenes weg', () => {
    const { snapshot, files } = buildSnapshot({ wardrobe: wardrobe(), trips, installId: 'i_1', savedAt: 5 }, nameOf);
    const a = snapshot.wardrobe.garments[0];
    expect(a.imageUri.startsWith(FILE_REF)).toBe(true);
    expect(a.originalUri).toBeUndefined();
    expect(a.fitted?.source).toBeUndefined();
    expect(a.fitted?.matte).toBeUndefined();
    expect(a.fittedPending).toBeUndefined();
    // Basisbild = persönliches Modell → gleicher Verweis wie avatarUri.
    expect(a.fitted?.base).toBe(snapshot.wardrobe.profile.avatarUri);
    expect(snapshot.wardrobe.profile.avatarBackOf).toBe(snapshot.wardrobe.profile.avatarUri);
    expect(snapshot.wardrobe.garments[1].fitted?.base).toBe('builtin:women');
    // Keine Geräte-Pfade im Stand.
    expect(JSON.stringify(snapshot)).not.toContain('file://');
    // Jede Datei einmal (imageUri = cutout, avatar = mannequin).
    const names = files.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(collectUris(wardrobe()).length);
    expect(referencedFiles(snapshot).sort()).toEqual([...new Set(names)].sort());
    expect(snapshot.counts).toEqual({ garments: 2, own: 1, outfits: 1, files: names.length });
    expect(metaOf(snapshot)).toMatchObject({ v: 1, installId: 'i_1', garments: 2, own: 1 });
  });

  it('enthält keine Geheimnisse oder Gerätezustände', () => {
    const { snapshot } = buildSnapshot({ wardrobe: wardrobe(), trips, installId: 'i_1', savedAt: 5 }, nameOf);
    const text = JSON.stringify(snapshot);
    for (const word of ['apiKey', 'token', 'geminiKey', 'usage', 'quota']) expect(text).not.toContain(word);
    expect(Object.keys(snapshot.wardrobe).sort()).toEqual(
      ['customOccasions', 'feedback', 'garments', 'lastSuggested', 'outfits', 'planned', 'prefs', 'profile', 'recapSeen', 'wearLog'].sort(),
    );
  });

  it('Hin und zurück: gleicher Schrank, Ebenen passen weiter zum Modell', () => {
    const original = wardrobe();
    const { snapshot } = buildSnapshot({ wardrobe: original, trips, installId: 'i_1', savedAt: 5 }, nameOf);
    const NEW = 'file:///var/mobile/Documents/wardrobe/';
    const back = applySnapshot(JSON.parse(JSON.stringify(snapshot)), (name) => NEW + name);
    const a = back.wardrobe.garments[0];
    expect(a.imageUri.startsWith(NEW)).toBe(true);
    expect(a.fitted?.base).toBe(back.wardrobe.profile.avatarUri);
    expect(back.wardrobe.profile.avatarBackOf).toBe(back.wardrobe.profile.avatarUri);
    expect(back.wardrobe.garments[1].fitted?.base).toBe('builtin:women');
    expect(back.trips).toEqual(trips);
    // Alles außer Bildpfaden und übersprungenen Feldern ist identisch.
    const strip = (w: WardrobeData) => JSON.parse(JSON.stringify(w, (k, v) => (typeof v === 'string' && (v.startsWith('file:') || v.startsWith(FILE_REF)) ? 'IMG' : v)));
    const expected = strip(original);
    delete expected.garments[0].originalUri;
    delete expected.garments[0].fitted.source;
    delete expected.garments[0].fitted.matte;
    delete expected.garments[0].fittedPending;
    expect(strip(back.wardrobe)).toEqual(expected);
  });

  it('erkennt Stände neuerer App-Versionen', () => {
    expect(checkSnapshot({ v: 1, appWardrobeVersion: 9, wardrobe: { garments: [] } })).toEqual({ ok: false, reason: 'newer-app' });
    expect(checkSnapshot({ nope: true })).toEqual({ ok: false, reason: 'invalid' });
    expect(checkSnapshot({ v: 1, appWardrobeVersion: 1, wardrobe: { garments: [] } }).ok).toBe(true);
  });
});

describe('Dateinamen', () => {
  it('Gerät: Name + Größe, nur erlaubte Zeichen', () => {
    expect(remoteName(`${DOC}g_a.png`, 1234)).toBe('g_a-1234.png');
    expect(remoteName(`${DOC}weird name%20(1).JPG`, 5)).toMatch(/^[\w.-]+-5\.jpg$/);
    // Wiederhergestellte Datei behält ihren Namen (kein erneutes Hochladen).
    expect(remoteName(`${DOC}g_a-1234.png`, 1234)).toBe('g_a-1234.png');
  });

  it('Web: Länge + Hash, Endung aus dem Bildtyp', () => {
    expect(remoteName('data:image/png;base64,AAAA', 26, 'ABCDEF0123456789abcdef0123456789')).toBe('d26-abcdef0123456789abcdef01.png');
    expect(remoteName('data:image/jpeg;base64,AA', 24, 'ff')).toBe('d24-ff.jpg');
  });

  it('sichert nur eigene Dateien', () => {
    expect(isUploadable(`${DOC}x.png`)).toBe(true);
    expect(isUploadable('data:image/png;base64,AA')).toBe(true);
    expect(isUploadable('https://shop.example/x.png')).toBe(false);
    expect(isUploadable('file:///bundle/assets/demo.png')).toBe(false);
    expect(isUploadable(undefined)).toBe(false);
  });
});

describe('Hochladen', () => {
  it('lädt nur Fehlendes hoch und findet Verwaistes', () => {
    expect(uploadPlan(['a', 'b', 'c'], ['b', 'x'])).toEqual({ upload: ['a', 'c'], orphans: ['x'] });
    expect(uploadPlan([], [])).toEqual({ upload: [], orphans: [] });
  });
});

describe('Schutzregeln', () => {
  const ctx = { installId: 'i_me', lastEtag: 'e1', cloudEtag: 'e1' };
  const cloud = (garments: number, installId = 'i_me', own = garments) => ({ garments, own, installId });

  it('ok ohne Sicherung oder mit leerer', () => {
    expect(uploadGuard({ garments: 0, own: 0 }, null, ctx)).toBe('ok');
    expect(uploadGuard({ garments: 3, own: 3 }, cloud(0), ctx)).toBe('ok');
  });
  it('restore-pending: nichts Eigenes hier, aber in der Cloud', () => {
    expect(uploadGuard({ garments: 30, own: 0 }, cloud(84), ctx)).toBe('restore-pending');
  });
  it('restore-pending: Konto gewechselt', () => {
    expect(uploadGuard({ garments: 50, own: 50 }, cloud(50), { ...ctx, accountChanged: true })).toBe('restore-pending');
  });
  it('foreign: anderes Gerät hat geschrieben', () => {
    expect(uploadGuard({ garments: 50, own: 50 }, cloud(50, 'i_other'), { ...ctx, cloudEtag: 'e2' })).toBe('foreign');
    // Frische Installation mit eigenen Teilen trifft auf fremde Sicherung.
    expect(uploadGuard({ garments: 5, own: 5 }, cloud(50, 'i_other'), { installId: 'i_me', cloudEtag: 'e2' })).toBe('foreign');
  });
  it('eigener Stand mit neuem ETag (z. B. Antwort verloren) ist kein Fremdstand', () => {
    expect(uploadGuard({ garments: 50, own: 50 }, cloud(50), { ...ctx, cloudEtag: 'e2' })).toBe('ok');
  });
  it('shrink: weniger als die Hälfte bei mindestens 10 Teilen', () => {
    expect(uploadGuard({ garments: 4, own: 4 }, cloud(10), ctx)).toBe('shrink');
    expect(uploadGuard({ garments: 5, own: 5 }, cloud(10), ctx)).toBe('ok');
    expect(uploadGuard({ garments: 1, own: 1 }, cloud(9), ctx)).toBe('ok');
  });
});

describe('Anzeige', () => {
  const now = new Date(2026, 11, 9, 12, 0).getTime();
  it('Alter der Sicherung', () => {
    expect(backupAgeLabel(null, now)).toBe('Noch nicht gesichert');
    expect(backupAgeLabel(now - 20_000, now)).toBe('Gesichert gerade eben');
    expect(backupAgeLabel(now - 5 * 60_000, now)).toBe('Gesichert vor 5 Min');
    expect(backupAgeLabel(now - 3 * 3600_000, now)).toBe('Gesichert vor 3 Std');
    expect(backupAgeLabel(new Date(2026, 11, 8, 20, 0).getTime(), now)).toBe('Gesichert gestern');
    expect(backupAgeLabel(new Date(2026, 11, 3, 9, 0).getTime(), now)).toBe('Gesichert am 3.\u00a0Dezember');
    expect(backupAgeLabel(new Date(2025, 11, 3, 9, 0).getTime(), now)).toBe('Gesichert am 3.\u00a0Dezember 2025');
  });
  it('Code-Eingabe wird formatiert', () => {
    expect(formatRecoveryCode('k7qf2m9xhc4t8rwa')).toBe('K7QF-2M9X-HC4T-8RWA');
    expect(formatRecoveryCode(' k7qf-2m9x ')).toBe('K7QF-2M9X');
    expect(formatRecoveryCode('K7QF-2M9X-HC4T-8RWA-EXTRA')).toBe('K7QF-2M9X-HC4T-8RWA');
  });
  it('Speicher je Stufe und Prüfsumme', () => {
    expect(backupQuotaBytes(25)).toBe(150 * 1024 * 1024);
    expect(digestOf('abc')).toBe(digestOf('abc'));
    expect(digestOf('abc')).not.toBe(digestOf('abd'));
  });
});
