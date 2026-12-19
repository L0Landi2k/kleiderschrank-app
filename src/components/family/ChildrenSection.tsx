import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useOpenPlans } from '@/components/account/FeatureGate';
import { Card, TextLink, Txt } from '@/components/ui';
import { ageLabel, childStock, growthCheck, pieceCount } from '@/domain/children';
import { FAMILY } from '@/domain/plans';
import { t, tp } from '@/i18n';
import { addDemoBaby, refreshFamily, useChildren, useFamilyInfo } from '@/services/family';
import { useFamilyStore } from '@/store/family';
import { colors, sizes, spacing } from '@/theme';

import { Initial, localToday } from './shared';

/**
 * Abschnitt „Kinder“ auf „Partner & Familie“. Mit passender Stufe: Liste der Kinder und Anlegen.
 * Ohne: eine ruhige Zeile, was es gibt (kein Banner, nirgends sonst in der App).
 */
export function ChildrenSection() {
  const info = useFamilyInfo();
  const children = useChildren();
  const doc = useFamilyStore((s) => s.doc);
  const openPlans = useOpenPlans();
  const today = localToday();

  useEffect(() => {
    void refreshFamily();
  }, []);

  if (!info) return null;
  const max = info.maxChildren;
  const canAdd = children.length < max;
  // Ohne Stufe und ohne Kinder: nur der Hinweis. Mit Kindern, aber ohne Stufe (Abo beendet): Liste bleibt lesbar.
  return (
    <View style={styles.block} testID="children-section">
      <Txt variant="label" style={styles.title}>
        {t('Kinder')}
      </Txt>
      {children.length || max > 0 ? (
        <Card style={styles.rows}>
          {children.map((c, i) => {
            const stock = childStock(doc, c.id);
            const check = growthCheck(c, stock, today);
            const hint = check.suggestSize ? t('Passt Größe {size} noch?', { size: c.size }) : check.upcoming ? t('Größe {size} steht bald an', { size: check.upcoming.size }) : check.outgrown.length ? t('Zu klein Gewordenes aussortieren') : null;
            return (
              <Pressable
                key={c.id}
                testID={`child-row-${i}`}
                accessibilityRole="button"
                accessibilityLabel={t('{name}, {age}, Größe {size}', { name: c.name, age: ageLabel(c.birth, today), size: c.size })}
                onPress={() => router.push({ pathname: '/household/child/[id]', params: { id: c.id } } as never)}
                style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { opacity: 0.6 }]}>
                <Initial name={c.name} small />
                <View style={{ flex: 1 }}>
                  <Txt variant="button" numberOfLines={1}>
                    {c.name}
                  </Txt>
                  <Txt variant="caption" numberOfLines={1}>
                    {t('{age} · Größe {size} · {teile}', { age: ageLabel(c.birth, today), size: c.size, teile: tp(pieceCount(stock), '1 Teil', '{count} Teile') })}
                  </Txt>
                  {hint ? (
                    <Txt variant="caption" style={{ color: colors.highlight }} numberOfLines={1}>
                      {hint}
                    </Txt>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
              </Pressable>
            );
          })}
          {canAdd ? (
            <Pressable
              testID="child-add"
              accessibilityRole="button"
              accessibilityLabel={t('Kind hinzufügen')}
              onPress={() => router.push('/household/child/edit' as never)}
              style={({ pressed }) => [styles.row, children.length > 0 && styles.divider, pressed && { opacity: 0.6 }]}>
              <View style={styles.addIcon}>
                <Ionicons name="add" size={20} color={colors.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt variant="button">{t('Kind hinzufügen')}</Txt>
                {children.length === 0 ? <Txt variant="caption">{t('Größen im Blick behalten, rechtzeitig wissen, was fehlt')}</Txt> : null}
              </View>
            </Pressable>
          ) : null}
        </Card>
      ) : null}
      {info.babyDemo && canAdd && !children.length ? (
        <View style={styles.teaser}>
          <TextLink
            testID="child-demo"
            label={t('Beispiel-Baby zum Ausprobieren anlegen')}
            onPress={() =>
              void addDemoBaby(t('Mia (Beispiel)'))
                .then((id) => router.push({ pathname: '/household/child/[id]', params: { id } } as never))
                .catch(() => undefined)
            }
          />
        </View>
      ) : null}
      {max === 0 ? (
        <Pressable testID="children-plans" accessibilityRole="button" accessibilityLabel={t('Kinderprofile gibt es mit Familie oder Premium. Abo ansehen')} onPress={() => openPlans()} style={({ pressed }) => [styles.teaser, pressed && { opacity: 0.6 }]}>
          <Txt variant="small" muted style={{ flex: 1 }}>
            {children.length ? t('Zum Bearbeiten braucht es Familie oder Premium. Eure Liste bleibt erhalten.') : t('Kinderprofile mit Größen, Mitwachsen und Packliste gibt es mit Familie oder Premium.')}
          </Txt>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : !canAdd && max < FAMILY.maxChildren ? (
        <Pressable testID="children-more" accessibilityRole="button" accessibilityLabel={t('Weiteres Kind hinzufügen. Abo ansehen')} onPress={() => openPlans()} style={({ pressed }) => [styles.teaser, pressed && { opacity: 0.6 }]}>
          <Txt variant="small" muted style={{ flex: 1 }}>
            {t('Ein weiteres Kind kannst du im Familien-Abo dazubuchen.')}
          </Txt>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  title: { marginLeft: spacing.xs },
  rows: { paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.listRowTall, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  addIcon: { width: sizes.iconCircle + spacing.sm, height: sizes.iconCircle + spacing.sm, alignItems: 'center', justifyContent: 'center' },
  teaser: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: sizes.icon, paddingHorizontal: spacing.xs },
});
