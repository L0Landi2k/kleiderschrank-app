import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Card, Chip, type IconName, Notice, TextLink, ToggleRow, Txt } from '@/components/ui';
import { Segmented } from '@/components/wardrobe/fields';
import { BABY_LIMITS, BABY_SOURCES, babyAdvice, type BabyLine, type BabySituation, type BabyTransport } from '@/domain/babyDress';
import { CHILD_KIND_INFO, childKindName, childSeason, type ChildItem, type ChildProfile } from '@/domain/children';
import { t } from '@/i18n';
import { colors, spacing } from '@/theme';

import { localToday, Stepper } from './shared';

const tog = (v: number) => v.toLocaleString(undefined, { minimumFractionDigits: 1 });

function lineText(l: BabyLine): string {
  const name = l.item ? childKindName(l.item.kind) : l.kinds.slice(0, 2).map(childKindName).join(` ${t('oder')} `);
  return l.tog != null ? t('{what} mit {tog} TOG', { what: name, tog: tog(l.tog) }) : name;
}

/**
 * „Was zieht {name} jetzt an?“ – feste Regeln aus dem Bestand des Babys, jede Empfehlung mit Grund und Prüfhinweis.
 * Erscheint nur im ersten Lebensjahr und nur, wenn der Baby-Modus auf dem Server freigegeben ist.
 */
export function BabyCard({ child, stock }: { child: ChildProfile; stock: ChildItem[] }) {
  const cold = childSeason(localToday()) === 'cold';
  const [situation, setSituation] = useState<BabySituation>('sleep');
  const [room, setRoom] = useState(18);
  const [outside, setOutside] = useState(cold ? 5 : 20);
  const [transport, setTransport] = useState<BabyTransport>('stroller');
  const [special, setSpecial] = useState(false);
  const sleep = situation === 'sleep';
  const advice = babyAdvice(child, stock, { situation, temp: sleep ? room : outside, transport, special });
  const range = sleep ? BABY_LIMITS.sleepRange : BABY_LIMITS.outsideRange;
  const transports: { value: BabyTransport; label: string }[] = [
    { value: 'stroller', label: t('Kinderwagen') },
    { value: 'carrier', label: t('Trage') },
    { value: 'carseat', label: t('Autositz') },
  ];

  return (
    <View style={styles.block} testID="baby-card">
      <Txt variant="label" style={styles.title}>
        {t('Was zieht {name} jetzt an?', { name: child.name })}
      </Txt>
      <Card style={styles.card}>
        <Segmented
          testIDPrefix="baby-situation"
          value={situation}
          onChange={setSituation}
          options={[
            { value: 'sleep', label: t('Schlafen') },
            { value: 'outside', label: t('Draußen') },
          ]}
        />
        <View style={styles.tempRow}>
          <View style={{ flex: 1 }}>
            <Txt variant="small">{sleep ? t('Temperatur im Zimmer') : t('Gefühlte Temperatur draußen')}</Txt>
            <Txt variant="caption">{sleep ? t('Am besten am Bett gemessen') : t('Steht in jeder Wetter-App')}</Txt>
          </View>
          <Stepper testID="baby-temp" label={t('Temperatur in Grad')} value={sleep ? room : outside} min={range[0]} max={range[1]} onChange={sleep ? setRoom : setOutside} />
          <Txt variant="button">°C</Txt>
        </View>
        {!sleep ? (
          <View style={styles.chips}>
            {transports.map((o) => (
              <Chip key={o.value} testID={`baby-transport-${o.value}`} label={o.label} selected={transport === o.value} onPress={() => setTransport(o.value)} />
            ))}
          </View>
        ) : null}

        {advice.blocked ? (
          <Notice tone="info" icon="medkit-outline" text={advice.reason} />
        ) : (
          <>
            {advice.warning ? <Notice tone="warning" icon="alert-circle-outline" text={advice.warning} /> : null}
            <View style={styles.lines} testID="baby-lines">
              {advice.lines.map((l, i) => (
                <View key={i} style={styles.line} testID={`baby-line-${i}`}>
                  <Ionicons name={CHILD_KIND_INFO[l.item?.kind ?? l.kinds[0]].icon as IconName} size={18} color={colors.text} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="small">{lineText(l)}</Txt>
                    {l.item ? null : (
                      <Txt variant="caption" style={{ color: colors.warningText }}>
                        {l.otherTog ? t('Im Schrank ist nur einer mit {tog} TOG', { tog: tog(l.otherTog) }) : l.otherTog === 0 ? t('Am Schlafsack im Schrank fehlt der TOG-Wert') : t('In Größe {size} nicht im Schrank', { size: child.size })}
                      </Txt>
                    )}
                  </View>
                  {l.item ? <Ionicons name="checkmark" size={16} color={colors.like} /> : null}
                </View>
              ))}
            </View>
            <Txt variant="caption" testID="baby-reason">
              {advice.reason}
            </Txt>
            {advice.notes.length ? (
              <View style={styles.notes}>
                {advice.notes.map((n) => (
                  <View key={n} style={styles.line}>
                    <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
                    <Txt variant="small" muted style={{ flex: 1 }}>
                      {n}
                    </Txt>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.check}>
              <Ionicons name="hand-left-outline" size={16} color={colors.highlight} />
              <Txt variant="small" style={{ flex: 1 }}>
                {advice.check}
              </Txt>
            </View>
          </>
        )}
        <ToggleRow testID="baby-special" label={t('Frühgeboren, Fieber oder krank?')} hint={t('Dann gibt die App keine Empfehlung')} value={special} onChange={setSpecial} />
        <Txt variant="caption">{t('Orientierung nach festen Regeln, kein medizinischer Rat. Im Zweifel entscheidet ihr, eure Hebamme oder eure Kinderärztin.')}</Txt>
        <TextLink testID="baby-source" label={t('Quelle: {source}', { source: 'kindergesundheit-info.de' })} onPress={() => void Linking.openURL(BABY_SOURCES[0].url)} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  title: { marginLeft: spacing.xs },
  card: { gap: spacing.md },
  tempRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  lines: { gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  notes: { gap: spacing.xs },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, backgroundColor: colors.highlightBg, borderRadius: spacing.sm, padding: spacing.md },
});
