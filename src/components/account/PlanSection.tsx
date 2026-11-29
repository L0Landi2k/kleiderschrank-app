import { StyleSheet, View } from 'react-native';

import { Badge, Button, Txt } from '@/components/ui';
import { PLAN_IDS, PLANS, QUOTA_LABEL, formatEur, planFeatures, yearlyPerMonth, yearlySavingPercent, type Plan, type QuotaStatus } from '@/domain/plans';
import { isBackendMode } from '@/services/backend/api';
import { useAccount } from '@/store/account';
import { colors, radius, spacing } from '@/theme';

/**
 * Abo-Übersicht im Profil: aktuelle Stufe mit Verbrauch und die drei Stufen
 * zum Vergleich. Der Kauf selbst kommt mit dem Store-Start (RevenueCat).
 */
export function PlanSection() {
  const status = useAccount((s) => s.status);
  const error = useAccount((s) => s.error);
  const backend = isBackendMode();
  const currentId = backend ? (status?.user.plan ?? 'free') : null;
  const shown: QuotaStatus[] = (status?.quotas ?? []).filter((q) => q.limit != null && (q.key === 'items' || q.key === 'tryOns' || q.key === 'shopPhotos'));

  return (
    <View style={{ gap: spacing.md }}>
      {backend ? (
        <>
          <Txt variant="title" testID="plan-current">
            Dein Abo: {PLANS[currentId ?? 'free'].label}
          </Txt>
          {shown.map((q) => (
            <QuotaBar key={q.key} quota={q} />
          ))}
          {status && shown.some((q) => !q.lifetime) ? (
            <Txt variant="caption">Anproben füllen sich am {new Date(status.resetAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })} wieder auf.</Txt>
          ) : null}
          {error ? (
            <Txt variant="small" style={{ color: colors.dislike }}>
              {error}
            </Txt>
          ) : null}
        </>
      ) : (
        <Txt variant="small" muted testID="plan-preview-note">
          Vorschau der geplanten Abo-Stufen. Solange die App mit eigenen Schlüsseln läuft, gibt es keine Limits.
        </Txt>
      )}
      {PLAN_IDS.map((id) => (
        <PlanCard key={id} plan={PLANS[id]} current={id === currentId} />
      ))}
      <Txt variant="caption">Wird ein Limit erreicht, geht nichts verloren: Alle Teile bleiben, nur neue kommen erst mit dem nächsten Abo dazu.</Txt>
    </View>
  );
}

function QuotaBar({ quota }: { quota: QuotaStatus }) {
  const limit = quota.limit ?? 1;
  const share = Math.min(1, quota.used / Math.max(1, limit));
  const full = quota.used >= limit;
  return (
    <View style={{ gap: spacing.xs }} testID={`quota-${quota.key}`} accessibilityLabel={`${QUOTA_LABEL[quota.key]}: ${quota.used} von ${limit}`}>
      <View style={styles.quotaRow}>
        <Txt variant="small">{QUOTA_LABEL[quota.key]}</Txt>
        <Txt variant="small" muted>
          {quota.used} von {limit}
          {quota.lifetime || quota.key === 'items' ? '' : ' im Monat'}
        </Txt>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${share * 100}%` }, full && { backgroundColor: colors.dislike }]} />
      </View>
    </View>
  );
}

function PlanCard({ plan, current }: { plan: Plan; current: boolean }) {
  const saving = yearlySavingPercent(plan);
  return (
    <View style={[styles.card, current && styles.cardCurrent]} testID={`plan-card-${plan.id}`}>
      <View style={styles.cardHead}>
        <Txt variant="headline">{plan.label}</Txt>
        {current ? <Badge label="Aktuell" /> : null}
      </View>
      <Txt variant="small" muted>
        {plan.tagline}
      </Txt>
      {plan.priceMonthEur == null ? (
        <Txt variant="title">0 €</Txt>
      ) : (
        <View>
          <Txt variant="title">{formatEur(plan.priceMonthEur)} im Monat</Txt>
          <Txt variant="small" muted>
            oder {formatEur(plan.priceYearEur ?? 0)} im Jahr ({yearlyPerMonth(plan)} im Monat{saving ? `, ${saving} % günstiger` : ''})
          </Txt>
        </View>
      )}
      <View style={{ gap: spacing.xxs }}>
        {planFeatures(plan).map((f) => (
          <Txt key={f} variant="small">
            · {f}
          </Txt>
        ))}
      </View>
      {plan.priceMonthEur != null && !current ? (
        <Button testID={`plan-buy-${plan.id}`} small variant="outline" label="Kauf folgt mit dem Store-Start" disabled />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  quotaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm, backgroundColor: colors.bg },
  cardCurrent: { borderColor: colors.accent },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
