import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { WardrobeScreen } from '@/components/wardrobe/WardrobeScreen';
import { missingForOutfits } from '@/domain/outfitEngine';
import { activeGarments } from '@/domain/rotation';
import { useWardrobe } from '@/store/wardrobe';

/** Nur einmal je App-Start: Wer schon Outfits bilden kann, landet direkt bei „Heute“. */
let startChecked = false;

export default function WardrobeRoute() {
  const router = useRouter();
  const hydrated = useWardrobe((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated || startChecked) return;
    startChecked = true;
    const garments = activeGarments(useWardrobe.getState().garments);
    if (garments.length && !missingForOutfits(garments)) router.navigate('/(tabs)/today' as never);
  }, [hydrated, router]);

  return <WardrobeScreen />;
}
