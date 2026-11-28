import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, ColorDot, Screen, Txt } from '@/components/ui';
import { COLOR_INFO, formatPrice } from '@/domain/catalog';
import type { ColorName } from '@/domain/types';
import { describeAiError, getAiClient } from '@/services/ai/client';
import { needsStudio } from '@/services/studio';
import { cancelStudioQueue, enqueueStudio, useStudioQueue } from '@/services/studio/queue';
import { AI_MODELS, AI_PROXY_URL, isAiConfigured, STUDIO_QUALITIES, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { confirmAction } from './confirm';
import { CostSection } from './CostSection';
import { DiagnosticsSection } from './DiagnosticsSection';
import { TextField } from './fields';
import { KeyboardScroll } from './KeyboardScroll';
import { currentUpdate } from '@/services/updates';

import { useDemoLoader } from './useDemoLoader';
import { WardrobeTypeChooser } from './WardrobeTypeChooser';

type TestState = { status: 'idle' } | { status: 'running' } | { status: 'ok'; text: string } | { status: 'error'; text: string };

export function ProfileScreen() {
  return (
    <Screen>
      <KeyboardScroll contentContainerStyle={styles.content} testID="profile-scroll">
        <View style={styles.header}>
          <Txt variant="display">Profil</Txt>
          <Txt variant="caption">Einstellungen, Stilprofil und Daten</Txt>
        </View>
        <WardrobeTypeSection />
        <AiSection />
        <StudioSection />
        <StyleSection />
        <DataSection />
        <Section title="Kosten">
          <CostSection />
        </Section>
        <Section title="Diagnose">
          <DiagnosticsSection />
        </Section>
        <AboutSection />
      </KeyboardScroll>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="label">{title}</Txt>
      {children}
    </View>
  );
}

function WardrobeTypeSection() {
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const setProfile = useWardrobe((s) => s.setProfile);
  return (
    <Section title="Schranktyp">
      <Txt variant="small" muted>
        Bestimmt, welche Teile in Outfit-Vorschlägen vorkommen. Im Schrank selbst darf alles liegen.
      </Txt>
      <WardrobeTypeChooser testIDPrefix="profile-wardrobe-type" value={wardrobeType} onChange={(type) => setProfile({ wardrobeType: type })} />
    </Section>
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
      const client = getAiClient();
      await client.messages.create({
        model: useSettings.getState().model,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Antworte nur mit: OK' }],
      });
      setTest({ status: 'ok', text: 'Verbindung erfolgreich. Die automatische Erkennung ist bereit.' });
    } catch (e) {
      setTest({ status: 'error', text: describeAiError(e) });
    }
  };

  return (
    <Section title="KI-Zugang">
      <Txt variant="small" muted>
        Die Foto-Erkennung (Art, Farben, Passform, Marke) nutzt Claude von Anthropic. Dein API-Schlüssel wird nur auf diesem Gerät gespeichert.
      </Txt>

      {AI_PROXY_URL ? (
        <StatusLine ok text="Über Server verbunden" />
      ) : (
        <>
          <StatusLine
            ok={configured}
            text={configured ? `Konfiguriert · Schlüssel endet auf …${apiKey.slice(-4)}` : 'Nicht konfiguriert'}
            testID="api-status"
          />
          <TextField
            testID="api-key-input"
            accessibilityLabel="Anthropic API-Schlüssel"
            value={input}
            onChangeText={setInput}
            placeholder={configured ? 'Neuen Schlüssel eingeben' : 'sk-ant-…'}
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
                accessibilityLabel={visible ? 'Schlüssel verbergen' : 'Schlüssel anzeigen'}
                hitSlop={10}
                onPress={() => setVisible((v) => !v)}>
                <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
              </Pressable>
            }
          />
          <View style={styles.row}>
            <Button testID="api-key-save" label="Speichern" small onPress={saveKey} loading={saving} disabled={!dirty} style={{ flex: 1 }} />
            {configured ? (
              <Button
                testID="api-key-remove"
                label="Entfernen"
                small
                variant="secondary"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (await confirmAction('Schlüssel entfernen?', 'Die automatische Erkennung ist danach nicht mehr verfügbar.', 'Entfernen')) {
                    await useSettings.getState().setApiKey('');
                    setTest({ status: 'idle' });
                  }
                }}
              />
            ) : null}
          </View>
        </>
      )}

      <Button
        testID="api-test"
        variant="secondary"
        small
        icon="pulse-outline"
        label="Verbindung testen"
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
          Modell
        </Txt>
        {AI_MODELS.map((m) => {
          const selected = m.id === model;
          return (
            <Pressable
              key={m.id}
              testID={`model-${m.id}`}
              accessibilityRole="radio"
              accessibilityLabel={`${m.label}, ${m.hint}`}
              accessibilityState={{ checked: selected }}
              onPress={() => void useSettings.getState().setModel(m.id)}
              style={styles.radioRow}>
              <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
              <View style={{ flex: 1 }}>
                <Txt variant="body">{m.label}</Txt>
                <Txt variant="caption">{m.hint}</Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

function StudioSection() {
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
  const configured = !!geminiKey;
  const dirty = input.trim().length > 0 && input.trim() !== geminiKey;

  const saveKey = async () => {
    await useSettings.getState().setGeminiKey(input);
    setInput('');
    setVisible(false);
  };

  return (
    <Section title="Shop-Fotos">
      <Txt variant="small" muted>
        Macht aus deinen Fotos einheitliche Katalogbilder: gebügelt, wie auf einer unsichtbaren Puppe, im gleichen Stil. Dafür wird das Bild an
        Google Gemini geschickt. Schlüssel gibt es unter aistudio.google.com/apikey (Abrechnung muss aktiviert sein). Er wird nur auf diesem Gerät
        gespeichert.
      </Txt>
      <StatusLine
        ok={configured}
        text={configured ? `Konfiguriert · Schlüssel endet auf …${geminiKey.slice(-4)}` : 'Nicht konfiguriert'}
        testID="gemini-status"
      />
      <TextField
        testID="gemini-key-input"
        accessibilityLabel="Google Gemini API-Schlüssel"
        value={input}
        onChangeText={setInput}
        placeholder={configured ? 'Neuen Schlüssel eingeben' : 'Google-Schlüssel einfügen'}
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
            accessibilityLabel={visible ? 'Schlüssel verbergen' : 'Schlüssel anzeigen'}
            hitSlop={10}
            onPress={() => setVisible((v) => !v)}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        }
      />
      <View style={styles.row}>
        <Button testID="gemini-key-save" label="Speichern" small onPress={saveKey} disabled={!dirty} style={{ flex: 1 }} />
        {configured ? (
          <Button
            testID="gemini-key-remove"
            label="Entfernen"
            small
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              if (await confirmAction('Schlüssel entfernen?', 'Neue Shop-Fotos können danach nicht mehr erzeugt werden. Vorhandene bleiben.', 'Entfernen')) {
                await useSettings.getState().setGeminiKey('');
              }
            }}
          />
        ) : null}
      </View>
      {configured ? (
        <>
          <Pressable
            testID="studio-auto"
            accessibilityRole="switch"
            accessibilityLabel="Neue Teile automatisch als Shop-Foto"
            accessibilityState={{ checked: auto }}
            onPress={() => void useSettings.getState().setStudioAuto(!auto)}
            style={styles.radioRow}>
            <Ionicons name={auto ? 'checkbox' : 'square-outline'} size={22} color={colors.text} />
            <View style={{ flex: 1 }}>
              <Txt variant="body">Neue Teile automatisch umwandeln</Txt>
              <Txt variant="caption">Das Original bleibt erhalten und ist am Teil jederzeit wählbar.</Txt>
            </View>
          </Pressable>
          {queueActive ? (
            <View style={{ gap: spacing.xs }}>
              <Txt testID="studio-queue-status" variant="small">
                Shop-Fotos werden erzeugt: noch {queue.pending.length + (queue.running ? 1 : 0)} · fertig {queue.done}
                {queue.failed ? ` · fehlgeschlagen ${queue.failed}` : ''}
              </Txt>
              <Button testID="studio-queue-cancel" small variant="secondary" label="Anhalten" onPress={cancelStudioQueue} />
            </View>
          ) : open.length ? (
            <Button
              testID="studio-convert-all"
              small
              icon="sparkles-outline"
              label={
                outdated.length
                  ? `${open.length} Teile in verbesserter Qualität erzeugen (ca. ${formatPrice(Math.max(0.01, open.length * perImage))})`
                  : `Alle ${open.length} Teile umwandeln (ca. ${formatPrice(Math.max(0.01, open.length * perImage))})`
              }
              onPress={async () => {
                if (
                  await confirmAction(
                    'Ganzen Schrank umwandeln?',
                    `${open.length} Teile werden nacheinander an Google geschickt. Kosten ca. ${formatPrice(open.length * perImage)} von deinem Google-Guthaben.`,
                    'Umwandeln',
                  )
                ) {
                  enqueueStudio(open.map((g) => g.id));
                }
              }}
            />
          ) : (
            <Txt variant="caption">Alle Teile haben ein Shop-Foto.</Txt>
          )}
          {!queueActive && queue.lastError ? (
            <Txt variant="small" style={{ color: colors.dislike }}>
              {queue.lastError}
            </Txt>
          ) : null}
        </>
      ) : null}
      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <Txt variant="label" muted>
          Qualität
        </Txt>
        {STUDIO_QUALITIES.map((q) => {
          const selected = q.id === quality;
          return (
            <Pressable
              key={q.id}
              testID={`studio-quality-${q.id}`}
              accessibilityRole="radio"
              accessibilityLabel={`${q.label}, ${q.hint}`}
              accessibilityState={{ checked: selected }}
              onPress={() => void useSettings.getState().setStudioQuality(q.id)}
              style={styles.radioRow}>
              <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
              <View style={{ flex: 1 }}>
                <Txt variant="body">{q.label}</Txt>
                <Txt variant="caption">{q.hint}</Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Section>
  );
}

function StatusLine({ ok, text, testID }: { ok: boolean; text: string; testID?: string }) {
  return (
    <View style={styles.status} testID={testID}>
      <View style={[styles.statusDot, { backgroundColor: ok ? colors.like : colors.textFaint }]} />
      <Txt variant="small">{text}</Txt>
    </View>
  );
}

function StyleSection() {
  const prefs = useWardrobe((s) => s.prefs);
  const liked = Object.entries(prefs.colorPair)
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key]) => key.split('|') as [ColorName, ColorName])
    .filter(([a, b]) => COLOR_INFO[a] && COLOR_INFO[b]);

  return (
    <Section title="Mein Stilprofil">
      <Txt variant="small" testID="style-feedback-count">
        {prefs.feedbackCount === 0
          ? 'Noch keine Bewertungen. Bewerte Outfit-Vorschläge unter „Heute“, damit die Vorschläge zu dir passen.'
          : `${prefs.feedbackCount} ${prefs.feedbackCount === 1 ? 'Bewertung' : 'Bewertungen'} – die Vorschläge lernen mit.`}
      </Txt>
      {liked.length ? (
        <View style={{ gap: spacing.sm }}>
          <Txt variant="label" muted>
            Lieblings-Farbkombinationen
          </Txt>
          {liked.map(([a, b]) => (
            <View key={`${a}|${b}`} style={styles.pair}>
              <View style={styles.pairDots}>
                <ColorDot hex={COLOR_INFO[a].hex} size={22} />
                <View style={{ marginLeft: -6 }}>
                  <ColorDot hex={COLOR_INFO[b].hex} size={22} />
                </View>
              </View>
              <Txt variant="small">
                {COLOR_INFO[a].label} & {COLOR_INFO[b].label}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </Section>
  );
}

function DataSection() {
  const demoCount = useWardrobe((s) => s.garments.filter((g) => g.demo).length);
  const total = useWardrobe((s) => s.garments.length);
  const demo = useDemoLoader();

  return (
    <Section title="Daten">
      <Txt variant="small" muted>
        {total === 1 ? '1 Teil' : `${total} Teile`} im Kleiderschrank{demoCount ? `, davon ${demoCount} aus der Demo` : ''}.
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
        label="Demo-Teile entfernen"
        disabled={!demoCount}
        onPress={async () => {
          if (await confirmAction('Demo-Teile entfernen?', `${demoCount} Demo-Teile werden gelöscht. Deine eigenen Teile bleiben erhalten.`, 'Entfernen')) {
            useWardrobe.getState().removeDemoData();
          }
        }}
      />
      <Button
        testID="reset-all"
        variant="danger"
        small
        label="Alles löschen"
        onPress={async () => {
          if (
            await confirmAction(
              'Alles löschen?',
              'Alle Teile, Outfits, das Tagebuch und dein Stilprofil werden unwiderruflich von diesem Gerät gelöscht.',
              'Alles löschen',
            )
          ) {
            useWardrobe.getState().resetAll();
          }
        }}
      />
    </Section>
  );
}

function AboutSection() {
  const version = Constants.expoConfig?.version ?? '–';
  const { createdAt } = currentUpdate();
  const stand = createdAt
    ? createdAt.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;
  return (
    <Section title="Über">
      <Txt variant="small">Kleiderschrank · Version {version}</Txt>
      {stand ? (
        <Txt variant="small" muted testID="update-stand">
          Stand: {stand}
        </Txt>
      ) : null}
      <Txt variant="small" muted>
        Deine Fotos bleiben auf deinem Gerät. Für die Erkennung wird nur eine verkleinerte Kopie des Fotos an die KI gesendet; das Freistellen
        passiert direkt auf dem Gerät.
      </Txt>
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  section: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  row: { flexDirection: 'row', gap: spacing.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: spacing.xs },
  radio: {
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.text },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.text },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pairDots: { flexDirection: 'row', width: 40 },
});
