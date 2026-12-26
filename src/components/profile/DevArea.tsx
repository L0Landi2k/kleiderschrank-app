import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, RadioRow, StatusLine, Txt } from '@/components/ui';
import { describeAiError, getAiClient } from '@/services/ai/client';
import { isBackendMode } from '@/services/backend/api';
import { AI_MODELS, isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';
import { t, tp } from '@/i18n';
import { confirmAction } from '@/components/wardrobe/confirm';
import { CostSection } from '@/components/wardrobe/CostSection';
import { DiagnosticsSection } from '@/components/wardrobe/DiagnosticsSection';
import { TextField } from '@/components/wardrobe/fields';
import { useDemoLoader } from '@/components/wardrobe/useDemoLoader';

import { Section } from './parts';
import { StudioBody } from './StudioBody';

type TestState = { status: 'idle' } | { status: 'running' } | { status: 'ok'; text: string } | { status: 'error'; text: string };

/**
 * Entwickler-Bereich (Schlüssel, Kosten, Diagnose, Demo) in einer zugeklappten Gruppe. Kundinnen sehen ihn nicht.
 * Fehlt im Prototyp der KI-Schlüssel, ist sie offen – der Hinweis oben führt hierher.
 * Einmal automatisch geöffnet, bleibt sie offen (sonst klappt sie nach dem Speichern weg).
 */
function DevGroup({ autoOpen, children }: { autoOpen: boolean; children: ReactNode }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [wasAutoOpen, setWasAutoOpen] = useState(autoOpen);
  const unlocked = useSettings((s) => s.devTools);
  if (autoOpen && !wasAutoOpen) setWasAutoOpen(true);
  const open = chosen ?? (autoOpen || wasAutoOpen);
  return (
    <>
      <View style={styles.section}>
        <Pressable
          testID="tech-toggle"
          accessibilityRole="button"
          accessibilityLabel={open ? t('Entwicklung zuklappen') : t('Entwicklung aufklappen')}
          accessibilityState={{ expanded: open }}
          onPress={() => setChosen(!open)}
          style={({ pressed }) => [styles.techToggle, pressed && { backgroundColor: colors.surfacePressed }]}>
          <Ionicons name="construct-outline" size={20} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Txt variant="title">{t('Entwicklung')}</Txt>
            <Txt variant="caption">{t('Nur für Tests: Schlüssel, Kosten, Diagnose und Demo')}</Txt>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      {open ? children : null}
      {open && unlocked ? (
        <View style={styles.section}>
          <Button
            testID="dev-hide"
            small
            variant="ghost"
            icon="eye-off-outline"
            label={t('Entwicklung ausblenden')}
            onPress={() => void useSettings.getState().setDevTools(false)}
          />
        </View>
      ) : null}
    </>
  );
}

function AiSection() {
  const apiKey = useSettings((s) => s.apiKey);
  const model = useSettings((s) => s.model);
  const [input, setInput] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  const configured = isAiConfigured({ apiKey });
  const dirty = input.trim().length > 0 && input.trim() !== apiKey;

  const saveKey = async () => {
    setSaving(true);
    try {
      await useSettings.getState().setApiKey(input);
      setInput('');
      setVisible(false);
      setTest({ status: 'idle' });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTest({ status: 'running' });
    try {
      if (dirty) await useSettings.getState().setApiKey(input).then(() => setInput(''));
      const client = await getAiClient('garment-analysis');
      await client.messages.create({
        model: useSettings.getState().model,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Antworte nur mit: OK' }],
      });
      setTest({ status: 'ok', text: t('Verbindung erfolgreich. Die automatische Erkennung ist bereit.') });
    } catch (e) {
      setTest({ status: 'error', text: describeAiError(e) });
    }
  };

  return (
    <Section title={t('KI-Zugang')}>
      <Txt variant="small" muted>
        {t('Die Foto-Erkennung (Art, Farben, Passform, Marke) nutzt Claude von Anthropic. Dein API-Schlüssel wird nur auf diesem Gerät gespeichert.')}
      </Txt>

      <>
          <StatusLine
            ok={configured}
            text={configured ? t('Konfiguriert · Schlüssel endet auf …{suffix}', { suffix: apiKey.slice(-4) }) : t('Nicht konfiguriert')}
            testID="api-status"
          />
          <TextField
            testID="api-key-input"
            accessibilityLabel={t('Anthropic API-Schlüssel')}
            value={input}
            onChangeText={setInput}
            placeholder={configured ? t('Neuen Schlüssel eingeben') : 'sk-ant-…'}
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={() => dirty && void saveKey()}
            right={
              <Pressable
                testID="api-key-visibility"
                accessibilityRole="button"
                accessibilityLabel={visible ? t('Schlüssel verbergen') : t('Schlüssel anzeigen')}
                hitSlop={10}
                onPress={() => setVisible((v) => !v)}>
                <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
              </Pressable>
            }
          />
          <View style={styles.row}>
            <Button testID="api-key-save" label={t('Speichern')} small onPress={saveKey} loading={saving} disabled={!dirty} style={{ flex: 1 }} />
            {configured ? (
              <Button
                testID="api-key-remove"
                label={t('Entfernen')}
                small
                variant="secondary"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (await confirmAction(t('Schlüssel entfernen?'), t('Die automatische Erkennung ist danach nicht mehr verfügbar.'), t('Entfernen'))) {
                    await useSettings.getState().setApiKey('');
                    setTest({ status: 'idle' });
                  }
                }}
              />
            ) : null}
          </View>
      </>

      <Button
        testID="api-test"
        variant="secondary"
        small
        icon="pulse-outline"
        label={t('Verbindung testen')}
        loading={test.status === 'running'}
        disabled={!configured && !dirty}
        onPress={runTest}
      />
      {test.status === 'ok' || test.status === 'error' ? (
        <Txt testID="api-test-result" variant="small" style={{ color: test.status === 'ok' ? colors.like : colors.dislike }}>
          {test.text}
        </Txt>
      ) : null}

      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <Txt variant="label" muted>
          {t('Modell')}
        </Txt>
        {AI_MODELS.map((m) => (
          <RadioRow
            key={m.id}
            testID={`model-${m.id}`}
            label={m.label}
            hint={m.hint}
            selected={m.id === model}
            onPress={() => void useSettings.getState().setModel(m.id)}
          />
        ))}
      </View>
    </Section>
  );
}

/** Demo-Schrank laden und wieder entfernen (nur Entwicklung). */
function DemoSection() {
  const demoCount = useWardrobe((s) => s.garments.filter((g) => g.demo).length);
  const total = useWardrobe((s) => s.garments.length);
  const demo = useDemoLoader();

  return (
    <Section title={t('Demo')}>
      <Txt variant="small" muted>
        {demoCount
          ? tp(total, '{count} Teil im Kleiderschrank, davon {demoCount} aus der Demo.', '{count} Teile im Kleiderschrank, davon {demoCount} aus der Demo.', { demoCount })
          : tp(total, '{count} Teil im Kleiderschrank.', '{count} Teile im Kleiderschrank.')}
      </Txt>
      <Button testID="profile-load-demo" variant="secondary" small label={demo.label} disabled={demo.loading} onPress={demo.load} />
      {demo.error ? (
        <Txt variant="small" style={{ color: colors.dislike }}>
          {demo.error}
        </Txt>
      ) : null}
      <Button
        testID="remove-demo"
        variant="secondary"
        small
        label={t('Demo-Teile entfernen')}
        disabled={!demoCount}
        onPress={async () => {
          if (await confirmAction(t('Demo-Teile entfernen?'), t('{demoCount} Demo-Teile werden gelöscht. Deine eigenen Teile bleiben erhalten.', { demoCount }), t('Entfernen'))) {
            useWardrobe.getState().removeDemoData();
          }
        }}
      />
    </Section>
  );
}

/** Alles für Tests: im Prototyp mit Schlüsseln, sonst Kosten, Diagnose und Demo. */
export function DevArea({ autoOpen }: { autoOpen: boolean }) {
  return (
    <DevGroup autoOpen={autoOpen}>
      {isBackendMode() ? null : (
        <>
          <AiSection />
          <Section title={t('Shop-Fotos')}>
            <StudioBody />
          </Section>
        </>
      )}
      <Section title={t('Kosten')}>
        <CostSection />
      </Section>
      <Section title={t('Diagnose')}>
        <DiagnosticsSection />
      </Section>
      <DemoSection />
    </DevGroup>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  techToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
  },
  row: { flexDirection: 'row', gap: spacing.sm },
});
