import type { Category, GarmentColor, Pattern, WardrobeType } from '@/domain/types';

/** Anbieterunabhängiger Prompt für Shop-Fotos (Englisch liefert bei Bildmodellen die besten Ergebnisse). */

/** Was auf dem Foto zu sehen ist – steuert Pose und Ansicht im Prompt. */
function itemPhrase(category: Category, subcategory: string): { kind: string; pose: string } {
  const sub = subcategory.trim();
  switch (category) {
    case 'shoes':
      return {
        kind: sub ? `pair of shoes (${sub})` : 'pair of shoes',
        pose: 'Show the pair side by side in a clean three-quarter side view, as on a shoe retailer product page, shoes look new and clean.',
      };
    case 'bags':
      return {
        kind: sub ? `bag (${sub})` : 'bag',
        pose: 'Show the bag standing upright, neatly filled out with natural volume, in a straight front view with handles or strap arranged tidily, as on a retailer product page.',
      };
    case 'jewelry':
      return {
        kind: sub ? `piece of jewellery (${sub})` : 'piece of jewellery',
        pose: 'Show it laid out neatly and symmetrically in a straight top-down view, as on a jewellery retailer product page: necklaces and bracelets closed in a soft curve, earrings as a pair side by side, watches with the dial facing the camera. Crisp detail on metal, stones and links, true metal color (gold stays gold, silver stays silver).',
      };
    case 'accessories':
      return {
        kind: sub ? `fashion accessory (${sub})` : 'fashion accessory',
        pose: 'Show it neatly shaped with natural volume in a straight front view, as on a retailer product page.',
      };
    case 'bottoms':
      return {
        kind: sub ? `garment (${sub})` : 'garment',
        pose:
          'Shape it with natural 3D volume as if worn by an invisible ghost mannequin (no mannequin, person or hanger visible), straight symmetrical front view. Trousers: both legs straight and parallel with a crisp pressed look, waistband shown as an open rounded 3D opening with a glimpse of the inner back waistband, fly closed, full length visible. Skirts: hanging straight down with natural volume.',
      };
    default:
      return {
        kind: sub ? `garment (${sub})` : 'garment',
        pose:
          'Shape it with natural 3D volume as if worn by an invisible ghost mannequin (no mannequin, person or hanger visible), straight symmetrical front view, sleeves (if any) hanging naturally down at the sides. Shirts and blouses: fully buttoned, collar standing neatly, cuffs closed.',
      };
  }
}

export interface StudioFacts {
  colors?: Pick<GarmentColor, 'name' | 'hex'>[];
  pattern?: Pattern;
  material?: string;
}

const PATTERN_HINT: Record<Pattern, string> = {
  solid: 'solid, no pattern',
  striped: 'striped – every stripe must stay clearly visible with the same width, spacing, direction and color, even if the stripes are very fine or low-contrast',
  checked: 'checked/gingham – keep the exact check size and colors',
  floral: 'floral print – keep the exact motifs, scale and colors',
  dotted: 'dotted – keep dot size, spacing and colors',
  print: 'printed – keep the exact print, artwork and lettering',
  other: 'keep the exact surface pattern',
};

/** Bekannte Fakten (aus der Erkennung) machen Farbton und Muster verlässlicher. */
function factsBlock(facts: StudioFacts | undefined): string | null {
  if (!facts) return null;
  const lines: string[] = [];
  if (facts.colors?.length) lines.push(`Colors: ${facts.colors.map((c) => `${c.name} (${c.hex})`).join(', ')}.`);
  if (facts.pattern) lines.push(`Pattern: ${PATTERN_HINT[facts.pattern]}.`);
  if (facts.material?.trim()) lines.push(`Material: ${facts.material.trim()}.`);
  if (!lines.length) return null;
  return [
    'Known facts about this exact item (verified by the owner):',
    ...lines,
    'The source photo may have warm, dim or uneven home lighting: correct only exposure and white balance, never the hue or saturation of the fabric (a pink item stays pink, a light grey item stays light grey, a pastel stays pastel).',
  ].join('\n');
}

export function buildStudioPrompt(category: Category, subcategory: string, facts?: StudioFacts): string {
  const { kind, pose } = itemPhrase(category, subcategory);
  return [
    `Turn this photo of a ${kind} into a professional e-commerce catalog product photo, like the packshots of a large fashion retailer.`,
    'It must remain exactly the same item: keep the exact colors, fabric and knit texture, pattern (same scale, spacing and orientation), prints, logos, labels, buttons, zippers, pockets, seams, cut-outs, neckline, sleeve length, hem length and every other design detail. Do not add, remove or redesign anything.',
    factsBlock(facts),
    `Presentation: perfectly steamed and wrinkle-free. ${pose} Remove anything that is not part of the item itself: hangers, clips, price tags, stickers, background objects. Centered, the item fills about 85% of the image height with even margins on all sides. Plain seamless very light grey background (#F3F3F3), soft even diffused studio lighting, only a very faint soft shadow. No text, no props, no other objects.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const CATEGORY_WORD: Record<Category, string> = {
  tops: 'top',
  bottoms: 'bottoms',
  dresses: 'dress',
  outerwear: 'outerwear',
  shoes: 'pair of shoes',
  bags: 'bag',
  jewelry: 'piece of jewellery',
  accessories: 'accessory',
};

/**
 * Ein Teil aus einem Ausschnitt eines Gruppenfotos herauslösen (mehrere Teile liegen neben- und
 * übereinander). Ergebnis: nur dieses Teil, flach von oben wie im Foto, auf hellgrauem Grund –
 * danach läuft es wie ein Einzelfoto weiter (Erkennung, Freisteller, ggf. Shop-Foto).
 */
export function buildExtractPrompt(category: Category, label: string): string {
  const name = label.trim().replace(/["\n]/g, ' ').slice(0, 80);
  return [
    `This photo crop shows several clothing items lying next to and on top of each other. Isolate ONLY the ${CATEGORY_WORD[category]} described as "${name}" – the item in the centre of the crop.`,
    'Output it alone as a flat-lay product photo, same viewpoint and orientation as in the photo, on a plain seamless very light grey background (#F3F3F3) with soft even light. It must remain exactly the same item: keep its exact colors, print, fabric texture, buttons, logos, proportions and length.',
    'Where other items cover parts of it, continue it plausibly and consistently with the visible parts. Remove every other item, the bed, floor, hangers and shadows completely. Centered with even margins. No text, no props, no other objects.',
  ].join('\n\n');
}

/**
 * Grundregel der Anprobe (Andreas, 13.12.2026): Nur angezogene Teile zeigen, nichts erfinden (keine Schuhe,
 * kein Gürtel). Wo kein Teil getragen wird, bleibt die neutrale Basiskleidung – nie ein nackter Oberkörper.
 * Rechnet aus den Kategorien der Teile, welche Körperstellen frei bleiben (ohne KI, immer gleich).
 */
export function basewearRule(categories: readonly Category[], hasPerson: boolean): string {
  const has = (...c: Category[]) => categories.some((x) => c.includes(x));
  const basewear = hasPerson
    ? 'the plain fitted basewear the person wears in image 1 (if image 1 shows other clothes instead, a plain fitted light grey tank top and plain fitted light grey shorts)'
    : 'plain fitted light grey basewear (a simple opaque tank top and fitted shorts)';
  const lines = [
    `Underneath, the person always wears ${basewear}. The given items cover it only where they are worn; every body area that no item covers keeps this basewear exactly as it is. Where an item is worn, the basewear underneath is completely hidden (no basewear hem peeking out below shorts, a skirt or a top).`,
  ];
  if (!has('tops', 'dresses')) {
    lines.push(
      has('outerwear')
        ? 'There is no top in this outfit: under the open outer layer the basewear tank top stays on and fully covers the chest and stomach.'
        : 'There is no top in this outfit: the upper body keeps the basewear tank top, fully covering the chest and stomach. Never show a bare torso or bare chest.',
    );
  }
  if (!has('bottoms', 'dresses')) lines.push('There are no trousers, shorts or skirt in this outfit: the basewear shorts stay on, never bare underwear only.');
  lines.push(
    has('shoes')
      ? 'Shoes: exactly the given pair, nothing else on the feet.'
      : 'There are no shoes in this outfit: the person is barefoot. Do not add shoes, socks or slippers.',
  );
  lines.push(
    'Show ONLY the given items plus this basewear. Never invent or add anything else: no belt, no shoes, no socks, no bag, no jewellery, no watch, no hat, no glasses, no scarf, no extra layer, unless it is one of the given items.',
  );
  return lines.join(' ');
}

/** Prompt für die virtuelle Anprobe. `categories`: Kategorien der Teile in derselben Reihenfolge (für die Basiskleidung). */
export function buildTryOnPrompt(itemLabels: string[], hasPerson: boolean, wardrobeType?: WardrobeType, notes?: string, categories?: readonly Category[]): string {
  const items = itemLabels.map((l, i) => `image ${i + (hasPerson ? 2 : 1)}: ${l}`).join('; ');
  const model =
    wardrobeType === 'men' ? 'a natural-looking male model' : wardrobeType === 'women' ? 'a natural-looking female model' : 'a natural-looking model whose gender fits the clothes';
  return [
    `Virtual try-on. ${hasPerson ? 'Image 1 shows the person. ' : ''}The other images each show one clothing item of the outfit (${items}).`,
    hasPerson
      ? 'Create a photorealistic full-body fashion photo of exactly this person wearing exactly these items together. Keep the face, hairstyle, skin tone, body shape and proportions of the person identical.'
      : `Create a photorealistic full-body fashion photo of ${model} (average build, friendly neutral expression) wearing exactly these items together.`,
    'Keep every item exactly as shown: same color, pattern, fabric, cut, length, logos and details (including cut-outs, collars and buttons). The fit must look natural on this body, as if tailored.',
    'Fabric: opacity and surface of every item stay as in its product photo. Opaque fabric stays fully opaque, nothing worn underneath shines through; smooth fabric stays smooth, without an added weave, waffle or rib texture.',
    basewearRule(categories ?? categoriesFromLabels(itemLabels), hasPerson),
    ...(notes ? [notes] : []),
    `Composition: head to toe fully visible, standing upright in a relaxed natural pose, facing the camera, centered, the ${hasPerson ? 'person' : 'model'} fills about 90% of the image height. Plain seamless very light grey studio background (#F3F3F3), soft even studio lighting, like an online-shop lookbook photo. No text, no other people, no props.`,
  ].join('\n\n');
}

/** Ersatz, falls keine Kategorien übergeben werden: Bezeichnungen beginnen mit „top:“, „bottom:“ … (`garmentLabel`). */
function categoriesFromLabels(labels: readonly string[]): Category[] {
  const prefix: [string, Category][] = [
    ['top:', 'tops'],
    ['bottom:', 'bottoms'],
    ['dress:', 'dresses'],
    ['outer layer:', 'outerwear'],
    ['shoes:', 'shoes'],
  ];
  return labels.flatMap((l) => prefix.filter(([p]) => l.trim().toLowerCase().startsWith(p)).map(([, c]) => c));
}

/** Prompt für das persönliche Modell aus dem eigenen Foto. */
export function buildAvatarPrompt(): string {
  return [
    'Create a personal fitting-room avatar of exactly this person for a virtual try-on app.',
    'Keep the face, hairstyle, hair color, skin tone, body shape, height proportions and build absolutely identical to the photo; do not slim, idealize or otherwise change the body.',
    'Pose: standing upright, full body head to toe, facing the camera straight on, feet hip-width apart, arms hanging relaxed slightly away from the body so the waist is visible, neutral friendly expression.',
    'Clothing: plain fitted light grey seamless basewear: a simple opaque fitted tank top with a modest scoop neckline that fully covers the chest and stomach, and opaque fitted shorts ending at mid-thigh. Barefoot, no jewellery, no accessories.',
    'Plain seamless very light grey studio background (#F3F3F3), soft even studio lighting, sharp focus, the person fills about 92% of the image height and is centered. Photorealistic, no text.',
  ].join('\n\n');
}

/**
 * Rückansicht eines Studio-Modells: dieselbe Person, um 180° gedreht, gleiche Bildaufteilung.
 * `withPhoto`: Bild 2 ist ein echtes Foto der Person von hinten (Haare, Schultern, Statur von hinten);
 * ohne Foto erschließt die KI die Rückseite aus der Vorderansicht (ungenauer).
 */
export function buildAvatarBackPrompt(withPhoto = false): string {
  return [
    'Show exactly this person from behind, as the back view of the same fitting-room photo: the person has turned around 180 degrees and we now see their back.',
    ...(withPhoto
      ? [
          'Image 2 is a real photo of this same person taken from behind. Use it as the reference for how they truly look from the back: hair length, hairstyle and hair color at the back of the head, neck, shoulder width, back shape, waist, hips, legs and skin tone. Ignore the clothes, pose, camera angle, lighting and background of image 2; take only the person\'s real appearance from it.',
        ]
      : []),
    'Keep everything else identical to image 1: same person, same body shape and proportions, same height and position in the frame (head and feet at exactly the same height, centered the same way), same image size and framing, same plain light studio background, same soft even lighting.',
    'Same basewear as in image 1, now seen from behind (tank top and shorts fully on, covering the back and the seat). Arms hanging relaxed at the sides slightly away from the body, exactly mirroring the front pose; feet hip-width apart, heels visible, barefoot.',
    'No jewellery, no accessories, no text. Photorealistic, sharp focus.',
  ].join('\n\n');
}

/**
 * Teil ans Studio-Modell anpassen. Entscheidend: Das Bild bleibt sonst unverändert
 * (Pose, Bildausschnitt, Licht), damit die App das Teil pixelgenau herauslösen und mit
 * anderen Teilen kombinieren kann. Schuhe immer frontal am Fuß, egal wie sie fotografiert wurden.
 */
/** Ansicht des Studio-Modells und welche Seite des Teils das Foto zeigt. */
export interface FitView {
  /** Modell von vorn (Standard) oder von hinten. */
  view?: 'front' | 'back';
  /** Das Teilbild zeigt die Rückseite (eigenes Foto, z. B. Backprint). */
  itemBack?: boolean;
}

export function buildFitPrompt(category: Category, label: string, hint = label, { view = 'front', itemBack = false }: FitView = {}): string {
  const back = view === 'back';
  const how: Record<Category, string> = {
    tops: 'Worn naturally in its own cut (as described: slim stays close to the body, oversized stays roomy), untucked, hem lying naturally over the hips, sleeves at their full designed length. Shirts, blouses and polos with buttons are worn closed, buttoned up to just below the collar (top button open), unless the item is clearly an overshirt meant to be worn open.',
    bottoms: 'Worn at the natural waist in its own cut, full length as designed: long trousers reach down to the feet and break naturally there, shorts and cropped styles end where they are designed to.',
    dresses: 'Worn naturally and well fitted, full length as designed.',
    outerwear: back ? 'Worn over the basewear, sleeves on the arms, full length as designed.' : 'Worn open over the basewear, sleeves on the arms, full length as designed.',
    shoes: back
      ? 'Shoes on her feet as a pair, seen straight from behind from the same camera angle as the photo, heels facing the camera, regardless of the angle in image 2.'
      : 'Shoes on her feet as a pair, seen straight from the front from the same camera angle as the photo, toes pointing at the camera, regardless of the angle in image 2.',
    bags: bagHow(hint, back),
    jewelry: jewelryHow(hint),
    accessories: 'Worn or carried naturally where it belongs.',
  };
  if (!back) {
    return [
      `Edit image 1: the person now wears the ${label} shown in image 2. ${how[category]}`,
      'It must remain exactly the same item: keep the exact colors, fabric texture, pattern, prints, logos, buttons, zippers, seams, lengths and every design detail. Do not add any other clothing or accessories.',
      KEEP_REST,
    ].join('\n\n');
  }
  return [
    `Image 1 shows the person from behind. Edit image 1: the person now wears the ${label} shown in image 2, and we see it from behind. ${how[category]}`,
    itemBack
      ? 'Image 2 shows the BACK of this item, which is exactly the side we see now: reproduce the back print, artwork, lettering, logos, seams and every detail exactly, at the same size and position (a back print sits centered between the shoulder blades unless image 2 shows otherwise). Keep the exact colors and fabric texture.'
      : 'Image 2 shows the FRONT of this item. Show its back side as it would really look: same fabric, color, texture, cut and length; all-over patterns, stripes and checks continue around. Do not copy front prints, logos, buttons, zips, pockets or necklines onto the back; the back is plain unless the item clearly continues a design all around.',
    'Do not add any other clothing or accessories.',
    KEEP_REST,
  ].join('\n\n');
}

const KEEP_REST =
  'Change nothing else: identical pose, body, face, hair, framing, image size, lighting, shadows and background, pixel for pixel. Everything else the person wears stays exactly as in image 1: the basewear stays on wherever the new item does not cover it (never a bare torso). Apart from the item in image 2, add nothing (no shoes, belt, socks or accessories). Photorealistic, no text.';

/** Art der Tasche aus Art und Name (deutsch oder englisch). */
export type BagStyle = 'backpack' | 'crossbody' | 'shoulder' | 'clutch' | 'belt' | 'handheld';

export function bagStyle(text: string): BagStyle {
  if (/rucksack|backpack/i.test(text)) return 'backpack';
  if (/gürteltasche|bauchtasche|belt ?bag|bum ?bag|hip ?bag/i.test(text)) return 'belt';
  if (/umhänge|crossbody|cross-body|messenger|kamera|camera|saddle/i.test(text)) return 'crossbody';
  if (/clutch|abendtasche|pochette|envelope/i.test(text)) return 'clutch';
  if (/shopper|tote|schulter|shoulder|hobo|beutel|weekender|baguette/i.test(text)) return 'shoulder';
  return 'handheld';
}

/**
 * Tragen der Tasche: so, dass Arme und Hände möglichst bleiben, wo sie sind (deckungsgleiche Ebene).
 * Getragen wird links am Körper; von vorn ist das die rechte Bildseite, von hinten die linke.
 */
function bagHow(text: string, back = false): string {
  const keep = 'Her arms stay in the same position, hanging relaxed at her sides.';
  const side = back ? 'the left side of the image' : 'the right side of the image';
  switch (bagStyle(text)) {
    case 'backpack':
      return back
        ? `A backpack worn on both shoulders, fully visible on her back with both straps over the shoulders. ${keep}`
        : `A backpack worn on both shoulders: only the two shoulder straps are visible on the front of her shoulders and chest, the bag itself sits on her back. ${keep}`;
    case 'belt':
      return `Worn as a belt bag around the waist (or slung across the chest if it is clearly meant that way), close to the body. ${keep}`;
    case 'crossbody':
      return back
        ? `Worn crossbody: the strap runs diagonally across her back from her right shoulder to her left hip, adjusted to a snug length with no loose slack hanging down, the bag rests against her left hip (${side}). ${keep}`
        : `Worn crossbody: the strap runs diagonally across her chest from her right shoulder to her left hip, adjusted to a snug length with no loose slack hanging down, the bag rests flat against her left hip at the side of the image. ${keep}`;
    case 'clutch':
      return `A clutch held in her left hand (${side}) at her side, the hand relaxed with the fingers wrapped around the clutch. Arms otherwise unchanged.`;
    case 'shoulder':
      return `Carried on her left shoulder (${side}): the strap or handles over the shoulder, the bag hanging close to her side at hip height. ${keep}`;
    default:
      return `Held by its handle in her left hand (${side}), arm hanging relaxed at her side, the bag hanging naturally next to her thigh. Arms otherwise unchanged.`;
  }
}

/** Schmuck sitzt dort, wo er hingehört; Haare bleiben unverändert (Ohrringe sichtbar). */
function jewelryHow(text: string): string {
  const keep = 'Keep it true to size: real jewellery is small on a full-body photo, do not enlarge it.';
  if (/ohr|earring|creole|stecker/i.test(text)) return `Worn as a pair, one in each ear, both clearly visible; the hair stays exactly as is. ${keep}`;
  if (/uhr|watch/i.test(text)) return `Worn on her left wrist (the right side of the image), dial facing the camera. ${keep}`;
  if (/armband|armreif|armkette|bracelet|bangle/i.test(text)) return `Worn on her left wrist (the right side of the image). ${keep}`;
  if (/ring/i.test(text)) return `Worn on the ring finger of her left hand (the right side of the image), the hand relaxed at her side. ${keep}`;
  if (/brosche|brooch|anstecknadel|pin\b/i.test(text)) return `Pinned on the upper chest of her top, on the left side of her body. ${keep}`;
  if (/fußkette|fusskette|anklet/i.test(text)) return `Worn around her left ankle. ${keep}`;
  return `Worn around the neck, lying naturally on the collarbones and upper chest at the length it is designed for. ${keep}`;
}

/**
 * Maskenbild zum angepassten Teil: dasselbe Bild, alles außer dem Teil reines Grün.
 * Damit lässt sich das Teil auch dann sauber freistellen, wenn es dieselbe Farbe wie
 * Haut oder Basiskleidung hat. Verwendet wird nur die Form, die Farben kommen aus dem
 * angezogenen Bild.
 */
export function buildMattePrompt(category: Category, label: string, hint = label, view: 'front' | 'back' = 'front'): string {
  const what = `${MATTE_WHAT[category]} (${label})${view === 'back' ? ', seen from behind' : ''}`;
  // Getragene Tasche in der Hand: Die greifenden Finger gehören zur Ebene, sonst schwebt die Tasche.
  const held = category === 'bags' && (bagStyle(hint) === 'handheld' || bagStyle(hint) === 'clutch');
  const keep = held ? `${MATTE_SHORT[category]} and the fingers of the hand that hold it` : MATTE_SHORT[category];
  return [
    `This photo shows a person wearing ${what}. Create a segmentation matte of exactly this item.`,
    `Output the exact same image, same size and framing, where every pixel that belongs to the ${keep} keeps its exact original color, and every other pixel (skin, face, hair, underwear, basewear, any other clothing, background) is replaced by flat pure green #00FF00.`,
    category === 'jewelry'
      ? 'Keep every fine detail of the jewellery, including thin chains, clasps and links, even where they are only one or two pixels wide. Do not move, redraw, complete or restyle anything.'
      : 'Do not move, redraw, complete or restyle anything. Parts of the item hidden behind the body or arms stay green.',
  ].join('\n\n');
}

const MATTE_WHAT: Record<Category, string> = {
  tops: 'a top',
  bottoms: 'a bottom (trousers, shorts or skirt)',
  dresses: 'a dress',
  outerwear: 'an outer layer (jacket or coat)',
  shoes: 'a pair of shoes',
  bags: 'a bag',
  jewelry: 'a piece of jewellery',
  accessories: 'an accessory',
};

const MATTE_SHORT: Record<Category, string> = {
  tops: 'top',
  bottoms: 'bottom',
  dresses: 'dress',
  outerwear: 'jacket or coat',
  shoes: 'shoes (both)',
  bags: 'bag including its handles and straps',
  jewelry: 'jewellery (all pieces of it)',
  accessories: 'accessory',
};
