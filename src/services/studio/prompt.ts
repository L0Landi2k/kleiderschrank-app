import type { Category } from '@/domain/types';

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
    case 'accessories':
      return {
        kind: sub ? `fashion accessory (${sub})` : 'fashion accessory',
        pose: 'Show it neatly shaped with natural volume in a straight front view, as on a retailer product page.',
      };
    case 'bottoms':
      return {
        kind: sub ? `garment (${sub})` : 'garment',
        pose:
          'Shape it with natural 3D volume as if worn by an invisible ghost mannequin (no mannequin, person or hanger visible), straight symmetrical front view, legs or skirt hanging straight down.',
      };
    default:
      return {
        kind: sub ? `garment (${sub})` : 'garment',
        pose:
          'Shape it with natural 3D volume as if worn by an invisible ghost mannequin (no mannequin, person or hanger visible), straight symmetrical front view, sleeves (if any) hanging naturally down at the sides.',
      };
  }
}

export function buildStudioPrompt(category: Category, subcategory: string): string {
  const { kind, pose } = itemPhrase(category, subcategory);
  return [
    `Turn this photo of a ${kind} into a professional e-commerce catalog product photo, like the packshots of a large fashion retailer.`,
    'It must remain exactly the same item: keep the exact colors, fabric and knit texture, pattern (same scale, spacing and orientation), prints, logos, labels, buttons, zippers, pockets, seams, cut-outs, neckline, sleeve length, hem length and every other design detail. Do not add, remove or redesign anything.',
    `Presentation: perfectly steamed and wrinkle-free. ${pose} Centered, the item fills about 85% of the image height with even margins on all sides. Plain seamless very light grey background (#F3F3F3), soft even diffused studio lighting, only a very faint soft shadow. No text, no props, no other objects.`,
  ].join('\n\n');
}
