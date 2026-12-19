import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, type IconName, Txt } from '@/components/ui';
import { CHILD_KIND_INFO, childKindLabel, childPackList, childStock, type ChildProfile, type PackRow } from '@/domain/children';
import type { Trip } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useChildren } from '@/services/family';
import { useFamilyStore } from '@/store/family';
import { colors, spacing } from '@/theme';

/** Regen gilt ab dieser Wahrscheinlichkeit als „einplanen“. */
const RAIN_FROM = 40;

const rowLabel = (r: PackRow) => t('{count} × {what}', { count: r.need, what: childKindLabel(r.kinds[0], r.need) });
const extraLabel = (child: ChildProfile, r: PackRow) => `${child.name}: ${rowLabel(r)}`;

/**
 * Familien-Koffer: je Kind, was für diese Reise in den Koffer gehört (Stückzahlen nach Dauer und Wetter am Ziel,
 * ohne KI). Mit einem Tipp wandert die Liste in die Packliste und lässt sich dort abhaken. Ohne Kinder unsichtbar.
 */
export function ChildPackCards({ trip, onAdd }: { trip: Trip; onAdd: (label: string) => void }) {
  const children = useChildren();
  const doc = useFamilyStore((s) => s.doc);
  const [added, setAdded] = useState<string[]>([]);
  if (!children.length || !trip.days.length) return null;
  const forecast = trip.days.map((d) => d.weather).filter((w) => !!w);
  const weather = {
    days: trip.days.length,
    minTemp: forecast.length ? Math.min(...forecast.map((w) => w.tempMin)) : null,
    maxTemp: forecast.length ? Math.max(...forecast.map((w) => w.tempMax)) : null,
    rain: forecast.some((w) => w.rainProbability >= RAIN_FROM),
  };
  return (
    <>
      {children.map((child, i) => {
        const rows = childPackList(child, childStock(doc, child.id), weather, trip.days[0].date);
        const prefix = `${child.name}: `;
        const done = added.includes(child.id) || trip.extras.some((e) => e.label.startsWith(prefix));
        const missing = rows.filter((r) => r.have < r.need);
        return (
          <Card key={child.id} style={styles.card} testID={`trip-child-${i}`}>
            <Txt variant="button">{t('Für {name} einpacken', { name: child.name })}</Txt>
            <Txt variant="caption">
              {weather.maxTemp != null
                ? tp(weather.days, 'Für einen Tag bei {min}° bis {max}°, Größe {size}', 'Für {count} Tage bei {min}° bis {max}°, Größe {size}', { min: Math.round(weather.minTemp ?? 0), max: Math.round(weather.maxTemp), size: child.size })
                : tp(weather.days, 'Für einen Tag nach Jahreszeit, Größe {size}', 'Für {count} Tage nach Jahreszeit, Größe {size}', { size: child.size })}
            </Txt>
            {done ? (
              <View style={styles.row}>
                <Ionicons name="checkmark-circle-outline" size={18} color={colors.like} />
                <Txt variant="small" style={{ flex: 1 }}>
                  {t('Steht in der Packliste unter „Außerdem“.')}
                </Txt>
              </View>
            ) : (
              <>
                <View style={styles.rows}>
                  {rows.map((r) => (
                    <View key={r.kinds.join()} style={styles.row}>
                      <Ionicons name={CHILD_KIND_INFO[r.kinds[0]].icon as IconName} size={16} color={colors.textMuted} />
                      <Txt variant="small" style={{ flex: 1 }}>
                        {rowLabel(r)}
                      </Txt>
                      {r.have < r.need ? (
                        <Txt variant="caption" style={{ color: colors.warningText }}>
                          {r.have ? t('{have} im Schrank', { have: r.have }) : t('fehlt im Schrank')}
                        </Txt>
                      ) : null}
                    </View>
                  ))}
                </View>
                {missing.length ? <Txt variant="caption">{t('Gezählt wird, was in Größe {size} eingetragen ist.', { size: child.size })}</Txt> : null}
                <Button
                  testID={`trip-child-add-${i}`}
                  small
                  variant="outline"
                  icon="add"
                  label={t('In die Packliste übernehmen')}
                  onPress={() => {
                    rows.forEach((r) => onAdd(extraLabel(child, r)));
                    setAdded((a) => [...a, child.id]);
                  }}
                />
              </>
            )}
          </Card>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, marginTop: spacing.lg },
  rows: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
