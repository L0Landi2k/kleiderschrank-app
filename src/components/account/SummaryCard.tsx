import { StyleSheet, View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import type { WardrobeSummary } from '@/domain/summary';
import { useFeature } from '@/store/account';
import { t, tp, locale } from '@/i18n';
import { colors, spacing } from '@/theme';

import { useWardrobeSummary } from './usage';

const num = (n: number) => n.toLocaleString(locale());

/** Kennzahlen, die sich lohnen zu zeigen – Nullen fallen weg, höchstens drei. */
function figures(s: WardrobeSummary, showValue: boolean): { key: string; value: string; label: string }[] {
  const list = [
    showValue && s.value.high > 0 ? { key: 'value', value: t('{low}–{high} €', { low: num(s.value.low), high: num(s.value.high) }), label: t('Geschätzter Wert') } : null,
    s.outfitsWorn > 0 ? { key: 'worn', value: num(s.outfitsWorn), label: tp(s.outfitsWorn, 'Outfit getragen', 'Outfits getragen') } : null,
    s.streak > 0 ? { key: 'streak', value: tp(s.streak, '1 Tag', '{count} Tage', { count: num(s.streak) }), label: t('Serie') } : null,
    s.ratings > 0 ? { key: 'ratings', value: num(s.ratings), label: tp(s.ratings, 'Bewertung', 'Bewertungen') } : null,
    s.savedOutfits > 0 ? { key: 'saved', value: num(s.savedOutfits), label: tp(s.savedOutfits, 'Outfit gespeichert', 'Outfits gespeichert') } : null,
  ];
  return list.filter((f) => f != null).slice(0, 3);
}

/**
 * „Dein Schrank“: was die Nutzerin sich aufgebaut hat (Teile, Wert, Tagebuch, Serie).
 * Im Profil ohne Wert, weil dort direkt darunter der Schrankwert ausführlich steht.
 */
export function SummaryCard({ showValue = true, hideWhenEmpty, title = t('Dein Schrank') }: { showValue?: boolean; hideWhenEmpty?: boolean; title?: string }) {
  const s = useWardrobeSummary();
  // Der Wert gehört zum Abo: ohne ihn hier nichts verraten, was das Profil hinter „Plus“ zeigt.
  // (Hook vor dem frühen Rücksprung: sonst stürzt das Profil ab, sobald das erste Teil dazukommt.)
  const valueIncluded = useFeature('value');
  if (s.items === 0) {
    if (hideWhenEmpty) return null;
    return (
      <Card testID="summary-card">
        <Txt variant="label" style={styles.label}>
          {title}
        </Txt>
        <Txt variant="headline">{t('Hier wächst dein Schrank.')}</Txt>
        <Txt variant="small" muted testID="summary-empty">
          {t('Fotografiere dein erstes Teil. Hier siehst du dann, was du dir aufbaust: deine Teile, ihren Wert und was du wie oft trägst.')}
        </Txt>
      </Card>
    );
  }
  const since = s.since ? new Date(s.since).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) : null;
  const list = figures(s, showValue && valueIncluded);
  return (
    <Card testID="summary-card">
      <Txt variant="label" style={styles.label}>
        {title}
      </Txt>
      <View>
        <Txt variant="display" testID="summary-items">
          {tp(s.items, '1 Teil', '{count} Teile', { count: num(s.items) })}
        </Txt>
        {since ? <Txt variant="caption">{t('Dein Schrank in der App seit {since}', { since })}</Txt> : null}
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
          {t('Trag im Tagebuch ein, was du anhast. So siehst du hier bald, was du wie oft trägst.')}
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
