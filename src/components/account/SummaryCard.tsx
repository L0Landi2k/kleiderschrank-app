import { StyleSheet, View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import type { WardrobeSummary } from '@/domain/summary';
import { colors, spacing } from '@/theme';

import { useWardrobeSummary } from './usage';

const num = (n: number) => n.toLocaleString('de-DE');

/** Kennzahlen, die sich lohnen zu zeigen – Nullen fallen weg, höchstens drei. */
function figures(s: WardrobeSummary, showValue: boolean): { key: string; value: string; label: string }[] {
  const list = [
    showValue && s.value.high > 0 ? { key: 'value', value: `${num(s.value.low)}–${num(s.value.high)} €`, label: 'Geschätzter Wert' } : null,
    s.outfitsWorn > 0 ? { key: 'worn', value: num(s.outfitsWorn), label: s.outfitsWorn === 1 ? 'Outfit getragen' : 'Outfits getragen' } : null,
    s.streak > 0 ? { key: 'streak', value: s.streak === 1 ? '1 Tag' : `${num(s.streak)} Tage`, label: 'Serie' } : null,
    s.ratings > 0 ? { key: 'ratings', value: num(s.ratings), label: s.ratings === 1 ? 'Bewertung' : 'Bewertungen' } : null,
    s.savedOutfits > 0 ? { key: 'saved', value: num(s.savedOutfits), label: s.savedOutfits === 1 ? 'Outfit gespeichert' : 'Outfits gespeichert' } : null,
  ];
  return list.filter((f) => f != null).slice(0, 3);
}

/**
 * „Dein Schrank“: was die Nutzerin sich aufgebaut hat (Teile, Wert, Tagebuch, Serie).
 * Im Profil ohne Wert, weil dort direkt darunter der Schrankwert ausführlich steht.
 */
export function SummaryCard({ showValue = true, hideWhenEmpty, title = 'Dein Schrank' }: { showValue?: boolean; hideWhenEmpty?: boolean; title?: string }) {
  const s = useWardrobeSummary();
  if (s.items === 0) {
    if (hideWhenEmpty) return null;
    return (
      <Card testID="summary-card">
        <Txt variant="label" style={styles.label}>
          {title}
        </Txt>
        <Txt variant="headline">Hier wächst dein Schrank.</Txt>
        <Txt variant="small" muted testID="summary-empty">
          Fotografiere dein erstes Teil. Hier siehst du dann, was du dir aufbaust: deine Teile, ihren Wert und was du wie oft trägst.
        </Txt>
      </Card>
    );
  }
  const since = s.since ? new Date(s.since).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : null;
  const list = figures(s, showValue);
  return (
    <Card testID="summary-card">
      <Txt variant="label" style={styles.label}>
        {title}
      </Txt>
      <View>
        <Txt variant="display" testID="summary-items">
          {s.items === 1 ? '1 Teil' : `${num(s.items)} Teile`}
        </Txt>
        {since ? <Txt variant="caption">Dein Schrank in der App seit {since}</Txt> : null}
      </View>
      {list.length ? (
        <View style={styles.figures}>
          {list.map((f, i) => (
            <View key={f.key} style={[styles.figure, i === 0 ? styles.figureFirst : styles.figureDivider]} testID={`summary-${f.key}`}>
              <Txt variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {f.value}
              </Txt>
              <Txt variant="caption" numberOfLines={2}>
                {f.label}
              </Txt>
            </View>
          ))}
        </View>
      ) : (
        <Txt variant="small" muted>
          Trag im Tagebuch ein, was du anhast. So siehst du hier bald, was du wie oft trägst.
        </Txt>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.highlight },
  figures: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.md },
  figure: { flex: 1, gap: spacing.xxs, paddingHorizontal: spacing.sm },
  figureFirst: { paddingLeft: 0 },
  figureDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
});
