import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import { Field, TextField } from '@/components/wardrobe/fields';
import { SHOP_VERDICT_LABEL, type ShopVerdict } from '@/domain/shopCheck';
import { t } from '@/i18n';
import type { ShopTryOn } from '@/services/shop/tryOn';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

/** Farbe und Symbol je Urteil: passt = grün, Ergänzung = camel, ungewohnt = neutral. */
const VERDICT_STYLE: Record<ShopVerdict, { bg: string; fg: string; icon: IconName }> = {
  match: { bg: colors.likeBg, fg: colors.like, icon: 'checkmark-circle' },
  addition: { bg: colors.highlightBg, fg: colors.highlight, icon: 'add-circle' },
  exotic: { bg: colors.surface, fg: colors.textMuted, icon: 'sparkles' },
};

export function VerdictBadge({ verdict, score, testID }: { verdict: ShopVerdict; score?: number; testID?: string }) {
  const s = VERDICT_STYLE[verdict];
  return (
    <View style={[styles.badge, { backgroundColor: s.bg }]} testID={testID}>
      <Ionicons name={s.icon} size={14} color={s.fg} />
      <Txt variant="small" style={{ color: s.fg, fontWeight: '600' }} numberOfLines={1}>
        {SHOP_VERDICT_LABEL[verdict]}
        {score ? ` · ${score}/10` : ''}
      </Txt>
    </View>
  );
}

/** Vorschaubild einer Shop-Anprobe: Anprobe, sonst freigestelltes Teil, sonst Screenshot. */
export function ShopThumb({ item, size = 72 }: { item: ShopTryOn; size?: number }) {
  const uri = item.tryOnUri ?? item.imageUri ?? item.screenshotUri;
  return (
    <View style={[styles.thumb, { width: size, height: size * (4 / 3) }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit={item.tryOnUri ? 'cover' : 'contain'} accessibilityLabel={item.product.name ?? t('Shop-Teil')} />
    </View>
  );
}

/** Körpergröße und übliche Konfektionsgröße (für den Größenhinweis). */
export function SizeFields({ testIDPrefix = 'shop-size' }: { testIDPrefix?: string }) {
  const heightCm = useWardrobe((s) => s.profile.heightCm);
  const usualSize = useWardrobe((s) => s.profile.usualSize);
  const [height, setHeight] = useState(heightCm ? String(heightCm) : '');
  const [size, setSize] = useState(usualSize ?? '');
  const saveHeight = (text: string) => {
    setHeight(text);
    const n = Math.round(Number(text.replace(',', '.')) * (text.includes(',') || text.includes('.') ? 100 : 1));
    useWardrobe.getState().setProfile({ heightCm: n >= 120 && n <= 220 ? n : undefined });
  };
  const saveSize = (text: string) => {
    setSize(text);
    useWardrobe.getState().setProfile({ usualSize: text.trim().toUpperCase() || undefined });
  };
  return (
    <View style={styles.sizeRow}>
      <Field label={t('Körpergröße (cm)')} style={{ flex: 1 }}>
        <TextField testID={`${testIDPrefix}-height`} accessibilityLabel={t('Körpergröße in Zentimetern')} value={height} onChangeText={saveHeight} keyboardType="numeric" placeholder={t('z. B. 172')} maxLength={5} />
      </Field>
      <Field label={t('Übliche Größe')} style={{ flex: 1 }}>
        <TextField testID={`${testIDPrefix}-usual`} accessibilityLabel={t('Übliche Konfektionsgröße')} value={size} onChangeText={saveSize} autoCapitalize="characters" placeholder={t('z. B. M oder 38')} maxLength={6} />
      </Field>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.pill },
  thumb: { borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.tile },
  sizeRow: { flexDirection: 'row', gap: spacing.md },
});
