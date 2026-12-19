import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { openTab } from '@/components/nav';
import { Button, EmptyState, Header, IconButton, Notice, Screen, SectionTitle, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { outfitKey } from '@/domain/outfitEngine';
import { CHAT_MIN_GARMENTS, remainingIds, starterQuestions, type ChatOutfit } from '@/domain/styleChat';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { isBackendMode, SIGNED_OUT_TEXT } from '@/services/backend/api';
import { sendToStylist, type SendError } from '@/services/ai/styleChat';
import { quotaOf, useAccount } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useChat } from '@/store/chat';
import { useSettings } from '@/store/settings';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';
import { colors, GUTTER, radius, READING_WIDTH, spacing } from '@/theme';

import { ChatComposer } from './ChatComposer';
import { AssistantAnswer, ThinkingLine, UserBubble } from './ChatMessage';
import { ChatOutfitCard } from './ChatOutfitCard';

const MONTHS_SHORT = [
  t('Jan.'),
  t('Feb.'),
  t('März'),
  t('Apr.'),
  t('Mai'),
  t('Juni'),
  t('Juli'),
  t('Aug.'),
  t('Sep.'),
  t('Okt.'),
  t('Nov.'),
  t('Dez.'),
];

/** „Heute“, „Gestern“, „12. Nov.“ */
function dayLabel(at: number, today: string): string {
  const d = new Date(at);
  const iso = isoDate(d);
  if (iso === today) return t('Heute');
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (iso === isoDate(y)) return t('Gestern');
  return t('{day}. {month}', { day: d.getDate(), month: MONTHS_SHORT[d.getMonth()] });
}

/** Ab so wenigen übrigen Fragen steht eine ruhige Zeile über der Eingabe. */
const LOW_QUOTA = 5;

/** Hinweis bei vollem Kontingent: Testphase (einmalig) oder Monat mit Datum, ab dem es weitergeht. */
function quotaText(lifetime: boolean, limit: number | null | undefined, resetAt?: number): string {
  if (lifetime)
    return limit != null
      ? t('Deine {limit} Stil-Fragen der Probezeit sind aufgebraucht. Nach der ersten Zahlung geht die Beratung weiter, dein Verlauf bleibt lesbar.', { limit })
      : t('Deine Stil-Fragen der Probezeit sind aufgebraucht. Nach der ersten Zahlung geht die Beratung weiter, dein Verlauf bleibt lesbar.');
  if (!resetAt) return t('Deine Stil-Fragen für diesen Monat sind aufgebraucht. Dein Verlauf bleibt lesbar.');
  const d = new Date(resetAt);
  return t('Deine Stil-Fragen für diesen Monat sind aufgebraucht. Ab dem {day}. {month} geht es weiter, dein Verlauf bleibt lesbar.', {
    day: d.getDate(),
    month: MONTHS_SHORT[d.getMonth()],
  });
}

/**
 * Stil-Chat (Vollbild-Modal): Begrüßung mit Startfragen und letzten Gesprächen, dann der
 * Verlauf mit Antworten als Text, Teile-Kacheln und Look-Karten. Eine Frage zur Zeit.
 */
export function ChatScreen() {
  const params = useLocalSearchParams<{ garment?: string }>();
  const hydrated = useChat((s) => s.hydrated);
  const conversations = useChat((s) => s.conversations);
  const removeConversation = useChat((s) => s.remove);
  const clearChat = useChat((s) => s.clear);
  const allGarments = useWardrobe((s) => s.garments);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const wearLog = useWardrobe((s) => s.wearLog);
  const planned = useWardrobe((s) => s.planned);
  const outfits = useWardrobe((s) => s.outfits);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const saveOutfit = useWardrobe((s) => s.saveOutfit);
  const removeOutfit = useWardrobe((s) => s.removeOutfit);
  const apiKey = useSettings((s) => s.apiKey);
  const city = useWeather((s) => s.city?.name);
  const account = useAccount((s) => s.status);
  const garments = forWardrobe(useActiveGarments(), wardrobeType);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const today = isoDate();

  // „Dazu fragen“ aus dem Teil-Detail: Frage vorausgefüllt, neues Gespräch.
  const prefillGarment = typeof params.garment === 'string' ? allGarments.find((g) => g.id === params.garment) : undefined;
  const [draft, setDraft] = useState(() => (prefillGarment ? t('Womit kombiniere ich „{name}“?', { name: prefillGarment.name }) : ''));
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SendError | null>(null);
  /** Antworten, die in dieser Sitzung ankamen (nur die erscheinen animiert). */
  const [fresh, setFresh] = useState<string[]>([]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Lage der Nachrichten im Verlauf (für das Scrollen an den Anfang einer neuen Antwort). */
  const positions = useRef(new Map<string, number>());
  const threadY = useRef(0);
  /** Nächstes Scrollziel nach einer Größenänderung: ans Ende (Frage gesendet) oder zu einer Frage (Antwort da). */
  const scrollTarget = useRef<string | null>(null);

  const conversation = activeId ? conversations.find((c) => c.id === activeId) : undefined;
  const messages = conversation?.messages ?? [];
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  const quota = quotaOf('styleChat', account);
  const quotaFull = !!quota && quota.limit != null && quota.used >= quota.limit;
  const quotaLeft = quota && quota.limit != null ? Math.max(0, quota.limit - quota.used) : null;
  // Abgemeldet (Konto umgezogen): Fragen gehen erst nach einem Schritt im Profil wieder.
  const signedOut = useBackup((s) => s.signedOut) && isBackendMode();
  const blocked = quotaFull || signedOut || error?.kind === 'quota' || error?.kind === 'trial' || error?.kind === 'signed-out';
  const notConfigured = !isBackendMode() && !apiKey;
  const tooSmall = garments.length < CHAT_MIN_GARMENTS;

  const send = async (text: string, retryMessageId?: string) => {
    if (busy || blocked || !text.trim()) return;
    setBusy(true);
    setError(null);
    if (!retryMessageId) setDraft('');
    const before = new Set(useChat.getState().conversations.flatMap((c) => c.messages.map((m) => m.id)));
    let asked = '';
    scrollTarget.current = 'end';
    const res = await sendToStylist({
      conversationId: activeId,
      text,
      retryMessageId,
      onQueued: (conversationId, messageId) => {
        asked = messageId;
        setActiveId(conversationId);
      },
    });
    const added = (useChat.getState().conversations.find((c) => c.id === res.conversationId)?.messages ?? []).filter(
      (m) => m.role === 'assistant' && !before.has(m.id),
    );
    if (added.length) {
      setFresh((f) => [...f, ...added.map((m) => m.id)]);
      // Neue Antwort von ihrem Anfang an zeigen (Frage oben), nicht ans Ende springen.
      scrollTarget.current = asked;
    }
    if (res.error) setError(res.error);
    setBusy(false);
  };

  const newConversation = () => {
    setActiveId(undefined);
    setError((e) => (e?.kind === 'quota' || e?.kind === 'trial' ? e : null));
    setDraft('');
  };

  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);

  const renderOutfit = (messageId: string) => (outfit: ChatOutfit, index: number) => {
    const ids = remainingIds(outfit.garmentIds, garments);
    const key = outfitKey(ids);
    const plannedOn = planned.find((p) => p.date > today && outfitKey(p.garmentIds) === key)?.date;
    const saved = outfits.find((o) => outfitKey(o.garmentIds) === key);
    return (
      <ChatOutfitCard
        testID={`chat-outfit-${messageId}-${index}`}
        outfit={outfit}
        garments={ids.map((id) => byId.get(id)!)}
        today={today}
        plannedOn={plannedOn}
        saved={!!saved}
        onPressGarment={openGarment}
        onWear={() => openTab('/(tabs)/studio', { garments: ids.join(',') })}
        onPlan={(date) => planOutfit({ date, garmentIds: ids })}
        onToggleSave={() =>
          saved
            ? removeOutfit(saved.id)
            : saveOutfit({
                garmentIds: ids,
                source: 'suggestion',
                name: outfit.title,
              })
        }
      />
    );
  };

  const header = (
    <Header
      title={t('Deine Stylistin')}
      left={
        <IconButton
          testID="chat-close"
          icon="close"
          size={26}
          label={t('Schließen')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today' as never))}
        />
      }
      right={conversation ? <IconButton testID="chat-new" icon="create-outline" label={t('Neues Gespräch')} onPress={newConversation} /> : undefined}
    />
  );

  if (hydrated && tooSmall) {
    return (
      <Screen style={styles.column}>
        {header}
        <EmptyState
          icon="shirt-outline"
          title={t('Dein Schrank ist noch zu klein für eine Beratung')}
          text={t('Ab {count} Teilen kenne ich deinen Stil gut genug, um dir Looks aus deinem Schrank zusammenzustellen.', { count: CHAT_MIN_GARMENTS })}
          action={<Button testID="chat-add-garments" label={t('Teile hinzufügen')} icon="add" onPress={() => router.push('/add')} />}
        />
      </Screen>
    );
  }

  const notices = (
    <>
      {notConfigured ? (
        <View testID="chat-no-ai">
          <Notice
            text={t('Für die Stilberatung braucht es einen KI-Zugang. Hinterlege deinen Schlüssel im Profil.')}
            icon="key-outline"
            style={styles.notice}
            action={<TextLink testID="chat-no-ai-profile" label={t('Zum Profil')} onPress={() => openTab('/(tabs)/profile' as never)} />}
          />
        </View>
      ) : null}
      {blocked && !signedOut && error?.kind !== 'signed-out' ? (
        <View testID="chat-quota">
          <Notice
            icon="lock-closed-outline"
            text={error?.kind === 'quota' || error?.kind === 'trial' ? error.message : quotaText(quota?.lifetime ?? false, quota?.limit, account?.resetAt)}
            style={styles.notice}
            action={<TextLink testID="chat-quota-plans" label={t('Abo ansehen')} color={colors.warningText} onPress={() => router.push('/plans' as never)} />}
          />
        </View>
      ) : null}
      {signedOut || error?.kind === 'signed-out' ? (
        <View testID="chat-signed-out">
          <Notice
            icon="phone-portrait-outline"
            text={SIGNED_OUT_TEXT}
            style={styles.notice}
            action={<TextLink testID="chat-signed-out-profile" label={t('Zum Profil')} onPress={() => openTab('/(tabs)/profile' as never)} />}
          />
        </View>
      ) : error && (error.kind === 'error' || error.kind === 'config') ? (
        // Eine ruhige Zeile in ihrer Stimme; „Erneut versuchen“ steht schon an der Frage.
        <Txt muted testID="chat-error" style={styles.errorLine}>
          {error.message}
        </Txt>
      ) : null}
    </>
  );

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']} style={styles.column}>
      <View testID="chat-screen" style={styles.flex}>
        {header}
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            onContentSizeChange={() => {
              const target = scrollTarget.current;
              if (!target) return;
              if (target === 'end') {
                // Nach dem Warten (Fehler) nur noch einmal ans Ende, danach bleibt die Ansicht stehen (Planen, Merken).
                if (!busy) scrollTarget.current = null;
                return scrollRef.current?.scrollToEnd({ animated: true });
              }
              const y = positions.current.get(target);
              if (y == null) return;
              scrollTarget.current = null;
              scrollRef.current?.scrollTo({ y: Math.max(0, threadY.current + y - spacing.sm), animated: true });
            }}
            testID="chat-scroll">
            {!conversation ? (
              <View style={styles.welcome} testID="chat-welcome">
                <Txt variant="headline">{t('Was steht an? Ich kenne deinen Schrank.')}</Txt>
                <Txt muted>
                  {city
                    ? t('Frag mich nach einem Look für morgen, einem Anlass oder dem, was dir noch fehlt – ich antworte mit deinen {count} Teilen und dem Wetter in {city}.', {
                        count: garments.length,
                        city,
                      })
                    : t('Frag mich nach einem Look für morgen, einem Anlass oder dem, was dir noch fehlt – ich antworte mit deinen {count} Teilen.', {
                        count: garments.length,
                      })}
                </Txt>
                <View style={styles.starters}>
                  {starterQuestions(garments, wearLog, today).map((q, i) => (
                    <Pressable
                      key={q}
                      testID={`chat-starter-${i}`}
                      accessibilityRole="button"
                      accessibilityLabel={q}
                      disabled={busy || blocked || notConfigured}
                      onPress={() => void send(q)}
                      style={({ pressed }) => [
                        styles.starter,
                        pressed && { backgroundColor: colors.surfacePressed },
                        (blocked || notConfigured) && { opacity: 0.5 },
                      ]}>
                      <Txt style={{ flex: 1 }}>{q}</Txt>
                      <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.thread} onLayout={(e) => (threadY.current = e.nativeEvent.layout.y)}>
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <View key={m.id} onLayout={(e) => positions.current.set(m.id, e.nativeEvent.layout.y)}>
                      <UserBubble
                        testID={`chat-user-${m.id}`}
                        text={m.text}
                        failed={m.failed}
                        onRetry={busy || blocked ? undefined : () => void send(m.text, m.id)}
                      />
                    </View>
                  ) : (
                    <AssistantAnswer
                      key={m.id}
                      testID={`chat-answer-${m.id}`}
                      answer={m}
                      byId={byId}
                      animate={fresh.includes(m.id)}
                      showFollowUps={m.id === lastAssistant?.id && !busy && !blocked && messages[messages.length - 1]?.id === m.id}
                      onPressGarment={openGarment}
                      onFollowUp={(q) => void send(q)}
                      onShop={() => router.push('/shop' as never)}
                      renderOutfit={renderOutfit(m.id)}
                    />
                  ),
                )}
                {busy ? <ThinkingLine /> : null}
              </View>
            )}
            {!conversation && busy ? (
              <View style={styles.thread}>
                <ThinkingLine />
              </View>
            ) : null}
            {notices}
            {!conversation && conversations.length && !busy ? (
              <View testID="chat-recent">
                <SectionTitle
                  style={styles.recentTitle}
                  right={
                    <TextLink
                      testID="chat-clear"
                      label={t('Verlauf löschen')}
                      onPress={async () => {
                        if (await confirmAction(t('Verlauf löschen?'), t('Alle Gespräche mit deiner Stylistin werden entfernt.'), t('Löschen'))) clearChat();
                      }}
                    />
                  }>
                  {t('Letzte Gespräche')}
                </SectionTitle>
                {conversations.map((c, i) => (
                  <View key={c.id} style={styles.recentRow}>
                    <Pressable
                      testID={`chat-recent-${i}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('Gespräch öffnen: {title}', { title: c.title })}
                      onPress={() => {
                        setError(null);
                        scrollTarget.current = null;
                        setActiveId(c.id);
                      }}
                      style={({ pressed }) => [styles.recentMain, pressed && { opacity: 0.6 }]}>
                      <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.textMuted} />
                      <Txt numberOfLines={1} style={{ flex: 1 }}>
                        {c.title}
                      </Txt>
                      <Txt variant="caption">{dayLabel(c.updatedAt, today)}</Txt>
                    </Pressable>
                    <IconButton
                      testID={`chat-recent-${i}-remove`}
                      icon="trash-outline"
                      size={18}
                      color={colors.textMuted}
                      label={t('Gespräch löschen: {title}', { title: c.title })}
                      onPress={() => removeConversation(c.id)}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
          {quotaLeft != null && quotaLeft > 0 && quotaLeft <= LOW_QUOTA && !blocked ? (
            <Txt variant="caption" testID="chat-quota-left" style={styles.quotaLeft}>
              {quota?.lifetime
                ? tp(quotaLeft, 'Noch 1 Stil-Frage in der Probezeit', 'Noch {count} Stil-Fragen in der Probezeit')
                : tp(quotaLeft, 'Noch 1 Stil-Frage in diesem Monat', 'Noch {count} Stil-Fragen in diesem Monat')}
            </Txt>
          ) : null}
          <ChatComposer
            value={draft}
            onChange={setDraft}
            onSend={() => void send(draft)}
            busy={busy}
            disabled={blocked || notConfigured}
            placeholder={conversation ? t('Noch eine Frage …') : t('Frag deine Stylistin …')}
          />
        </KeyboardAvoidingView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  /** Auf breiten Bildschirmen eine Lesespalte: Kopf, Verlauf und Eingabe bündig. */
  column: { maxWidth: READING_WIDTH },
  content: { paddingBottom: spacing.xl, gap: spacing.lg },
  welcome: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  starters: { gap: spacing.sm, marginTop: spacing.sm },
  starter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  thread: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    gap: spacing.xl,
  },
  notice: { marginHorizontal: GUTTER },
  errorLine: { paddingHorizontal: GUTTER },
  quotaLeft: { paddingHorizontal: GUTTER, paddingTop: spacing.xs, textAlign: 'center' },
  recentTitle: { paddingTop: spacing.lg },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: GUTTER,
    paddingRight: spacing.xs,
  },
  recentMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
  },
});
