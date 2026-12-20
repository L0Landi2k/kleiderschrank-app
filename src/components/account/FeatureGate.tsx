import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, Header, IconButton, Screen, TextLink } from '@/components/ui';
import { featureLabel, STORE_TRIAL_DAYS, type PlanFeature } from '@/domain/plans';
import { tasterButton, tasterNote, type TasterKind } from '@/domain/tasters';
import { t } from '@/i18n';
import { useTrackSeen } from '@/services/metrics';
import { useFeature } from '@/store/account';
import { spacing } from '@/theme';

import { useTaster } from './useTaster';

type IconName = Parameters<typeof EmptyState>[0]['icon'];

/** Was die Funktion bringt – ein Satz, als Nutzen formuliert (steht auf der Sperrseite). */
function featurePitch(feature: PlanFeature): string {
  switch (feature) {
    case 'studio':
      return t('Zieh deine Teile am Modell an, wische durch Kombinationen und sieh dein Outfit fotorealistisch, bevor du vor dem Schrank stehst.');
    case 'trip':
      return t('Tuckly packt deinen Koffer aus deinem Schrank: passend zum Wetter am Ziel, mit Plan B für Regentage.');
    case 'weekPlan':
      return t('Plane die ganze Woche in einem Zug, abgestimmt auf Wetter und Termine.');
    case 'styleChat':
      return t('Frag deine Stylistin, was zu einem Teil passt oder was du zu einem Anlass trägst. Sie kennt deinen Schrank.');
    case 'shopTryOn':
      return t('Probiere Teile aus Online-Shops an, bevor du sie kaufst, und sieh, wozu sie in deinem Schrank passen.');
    case 'liveWeather':
      return t('Mit deinem Ort passen sich die Vorschläge an das Wetter von heute an: Regen, Kälte, Hitze.');
    case 'mailImport':
      return t('Leite Bestellbestätigungen weiter und neue Teile landen von selbst im Schrank.');
    default:
      return t('Das gehört zu Plus und Premium.');
  }
}

/** Abo-Seite öffnen; die Funktion wird mitgegeben, damit die Seite den Anlass kennt. */
export function useOpenPlans(): (feature?: PlanFeature) => void {
  const router = useRouter();
  return (feature) => router.push((feature ? `/plans?from=${feature}` : '/plans') as never);
}

/**
 * Inhalt der Sperre: Symbol, Nutzen, Angebot. Deine Teile und alles Kostenlose bleiben.
 * Mit `onTaster` steht die einmalige Kostprobe als erster Knopf da (kostet uns nichts, zeigt den Nutzen).
 */
export function FeatureLocked({ feature, icon = 'sparkles-outline', taster, onTaster }: { feature: PlanFeature; icon?: IconName; taster?: TasterKind; onTaster?: () => void }) {
  const router = useRouter();
  const openPlans = useOpenPlans();
  useTrackSeen('offer_seen', `gate_${feature}`);
  return (
    <View style={{ flex: 1, justifyContent: 'center' }} testID={`feature-locked-${feature}`}>
      <EmptyState
        icon={icon}
        title={t('{what} gibt es mit Plus', { what: featureLabel(feature) })}
        text={taster && onTaster ? `${featurePitch(feature)}\n\n${tasterNote(taster)}` : featurePitch(feature)}
        action={
          <View style={{ gap: spacing.sm, alignItems: 'center' }}>
            {taster && onTaster ? (
              <Button testID="feature-locked-taster" icon="gift-outline" label={tasterButton(taster)} onPress={onTaster} />
            ) : null}
            <Button
              testID="feature-locked-plans"
              icon="sparkles-outline"
              variant={taster && onTaster ? 'secondary' : undefined}
              label={t('{days} Tage gratis testen', { days: STORE_TRIAL_DAYS })}
              onPress={() => openPlans(feature)}
            />
            <TextLink testID="feature-locked-wardrobe" accessibilityLabel={t('Zum Kleiderschrank')} label={t('Zum Kleiderschrank')} onPress={() => router.navigate('/' as never)} />
          </View>
        }
      />
    </View>
  );
}

/**
 * Ganzer Bildschirm hinter einer Abo-Funktion. Ohne die Funktion steht statt des Inhalts die Sperre;
 * `back` für Seiten außerhalb der Reiter (Zurück-Pfeil oben links).
 */
export function FeatureGate({
  feature,
  title,
  icon,
  back,
  taster,
  newTrip,
  children,
}: {
  feature: PlanFeature;
  title: string;
  icon?: IconName;
  back?: boolean;
  /** Einmalige Kostprobe für die kostenlose Stufe (siehe `tasters.ts`). */
  taster?: TasterKind;
  /** Reise anlegen: mit der Kostprobe nur die erste. */
  newTrip?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const allowed = useFeature(feature);
  const tasting = useTaster(taster ?? 'trip');
  const tasterOpen = !!taster && tasting.state === 'active' && (!newTrip || tasting.allowsNewTrip);
  if (allowed || tasterOpen) return children;
  return (
    <Screen>
      <Header
        title={title}
        left={
          back ? (
            <IconButton
              testID="feature-gate-back"
              icon="chevron-back"
              size={26}
              label={t('Zurück')}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as never))}
            />
          ) : undefined
        }
      />
      <FeatureLocked feature={feature} icon={icon} taster={taster} onTaster={taster && tasting.state === 'available' ? tasting.start : undefined} />
    </Screen>
  );
}
