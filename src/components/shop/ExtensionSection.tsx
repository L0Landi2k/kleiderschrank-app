import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, StatusLine, Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { createExtensionCode, fetchExtensionStatus, unpairExtensions } from '@/services/backend/api';
import { pullShopInbox, useShopInbox } from '@/services/shop/inbox';
import { colors, spacing } from '@/theme';

/**
 * Profil → Browser-Erweiterung: Code zum Koppeln anzeigen, gekoppelte Browser
 * entkoppeln, Eingang von Hand abholen.
 */
export function ExtensionSection() {
  const [code, setCode] = useState<{ code: string; expiresAt: number; pairedBefore: number } | null>(null);
  const [paired, setPaired] = useState<number | null>(null);
  const [busy, setBusy] = useState<'code' | 'unpair' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pulled, setPulled] = useState<number | null>(null);
  const pulling = useShopInbox((s) => s.busy);

  const refresh = () =>
    fetchExtensionStatus()
      .then((s) => {
        setPaired(s.paired);
        // Code wurde benutzt: ausblenden.
        setCode((c) => (c && s.paired > c.pairedBefore ? null : c));
      })
      .catch(() => setPaired(null));

  useEffect(() => {
    void refresh();
  }, []);

  // Solange ein Code angezeigt wird, nachsehen, ob die Erweiterung ihn schon benutzt hat.
  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      if (Date.now() > code.expiresAt) setCode(null);
      void refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [code]);

  const run = async (kind: 'code' | 'unpair', fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="small" muted>
        {t(
          'Mit der Chrome-Erweiterung schickst du Teile direkt aus H&M, Zara und anderen Shops an deine Anprobe: Rechtsklick aufs Produktbild, „An Kleiderschrank-Anprobe senden“. Passform-Angaben des Shops (Schnitt, „fällt klein aus“, Größe des Models) werden mitgelesen.',
        )}
      </Txt>
      {paired != null ? (
        <StatusLine
          ok={paired > 0}
          testID="extension-status"
          text={paired > 0 ? tp(paired, 'Ein Browser gekoppelt', '{count} Browser gekoppelt') : t('Noch kein Browser gekoppelt')}
        />
      ) : null}
      {code ? (
        <View style={{ gap: spacing.xxs }}>
          <Txt variant="title" selectable testID="extension-code">
            {code.code}
          </Txt>
          <Txt variant="caption">{t('Gib diesen Code in der Erweiterung ein (Symbol oben rechts in Chrome). Er gilt 10 Minuten.')}</Txt>
        </View>
      ) : null}
      <Button
        testID="extension-code-create"
        small
        variant="secondary"
        icon="link-outline"
        label={code ? t('Neuen Code anzeigen') : t('Code zum Koppeln anzeigen')}
        loading={busy === 'code'}
        onPress={() => void run('code', async () => setCode({ ...(await createExtensionCode()), pairedBefore: paired ?? 0 }))}
      />
      <Button
        testID="extension-pull"
        small
        variant="secondary"
        icon="download-outline"
        label={t('Gesendete Teile jetzt abholen')}
        loading={pulling}
        onPress={() => void pullShopInbox(true).then(setPulled)}
      />
      {pulled != null ? (
        <Txt variant="small" muted testID="extension-pulled">
          {pulled === 0
            ? t('Keine neuen Teile aus dem Shop.')
            : tp(pulled, '{count} Teil aus dem Shop zur Anprobe übernommen.', '{count} Teile aus dem Shop zur Anprobe übernommen.')}
        </Txt>
      ) : null}
      {paired ? (
        <Button
          testID="extension-unpair"
          small
          variant="danger"
          icon="unlink-outline"
          label={t('Alle Browser entkoppeln')}
          loading={busy === 'unpair'}
          onPress={() =>
            void run('unpair', async () => {
              await unpairExtensions();
              setCode(null);
              await refresh();
            })
          }
        />
      ) : null}
      {error ? (
        <Txt variant="small" style={{ color: colors.dislike }}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}
