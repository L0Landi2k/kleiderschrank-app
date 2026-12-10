import { Share, StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import {
  byDay,
  byKind,
  byModel,
  formatUsd,
  PRICES_AS_OF,
  projections,
  sumUsage,
  unitCosts,
  USAGE_KIND_LABEL,
  usageCsv,
  type UnitCost,
} from '@/domain/costs';
import { t, tp } from '@/i18n';
import { useUsage } from '@/store/usage';
import { colors, spacing } from '@/theme';

import { confirmAction } from './confirm';

/** Wie viele Tage die Tagesliste höchstens zeigt. */
const MAX_DAYS = 7;

function Row({ label, hint, value, testID }: { label: string; hint?: string; value: string; testID?: string }) {
  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.rowText}>
        <Txt variant="small">{label}</Txt>
        {hint ? (
          <Txt variant="caption" muted>
            {hint}
          </Txt>
        ) : null}
      </View>
      <Txt variant="small" style={styles.value}>
        {value}
      </Txt>
    </View>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Txt variant="label" muted>
        {title}
      </Txt>
      {children}
    </View>
  );
}

const basis = (u: UnitCost) => (u.measured ? tp(u.samples, 'gemessen aus {count} Vorgang', 'gemessen aus {count} Vorgängen') : t('Richtwert, noch nicht gemessen'));

const dayLabel = (day: string) => {
  const [y, m, d] = day.split('-');
  return `${d}.${m}.${y}`;
};

/**
 * Interner Kosten-Überblick: was die KI-Aufrufe dieser Installation gekostet haben
 * und was typische Nutzung hochgerechnet kostet. Grundlage für die spätere Preisgestaltung.
 */
export function CostSection() {
  const events = useUsage((s) => s.events);
  const clear = useUsage((s) => s.clear);

  const total = sumUsage(events);
  const units = unitCosts(events);
  const days = byDay(events);

  const exportCsv = () => {
    void Share.share({ message: usageCsv(events), title: t('Kleiderschrank KI-Kosten') }).catch(() => undefined);
  };

  const reset = async () => {
    if (await confirmAction(t('Kosten-Protokoll leeren?'), t('Alle bisher gezählten KI-Aufrufe werden gelöscht.'), t('Leeren'))) clear();
  };

  return (
    <View style={styles.wrap} testID="cost-section">
      <Txt variant="small" muted>
        {t(
          'Interner Überblick: Die App zählt jeden KI-Aufruf auf diesem Gerät mit und schätzt die Kosten nach den Listenpreisen der Anbieter (US-Cent, Stand {date}). Outfit-Vorschläge berechnet die App selbst, sie kosten nichts.',
          { date: dayLabel(PRICES_AS_OF) },
        )}
      </Txt>

      <Row
        testID="cost-total"
        label={t('Bisher gesamt')}
        hint={`${tp(total.calls, '{count} Aufruf', '{count} Aufrufe')}, ${tp(total.images, '{count} Bild', '{count} Bilder')}`}
        value={formatUsd(total.costUsd)}
      />

      <Group title={t('Kosten je Vorgang')}>
        <Row testID="cost-unit-analysis" label={t('Teil erkennen')} hint={basis(units.analysis)} value={formatUsd(units.analysis.usd)} />
        <Row testID="cost-unit-shop" label={t('Shop-Foto je Teil')} hint={t('inkl. Prüfung und Wiederholung · {basis}', { basis: basis(units.shopPhoto) })} value={formatUsd(units.shopPhoto.usd)} />
        <Row testID="cost-unit-garment" label={t('Ein Teil komplett')} hint={t('erkennen und Shop-Foto')} value={formatUsd(units.garment.usd)} />
        <Row testID="cost-unit-tryon" label={t('Eine Anprobe-Vorschau')} hint={basis(units.tryOn)} value={formatUsd(units.tryOn.usd)} />
        <Row testID="cost-unit-avatar" label={t('Persönliches Modell (einmalig)')} hint={basis(units.avatar)} value={formatUsd(units.avatar.usd)} />
      </Group>

      <Group title={t('Hochrechnung')}>
        {projections(units).map((p) => (
          <Row key={p.id} testID={`cost-projection-${p.id}`} label={p.label} hint={p.measured ? t('aus gemessenen Werten') : t('mit Richtwerten')} value={t('ca. {amount}', { amount: formatUsd(p.usd) })} />
        ))}
      </Group>

      {events.length ? (
        <>
          <Group title={t('Bisher nach Art')}>
            {byKind(events).map(({ kind, sum }) => (
              <Row
                key={kind}
                testID={`cost-kind-${kind}`}
                label={USAGE_KIND_LABEL[kind]}
                hint={`${sum.calls} × · Ø ${formatUsd(sum.costUsd / sum.calls)}`}
                value={formatUsd(sum.costUsd)}
              />
            ))}
          </Group>

          <Group title={t('Bisher nach Modell')}>
            {byModel(events).map(({ model, sum }) => (
              <Row
                key={model}
                label={model}
                hint={sum.images ? `${sum.calls} × · ${tp(sum.images, '{count} Bild', '{count} Bilder')}` : t('{calls} × · {tokens} Tsd. Tokens', { calls: sum.calls, tokens: Math.round((sum.inputTokens + sum.outputTokens) / 1000) })}
                value={formatUsd(sum.costUsd)}
              />
            ))}
          </Group>

          <Group title={t('Nach Tag')}>
            {days.slice(0, MAX_DAYS).map(({ day, sum }) => (
              <Row key={day} label={dayLabel(day)} hint={tp(sum.calls, '{count} Aufruf', '{count} Aufrufe')} value={formatUsd(sum.costUsd)} />
            ))}
          </Group>

          <View style={styles.actions}>
            <Button testID="cost-export" variant="secondary" small icon="share-outline" label={t('Protokoll teilen')} onPress={exportCsv} />
            <Button testID="cost-clear" variant="danger" small icon="trash-outline" label={t('Leeren')} onPress={reset} />
          </View>
        </>
      ) : (
        <Txt variant="caption" muted testID="cost-empty">
          {t('Noch keine KI-Aufrufe gezählt. Sobald du ein Teil fotografierst, ein Shop-Foto erzeugst oder eine Anprobe startest, erscheinen hier echte Werte.')}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  group: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1, gap: 2 },
  value: { fontVariant: ['tabular-nums'], textAlign: 'right', fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
