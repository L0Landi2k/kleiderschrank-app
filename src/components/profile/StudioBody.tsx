import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, RadioRow, StatusLine, ToggleRow, Txt } from '@/components/ui';
import { formatPrice } from '@/domain/catalog';
import { needsStudio } from '@/services/studio';
import { cancelStudioQueue, enqueueStudio, useStudioQueue } from '@/services/studio/queue';
import { isBackendMode } from '@/services/backend/api';
import { isStudioConfigured, STUDIO_QUALITIES, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';
import { t } from '@/i18n';
import { confirmAction } from '@/components/wardrobe/confirm';
import { TextField } from '@/components/wardrobe/fields';

/** Shop-Fotos: im Prototyp mit eigenem Google-Schlüssel und Qualitätswahl, im Backend nur Automatik und Umwandeln. */
export function StudioBody() {
  const geminiKey = useSettings((s) => s.geminiKey);
  const quality = useSettings((s) => s.studioQuality);
  const auto = useSettings((s) => s.studioAuto);
  const garments = useWardrobe((s) => s.garments);
  const queue = useStudioQueue();
  const missing = garments.filter((g) => !g.studio);
  const outdated = garments.filter((g) => g.studio && needsStudio(g));
  const open = [...missing, ...outdated];
  const queueActive = !!queue.running || queue.pending.length > 0;
  const perImage = quality === 'best' ? 0.13 : quality === 'auto' ? 0.04 : 0.03;
  const [input, setInput] = useState('');
  const [visible, setVisible] = useState(false);
  const backend = isBackendMode();
  const configured = isStudioConfigured({ geminiKey });
  const dirty = input.trim().length > 0 && input.trim() !== geminiKey;

  const saveKey = async () => {
    await useSettings.getState().setGeminiKey(input);
    setInput('');
    setVisible(false);
  };

  return (
    <>
      {backend ? (
        <Txt variant="small" muted>
          {t('Macht aus deinen Fotos einheitliche Katalogbilder: gebügelt, wie auf einer unsichtbaren Puppe, im gleichen Stil.')}
        </Txt>
      ) : (
        <>
      <Txt variant="small" muted>
        {t('Macht aus deinen Fotos einheitliche Katalogbilder: gebügelt, wie auf einer unsichtbaren Puppe, im gleichen Stil. Dafür wird das Bild an Google Gemini geschickt. Schlüssel gibt es unter aistudio.google.com/apikey (Abrechnung muss aktiviert sein). Er wird nur auf diesem Gerät gespeichert.')}
      </Txt>
      <StatusLine
        ok={configured}
        text={configured ? t('Konfiguriert · Schlüssel endet auf …{suffix}', { suffix: geminiKey.slice(-4) }) : t('Nicht konfiguriert')}
        testID="gemini-status"
      />
      <TextField
        testID="gemini-key-input"
        accessibilityLabel={t('Google Gemini API-Schlüssel')}
        value={input}
        onChangeText={setInput}
        placeholder={configured ? t('Neuen Schlüssel eingeben') : t('Google-Schlüssel einfügen')}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => dirty && void saveKey()}
        right={
          <Pressable
            testID="gemini-key-visibility"
            accessibilityRole="button"
            accessibilityLabel={visible ? t('Schlüssel verbergen') : t('Schlüssel anzeigen')}
            hitSlop={10}
            onPress={() => setVisible((v) => !v)}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        }
      />
      <View style={styles.row}>
        <Button testID="gemini-key-save" label={t('Speichern')} small onPress={saveKey} disabled={!dirty} style={{ flex: 1 }} />
        {configured ? (
          <Button
            testID="gemini-key-remove"
            label={t('Entfernen')}
            small
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              if (await confirmAction(t('Schlüssel entfernen?'), t('Neue Shop-Fotos können danach nicht mehr erzeugt werden. Vorhandene bleiben.'), t('Entfernen'))) {
                await useSettings.getState().setGeminiKey('');
              }
            }}
          />
        ) : null}
      </View>
        </>
      )}
      {configured ? (
        <>
          <ToggleRow
            testID="studio-auto"
            label={t('Neue Teile automatisch umwandeln')}
            hint={t('Das Original bleibt erhalten und ist am Teil jederzeit wählbar.')}
            value={auto}
            onChange={(v) => void useSettings.getState().setStudioAuto(v)}
          />
          {queueActive ? (
            <View style={{ gap: spacing.xs }}>
              <Txt testID="studio-queue-status" variant="small">
                {t('Shop-Fotos werden erzeugt: noch {pending} · fertig {done}', {
                  pending: queue.pending.length + (queue.running ? 1 : 0),
                  done: queue.done,
                })}
                {queue.failed ? ` · ${t('fehlgeschlagen {failed}', { failed: queue.failed })}` : ''}
              </Txt>
              <Button testID="studio-queue-cancel" small variant="secondary" label={t('Anhalten')} onPress={cancelStudioQueue} />
            </View>
          ) : open.length ? (
            <Button
              testID="studio-convert-all"
              small
              icon="sparkles-outline"
              label={
                backend
                  ? outdated.length
                    ? t('{count} Teile in verbesserter Qualität erzeugen', { count: open.length })
                    : t('Alle {count} Teile umwandeln', { count: open.length })
                  : outdated.length
                    ? t('{count} Teile in verbesserter Qualität erzeugen (ca. {price})', {
                        count: open.length,
                        price: formatPrice(Math.max(0.01, open.length * perImage)),
                      })
                    : t('Alle {count} Teile umwandeln (ca. {price})', {
                        count: open.length,
                        price: formatPrice(Math.max(0.01, open.length * perImage)),
                      })
              }
              onPress={async () => {
                if (
                  await confirmAction(
                    t('Ganzen Schrank umwandeln?'),
                    backend
                      ? t('{count} Teile werden nacheinander umgewandelt. Das zählt zu den Shop-Fotos deines Abos.', { count: open.length })
                      : t('{count} Teile werden nacheinander an Google geschickt. Kosten ca. {price} von deinem Google-Guthaben.', {
                          count: open.length,
                          price: formatPrice(open.length * perImage),
                        }),
                    t('Umwandeln'),
                  )
                ) {
                  enqueueStudio(open.map((g) => g.id));
                }
              }}
            />
          ) : (
            <Txt variant="caption">{t('Alle Teile haben ein Shop-Foto.')}</Txt>
          )}
          {!queueActive && queue.lastError ? (
            <Txt variant="small" style={{ color: colors.dislike }}>
              {queue.lastError}
            </Txt>
          ) : null}
        </>
      ) : null}
      {backend ? null : (
      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <Txt variant="label" muted>
          {t('Qualität')}
        </Txt>
        {STUDIO_QUALITIES.map((q) => (
          <RadioRow
            key={q.id}
            testID={`studio-quality-${q.id}`}
            label={q.label}
            hint={q.hint}
            selected={q.id === quality}
            onPress={() => void useSettings.getState().setStudioQuality(q.id)}
          />
        ))}
      </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
});
